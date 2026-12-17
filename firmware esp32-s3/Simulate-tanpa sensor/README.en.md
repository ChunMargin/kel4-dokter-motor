# ESP32-S3 Firmware — Sensor-Free Simulation

[Bahasa Indonesia](README.md) | English

This PlatformIO project generates synthetic motor data without physical sensors. It prints samples to the Serial Monitor, calculates daily summaries, and uploads them to the Firestore `daily_summary` collection. Use it to test Firestore Live and the dashboard charts; generated values are **not measurements from a real motor**.

## Requirements

- ESP32-S3-DevKitC-1 and a USB cable.
- PlatformIO Core (`pio`) or the PlatformIO IDE extension for VS Code.
- Wi-Fi with internet access.
- A Firebase project with Cloud Firestore enabled for cloud uploads.

## Build, upload, and monitor

1. Copy `include/secrets.example.h` to `include/secrets.h`.
2. Set the Wi-Fi SSID/password, Firebase Project ID, and Firebase Web API Key.
3. Open this folder as a PlatformIO project, select `esp32-s3-devkitc-1`, then build and upload.
4. Open the Serial Monitor at `115200` baud.

Commands from the repository root:

```powershell
pio run -d "firmware esp32-s3\Simulate-tanpa sensor"
pio run -d "firmware esp32-s3\Simulate-tanpa sensor" -t upload
pio device monitor -d "firmware esp32-s3\Simulate-tanpa sensor" -b 115200
```

Select the serial port in PlatformIO if automatic detection fails. The firmware continues generating and printing data without Wi-Fi, but cannot upload to Firestore.

## Select a scenario

Send one of these characters through the Serial Monitor:

| Input | Scenario | Data pattern |
|---|---|---|
| `1` | Normal | Stable temperature, vibration, and current |
| `2` | Unbalance | Increasing vibration |
| `3` | Bearing | Increasing temperature and vibration |
| `4` | Overload | Increasing temperature and current; simulated trip activates at 3 A |
| `u` | Seed the latest seven dates in Firestore using the active scenario |
| `h` | Show help |

The firmware samples every five seconds. Each scenario interpolates across seven data points with ~30-second transitions (about three minutes to the final point), then holds the final condition. Selecting a different scenario restarts its progression.

The `u` command writes one synthetic sample for each date from six days ago through today, using the seven points in the selected scenario. Documents for those dates are overwritten for the fields sent. Use this command only with the intended test project/database.

## Firestore connection and aggregation

- Populate `include/secrets.h` from the template. Never commit this file.
- The firmware uses Wi-Fi, NTP time with a WIB (UTC+7) offset, and the Firebase Firestore REST API.
- The current-day summary is uploaded about every 60 seconds to `daily_summary`; its document ID is `YYYY-MM-DD`.
- If Wi-Fi disconnects, the firmware retries. Upload requires internet, valid NTP time, Firebase Project ID/API Key, and Firestore rules that accept the data.
- Samples are accumulated in RAM; rebooting loses the day's aggregate if it has not been uploaded successfully.

Document fields include `date`, `timestamp`, `t_avg`, `t_max`, `t1_avg`, `t2_avg`, `v_rms`, `v1_rms`, `v2_rms`, `i_avg`, `i_max`, `fan_pwm_avg`, `emergency_trip`, and `sample_count`. See the [schema in the main README](../../README.en.md#firestore-schema).

## Troubleshooting

- **Wi-Fi fails:** check the SSID/password in secrets and signal strength; local simulation still runs.
- **Firestore rejects upload:** check Project ID/API key, internet access, rules, and HTTP output in the Serial Monitor.
- **Date unavailable / `u` cancelled:** wait for NTP to synchronize after Wi-Fi connects.
- **Dashboard does not update:** select **Firestore Live**, check that web and firmware use the same project, verify `daily_summary` is populated, and inspect listener errors.

> Like the other prototype firmware, this project uses TLS without certificate validation, and the Firebase API key is not authentication. Restrict access and verify certificates before production use.

