#include <Arduino.h>
#include <ctype.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <math.h>
#include <string.h>
#include <time.h>

#include "config.h"

namespace {

enum class Scenario : uint8_t {
  Normal,
  Unbalance,
  Bearing,
  Overload
};

struct SimulatedReading {
  float t1;
  float t2;
  float v1;
  float v2;
  float current;
  uint8_t fanPwm;
};

struct DailySummary {
  char date[12] = "";
  double t1Sum = 0.0;
  double t2Sum = 0.0;
  double v1SquareSum = 0.0;
  double v2SquareSum = 0.0;
  double currentSum = 0.0;
  double fanPwmSum = 0.0;
  float tMax = -999.0f;
  float currentMax = 0.0f;
  uint32_t sampleCount = 0;
  bool emergencyTrip = false;
};

struct ScenarioPoint {
  float t1;
  float t2;
  float v1;
  float v2;
  float current;
  uint8_t fanPwm;
};

const ScenarioPoint kScenarioData[][7] = {
  {
    {36.8f, 36.0f, 36.5f, 31.9f, 1.42f, 25},
    {37.2f, 36.4f, 37.1f, 32.9f, 1.45f, 28},
    {37.5f, 36.7f, 38.0f, 34.2f, 1.48f, 30},
    {37.3f, 36.5f, 37.4f, 33.4f, 1.44f, 28},
    {37.8f, 36.8f, 38.9f, 34.7f, 1.47f, 32},
    {37.4f, 36.6f, 37.8f, 34.0f, 1.46f, 30},
    {37.6f, 36.8f, 38.2f, 34.4f, 1.45f, 30}
  },
  {
    {37.6f, 36.8f, 45.0f, 39.0f, 1.48f, 30},
    {37.9f, 37.1f, 64.2f, 52.6f, 1.49f, 32},
    {37.8f, 37.0f, 94.0f, 70.2f, 1.50f, 32},
    {38.2f, 37.4f, 129.0f, 96.0f, 1.52f, 35},
    {38.3f, 37.5f, 171.5f, 124.5f, 1.51f, 35},
    {38.5f, 37.7f, 218.0f, 160.8f, 1.53f, 36},
    {38.6f, 37.8f, 258.4f, 191.2f, 1.54f, 38}
  },
  {
    {38.9f, 37.1f, 48.0f, 41.0f, 1.52f, 35},
    {41.0f, 38.2f, 71.5f, 52.5f, 1.55f, 42},
    {43.2f, 39.6f, 102.0f, 70.8f, 1.56f, 52},
    {45.8f, 41.2f, 141.0f, 95.4f, 1.58f, 64},
    {48.5f, 43.3f, 184.0f, 121.2f, 1.60f, 74},
    {51.1f, 45.3f, 222.5f, 145.5f, 1.61f, 85},
    {53.8f, 47.4f, 261.0f, 169.6f, 1.63f, 95}
  },
  {
    {39.4f, 38.8f, 39.5f, 36.5f, 1.78f, 45},
    {41.9f, 41.1f, 40.8f, 37.6f, 2.04f, 58},
    {44.6f, 43.8f, 41.6f, 38.6f, 2.28f, 70},
    {47.4f, 46.6f, 43.0f, 39.8f, 2.52f, 82},
    {50.2f, 49.4f, 43.5f, 40.5f, 2.74f, 92},
    {52.8f, 52.0f, 44.6f, 41.6f, 2.91f, 100},
    {55.2f, 54.4f, 45.8f, 42.6f, 3.08f, 100}
  }
};

const char* scenarioName(Scenario scenario) {
  switch (scenario) {
    case Scenario::Unbalance: return "UNBALANCE";
    case Scenario::Bearing: return "BEARING";
    case Scenario::Overload: return "OVERLOAD";
    default: return "NORMAL";
  }
}

uint8_t scenarioIndex(Scenario scenario) {
  return static_cast<uint8_t>(scenario);
}

Scenario activeScenario = Scenario::Normal;
DailySummary daily;
uint32_t bootMs = 0;
uint32_t lastSampleMs = 0;
uint32_t lastSyncMs = 0;
uint32_t lastWifiAttemptMs = 0;
bool ntpConfigured = false;

bool isConfigured(const char* value, const char* placeholder) {
  return value != nullptr && value[0] != '\0' && strcmp(value, placeholder) != 0;
}

void clearDailySummary(const char* date) {
  daily = DailySummary();
  if (date != nullptr) {
    snprintf(daily.date, sizeof(daily.date), "%s", date);
  }
}

bool getLocalTimestamp(char* dateOut, size_t dateSize, char* isoOut, size_t isoSize) {
  struct tm timeInfo;
  if (!getLocalTime(&timeInfo, 10) || timeInfo.tm_year + 1900 < 2024) {
    return false;
  }

  snprintf(dateOut, dateSize, "%04d-%02d-%02d",
           timeInfo.tm_year + 1900, timeInfo.tm_mon + 1, timeInfo.tm_mday);
  snprintf(isoOut, isoSize, "%04d-%02d-%02dT%02d:%02d:%02d+07:00",
           timeInfo.tm_year + 1900, timeInfo.tm_mon + 1, timeInfo.tm_mday,
           timeInfo.tm_hour, timeInfo.tm_min, timeInfo.tm_sec);
  return true;
}

bool getDateDaysAgo(const struct tm& currentDate, uint8_t daysAgo,
                    char* dateOut, size_t dateSize) {
  int year = currentDate.tm_year + 1900;
  int month = currentDate.tm_mon + 1;
  int day = currentDate.tm_mday;

  while (daysAgo > 0) {
    if (day > 1) {
      day--;
    } else {
      if (month == 1) {
        month = 12;
        year--;
      } else {
        month--;
      }

      const bool leapYear =
          year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
      const uint8_t daysInMonth[] = {
        31, static_cast<uint8_t>(leapYear ? 29 : 28), 31, 30, 31, 30,
        31, 31, 30, 31, 30, 31
      };
      day = daysInMonth[month - 1];
    }
    daysAgo--;
  }

  const int written = snprintf(dateOut, dateSize, "%04d-%02d-%02d",
                               year, month, day);
  return written > 0 && static_cast<size_t>(written) < dateSize;
}

void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED || SECRET_WIFI_SSID[0] == '\0') {
    return;
  }

  const uint32_t now = millis();
  if (now - lastWifiAttemptMs >= SimConfig::WIFI_RECONNECT_INTERVAL_MS) {
    lastWifiAttemptMs = now;
    Serial.println("[WiFi] Mencoba menyambung ulang...");
    WiFi.disconnect(false);
    WiFi.begin(SECRET_WIFI_SSID, SECRET_WIFI_PASSWORD);
  }
}

