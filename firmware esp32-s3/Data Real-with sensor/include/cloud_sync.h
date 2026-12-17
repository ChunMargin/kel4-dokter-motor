#pragma once

#include <Arduino.h>

/**
 * Akumulator statistik harian (Stream Aggregation lokal di ESP32-S3)
 * sebelum dikirim sebagai satu dokumen ke koleksi Firestore `daily_summary`.
 */
struct DailyAccumulator {
  char     activeDate[12]; // Format "YYYY-MM-DD"
  double   t1Sum;
  uint32_t t1Count;
  double   t2Sum;
  uint32_t t2Count;
  float    tMax;
  bool     hasTemp;

  double   v1SqSum;
  double   v2SqSum;
  uint32_t vCount;

  double   iSum;
  float    iMax;
  double   fanPwmSum;
  uint32_t iCount;
  bool     emergencyTrip;
  uint32_t sampleCount;

  void reset(const char* dateStr = "");
  void addSample(float t1, bool t1Ok, float t2, bool t2Ok,
                 float v1RmsMv, float v2RmsMv,
                 float currentA = 0.0f, uint8_t fanPwmPct = 0, bool trip = false);
};

/**
 * Mengelola koneksi Wi-Fi, sinkronisasi waktu NTP, agregasi harian,
 * dan upload dokumen ringkasan ke Firebase Firestore via HTTPS REST API v1.
 */
class CloudSyncManager {
public:
  CloudSyncManager();

  // Inisialisasi Wi-Fi & NTP jika kredensial secrets.h sudah diisi
  void begin();

  // Dipanggil rutin di loop(): kelola reconnect Wi-Fi, cek pergantian hari NTP, & upload berkala
  void update(uint32_t syncIntervalMs);

  // Masukkan sampel sensor terbaru ke akumulator harian
  void recordSample(float t1, bool t1Ok, float t2, bool t2Ok,
                    float v1RmsMv, float v2RmsMv,
                    float currentA = 0.0f, uint8_t fanPwmPct = 0, bool trip = false);

  // Paksa upload dokumen hari ini ke Firestore (berguna untuk perintah uji 'u' di Serial)
  bool uploadNow(bool allowFallbackTemp = true);

  bool isWifiConfigured() const;
  bool isFirebaseConfigured() const;
  bool isWifiConnected() const;
  bool isNtpSynced() const;
  const char* getActiveDate() const;

private:
  void ensureWifi();
  void ensureNtp();
  bool getFormattedTime(char* dateOut, size_t dateSize, char* isoOut, size_t isoSize) const;
  bool patchDailyDocument(const char* docDate, const char* isoTimestamp, bool allowFallbackTemp);

  DailyAccumulator _acc;
  bool             _wifiConfigured;
  bool             _firebaseConfigured;
  bool             _ntpInitialized;
  bool             _ntpSynced;
  uint32_t         _lastWifiAttemptMs;
  uint32_t         _lastSyncMs;
};
