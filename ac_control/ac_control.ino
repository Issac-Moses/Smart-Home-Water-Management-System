/* ═══════════════════════════════════════════════════
   TankSync IoT AC Control Node (v1.0)
   - AC On/Off control via Relay (D1)
   - Multi-Schedule support (ON and OFF times)
   - Heartbeat tracking (using ac_ping toggle)
   - STATIC IP CONFIGURATION (192.168.1.185)
   - Real-time Supabase integration
 ═══════════════════════════════════════════════════ */
#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <ESP8266WebServer.h>
#include <ESPDateTime.h>

/* ═════════ STATIC IP CONFIG ═════════ */
IPAddress local_IP(192, 168, 1, 185); // Unique IP for AC node
IPAddress gateway(192, 168, 1, 1);
IPAddress subnet(255, 255, 255, 0);
IPAddress primaryDNS(8, 8, 8, 8);
IPAddress secondaryDNS(8, 8, 4, 4);

/* ═════════ CONFIGURATION ═════════ */
const char* ssid     = "Deva Kirubai Sweets";
const char* password = "moses@1234";

const char* supabaseUrl = "https://ulyeoukxyaadfvekdmwc.supabase.co";
const char* anonKey     = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVseWVvdWt4eWFhZGZ2ZWtkbXdjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM5ODk1NTcsImV4cCI6MjA4OTU2NTU1N30.w_37uATvP3SFiWPUvUtzPaGTs4oYQQok1uW7RXe5luE";

/* ═════════ PINS ═════════ */
const int relayPin = D1; // Connected to Relay 1 via IRLZ44N
const int relayPin2 = D2; // Connected to Relay 2

/* ═════════ SETTINGS ═════════ */
const unsigned long POLL_INTERVAL  = 5000;
const unsigned long SYNC_INTERVAL  = 15000;
const unsigned long WIFI_RETRY_MS  = 15000;

/* ═════════ GLOBAL STATE ═════════ */
bool acStatus         = false;
bool acStatus2        = false;
bool isOnline         = false;
bool ac_ping          = false;
String systemMode     = "OFFLINE";
bool lastRemoteStatus = false;
bool pendingSync      = false;
unsigned long acLockUntil = 0;
const unsigned long AC_LOCK_MS = 20000; // 20s lock to prevent echo-OFF

// Auto Restart Tracking
unsigned long wifiDisconnectTime = 0;
unsigned long internetDeadTime = 0;

// Multi-Schedule Data
struct ACSchedule {
  int    id;
  String onTime;
  String offTime;
  bool   enabled;
  String targetAc;
  bool   activeToday; // Track if we've already handled this window today
};
ACSchedule schedules[10];
int scheduleCount = 0;
bool ntpSynced    = false;

/* ═════════ WIFI ═════════ */
unsigned long wifiStartTime = 0;
bool connecting             = false;

ESP8266WebServer server(80);

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) {
    wifiDisconnectTime = 0;
    return;
  }

  // WiFi stack hang Auto Restart (3 mins)
  if (wifiDisconnectTime == 0) {
    wifiDisconnectTime = millis();
  } else if (millis() - wifiDisconnectTime > 3 * 60 * 1000UL) {
    Serial.println("[System] WiFi disconnected for 3 mins. Auto restarting...");
    ESP.restart();
  }

  WiFi.disconnect(true);
  WiFi.mode(WIFI_STA);
  WiFi.setOutputPower(20.5);
  WiFi.setSleepMode(WIFI_NONE_SLEEP);
  WiFi.setAutoReconnect(true);
  WiFi.persistent(false);
  // WiFi.config(local_IP, gateway, subnet, primaryDNS, secondaryDNS); // Disabled static IP, using DHCP like motor node
  WiFi.begin(ssid, password);
  Serial.print("[WiFi] Connecting");

  int retries = 0;
  while (WiFi.status() != WL_CONNECTED && retries < 20) {
    delay(500);
    Serial.print(".");
    retries++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    wifiDisconnectTime = 0;
    Serial.println("\n[WiFi] Connected!");
    Serial.print("IP Address: "); Serial.println(WiFi.localIP());
    Serial.print("Gateway:    "); Serial.println(WiFi.gatewayIP());
    Serial.print("DNS:        "); Serial.println(WiFi.dnsIP());
  } else {
    Serial.println("\n[WiFi] Failed. Will retry.");
  }
}