void ensureNtp() {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }
  if (!ntpConfigured) {
    configTime(SimConfig::NTP_GMT_OFFSET_SEC, SimConfig::NTP_DAYLIGHT_OFFSET_SEC,
               "pool.ntp.org", "time.nist.gov");
    ntpConfigured = true;
  }
}

SimulatedReading simulateReading(uint32_t now) {
  const uint32_t elapsedMs = now - bootMs;
  const uint8_t row = static_cast<uint8_t>(
      min(elapsedMs / SimConfig::SCENARIO_STEP_MS, static_cast<uint32_t>(6)));
  const uint8_t nextRow = min(static_cast<uint8_t>(row + 1), static_cast<uint8_t>(6));
  const float progress = row == 6
      ? 0.0f
      : static_cast<float>(elapsedMs % SimConfig::SCENARIO_STEP_MS) /
            SimConfig::SCENARIO_STEP_MS;
  const ScenarioPoint& from = kScenarioData[scenarioIndex(activeScenario)][row];
  const ScenarioPoint& to = kScenarioData[scenarioIndex(activeScenario)][nextRow];
  const float wave = sinf(static_cast<float>(now) / 17000.0f);

  SimulatedReading reading;
  reading.t1 = from.t1 + (to.t1 - from.t1) * progress + wave * 0.15f;
  reading.t2 = from.t2 + (to.t2 - from.t2) * progress - wave * 0.12f;
  reading.v1 = from.v1 + (to.v1 - from.v1) * progress + wave * 1.5f;
  reading.v2 = from.v2 + (to.v2 - from.v2) * progress - wave * 1.2f;
  reading.current = from.current + (to.current - from.current) * progress + wave * 0.01f;
  reading.fanPwm = static_cast<uint8_t>(
      from.fanPwm + (to.fanPwm - from.fanPwm) * progress);
  return reading;
}

