---
description: water motor automation setup workflow
---

### Step 1: Initialize Database
1. Copy the SQL from [schema.sql](file:///C:/Users/ISSAC%20MOSES%20D/.gemini/antigravity/brain/121cfb65-eb9e-46ca-b851-8cee5aa7ac64/schema.sql).
2. Run it in the Supabase SQL Editor.

### Step 2: Hardware Setup
1. Build the circuit: ESP8266 connected to a 5V Relay on Pin D1.
2. Power the relay separately if needed.

### Step 3: Firmware Upload
1. Open [motor_automation.ino](file:///C:/Users/ISSAC%20MOSES%20D/.gemini/antigravity/brain/121cfb65-eb9e-46ca-b851-8cee5aa7ac64/motor_automation.ino) in Arduino IDE.
2. Update WiFi credentials.
3. Upload to board.

### Step 4: UI Access
1. Launch [index.html](file:///C:/Users/ISSAC%20MOSES%20D/.gemini/antigravity/brain/121cfb65-eb9e-46ca-b851-8cee5aa7ac64/index.html) to monitor and control.