// ═══════════════════════════════════════════════
//  SUPABASE – PATCH (sync local → DB)
// ═══════════════════════════════════════════════
void syncToSupabase() {
  if (WiFi.status() != WL_CONNECTED) return;

  WiFiClientSecure client;
  client.setInsecure();
  client.setBufferSizes(1024, 1024); // Optimization: Reduce memory usage for SSL
  
  HTTPClient http;

  String url = String(supabaseUrl) + "/rest/v1/ac_system?id=eq.1";
  http.begin(client, url);
  http.setTimeout(8000); // Increased timeout
  http.addHeader("apikey",        anonKey);
  http.addHeader("Authorization", "Bearer " + String(anonKey));
  http.addHeader("Content-Type",  "application/json");
  http.addHeader("Prefer",        "return=minimal");

  ac_ping = !ac_ping;
  String payload = "{\"ac_status\":" + String(acStatus ? "true" : "false") +
                   ",\"ac_status2\":" + String(acStatus2 ? "true" : "false") +
                   ",\"mode\":\""    + systemMode + "\"" +
                   ",\"ac_ping\":"   + String(ac_ping ? "true" : "false") + "}";

  int code = http.sendRequest("PATCH", payload);
  if (code > 0) {
    Serial.printf("[Supabase] PATCH OK → %d | AC: %s | Ping: %d\n", 
                  code, acStatus ? "ON" : "OFF", ac_ping);
    isOnline = true;
    systemMode = "ONLINE";
  } else {
    Serial.printf("[Supabase] PATCH FAIL → %d (%s)\n", code, http.errorToString(code).c_str());
    isOnline = false;
    systemMode = "OFFLINE";
  }
  http.end();
}

// ═══════════════════════════════════════════════
//  SUPABASE – GET (poll DB → local)
// ═══════════════════════════════════════════════
void pollSupabase() {
  if (WiFi.status() != WL_CONNECTED) return;

  WiFiClientSecure client;
  client.setInsecure();
  client.setBufferSizes(1024, 1024); // Optimization: Reduce memory usage for SSL
  
  HTTPClient http;

  String url = String(supabaseUrl) + "/rest/v1/ac_system?id=eq.1&select=ac_status,ac_status2";
  http.begin(client, url);
  http.setTimeout(8000); // Increased timeout
  http.addHeader("apikey",        anonKey);
  http.addHeader("Authorization", "Bearer " + String(anonKey));

  int code = http.GET();
  if (code == 200) {
    String body = http.getString();
    DynamicJsonDocument doc(256);
    deserializeJson(doc, body);

    if (doc.size() > 0) {
      bool remoteStatus = doc[0]["ac_status"].as<bool>();
      bool remoteStatus2 = doc[0]["ac_status2"].as<bool>();

      // ── LOCK CHECK: Skip status changes during lock period ──
      if (millis() < acLockUntil) {
        Serial.println("[Poll] Status change ignored — AC lock active");
        http.end();
        return;
      }

      if (remoteStatus != lastRemoteStatus) {
        Serial.printf("[Poll] DB Change AC1: %s → %s\n", 
                      lastRemoteStatus ? "ON" : "OFF", 
                      remoteStatus ? "ON" : "OFF");
        lastRemoteStatus = remoteStatus;
        setAC(remoteStatus, "remote_command");
      }
      
      static bool lastRemoteStatus2 = false;
      if (remoteStatus2 != lastRemoteStatus2) {
        Serial.printf("[Poll] DB Change AC2: %s → %s\n", 
                      lastRemoteStatus2 ? "ON" : "OFF", 
                      remoteStatus2 ? "ON" : "OFF");
        lastRemoteStatus2 = remoteStatus2;
        setAC2(remoteStatus2, "remote_command");
      }
    }
    isOnline = true;
    systemMode = "ONLINE";
  } else {
    Serial.printf("[Poll] FAIL → %d\n", code);
    isOnline = false;
    systemMode = "OFFLINE";
  }
  http.end();
}

