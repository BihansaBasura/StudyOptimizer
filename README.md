# Smart Study Environment Optimizer (ESP32 + MQTT)

An IoT system that monitors and helps optimize a study environment using an ESP32 microcontroller, environmental sensors, and a real-time web dashboard. The ESP32 reads temperature, humidity, light level, and a comfort preference from physical sensors, publishes the data over MQTT, drives an LED and LCD locally, runs a built-in Pomodoro study timer, and fetches live outdoor weather data — all reflected in real time on a browser-based dashboard.

## How It Works

The project has two halves that communicate entirely through an MQTT broker (HiveMQ's public broker):

### 1. ESP32 Firmware (`ESP32_StudyOptimizer.ino`)

- Connects to WiFi and to the MQTT broker over the standard MQTT port, using the `PubSubClient` library.
- Reads sensors every 500ms:
  - **DHT11** — temperature and humidity
  - **LDR (photoresistor)** — ambient light level, mapped to a 0–100% scale
  - **Potentiometer** — a manual "comfort" preference dial, mapped to 0–100%
- Drives an **LED** whose brightness is automatically adjusted based on the comfort level read from the potentiometer.
- Drives a **16x2 LCD** that cycles every 3 seconds through four screens: temperature/humidity, light/LED, Pomodoro timer status, and overall comfort/optimal status.
- Runs a **Pomodoro timer** entirely on-device (study/break intervals), sounding a **buzzer** and publishing an MQTT event whenever it switches between study mode and break mode.
- Fetches **live weather data** for Colombo, LK from the OpenWeatherMap API every 30 seconds, and publishes a simple recommendation (e.g. whether it's a good day to study with windows open) based on outdoor temperature and conditions.
- Publishes a combined JSON status payload (all sensor values, optimal/non-optimal flags, Pomodoro state) as well as individual per-sensor topics, every 500ms.
- Subscribes to a control topic so the web dashboard can send commands back to the device — manually setting LED brightness, enabling/disabling the Pomodoro timer, or resetting it.

### 2. Web Dashboard (`index.html`, `style.css`, `script.js`)

- A single-page dashboard that connects directly to the same HiveMQ broker from the browser using MQTT over WebSockets (via the `mqtt.js` library).
- Subscribes to all the topics published by the ESP32 and updates the UI live as messages arrive — no backend server or polling involved.
- Displays:
  - Temperature, humidity, and light level, each with an "optimal / warning / danger" indicator based on defined optimal ranges.
  - An overall study-environment status card summarizing whether conditions are good for studying.
  - A live Pomodoro timer and session counter, mirroring the ESP32's internal timer.
  - The current comfort-dial reading.
  - Outdoor weather conditions and the device's study recommendation.
  - A running notification feed (e.g. Pomodoro transitions, LED changes).
- Lets the user publish control commands back to the device (LED brightness slider, Pomodoro reset/toggle) via the same MQTT control topic the firmware listens on.
- Includes keyboard shortcuts (`R` to reset the Pomodoro timer, `P` to toggle it) for convenience.

## MQTT Topics

| Topic                          | Direction        | Payload                                   |
|---------------------------------|------------------|--------------------------------------------|
| `study/optimizer/status`        | ESP32 → Dashboard | Combined JSON: all sensor + Pomodoro state |
| `study/optimizer/temperature`   | ESP32 → Dashboard | Plain float                                |
| `study/optimizer/humidity`      | ESP32 → Dashboard | Plain float                                |
| `study/optimizer/light`         | ESP32 → Dashboard | Plain int                                  |
| `study/optimizer/comfort`       | ESP32 → Dashboard | Plain int                                  |
| `study/optimizer/pomodoro`      | ESP32 → Dashboard | JSON event (`break_time` / `study_time`)   |
| `study/optimizer/weather`       | ESP32 → Dashboard | JSON: outdoor weather + recommendation     |
| `study/optimizer/control`       | Dashboard → ESP32 | JSON: `led`, `pomodoro`, `reset_pomodoro`  |

Both the firmware and the dashboard connect to the **same public broker** (`broker.hivemq.com`) — the ESP32 over standard MQTT (port 1883), and the browser over MQTT-over-WebSockets (port 8884), since browsers cannot open raw TCP sockets.

## Hardware Components

- ESP32 development board
- DHT11 temperature & humidity sensor
- LDR (photoresistor) for ambient light
- Potentiometer for manual comfort input
- LED (brightness-controlled via PWM)
- Buzzer
- 16x2 character LCD (parallel interface)

## Requirements

**Firmware:**
- Arduino IDE with ESP32 board support installed
- Libraries: `PubSubClient`, `DHT sensor library`, `LiquidCrystal`, `ArduinoJson`, `HTTPClient` (bundled with ESP32 core)
- A WiFi network and an [OpenWeatherMap](https://openweathermap.org/api) API key

**Dashboard:**
- Any modern web browser (no build step or backend server required)
- Internet access, to reach the HiveMQ broker over WebSockets and load `mqtt.js` / Chart.js / Font Awesome from their CDNs

## Cloning the Repository

```bash
git clone <YOUR_REPOSITORY_URL>
cd <REPOSITORY_NAME>
```

## Setup & Running

### 1. Flash the ESP32

1. Open `ESP32_StudyOptimizer.ino` in the Arduino IDE.
2. Install the required libraries listed above via the Library Manager.
3. Update the following with your own credentials before uploading:
   ```cpp
   const char* ssid = "YOUR_WIFI_SSID";
   const char* password = "YOUR_WIFI_PASSWORD";
   const char* weather_api_key = "YOUR_OPENWEATHERMAP_API_KEY";
   ```
4. Wire up the sensors/LED/buzzer/LCD to the pins defined at the top of the sketch.
5. Select the correct ESP32 board and port, then upload.
6. Open the Serial Monitor (115200 baud) to confirm WiFi and MQTT connect successfully.

### 2. Run the Dashboard

No build tools needed — just open it in a browser:

```bash
open index.html      # macOS
# or double-click index.html in your file explorer
```

Once open, it will automatically connect to the HiveMQ public broker over WebSockets and start receiving live data as soon as the ESP32 is publishing.

> **Note:** This project uses the free public HiveMQ broker for simplicity, so topics are not private — anyone who knows the topic names could technically read or publish to them. For anything beyond a demo/personal project, consider switching to a private broker with authentication.

## Repository Structure

```
StudyOptimizer/
├── ESP32_StudyOptimizer/      # ESP32 firmware
│   └── ESP32_StudyOptimizer.ino
└── web_dashboard/             # Dashboard
    ├── index.html
    ├── style.css
    └── script.js
```
