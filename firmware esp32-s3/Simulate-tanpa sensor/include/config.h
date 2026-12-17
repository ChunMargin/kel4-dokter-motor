#pragma once

#include <Arduino.h>

#if __has_include("secrets.h")
  #include "secrets.h"
#endif

#ifndef SECRET_WIFI_SSID
  #define SECRET_WIFI_SSID ""
#endif
#ifndef SECRET_WIFI_PASSWORD
  #define SECRET_WIFI_PASSWORD ""
#endif
#ifndef SECRET_FIREBASE_PROJECT_ID
  #define SECRET_FIREBASE_PROJECT_ID ""
#endif
#ifndef SECRET_FIREBASE_API_KEY
  #define SECRET_FIREBASE_API_KEY ""
#endif

namespace SimConfig {
constexpr uint32_t SERIAL_BAUD = 115200;
constexpr uint32_t SAMPLE_INTERVAL_MS = 5000;
constexpr uint32_t FIRESTORE_SYNC_INTERVAL_MS = 60000;
constexpr uint32_t WIFI_RECONNECT_INTERVAL_MS = 15000;
constexpr uint32_t WIFI_CONNECT_TIMEOUT_MS = 8000;
constexpr uint32_t SCENARIO_STEP_MS = 30000;
constexpr long NTP_GMT_OFFSET_SEC = 7L * 3600L;
constexpr int NTP_DAYLIGHT_OFFSET_SEC = 0;
constexpr char FIRESTORE_COLLECTION[] = "daily_summary";
} // namespace SimConfig