// ═══════════════════════════════════════════════
//  FETCH SCHEDULES
// ═══════════════════════════════════════════════
void fetchSchedule() {
  if (WiFi.status() != WL_CONNECTED) return;

  WiFiClientSecure client;
  client.setInsecure();
  client.setBufferSizes(1024, 1024); // Optimization: Reduce memory usage for SSL
  HTTPClient http;

  String url = String(supabaseUrl) + "/rest/v1/ac_schedules?select=id,on_time,off_time,enabled,target_ac";
  http.begin(client, url);
  http.addHeader("apikey", anonKey);
  http.addHeader("Authorization", "Bearer " + String(anonKey));

  int code = http.GET();
  if (code == 200) {
    String body = http.getString();
    DynamicJsonDocument doc(1024);
    deserializeJson(doc, body);

    scheduleCount = 0;
    JsonArray arr = doc.as<JsonArray>();
    for (JsonObject obj : arr) {
      if (scheduleCount < 10) {
        schedules[scheduleCount].id       = obj["id"].as<int>();
        schedules[scheduleCount].onTime   = obj["on_time"].as<String>();
        schedules[scheduleCount].offTime  = obj["off_time"].as<String>();
        schedules[scheduleCount].enabled  = obj["enabled"].as<bool>();
        schedules[scheduleCount].targetAc = obj.containsKey("target_ac") ? obj["target_ac"].as<String>() : "1";
        schedules[scheduleCount].activeToday = false; // Reset on fetch
        scheduleCount++;
      }
    }
    Serial.printf("[Schedules] Loaded %d timers\n", scheduleCount);
    for(int i=0; i<scheduleCount; i++) {
       Serial.printf("  #%d: %s -> %s (%s)\n", schedules[i].id, schedules[i].onTime.c_str(), schedules[i].offTime.c_str(), schedules[i].enabled ? "ENABLED" : "DISABLED");
    }
  }
  http.end();
}

void setAC(bool status, String reason) {
  if (acStatus == status) return;

  acStatus = status;
  digitalWrite(relayPin, acStatus ? HIGH : LOW);
  
  lastRemoteStatus = status;
  pendingSync = true;
  acLockUntil = millis() + AC_LOCK_MS;

  Serial.printf("[AC] %s | Reason: %s\n", status ? "ON" : "OFF", reason.c_str());
}

void setAC2(bool status, String reason) {
  if (acStatus2 == status) return;

  acStatus2 = status;
  digitalWrite(relayPin2, acStatus2 ? HIGH : LOW);
  
  Serial.printf("[AC2] %s | Reason: %s\n", status ? "ON" : "OFF", reason.c_str());
}

// Helper to convert "HH:MM" or "H:MM" to minutes from midnight
int timeToMinutes(String t) {
  int colonPos = t.indexOf(':');
  if (colonPos == -1) return -1;
  int h = t.substring(0, colonPos).toInt();
  int m = t.substring(colonPos + 1).toInt();
  return (h * 60) + m;
}

void checkSchedules() {
  if (!ntpSynced) return;

  int currentMins = timeToMinutes(DateTime.format("%H:%M"));
  
  static int lastRunMinute = -1;
  if (currentMins == lastRunMinute) return;
  lastRunMinute = currentMins;

  Serial.printf("[Time] %s | AC: %s\n", DateTime.format("%H:%M").c_str(), acStatus ? "ON" : "OFF");

  for (int i = 0; i < scheduleCount; i++) {
    if (!schedules[i].enabled) continue;

    int startMins = timeToMinutes(schedules[i].onTime);
    int endMins   = timeToMinutes(schedules[i].offTime);

    // Standard Window Check
    bool shouldBeOn = false;
    if (startMins <= endMins) {
      shouldBeOn = (currentMins >= startMins && currentMins < endMins);
    } else {
      // Midnight crossing
      shouldBeOn = (currentMins >= startMins || currentMins < endMins);
    }

    // TRIGGER ON
    if (shouldBeOn && !schedules[i].activeToday) {
      if ((schedules[i].targetAc == "1" || schedules[i].targetAc == "both") && !acStatus) {
        setAC(true, "schedule_window_start");
      }
      if ((schedules[i].targetAc == "2" || schedules[i].targetAc == "both") && !acStatus2) {
        setAC2(true, "schedule_window_start");
      }
      schedules[i].activeToday = true;
    } 
    // TRIGGER OFF
    else if (!shouldBeOn && schedules[i].activeToday) {
      if ((schedules[i].targetAc == "1" || schedules[i].targetAc == "both") && acStatus) {
        setAC(false, "schedule_window_end");
      }
      if ((schedules[i].targetAc == "2" || schedules[i].targetAc == "both") && acStatus2) {
        setAC2(false, "schedule_window_end");
      }
      schedules[i].activeToday = false;
    }
    
    // Reset the activeToday flag if we are outside the window
    if (!shouldBeOn) {
      schedules[i].activeToday = false;
    }
  }
}

