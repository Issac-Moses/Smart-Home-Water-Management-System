<div align="center">

# Hydra-Flow 🌊
### Smart Home Water, Motor & Climate Management

[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](https://opensource.org/licenses/ISC)
[![Framework: Capacitor](https://img.shields.io/badge/Framework-Capacitor-brightgreen.svg)](https://capacitorjs.com/)
[![Platform: ESP8266](https://img.shields.io/badge/Platform-ESP8266-orange.svg)](https://www.espressif.com/en/products/socs/esp8266)
[![Database: Supabase](https://img.shields.io/badge/Database-Supabase-blueviolet.svg)](https://supabase.com/)

**An IoT console that watches your overhead tank, runs the motor, and schedules the AC — from one real-time dashboard.**

</div>

---

## Screenshot

![HydraFlow live dashboard](docs/screenshot.png)

> The console above is the real thing, reading live rows from Supabase — tank level,
> motor state, both AC units, and local weather.

---

## What it does

Hydra-Flow is a distributed home-automation system. Small **ESP8266 nodes** sit next
to the hardware and push to a **Supabase** backend; a static **web dashboard**
(shipped to Android through Capacitor) reads that backend and issues commands back.

It is built to survive a flaky connection: each node keeps the last known state
locally and re-syncs when the network returns, so the motor does not get stranded
half-open because the WiFi dropped.

### Feature set

| Area | Capability |
| --- | --- |
| **Water level** | Live tank percentage with offline detection and last-sync timestamp |
| **Motor control** | Activate / stop from the dashboard, with uptime and control mode |
| **AC automation** | Two independent units, power on/off, scheduled run windows |
| **Climate** | Local temperature, humidity and rainfall read into the console |
| **Offline mode** | Node keeps state locally and reconciles on reconnect |
| **Interlock** | Motor is blocked when the tank is already full or the sensor is offline |
| **Logs & stats** | Historical activity view per device |
| **Bilingual UI** | English and Tamil labels (`update_lang.py` regenerates them) |

---

## Architecture

```
  ┌──────────────┐        ┌──────────────┐        ┌──────────────┐
  │ Tank sensor  │        │ Motor relay  │        │ AC control   │
  │ (ESP8266)    │        │ (ESP8266)    │        │ (ESP8266)    │
  └──────┬───────┘        └──────┬───────┘        └──────┬───────┘
         │  HTTPS                 │  HTTPS                │  HTTPS
         └────────────┬───────────┴───────────┬───────────┘
                      ▼                       ▼
              ┌─────────────────────────────────────┐
              │   Supabase (Postgres + REST + RLS)  │
              └──────────────────┬──────────────────┘
                                 │  realtime / REST
                                 ▼
              ┌─────────────────────────────────────┐
              │  www/ dashboard  →  Capacitor → APK │
              └─────────────────────────────────────┘
```

---

## Repository layout

```
Smart-Home-Water-Management-System/
├── www/                    # The dashboard — index.html, script.js, style.css
├── tank_sensor.ino         # ESP8266 water-level node
├── motor_control.ino       # ESP8266 motor relay, Supabase-driven
├── motor_control_static.ino# Relay node without cloud dependency
├── ac_control/             # ESP8266 AC node (IR control)
├── database.sql            # Base schema
├── master_setup.sql        # Full one-shot setup
├── *.sql                   # Incremental migrations
├── docs/screenshot.png     # Screenshot used above
└── capacitor.config.json   # Android packaging
```

---

## Running the dashboard locally

The dashboard is a static site — no build step.

```bash
git clone https://github.com/Issac-Moses/Smart-Home-Water-Management-System.git
cd Smart-Home-Water-Management-System
python -m http.server 8126 --directory www
```

Then open <http://127.0.0.1:8126>.

### Backend configuration

`www/script.js` holds the Supabase project URL and the **anon** key:

```js
const SUPABASE_URL = 'https://<project>.supabase.co';
const SUPABASE_KEY = '<anon-key>';
```

The anon key is safe to ship in a browser — every table is protected by Row Level
Security. Never put the **service_role** key here.

Create the schema by running `master_setup.sql` in the Supabase SQL editor.

---

## Flashing the firmware

1. Install the Arduino IDE with the **ESP8266** board package.
2. Install libraries: `ESP8266WiFi`, `ESP8266HTTPClient`, `ArduinoJson`.
3. Open the `.ino` for the node you are building and fill in:
   - WiFi SSID and password
   - Supabase project URL and anon key
   - The device row ID for that node
4. Select **NodeMCU 1.0 (ESP-12E)** and flash.

`ac_connection_guide.md` documents the IR wiring for the AC node.

---

## Building the Android app

```bash
npm install
npx cap add android
npx cap sync
npx cap open android
```

---

## Documentation

- [`CHANGELOG.md`](CHANGELOG.md) — release history
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — contribution guide
- [`SECURITY.md`](SECURITY.md) — reporting vulnerabilities
- [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
- [`ac_connection_guide.md`](ac_connection_guide.md) — AC hardware wiring

---

## License

ISC — see [LICENSE](LICENSE).
