#include "cloud_sync.h"
#include "config.h"

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <time.h>
#include <math.h>
#include <string.h>

namespace {
bool isNonEmptyAndNotPlaceholder(const char* val, const char* placeholder) {
  return val != nullptr && val[0] != '\0' && strcmp(val, placeholder) != 0;
}

float sanitizeFinite(float val, float fallback = 0.0f) {
  return isfinite(val) ? val : fallback;
}
} // namespace

// ========================== DailyAccumulator ================================

void DailyAccumulator::reset(const char* dateStr) {
  memset(this, 0, sizeof(*this));
  if (dateStr && dateStr[0] != '\0') {
    strncpy(activeDate, dateStr, sizeof(activeDate) - 1);
  }
  tMax    = -999.0f;
  hasTemp = false;
}

void DailyAccumulator::addSample(float t1, bool t1Ok, float t2, bool t2Ok,
                                 float v1RmsMv, float v2RmsMv,
                                 float currentA, uint8_t fanPwmPct, bool trip) {
  if (t1Ok && isfinite(t1)) {
    t1Sum += t1;
    t1Count++;
    if (!hasTemp || t1 > tMax) tMax = t1;
    hasTemp = true;
  }
  if (t2Ok && isfinite(t2)) {
    t2Sum += t2;
    t2Count++;
    if (!hasTemp || t2 > tMax) tMax = t2;
    hasTemp = true;
  }

  if (isfinite(v1RmsMv) && isfinite(v2RmsMv)) {
    v1SqSum += static_cast<double>(v1RmsMv) * static_cast<double>(v1RmsMv);
    v2SqSum += static_cast<double>(v2RmsMv) * static_cast<double>(v2RmsMv);
    vCount++;
  }

  if (isfinite(currentA)) {
    iSum += currentA;
    if (currentA > iMax) iMax = currentA;
  }
  fanPwmSum += fanPwmPct;
  iCount++;
  if (trip) emergencyTrip = true;
  sampleCount++;
}

// ========================== CloudSyncManager ================================

CloudSyncManager::CloudSyncManager()
    : _wifiConfigured(false),
      _firebaseConfigured(false),
      _ntpInitialized(false),
      _ntpSynced(false),
      _lastWifiAttemptMs(0),
      _lastSyncMs(0) {
  _acc.reset();
}

bool CloudSyncManager::isWifiConfigured() const { return _wifiConfigured; }
bool CloudSyncManager::isFirebaseConfigured() const { return _firebaseConfigured; }
bool CloudSyncManager::isWifiConnected() const { return WiFi.status() == WL_CONNECTED; }
bool CloudSyncManager::isNtpSynced() const { return _ntpSynced; }
const char* CloudSyncManager::getActiveDate() const { return _acc.activeDate; }

void CloudSyncManager::begin() {
  _wifiConfigured = isNonEmptyAndNotPlaceholder(SECRET_WIFI_SSID, "NAMA_WIFI_KAMU");
  _firebaseConfigured =
      isNonEmptyAndNotPlaceholder(SECRET_FIREBASE_PROJECT_ID, "your-firebase-project-id") &&
      isNonEmptyAndNotPlaceholder(SECRET_FIREBASE_API_KEY, "your-firebase-web-api-key");

  if (!AppConfig::ENABLE_CLOUD_SYNC || !_wifiConfigured) {
    Serial.println("[Cloud] Wi-Fi belum dikonfigurasi di include/secrets.h (mode offline Serial).");
    return;
  }

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  Serial.printf("[WiFi] Menyambungkan ke '%s'", SECRET_WIFI_SSID);
  WiFi.begin(SECRET_WIFI_SSID, SECRET_WIFI_PASSWORD);

  const uint32_t startMs = millis();
  while (WiFi.status() != WL_CONNECTED && (millis() - startMs < AppConfig::WIFI_CONNECT_TIMEOUT_MS)) {
    delay(250);
    Serial.print('.');
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("[WiFi] Terhubung! IP: %s\n", WiFi.localIP().toString().c_str());
    ensureNtp();
  } else {
    Serial.println("[WiFi] Timeout saat boot; akan mencoba reconnect di latar belakang.");
  }

  if (!_firebaseConfigured) {
    Serial.println("[Firestore] Project ID / API Key belum diisi di include/secrets.h.");
  }
  _lastWifiAttemptMs = millis();
  _lastSyncMs        = millis();
}

void CloudSyncManager::ensureWifi() {
  if (!_wifiConfigured || WiFi.status() == WL_CONNECTED) {
    return;
  }
  const uint32_t now = millis();
  if (now - _lastWifiAttemptMs >= AppConfig::WIFI_RECONNECT_INTERVAL_MS) {
    _lastWifiAttemptMs = now;
    Serial.println("[WiFi] Mencoba menyambung ulang...");
    WiFi.disconnect(false);
    WiFi.begin(SECRET_WIFI_SSID, SECRET_WIFI_PASSWORD);
  }
}