// ═══════════════════════════════════════════════
//  LOCAL WEB SERVER
// ═══════════════════════════════════════════════
void handleRoot() {
  String html = "<html><head><title>AC Control Local</title>";
  html += "<meta name='viewport' content='width=device-width, initial-scale=1'>";
  html += "<style>body{font-family:sans-serif; text-align:center; padding:20px; background:#1a1a2e; color:#fff;} ";
  html += ".card{background:#16213e; padding:30px; border-radius:15px; display:inline-block; min-width:300px;} ";
  html += ".status{font-size:28px; font-weight:bold; color:#00e5ff; margin-bottom:20px;} ";
  html += ".btn{padding:15px 30px; font-size:18px; cursor:pointer; border-radius:8px; margin:10px; border:none;} ";
  html += ".btn-on{background:#00e676; color:#000;} .btn-off{background:#ff5252; color:#fff;} </style></head><body>";
  html += "<div class='card'><h1>AC Control Node</h1>";
  html += "<div class='status'>" + String(acStatus ? "● AC RUNNING" : "○ AC STOPPED") + "</div>";
  html += "<a href='/on'><button class='btn btn-on'>TURN ON</button></a>";
  html += "<a href='/off'><button class='btn btn-off'>TURN OFF</button></a>";
  html += "<p>Mode: <b>" + systemMode + "</b></p></div></body></html>";
  server.send(200, "text/html", html);
}

void handleStatusJson() {
  String json = "{\"ac_status\":" + String(acStatus ? "true" : "false") + "}";
  server.send(200, "application/json", json);
}

void handleOn() { setAC(true, "local_web"); server.sendHeader("Location", "/"); server.send(303); }
void handleOff() { setAC(false, "local_web"); server.sendHeader("Location", "/"); server.send(303); }

// ═══════════════════════════════════════════════
//  SETUP & LOOP
// ═══════════════════════════════════════════════
void setup() {
  Serial.begin(115200);
  
  pinMode(relayPin, OUTPUT);
  digitalWrite(relayPin, LOW);
  
  pinMode(relayPin2, OUTPUT);
  digitalWrite(relayPin2, LOW);

  WiFi.setAutoReconnect(true);
  WiFi.persistent(true);

  connectWiFi();

  DateTime.setServer("pool.ntp.org");
  DateTime.setTimeZone("IST-5:30");
  DateTime.begin(15000);

  server.on("/", handleRoot);
  server.on("/status", handleStatusJson);
  server.on("/on", handleOn);
  server.on("/off", handleOff);
  server.begin();

  fetchSchedule();
  Serial.println("[System] AC Node Ready");
}

void loop() {
  server.handleClient();

  if (WiFi.status() != WL_CONNECTED) {
    static unsigned long lastRetry = 0;
    if (millis() - lastRetry > 10000) {
      connectWiFi();
      lastRetry = millis();
    }
  }

  if (WiFi.status() == WL_CONNECTED) {
    // ── INTERNET DEAD AUTO RESTART (5 MINS) ──
    if (isOnline) {
      internetDeadTime = 0;
    } else {
      if (internetDeadTime == 0) {
        internetDeadTime = millis();
      } else if (millis() - internetDeadTime > 5 * 60 * 1000UL) {
        Serial.println("[System] Internet dead for 5 mins. Auto restarting...");
        ESP.restart();
      }
    }

    if (!ntpSynced) ntpSynced = DateTime.isTimeValid();

    unsigned long now = millis();
    static unsigned long lastPoll = 0;
    static unsigned long lastSync = 0;
    static unsigned long lastFetch = 0;

    if (pendingSync) {
      syncToSupabase();
      pendingSync = false;
      lastSync = now;
    }

    if (now - lastPoll > POLL_INTERVAL) {
      pollSupabase();
      lastPoll = now;
    }

    if (now - lastSync > SYNC_INTERVAL) {
      syncToSupabase();
      lastSync = now;
    }

    if (now - lastFetch > 300000) {
      fetchSchedule();
      lastFetch = now;
    }

    checkSchedules();
  }
  delay(100);
}