void accumulateSample(DailySummary& summary, const SimulatedReading& reading) {
  summary.t1Sum += reading.t1;
  summary.t2Sum += reading.t2;
  summary.v1SquareSum += static_cast<double>(reading.v1) * reading.v1;
  summary.v2SquareSum += static_cast<double>(reading.v2) * reading.v2;
  summary.currentSum += reading.current;
  summary.fanPwmSum += reading.fanPwm;
  summary.tMax = max(summary.tMax, max(reading.t1, reading.t2));
  summary.currentMax = max(summary.currentMax, reading.current);
  summary.emergencyTrip = summary.emergencyTrip || reading.current >= 3.0f;
  summary.sampleCount++;
}

void recordSample(const SimulatedReading& reading) {
  accumulateSample(daily, reading);
  Serial.printf("[%7.1fs] %-9s | T1 %.1f C T2 %.1f C | V1 %.1f V2 %.1f mVrms | I %.2f A\n",
                millis() / 1000.0f, scenarioName(activeScenario),
                reading.t1, reading.t2, reading.v1, reading.v2, reading.current);
}

bool uploadSummary(const DailySummary& summary,
                   const char* date, const char* timestamp) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[Firestore] Upload gagal: Wi-Fi belum terhubung.");
    return false;
  }
  if (!isConfigured(SECRET_FIREBASE_PROJECT_ID, "your-firebase-project-id") ||
      !isConfigured(SECRET_FIREBASE_API_KEY, "your-firebase-web-api-key")) {
    Serial.println("[Firestore] Isi Project ID dan API Key di include/secrets.h.");
    return false;
  }
  if (summary.sampleCount == 0) {
    Serial.println("[Firestore] Belum ada sampel simulasi untuk dikirim.");
    return false;
  }

  const double count = summary.sampleCount;
  const float t1Avg = static_cast<float>(summary.t1Sum / count);
  const float t2Avg = static_cast<float>(summary.t2Sum / count);
  const float tAvg = (t1Avg + t2Avg) * 0.5f;
  const float v1Rms = sqrtf(static_cast<float>(summary.v1SquareSum / count));
  const float v2Rms = sqrtf(static_cast<float>(summary.v2SquareSum / count));
  const float vRms = sqrtf((v1Rms * v1Rms + v2Rms * v2Rms) * 0.5f);
  const float iAvg = static_cast<float>(summary.currentSum / count);
  const int fanPwmAvg = static_cast<int>(summary.fanPwmSum / count);

  char payload[1024];
  snprintf(payload, sizeof(payload),
      "{\"fields\":{"
        "\"date\":{\"stringValue\":\"%s\"},"
        "\"timestamp\":{\"stringValue\":\"%s\"},"
        "\"t_avg\":{\"doubleValue\":%.2f},"
        "\"t_max\":{\"doubleValue\":%.2f},"
        "\"t1_avg\":{\"doubleValue\":%.2f},"
        "\"t2_avg\":{\"doubleValue\":%.2f},"
        "\"v_rms\":{\"doubleValue\":%.2f},"
        "\"v1_rms\":{\"doubleValue\":%.2f},"
        "\"v2_rms\":{\"doubleValue\":%.2f},"
        "\"i_avg\":{\"doubleValue\":%.2f},"
        "\"i_max\":{\"doubleValue\":%.2f},"
        "\"fan_pwm_avg\":{\"integerValue\":\"%d\"},"
        "\"emergency_trip\":{\"booleanValue\":%s},"
        "\"sample_count\":{\"integerValue\":\"%lu\"}"
      "}}",
      date, timestamp, tAvg, summary.tMax, t1Avg, t2Avg, vRms, v1Rms, v2Rms,
      iAvg, summary.currentMax, fanPwmAvg,
      summary.emergencyTrip ? "true" : "false",
      static_cast<unsigned long>(summary.sampleCount));

  char url[384];
  snprintf(url, sizeof(url),
      "https://firestore.googleapis.com/v1/projects/%s/databases/(default)/documents/%s/%s?key=%s",
      SECRET_FIREBASE_PROJECT_ID, SimConfig::FIRESTORE_COLLECTION, date,
      SECRET_FIREBASE_API_KEY);

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  http.setTimeout(8000);
  if (!http.begin(client, url)) {
    Serial.println("[Firestore] Gagal inisialisasi koneksi HTTPS.");
    return false;
  }

  http.addHeader("Content-Type", "application/json");
  const int httpCode = http.PATCH(
      reinterpret_cast<uint8_t*>(payload), strlen(payload));
  if (httpCode >= 200 && httpCode < 300) {
    Serial.printf("[Firestore] Sync berhasil: %s, %lu sampel (HTTP %d).\n",
                  date, static_cast<unsigned long>(summary.sampleCount), httpCode);
    http.end();
    return true;
  }

  Serial.printf("[Firestore] Upload gagal (HTTP %d): %s\n",
                httpCode, http.getString().c_str());
  http.end();
  return false;
}

