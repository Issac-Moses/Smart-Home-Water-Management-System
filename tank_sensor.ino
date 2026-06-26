#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>

/* ═════════ CONFIGURATION ═════════ */
const char* ssid     = "IssacMoses";
const char* password = "moses@1234";

const char* supabaseUrl = "https://ulyeoukxyaadfvekdmwc.supabase.co";
const char* anonKey     = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVseWVvdWt4eWFhZGZ2ZWtkbXdjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM5ODk1NTcsImV4cCI6MjA4OTU2NTU1N30.w_37uATvP3SFiWPUvUtzPaGTs4oYQQok1uW7RXe5luE";

/* ═════════ PIN ═════════ */
const int floatSwitchPin = D2;
const int acIndicatorPin = D5; // AC Status LED feedback

/* ═════════ SETTINGS ═════════ */
const unsigned long SEND_INTERVAL  = 5000;
const unsigned long RETRY_INTERVAL = 10000;
const unsigned long AC_POLL_INTERVAL = 5000;

// Original values restored — my 10s/30s values caused "always 100%" bug
const unsigned long STABLE_DELAY = 3000; // 3s stable before accepting
const unsigned long CHANGE_LOCK  = 5000; // 5s anti-flicker lock

/* ═════════ GLOBAL STATE ═════════ */
unsigned long lastSendTime  = 0;
unsigned long lastACPoll    = 0;
int  waterLevel    = 0;
int  lastSentLevel = -1;
bool tankPing      = false;

/* Stability variables */
int stableState             = HIGH;
int lastReading             = HIGH;
unsigned long lastChangeTime     = 0;
unsigned long lastAcceptedChange = 0;

// FIX: First reading on boot must always be accepted
bool firstReading = true;

/* ═════════ WIFI ═════════ */
void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;

  WiFi.begin(ssid, password);
  Serial.print("[WiFi] Connecting");

  int retries = 0;
  while (WiFi.status() != WL_CONNECTED && retries < 20) {
    delay(500);
    Serial.print(".");
    retries++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("\n[WiFi] Connected! IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\n[WiFi] Failed. Will retry.");
  }
}

/* ═════════ SENSOR ═════════ */
void readSensor() {
  int reading = digitalRead(floatSwitchPin);

  if (reading != lastReading) {
    lastChangeTime = millis();
    lastReading    = reading;
  }

  if ((millis() - lastChangeTime) > STABLE_DELAY) {
    if (stableState != reading) {
      if (!firstReading && (millis() - lastAcceptedChange < CHANGE_LOCK)) {
        return; 
      }

      firstReading       = false;
      lastAcceptedChange = millis();
      stableState        = reading;

      if (stableState == LOW) {
        waterLevel = 100;
      } else {
        waterLevel = 0;
      }

      Serial.printf("[Stable] Water Level = %d%% (%s)\n",
                    waterLevel,
                    stableState == LOW ? "LOW=FULL" : "HIGH=EMPTY");
    }
  }
}

/* ═════════ SUPABASE ═════════ */
void updateSupabase() {
  if (WiFi.status() != WL_CONNECTED) return;

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;

  String url = String(supabaseUrl) + "/rest/v1/motor_system?id=eq.1";
  http.begin(client, url);
  http.setTimeout(5000);
  http.addHeader("apikey",        anonKey);
  http.addHeader("Authorization", "Bearer " + String(anonKey));
  http.addHeader("Content-Type",  "application/json");
  http.addHeader("Prefer",        "return=minimal");

  tankPing = !tankPing;

  String payload = "{\"water_level\":" + String(waterLevel) +
                   ",\"tank_ping\":"   + String(tankPing ? "true" : "false") + "}";

  int code = http.sendRequest("PATCH", payload);
  if (code > 0) {
    Serial.printf("[Supabase] PATCH OK -> %d | Level: %d%% | Ping: %d\n",
                  code, waterLevel, tankPing);
    lastSentLevel = waterLevel;
  } else {
    Serial.printf("[Supabase] PATCH FAIL -> %d (%s)\n",
                  code, http.errorToString(code).c_str());
  }
  http.end();
}

void checkACStatus() {
  if (WiFi.status() != WL_CONNECTED) {
    digitalWrite(acIndicatorPin, LOW);
    return;
  }

  WiFiClient client;
  HTTPClient http;

  // Poll AC node directly via local network
  String url = "http://192.168.1.185/status";
  http.begin(client, url);
  http.setTimeout(3000); // 3 second timeout

  int code = http.GET();
  if (code == 200) {
    String body = http.getString();
    DynamicJsonDocument doc(128);
    deserializeJson(doc, body);

    if (doc.containsKey("ac_status")) {
      bool acOn = doc["ac_status"].as<bool>();
      digitalWrite(acIndicatorPin, acOn ? HIGH : LOW);
    }
  } else {
    // If we can't reach the AC control node (offline), turn off the bulb
    digitalWrite(acIndicatorPin, LOW);
  }
  http.end();
}

/* ═════════ SETUP ═════════ */
void setup() {
  Serial.begin(115200);
  pinMode(floatSwitchPin, INPUT); // External 1K pull-up
  pinMode(acIndicatorPin, OUTPUT);
  digitalWrite(acIndicatorPin, LOW);

  connectWiFi();
  Serial.println("[Tank] Ready | AC Feedback Active on D5");
}

/* ═════════ LOOP ═════════ */
void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    static unsigned long lastRetry = 0;
    if (millis() - lastRetry > RETRY_INTERVAL) {
      connectWiFi();
      lastRetry = millis();
    }
  }

  unsigned long now = millis();

  // Read sensor every 200ms
  static unsigned long lastRead = 0;
  if (now - lastRead > 200) {
    readSensor();
    lastRead = now;
  }

  // Update Tank Status
  bool levelChanged = (waterLevel != lastSentLevel);
  if (levelChanged || (now - lastSendTime > SEND_INTERVAL)) {
    updateSupabase();
    lastSendTime = now;
  }

  // Poll AC Status every 5s for feedback LED
  if (now - lastACPoll > AC_POLL_INTERVAL) {
    checkACStatus();
    lastACPoll = now;
  }
}