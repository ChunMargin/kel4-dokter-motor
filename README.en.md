# IIoT Machine Health Monitoring — Motor Doctor

**Documentation:** [Bahasa Indonesia](README.md) | English

**Project type:** Electric motor condition-monitoring and prescriptive-maintenance prototype

**Main devices:** ESP32-S3, piezoelectric sensors, DS18B20, Firebase Firestore, React, and Vite

Motor Doctor collects or simulates motor temperature and vibration data, aggregates daily readings in Firestore, and displays them in a dashboard. Operators can request an analysis of the latest seven days from a local OpenAI-compatible LLM server or use the offline rule-based analysis.

> **Prototype status:** The real-sensor firmware currently reads two piezo sensors and two DS18B20 sensors, reports readings to the serial console, and attempts to sync daily summaries to Firestore. Current sensing, fan control, and relay control are not implemented; current/PWM values sent by the real-sensor firmware remain at their default zero values, and no emergency trip is measured. Use the simulation firmware to try dashboard scenarios. AI diagnoses are decision-support only, not a substitute for technician inspection or safety protection equipment.

## Contents

- [System flow](#system-flow)
- [Features](#features)
- [Components and documentation](#components-and-documentation)
- [Quick start: dashboard](#quick-start-dashboard)
- [Connect Firebase](#connect-firebase)
- [Run the firmware](#run-the-firmware)
- [Use the dashboard](#use-the-dashboard)
- [Set up a local LLM server](#set-up-a-local-llm-server)
- [Firestore schema](#firestore-schema)
- [Build and deploy](#build-and-deploy)
- [Security and limitations](#security-and-limitations)
- [Repository structure](#repository-structure)
- [Troubleshooting](#troubleshooting)

## System flow

<p align="center">
  <img src="docs/diagrams/system-flow.svg" alt="Motor Doctor flowchart: real sensors or an ESP32-S3 simulator write to Firestore, which feeds the dashboard and local LLM or offline diagnosis." width="100%">
</p>

The diagram source is [`docs/diagrams/system-flow.svg`](docs/diagrams/system-flow.svg).

1. **Telemetry source:** real firmware reads temperature and vibration sensors; simulation firmware generates four test scenarios.
2. **Storage:** simulation firmware and real-sensor firmware (when Wi-Fi, NTP, and Firebase are configured) write daily aggregates to `daily_summary`.
3. **Visualization:** the dashboard receives Firestore data in real time, or uses its local demo dataset when Firebase is not enabled or has no data.
4. **Diagnosis:** the diagnosis button sends up to seven daily rows to a local LLM server. **Offline Simulation** runs local rules without an LLM server.
5. **Diagnosis history:** when Firebase is configured, the app also attempts to save diagnoses to `ai_diagnoses`.

## Features

- Dashboard for temperature, RMS vibration, current, fan PWM, and trip status.
- Seven-day trend charts and daily summary table.
- Four demo scenarios: normal, unbalance, bearing, and overload.
- Real-time Firestore listener for `daily_summary`.
- Prescriptive analysis through a local OpenAI-compatible chat-completions server.
- Offline, rule-based diagnosis fallback.
- Two ESP32-S3 firmware projects: real sensor acquisition and a sensor-free data generator.

## Components and documentation

| Component | Purpose | Guide |
|---|---|---|
| Web dashboard | React + Vite UI, trend charts, and LLM settings | This guide |
| Real-data firmware | 2× piezo + 2× DS18B20; serial output and Firestore daily-summary sync | [Firmware guide](firmware%20esp32-s3/Data%20Real-with%20sensor/README.en.md) |
| Simulation firmware | Four scenarios, aggregation, and Firestore upload | [Simulation firmware guide](firmware%20esp32-s3/Simulate-tanpa%20sensor/README.en.md) |
| Firmware directory | Firmware selection and PlatformIO workflow | [firmware esp32-s3/](firmware%20esp32-s3/README.en.md) |
| Local LLM server | `llama.cpp`, Ollama, LM Studio setup, verification, and troubleshooting | [LLM server guide](docs/LLAMA_SERVER_SETUP.en.md) |
| Documentation hub | Guide and diagram index | [docs/](docs/README.en.md) |

Language versions:

- [README Bahasa Indonesia](README.md)
- [Real-sensor firmware — Bahasa Indonesia](firmware%20esp32-s3/Data%20Real-with%20sensor/README.md)
- [Simulation firmware — Bahasa Indonesia](firmware%20esp32-s3/Simulate-tanpa%20sensor/README.md)
- [Firmware index — Bahasa Indonesia](firmware%20esp32-s3/README.md)
- [Local LLM server — Bahasa Indonesia](docs/LLAMA_SERVER_SETUP.md)

## Quick start: dashboard

### Prerequisites

- Node.js 18 or later and npm.
- A modern browser.
- Firebase and/or an LLM server are only needed for their respective cloud features; the dashboard runs in demo mode without either.

### Install and run

```bash
npm install
npm run dev
```

Open the URL printed by Vite, usually <http://localhost:5173>. Create `.env.local` from `.env.example` to configure Firebase or the LLM server. Vite reads environment variables at startup, so restart `npm run dev` after editing this file.

### Local production build

```bash
npm run build
npm run preview
```

The build output is placed in `dist/`.

## Connect Firebase

1. Create a Firebase project and enable Cloud Firestore.
2. Copy `.env.example` to `.env.local`.
3. Set `VITE_FIREBASE_*` values from Firebase Console → **Project settings** → **General** → your web app.
4. Apply rules appropriate for your use case. The repository's example rules allow public reads and unauthenticated `daily_summary` writes when the basic schema is valid; these rules are **for prototyping only**.
5. Restart Vite. The dashboard automatically selects **Firestore Live** when Firebase is configured. Select **Mode Demo (7 Hari)** to return to local data.

The variables required to enable the connection are:

```dotenv
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_PROJECT_ID=
```

Fill in the other fields (`AUTH_DOMAIN`, `STORAGE_BUCKET`, `MESSAGING_SENDER_ID`, `APP_ID`) from the Firebase web-app configuration. `VITE_*` values are included in the browser bundle and must not contain private credentials.

If `daily_summary` is empty, the dashboard displays the selected demo scenario until Firestore has documents. To populate test data from the UI, open **Pengaturan Server → Seed Demo 7 Hari ke Firestore**. This overwrites documents for the dates in the selected demo dataset.

### Firmware-to-Firestore connection

Each firmware project has its own `include/` directory:

1. Copy `include/secrets.example.h` to `include/secrets.h`.
2. Set the Wi-Fi SSID/password, Firebase Project ID, and Firebase Web API Key.
3. Never commit `secrets.h`; the repository-root `.gitignore` excludes both firmware files.
4. The ESP32 needs Wi-Fi access to Firestore and a synchronized NTP clock.

The firmware calls the Firestore REST API directly. The prototype uses `setInsecure()` for TLS, and the Firebase API key is not an authorization mechanism for writes. Add authentication, server-side validation, access controls, and certificate verification before production use.

## Run the firmware

Install PlatformIO Core (`pio`) or the PlatformIO IDE extension for VS Code. Both projects target **ESP32-S3-DevKitC-1** with the Arduino framework. Open the selected firmware folder as a PlatformIO project or run these commands from the repository root:

```powershell
pio run -d "firmware esp32-s3\Data Real-with sensor"
pio run -d "firmware esp32-s3\Simulate-tanpa sensor"
```

Upload to the board and open the Serial Monitor at `115200` baud:

```powershell
pio run -d "firmware esp32-s3\Data Real-with sensor" -t upload
pio device monitor -d "firmware esp32-s3\Data Real-with sensor" -b 115200
```

Replace the folder with `firmware esp32-s3\Simulate-tanpa sensor` for the simulation project. Set the upload port in PlatformIO if automatic board detection fails. See each firmware README for commands, pins, wiring, and serial controls.

## Use the dashboard

1. Start the dashboard with `npm run dev`.
2. Select **Mode Demo (7 Hari)** for the local dataset. Choose **Normal**, **Skenario A (Unbalance)**, **Skenario B (Bearing)**, or **Skenario C (Overload)**.
3. If Firebase is enabled, select **Firestore Live** to monitor the seven most recent dated documents. The dashboard falls back to demo data when the collection is empty.
4. Review the KPI cards, temperature/vibration/current charts, and daily table.
5. Click **Diagnosa Kondisi Motor (AI)** to request a diagnosis from the LLM server; configure the endpoint and model under **Pengaturan Server**.
6. Click **Simulasi Offline** to see a local diagnosis without an LLM server.
7. If Firebase is enabled, populate test records via **Pengaturan Server → Seed Demo 7 Hari ke Firestore**. AI diagnoses are also attempted in the `ai_diagnoses` collection.

**Offline Simulation is not model inference:** it uses rules built into the app. AI diagnosis requires a running model endpoint and a JSON response that the app can parse.

## Set up a local LLM server

The dashboard supports OpenAI-compatible chat-completions servers such as `llama.cpp`, Ollama, and LM Studio. During local development, the default `/api/llm/v1/chat/completions` endpoint is forwarded by Vite to `VITE_LLAMA_PROXY_TARGET`.

Example `.env.local` for `llama-server`:

```dotenv
VITE_LLAMA_PROXY_TARGET=http://127.0.0.1:8080
VITE_LLAMA_ENDPOINT=/api/llm/v1/chat/completions
VITE_LLAMA_MODEL=loaded-model-name
VITE_LLAMA_API_KEY=
VITE_LLAMA_TEMPERATURE=0.15
VITE_LLAMA_MAX_TOKENS=8192
VITE_LLAMA_ENABLE_THINKING=false
```

The server must have a model loaded and sufficient context for both prompt and output. Endpoint, model, temperature, maximum tokens, thinking mode, and API key can also be changed in **Pengaturan Server**; UI settings are stored in the browser's `localStorage`.

> The Vite proxy is only available in the development server. A hosted static build needs an LLM endpoint reachable by the browser, suitable CORS configuration, and endpoint protection. Never put private API keys in `VITE_*` variables in a public application.

See the [LLM server guide](docs/LLAMA_SERVER_SETUP.en.md) for setup, connection checks, and troubleshooting. On Linux/macOS, the repository includes `./scripts/check-llama.sh`.

## Firestore schema

Telemetry collection: `daily_summary`. Document IDs used by the firmware and UI seeding are `YYYY-MM-DD` dates. Example:

```json
{
  "date": "2026-12-15",
  "timestamp": "2026-12-15T23:59:00+07:00",
  "t_avg": 42.3,
  "t_max": 45.1,
  "t1_avg": 43.0,
  "t2_avg": 41.6,
  "v_rms": 148.5,
  "v1_rms": 162.0,
  "v2_rms": 135.0,
  "i_avg": 1.85,
  "i_max": 2.15,
  "fan_pwm_avg": 55,
  "emergency_trip": false,
  "sample_count": 120
}
```

| Field | Description | Unit / type |
|---|---|---|
| `date` | Aggregate date, usually also the document ID | `YYYY-MM-DD` string |
| `timestamp` | Document update time | Date/time string |
| `t_avg`, `t_max` | Average and maximum valid temperature | °C |
| `t1_avg`, `t2_avg` | Average temperature from sensor 1 and 2 | °C |
| `v_rms`, `v1_rms`, `v2_rms` | Aggregate and per-sensor piezo RMS vibration | mVrms |
| `i_avg`, `i_max` | Average and maximum current | A |
| `fan_pwm_avg` | Average fan PWM | Percent (0–100) |
| `emergency_trip` | Trip indicator during the aggregate period | Boolean |
| `sample_count` | Number of accumulated samples (firmware) | Integer |

`sample_count` may be absent from dashboard-seeded demo records. Current, fan, and trip values in real-sensor firmware are not yet sourced from connected sensors/actuators.

Optional collection `ai_diagnoses` stores `health_index`, `status`, `root_cause`, `action_items`, `model`, and `created_at`.

## Build and deploy

Build the application:

```bash
npm run build
```

Deploy Hosting and Firestore rules/indexes with the Firebase CLI:

```bash
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only hosting,firestore
```

Verify the selected Firebase project before deployment; `.firebaserc` may contain a placeholder. Firebase Hosting serves `dist/`. `firebase deploy --only firestore` applies rules and indexes—tighten the example rules before deploying a public production app.

## Security and limitations

- Never commit `.env.local`, `include/secrets.h`, service-account keys, or other credentials. If credentials enter a commit or log, treat them as exposed and rotate them.
- `.env.example` is a template; all `VITE_*` variables are exposed to the browser.
- Example Firestore rules allow unauthenticated reads and accept daily writes that pass basic validation. Do not rely on these rules as production access control.
- Firmware disables TLS certificate verification (`setInsecure()`); network traffic may be vulnerable to interception.
- Real-sensor firmware does not yet measure current, control a fan/relay, or generate trips; these values are not hardware measurements.
- Piezo output is prototype mVrms magnitude. Do not treat it as directly equivalent to industrial vibration standards without suitable calibration and instrumentation.
- Model diagnoses and prototype thresholds are indicative. Have qualified technicians validate machine condition and safety procedures.

## Repository structure

```text
.
├── docs/
│   ├── diagrams/system-flow.svg
│   ├── LLAMA_SERVER_SETUP.md
│   └── LLAMA_SERVER_SETUP.en.md
├── firmware esp32-s3/
│   ├── Data Real-with sensor/
│   └── Simulate-tanpa sensor/
├── scripts/                    # LLM server check / helper scripts
├── src/
│   ├── components/             # Dashboard, charts, and settings modal
│   ├── config/                 # Firebase integration
│   ├── data/                   # Seven-day demo dataset
│   └── services/               # Firestore and LLM adapters
├── firebase.json
├── firestore.rules
├── index.html
├── package.json
├── vite.config.js
├── README.md
└── README.en.md
```

## Troubleshooting

| Symptom | What to check |
|---|---|
| `npm run dev` fails | Node.js/npm versions and whether `npm install` completed successfully. |
| Firestore Live is unavailable | Set `VITE_FIREBASE_API_KEY` and `VITE_FIREBASE_PROJECT_ID`, then restart Vite. |
| Firestore read/write fails | Check the selected project, Firestore status, rules, and the dashboard/serial error message. |
| Dashboard still shows demo data | Firebase is not configured, the collection is empty, or the listener has not received updates. |
| LLM does not respond | Check server health, loaded model, endpoint, context/token limits, and CORS. Use `/api/llm/...` through the local proxy during development. |
| Piezo readings are noisy or saturated | Check the circuit, ground, resistor, and noise floor; recalibrate while the sensors are still. |
| DS18B20 is not detected | Check GPIO, 1-Wire wiring, 4.7 kΩ pull-up resistor, and Serial Monitor output. |

