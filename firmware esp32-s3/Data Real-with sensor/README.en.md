# ESP32-S3 Firmware — Real Sensor Data

[Bahasa Indonesia](README.md) | English

This PlatformIO firmware reads **two piezoelectric sensors** for vibration and **two DS18B20 sensors** for temperature. Readings are printed to the Serial Monitor and accumulated into a daily summary. When Wi-Fi, NTP, and Firebase are configured, the summary is sent to the Firestore `daily_summary` collection.

> **Implementation limits:** current sensing, fan, cutoff relay, and buzzer are not enabled. Recorded current/PWM parameters use their default value `0`; `emergency_trip` remains `false`. This firmware is not a motor protection system.

## Requirements

- ESP32-S3-DevKitC-1.
- 2× piezoelectric elements with an analog conditioning/bias circuit safe for a 3.3 V ADC.
- 2× DS18B20 sensors and a 4.7 kΩ pull-up resistor for each 1-Wire data line.
- PlatformIO Core or PlatformIO IDE.
- Wi-Fi, a Firebase project/Firestore, and Firebase credentials only if cloud upload is required.

## Pin map and wiring

| Signal | ESP32-S3 GPIO | Description |
|---|---:|---|
| Piezo 1 | GPIO 2 (ADC1) | First vibration channel |
| Piezo 2 | GPIO 4 (ADC1) | Second vibration channel |
| DS18B20 1 | GPIO 6 | Dedicated 1-Wire bus for sensor 1 |
| DS18B20 2 | GPIO 7 | Dedicated 1-Wire bus for sensor 2 |

For each DS18B20, connect its data line to the assigned GPIO and add a 4.7 kΩ pull-up from data to 3.3 V. Connect sensor ground to ESP32 ground.

Piezo elements are analog devices: use suitable signal conditioning, limit the ADC pin voltage to the board's safe 3.3 V range, and follow the team's circuit design. The source configuration assumes a 10 kΩ resistor in parallel with the piezo and a 1 kΩ resistor in series to the GPIO. Do not connect a bare piezo to a GPIO without verifying transient voltage safety.

## Build, upload, and Serial Monitor

Open this folder in PlatformIO IDE, select the `esp32-s3-devkitc-1` environment, then **Build**, **Upload**, and **Monitor** at `115200` baud. Or run from the repository root:

```powershell
pio run -d "firmware esp32-s3\Data Real-with sensor"
pio run -d "firmware esp32-s3\Data Real-with sensor" -t upload
pio device monitor -d "firmware esp32-s3\Data Real-with sensor" -b 115200
```

Set the serial port in PlatformIO if it is not detected automatically. The `ARDUINO_USB_MODE` and `ARDUINO_USB_CDC_ON_BOOT` options in `platformio.ini` should only be considered when using Native USB and the Serial Monitor is blank.

At startup, the firmware attempts Wi-Fi/NTP when secrets are configured, calibrates the piezo baseline for about 0.8 seconds, and checks the DS18B20 sensors. Keep the piezo sensors still during calibration.

## Serial commands

Send a character through the Serial Monitor; line endings are ignored.

| Command | Function |
|---|---|
| `h` | Print help and pin map |
| `c` | Recalibrate piezo baseline and noise floor; keep sensors still |
| `d` | Toggle ADC Min/Mean/Max and RMS diagnostics every ~300 ms |
| `p` | Toggle CSV output for Arduino Serial Plotter; samples print about every 30 ms |
| `u` | Force an upload of today's summary; requires Wi-Fi, NTP, and Firebase. If no temperature is valid, this test command may use the 0 °C fallback |
| `r` | Reset the session peak statistics shown in output |

Diagnostic (`d`) and plotter (`p`) modes disable one another. The default event-driven mode reports vibration/temperature changes and a five-second heartbeat.

## Data processing

- Piezo uses a 12-bit ADC and an approximately 30 ms sampling window. RMS is calculated after subtracting the window's DC mean; the output unit is **prototype mVrms**.
- Piezo baseline/noise floor is calibrated at boot and can be recalibrated with `c`.
- DS18B20 uses 12-bit resolution and asynchronous conversion reads (~750 ms).
- Valid temperature samples and both piezo RMS values accumulate in RAM for the local WIB date.
- Firestore sync runs about every 60 seconds. A final daily summary is attempted when the firmware detects a date rollover. Aggregates are held in RAM; a reboot loses samples not yet synced.
- Periodic uploads skip summaries until a valid temperature reading exists. Manual `u` allows a `0 °C` fallback for connection testing.

## Configure Wi-Fi and Firestore

1. Copy `include/secrets.example.h` to `include/secrets.h`.
2. Set `SECRET_WIFI_SSID`, `SECRET_WIFI_PASSWORD`, `SECRET_FIREBASE_PROJECT_ID`, and `SECRET_FIREBASE_API_KEY`.
3. Ensure Firestore is enabled and its rules allow `daily_summary` documents matching the schema.
4. Rebuild and upload after changing credentials.

Without Wi-Fi configuration, sensor readings still appear in Serial but are not sent to the cloud. NTP is required to form the `YYYY-MM-DD` document date and WIB timestamp. Use `u` to test an upload once the clock and connection are ready.

Example document fields:

`date`, `timestamp`, `t_avg`, `t_max`, `t1_avg`, `t2_avg`, `v_rms`, `v1_rms`, `v2_rms`, `i_avg`, `i_max`, `fan_pwm_avg`, `emergency_trip`, `sample_count`.

See the [main README](../../README.en.md#firestore-schema) for field descriptions. The implementation uses Firestore REST API with `WiFiClientSecure::setInsecure()`; do not use this as a production connection without proper authentication and TLS certificate verification.

## Sensor diagnostics

- **DS18B20 `ERR`:** check GPIO 6/7, supply, ground, data wiring, and 4.7 kΩ pull-up.
- **High piezo noise while still:** check ground, floating wires, interference, and signal conditioning. Run `c` when readings are stable.
- **ADC near rail / clipping:** reduce gain and ensure the input always stays within the ESP32-S3 ADC range.
- **Blank Serial output:** verify `115200` baud, the selected port, and USB type; see the Native USB note in `platformio.ini`.
- **Firestore upload fails:** check Wi-Fi, NTP time, project ID/API key, internet access, and Firestore rules.

## Project layout

```text
Data Real-with sensor/
├── include/       # configuration, local credentials, sensor/cloud interfaces
├── src/           # main.cpp, sensor readers, and Firestore sync
├── platformio.ini
└── README.en.md
```