DailySummary makeDailyDummySummary(const ScenarioPoint& point) {
  DailySummary summary;
  summary.t1Sum = point.t1;
  summary.t2Sum = point.t2;
  summary.v1SquareSum = static_cast<double>(point.v1) * point.v1;
  summary.v2SquareSum = static_cast<double>(point.v2) * point.v2;
  summary.currentSum = point.current;
  summary.fanPwmSum = point.fanPwm;
  summary.tMax = max(point.t1, point.t2);
  summary.currentMax = point.current;
  summary.sampleCount = 1;
  summary.emergencyTrip = point.current >= 3.0f;
  return summary;
}

bool uploadWeeklyDummySummaries(const char* timestamp) {
  struct tm currentDate;
  if (!getLocalTime(&currentDate, 10) || currentDate.tm_year + 1900 < 2024) {
    Serial.println("[Firestore] Waktu NTP belum siap; upload mingguan dibatalkan.");
    return false;
  }

  Serial.printf("[Firestore] Menulis data dummy 7 hari untuk skenario %s...\n",
                scenarioName(activeScenario));
  uint8_t uploadedCount = 0;
  for (uint8_t dayIndex = 0; dayIndex < 7; dayIndex++) {
    char date[12];
    const uint8_t daysAgo = static_cast<uint8_t>(6 - dayIndex);
    if (!getDateDaysAgo(currentDate, daysAgo, date, sizeof(date))) {
      Serial.println("[Firestore] Gagal membentuk tanggal untuk data mingguan.");
      return false;
    }

    const ScenarioPoint& point =
        kScenarioData[scenarioIndex(activeScenario)][dayIndex];
    const DailySummary summary = makeDailyDummySummary(point);
    if (uploadSummary(summary, date, timestamp)) {
      uploadedCount++;
    }
  }

  Serial.printf("[Firestore] Data dummy berhasil ditulis untuk %u/7 hari.\n",
                static_cast<unsigned int>(uploadedCount));
  return uploadedCount == 7;
}