void CloudSyncManager::ensureNtp() {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }
  if (!_ntpInitialized) {
    configTime(AppConfig::NTP_GMT_OFFSET_SEC,
               AppConfig::NTP_DAYLIGHT_OFFSET_SEC,
               "pool.ntp.org",
               "time.nist.gov");
    _ntpInitialized = true;
  }

  if (!_ntpSynced) {
    char dateBuf[12];
    char isoBuf[32];
    if (getFormattedTime(dateBuf, sizeof(dateBuf), isoBuf, sizeof(isoBuf))) {
      _ntpSynced = true;
      if (_acc.activeDate[0] == '\0') {
        strncpy(_acc.activeDate, dateBuf, sizeof(_acc.activeDate) - 1);
      }
      Serial.printf("[NTP] Waktu tersinkron: %s (%s)\n", dateBuf, isoBuf);
    }
  }
}

bool CloudSyncManager::getFormattedTime(char* dateOut, size_t dateSize,
                                        char* isoOut, size_t isoSize) const {
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo, 10)) {
    return false;
  }
  // Pastikan tahun valid (>= 2024) sebelum menganggap NTP sinkron
  if (timeinfo.tm_year + 1900 < 2024) {
    return false;
  }

  snprintf(dateOut, dateSize, "%04d-%02d-%02d",
           timeinfo.tm_year + 1900, timeinfo.tm_mon + 1, timeinfo.tm_mday);

  snprintf(isoOut, isoSize, "%04d-%02d-%02dT%02d:%02d:%02d+07:00",
           timeinfo.tm_year + 1900, timeinfo.tm_mon + 1, timeinfo.tm_mday,
           timeinfo.tm_hour, timeinfo.tm_min, timeinfo.tm_sec);
  return true;
}

void CloudSyncManager::recordSample(float t1, bool t1Ok, float t2, bool t2Ok,
                                    float v1RmsMv, float v2RmsMv,
                                    float currentA, uint8_t fanPwmPct, bool trip) {
  _acc.addSample(t1, t1Ok, t2, t2Ok, v1RmsMv, v2RmsMv, currentA, fanPwmPct, trip);
}

void CloudSyncManager::update(uint32_t syncIntervalMs) {
  if (!AppConfig::ENABLE_CLOUD_SYNC || !_wifiConfigured) {
    return;
  }

  ensureWifi();
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  ensureNtp();
  if (!_ntpSynced || !_firebaseConfigured) {
    return;
  }

  char currentDate[12];
  char isoNow[32];
  if (!getFormattedTime(currentDate, sizeof(currentDate), isoNow, sizeof(isoNow))) {
    return;
  }

  // 1. Cek pergantian hari (Daily Rollover tengah malam)
  if (_acc.activeDate[0] != '\0' && strcmp(_acc.activeDate, currentDate) != 0) {
    Serial.printf("[Cloud] Pergantian hari (%s -> %s), mengirim ringkasan final...\n",
                  _acc.activeDate, currentDate);
    if (_acc.sampleCount > 0) {
      patchDailyDocument(_acc.activeDate, isoNow, false);
    }
    _acc.reset(currentDate);
    _lastSyncMs = millis();
    return;
  }

  if (_acc.activeDate[0] == '\0') {
    strncpy(_acc.activeDate, currentDate, sizeof(_acc.activeDate) - 1);
  }

  // 2. Sinkronisasi berkala untuk hari berjalan
  const uint32_t now = millis();
  if (syncIntervalMs > 0 && (now - _lastSyncMs >= syncIntervalMs)) {
    _lastSyncMs = now;
    if (_acc.sampleCount > 0) {
      patchDailyDocument(_acc.activeDate, isoNow, false);
    }
  }
}

bool CloudSyncManager::uploadNow(bool allowFallbackTemp) {
  if (!_wifiConfigured || !_firebaseConfigured) {
    Serial.println("[Firestore] Lengkapi include/secrets.h (salin dari secrets.example.h) terlebih dahulu.");
    return false;
  }
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[Firestore] Gagal upload: Wi-Fi belum terhubung.");
    return false;
  }

  ensureNtp();
  char dateBuf[12] = "1970-01-01";
  char isoBuf[32]  = "1970-01-01T00:00:00Z";
  if (!getFormattedTime(dateBuf, sizeof(dateBuf), isoBuf, sizeof(isoBuf))) {
    Serial.println("[Firestore] Waktu NTP belum sinkron, tunggu beberapa detik lalu coba lagi.");
    return false;
  }

  if (_acc.activeDate[0] == '\0') {
    strncpy(_acc.activeDate, dateBuf, sizeof(_acc.activeDate) - 1);
  }
  _lastSyncMs = millis();
  return patchDailyDocument(dateBuf, isoBuf, allowFallbackTemp);
}

