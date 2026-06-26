<div align="center">

# Hydra-Flow 🌊 | Smart Home Water Management System

![Hydra-Flow Banner](docs/images/banner.png)

[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](https://opensource.org/licenses/ISC)
[![Framework: Capacitor](https://img.shields.io/badge/Framework-Capacitor-brightgreen.svg)](https://capacitorjs.com/)
[![Platform: ESP8266](https://img.shields.io/badge/Platform-ESP8266-orange.svg)](https://www.espressif.com/en/products/socs/esp8266)
[![Database: Supabase](https://img.shields.io/badge/Database-Supabase-blueviolet.svg)](https://supabase.com/)

**A premium, cross-platform IoT ecosystem for smart water, motor, and climate automation, powered by ESP8266, Supabase, and Capacitor.**

</div>

---

## Project Description

**Hydra-Flow** is an advanced, robust IoT ecosystem designed to bring sophisticated home automation to water management and climate control (AC). It intelligently manages water levels, motor operations, and AC units through a unified, real-time dashboard. Built with a distributed architecture using **ESP8266** nodes and a centralized **Supabase** backend, Hydra-Flow ensures your home stays efficient, safe, and seamlessly connected, prioritizing offline reliability alongside cloud integration.

---

## Screenshots

<div align="center">
  <img src="docs/images/screenshot_dashboard.png" alt="Dashboard Mockup" width="800"/>
</div>

---

## Demo GIF

<div align="center">
  <img src="docs/images/demo.gif" alt="App Demo" width="800"/>
</div>
*(Note: Placeholder for actual application demo GIF)*

---

## Features

- **Real-Time Sync**: Instant, bidirectional updates on tank levels and device states via Supabase Realtime.
- **Smart Scheduling**: Set up to 10 automated cron-like tasks for any connected node.
- **Visual Feedback**: Hardware LEDs physically sync with software dashboard states.
- **Safety Interlocks**: Automatic motor cutoff with a 30-minute hardcoded safety timer to prevent dry running or overflow.
- **Offline Reliability**: Built-in HTTP web servers on nodes allow for local emergency control even if the internet goes down.
- **Cross-Platform Access**: Modern, glassmorphism-inspired UI accessible on Web, Android, and iOS.

---

## Architecture

![Architecture Diagram](docs/images/architecture.png)

Hydra-Flow utilizes a decentralized edge-node architecture communicating via a central cloud hub:
1. **Motor Control Node**: Handles high-current water pump relays and safety timers.
2. **Tank Sensor Node**: Measures liquid levels via a magnetic float switch and provides localized LED feedback.
3. **AC Control Node**: Intelligent climate control employing MOSFET-driven relays for stability and rapid switching.
4. **Cloud Backend (Supabase)**: Maintains state, handles client-device routing, and runs database-level automation triggers.
5. **Client App**: A unified Capacitor-built frontend interfacing with the Supabase API.

---

## Folder Structure

![Folder Structure Diagram](docs/images/folder_structure.png)

```text
├── android/                # Native Android wrapper and configuration
├── assets/                 # High-quality circuit & architectural diagrams
├── docs/images/            # Generated documentation assets and visual diagrams
├── www/                    # Dashboard frontend (HTML/CSS/JS)
├── ac_control/             # Climate control ESP8266 firmware directory
├── capacitor.config.json   # Capacitor mobile app configuration
├── database.sql            # Main database schema definitions
├── master_setup.sql        # Database initialization & trigger script
├── motor_control.ino       # Pump control primary firmware
├── tank_sensor.ino         # Level sensing & indicator firmware
└── ...                     # Additional configuration and SQL files
```

---

## Tech Stack

- **Frontend**: HTML5, CSS3, Vanilla JavaScript
- **Mobile Wrapper**: Capacitor
- **Hardware Platform**: ESP8266 (NodeMCU)
- **Firmware Language**: C++ (Arduino Framework)
- **Backend / Database**: Supabase (PostgreSQL), Realtime API
- **Protocols**: HTTP/REST, WebSockets (via Supabase)

---

## Installation

### Prerequisites
- Node.js (v16+)
- Arduino IDE (v2+) with ESP8266 Core installed
- Supabase Account

### Setup
1. Clone the repository:
   ```bash
   git clone https://github.com/Issac-Moses/Smart-Home-Water-Management-System.git
   cd Smart-Home-Water-Management-System
   ```
2. Install frontend dependencies:
   ```bash
   npm install
   ```

---

## Configuration

1. **Hardware Configuration**: Update the `ssid`, `password`, and `supabase_url`/`supabase_key` within each `.ino` file (`motor_control.ino`, `tank_sensor.ino`, `ac_control.ino`).
2. **Frontend Configuration**: Update the API keys in your `www/script.js` to point to your Supabase instance.

---

## Environment Variables

For the frontend or automated builds, you may export the following (or use a `.env` file if migrating to a bundler):
- `VITE_SUPABASE_URL`: Your Supabase Project URL
- `VITE_SUPABASE_ANON_KEY`: Your Supabase Anonymous Public Key

*(Currently, keys are directly configured in `.ino` and `www/script.js`. Ensure you do not commit live keys to a public repository.)*

---

## Build Instructions

### Hardware Firmware
1. Open the respective `.ino` file in Arduino IDE.
2. Select your specific ESP8266 board (e.g., NodeMCU 1.0).
3. Compile and upload via USB.

### Frontend
To build the Capacitor Android wrapper:
```bash
npx cap sync android
npx cap build android
```

---

## Running Locally

To run the web dashboard locally on your machine for testing:
```bash
npx serve www
```
Access the application typically at `http://localhost:3000`.

---

## Production Deployment

- **Web**: The `www` folder can be hosted on any static hosting provider (Vercel, Netlify, GitHub Pages).
- **Mobile**: Build the APK using Android Studio via `npx cap open android` and publish to the Google Play Store.
- **Hardware**: Deploy the nodes in weather-proof enclosures near the respective appliances.

---

## API Documentation

Hydra-Flow utilizes Supabase's auto-generated REST API based on the `motor_system` table.
- **Endpoint**: `POST /rest/v1/motor_system`
- **Payload**: `{"motor_state": boolean, "tank_level": integer}`
- **Authentication**: Bearer Token (Anon Key)

For local node fallback API:
- `GET http://<node-ip>/on` - Turn device on.
- `GET http://<node-ip>/off` - Turn device off.

---

## Database Schema

Please refer to `database.sql` and `master_setup.sql`.

**Primary Table: `motor_system`**
| Column       | Type      | Description                         |
| ------------ | --------- | ----------------------------------- |
| `id`         | uuid      | Primary Key                         |
| `motor_state`| boolean   | Current state of the water pump     |
| `tank_level` | integer   | Water level percentage (0-100)      |
| `updated_at` | timestamp | Last time the record was modified   |

*(Additional tables handle scheduling and logging, see SQL files for full relations).*

---

## Usage Examples

1. **Manual Control**: Open the app and toggle the "Water Motor" switch. The Motor Control Node will instantly engage the relay.
2. **Automated Control**: Set a schedule in the app to turn the AC on at 10 PM and off at 6 AM. The Supabase triggers will automatically command the AC Control Node at the specified times.

---

## Security Notes

- **API Keys**: Ensure your Supabase RLS (Row Level Security) policies are properly configured. Never expose the Service Role Key.
- **Hardware**: The ESP8266 nodes currently communicate over standard HTTP internally. For high security, implement HTTPS/SSL on the ESP8266 clients using fingerprinting.
- **Physical**: High voltage relays must be properly isolated.

---

## Performance Notes

- The Supabase Realtime channel provides sub-500ms latency globally.
- The IRLZ44N MOSFET used in the AC node provides zero mechanical wear and instant switching compared to standard mechanical relays.

---

## Limitations

- ESP8266 handles a limited number of concurrent connections (usually < 5) on its local web server.
- The system currently relies on internet connectivity for the Supabase sync to work, though local fallback is available on the LAN.

---

## Troubleshooting

- **Nodes not connecting**: Check your Wi-Fi credentials in the `.ino` files. Ensure you are on a 2.4GHz network, as ESP8266 does not support 5GHz.
- **App not updating**: Verify the Supabase URL and Anon Key in `www/script.js`. Check the browser console for CORS or WebSocket errors.

---

## Future Improvements

- Migrate frontend to a framework like React or Vue for better state management.
- Add an OTA (Over-The-Air) update mechanism for the ESP8266 nodes.
- Implement predictive water usage analytics using Machine Learning.

---

## Contributing

Please read the [CONTRIBUTING.md](CONTRIBUTING.md) for details on our code of conduct, and the process for submitting pull requests to us.

---

## License

This project is licensed under the ISC License - see the [LICENSE](LICENSE) file for details.

---

## Credits

- Architecture and Hardware Design: Issac Moses
- Supabase for seamless backend integration.
- Capacitor JS for cross-platform wrapper capabilities.

---

## Author

**Issac Moses**
- GitHub: [@Issac-Moses](https://github.com/Issac-Moses)

---

## Contact Information

For inquiries or support, please open an issue in the GitHub repository or contact the author directly via GitHub.

---

## Version History

- **v1.0.0**: Initial Release (Current) - Full Motor, AC, and Tank integration.

---

## FAQ

**Q: Can I use an ESP32 instead of an ESP8266?**
A: Yes, but you will need to change the WiFi libraries in the `.ino` files from `ESP8266WiFi.h` to `WiFi.h`.

**Q: Is the mobile app available on iOS?**
A: Because it uses Capacitor, the codebase is fully compatible with iOS. You just need to run `npx cap add ios` and build it using Xcode on a Mac.
