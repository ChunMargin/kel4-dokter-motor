# ESP32-S3 Firmware

[Bahasa Indonesia](README.md) | English

This folder contains two PlatformIO projects for the **ESP32-S3-DevKitC-1** board:

| Project | Use it for | Documentation |
|---|---|---|
| `Data Real-with sensor/` | Acquiring data from two piezo sensors and two DS18B20 temperature sensors. Reads and aggregates data, prints events to Serial, and attempts Firestore sync when credentials are configured. | [Real-sensor firmware README](Data%20Real-with%20sensor/README.en.md) |
| `Simulate-tanpa sensor/` | Sensor-free end-to-end testing: generates motor scenarios and writes summaries to `daily_summary`. | [Simulation firmware README](Simulate-tanpa%20sensor/README.en.md) |

## General setup

- Install PlatformIO Core (`pio`) or the PlatformIO IDE extension for VS Code.
- Each firmware subfolder is a separate project; open the selected subfolder rather than treating `firmware esp32-s3/` as one project.
- Create `include/secrets.h` from `include/secrets.example.h` only for projects that need Wi-Fi/Firestore. Each project has its own secrets file.
- Never commit `secrets.h`; use the supplied template and review `git status` before committing.
- Both projects use a `115200` baud Serial Monitor. Select the correct upload port if PlatformIO cannot detect it automatically.

Build from the repository root:

```powershell
pio run -d "firmware esp32-s3\Data Real-with sensor"
pio run -d "firmware esp32-s3\Simulate-tanpa sensor"
```

Read the selected project's guide before wiring, uploading, or using serial commands. The real-sensor firmware does not yet read current or control a fan or relay.