bool CloudSyncManager::patchDailyDocument(const char* docDate,
                                          const char* isoTimestamp,
                                          bool allowFallbackTemp) {
  if (!_acc.hasTemp && !allowFallbackTemp) {
    Serial.println("[Firestore] Skip upload: belum ada pembacaan suhu DS18B20 yang valid.");
    return false;
  }

  float t1Avg = (_acc.t1Count > 0) ? static_cast<float>(_acc.t1Sum / _acc.t1Count) : NAN;
  float t2Avg = (_acc.t2Count > 0) ? static_cast<float>(_acc.t2Sum / _acc.t2Count) : NAN;

  float tAvg = 0.0f;
  float tMax = 0.0f;
  if (_acc.hasTemp) {
    const double totalTempSum   = _acc.t1Sum + _acc.t2Sum;
    const uint32_t totalTempCnt = _acc.t1Count + _acc.t2Count;
    tAvg = (totalTempCnt > 0) ? static_cast<float>(totalTempSum / totalTempCnt) : 0.0f;
    tMax = _acc.tMax;
    if (isnan(t1Avg)) t1Avg = tAvg;
    if (isnan(t2Avg)) t2Avg = tAvg;
  } else {
    Serial.println("[Firestore] Peringatan: DS18B20 ERR, memakai 0.0 C untuk uji koneksi.");
    t1Avg = 0.0f;
    t2Avg = 0.0f;
  }

  float v1Rms = (_acc.vCount > 0) ? sqrtf(static_cast<float>(_acc.v1SqSum / _acc.vCount)) : 0.0f;
  float v2Rms = (_acc.vCount > 0) ? sqrtf(static_cast<float>(_acc.v2SqSum / _acc.vCount)) : 0.0f;
  float vRms  = sqrtf((v1Rms * v1Rms + v2Rms * v2Rms) * 0.5f);

  float iAvg      = (_acc.iCount > 0) ? static_cast<float>(_acc.iSum / _acc.iCount) : 0.0f;
  float iMax      = sanitizeFinite(_acc.iMax, 0.0f);
  int   fanPwmAvg = (_acc.iCount > 0) ? static_cast<int>(_acc.fanPwmSum / _acc.iCount) : 0;

  // Bangun JSON sesuai Firestore REST API v1 (Value types) & firestore.rules
  char payload[1024];
  snprintf(
      payload, sizeof(payload),
      "{"
        "\"fields\":{"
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
        "}"
      "}",
      docDate,
      isoTimestamp,
      sanitizeFinite(tAvg),
      sanitizeFinite(tMax),
      sanitizeFinite(t1Avg),
      sanitizeFinite(t2Avg),
      sanitizeFinite(vRms),
      sanitizeFinite(v1Rms),
      sanitizeFinite(v2Rms),
      sanitizeFinite(iAvg),
      sanitizeFinite(iMax),
      fanPwmAvg,
      _acc.emergencyTrip ? "true" : "false",
      static_cast<unsigned long>(_acc.sampleCount)
  );

  char url[384];
  snprintf(
      url, sizeof(url),
      "https://firestore.googleapis.com/v1/projects/%s/databases/(default)/documents/%s/%s?key=%s",
      SECRET_FIREBASE_PROJECT_ID,
      AppConfig::FIRESTORE_COLLECTION,
      docDate,
      SECRET_FIREBASE_API_KEY
  );

  // Catatan: setInsecure() dipakai untuk prototipe tanpa pin Root CA sertifikat Google
  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  http.setTimeout(8000);
  if (!http.begin(client, url)) {
    Serial.println("[Firestore] Gagal inisialisasi koneksi HTTPS.");
    return false;
  }

  http.addHeader("Content-Type", "application/json");
  const int httpCode = http.PATCH(reinterpret_cast<uint8_t*>(payload), strlen(payload));

  if (httpCode >= 200 && httpCode < 300) {
    Serial.printf("[Firestore] Sync OK (%s) | T_avg: %.2fC | V_rms: %.1f mV | Sampel: %lu (HTTP %d)\n",
                  docDate, tAvg, vRms, static_cast<unsigned long>(_acc.sampleCount), httpCode);
    http.end();
    return true;
  }

  String errBody = http.getString();
  Serial.printf("[Firestore] Upload GAGAL (HTTP %d): %s\n", httpCode, errBody.c_str());
  http.end();
  return false;
}