void syncIfDue(uint32_t now) {
  ensureWifi();
  ensureNtp();

  char date[12];
  char timestamp[32];
  if (!getLocalTimestamp(date, sizeof(date), timestamp, sizeof(timestamp))) {
    return;
  }

  if (daily.date[0] == '\0') {
    snprintf(daily.date, sizeof(daily.date), "%s", date);
  } else if (strcmp(daily.date, date) != 0) {
    clearDailySummary(date);
    Serial.printf("[Simulasi] Tanggal berganti; akumulator direset: %s\n", date);
  }

  if (now - lastSyncMs >= SimConfig::FIRESTORE_SYNC_INTERVAL_MS) {
    lastSyncMs = now;
    uploadSummary(daily, date, timestamp);
  }
}

void printHelp() {
  Serial.println("\nPerintah Serial:");
  Serial.println("  1 = skenario normal");
  Serial.println("  2 = unbalance (getaran meningkat)");
  Serial.println("  3 = bearing (suhu dan getaran meningkat)");
  Serial.println("  4 = overload (suhu dan arus meningkat)");
  Serial.println("  u = tulis data dummy 7 hari untuk skenario aktif");
  Serial.println("  h = tampilkan bantuan");
}

void handleSerialCommands() {
  while (Serial.available() > 0) {
    const char command = static_cast<char>(tolower(Serial.read()));
    switch (command) {
      case '1': activeScenario = Scenario::Normal; break;
      case '2': activeScenario = Scenario::Unbalance; break;
      case '3': activeScenario = Scenario::Bearing; break;
      case '4': activeScenario = Scenario::Overload; break;
      case 'u': {
        char date[12];
        char timestamp[32];
        if (getLocalTimestamp(date, sizeof(date), timestamp, sizeof(timestamp))) {
          uploadWeeklyDummySummaries(timestamp);
        } else {
          Serial.println("[Firestore] Waktu NTP belum siap; upload dibatalkan.");
        }
        break;
      }
      case 'h': printHelp(); break;
      default: break;
    }

    if (command >= '1' && command <= '4') {
      activeScenario = static_cast<Scenario>(command - '1');
      bootMs = millis();
      Serial.printf("[Simulasi] Skenario aktif: %s\n", scenarioName(activeScenario));
    }
  }
}

} // namespace

void setup() {
  Serial.begin(SimConfig::SERIAL_BAUD);
  const uint32_t serialWaitStart = millis();
  while (!Serial && millis() - serialWaitStart < 2500) {
    delay(10);
  }

  Serial.println("\nESP32-S3 - Simulasi data motor tanpa sensor");
  printHelp();

  WiFi.mode(WIFI_STA);
  if (SECRET_WIFI_SSID[0] == '\0') {
    Serial.println("[WiFi] SSID belum dikonfigurasi. Isi include/secrets.h.");
  } else {
    WiFi.setAutoReconnect(true);
    WiFi.begin(SECRET_WIFI_SSID, SECRET_WIFI_PASSWORD);
    Serial.printf("[WiFi] Menghubungkan ke '%s'", SECRET_WIFI_SSID);
    const uint32_t startMs = millis();
    while (WiFi.status() != WL_CONNECTED &&
           millis() - startMs < SimConfig::WIFI_CONNECT_TIMEOUT_MS) {
      delay(250);
      Serial.print('.');
    }
    Serial.println();
    if (WiFi.status() == WL_CONNECTED) {
      Serial.printf("[WiFi] Terhubung. IP: %s\n", WiFi.localIP().toString().c_str());
    } else {
      Serial.println("[WiFi] Belum terhubung; simulasi tetap berjalan dan akan mencoba ulang.");
    }
  }

  bootMs = millis();
  lastSampleMs = bootMs - SimConfig::SAMPLE_INTERVAL_MS;
  lastSyncMs = bootMs;
  lastWifiAttemptMs = bootMs;
}

void loop() {
  handleSerialCommands();

  const uint32_t now = millis();
  if (now - lastSampleMs >= SimConfig::SAMPLE_INTERVAL_MS) {
    lastSampleMs = now;
    recordSample(simulateReading(now));
  }

  syncIfDue(now);
  delay(10);
}
