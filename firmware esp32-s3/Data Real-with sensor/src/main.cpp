/**
 * ============================================================================
 * Firmware ESP32-S3 - Industrial IoT Machine Health Monitoring (Kelompok 4)
 * Tahap 1: Akuisisi & Kalibrasi 4 Sensor (2x Piezo AC-RMS + 2x DS18B20)
 * Mode Output: Event-Driven Responsif (~30 ms) pada Perubahan Piezo / Suhu
 * ============================================================================
 * Perintah via Serial Monitor (115200 baud):
 *   c -> Kalibrasi ulang baseline & noise floor AC kedua sensor Piezo
 *   d -> Toggle mode Diagnostik Raw ADC (Min / Mean / Max ADC + AC mVrms)
 *   p -> Toggle mode Plotter CSV Stream (30 ms)
 *   u -> Upload ringkasan hari ini ke Firestore sekarang (uji koneksi)
 *   r -> Reset catatan puncak sesi pengujian
 *   h -> Tampilkan petunjuk & peta pin GPIO
 */

#include <Arduino.h>
#include <math.h>
#include <string.h>
#include "config.h"
#include "vibration_sensor.h"
#include "temp_sensor.h"
#include "cloud_sync.h"

DualPiezoMonitor piezoMonitor(AppConfig::PIEZO_1_PIN, AppConfig::PIEZO_2_PIN);
DualTempMonitor  tempMonitor(AppConfig::DS18B20_1_PIN, AppConfig::DS18B20_2_PIN);
CloudSyncManager cloudSync;

bool plotterMode    = AppConfig::DEFAULT_PLOTTER;
bool diagnosticMode = false;

struct EventTracker {
  bool     wasPiezoActive[2]      = {false, false};
  char     lastPiezoLevel[2][8]   = {"DIAM", "DIAM"};
  float    lastReportedRmsMv[2]   = {0.0f, 0.0f};
  uint32_t lastPiezoPrintMs[2]    = {0, 0};

  bool     lastTempConnected[2]   = {false, false};
  float    lastReportedTempC[2]   = {NAN, NAN};

  int      sessionMaxPeakDelta[2] = {0, 0};
  uint32_t lastReportMs           = 0;
  uint32_t lastDiagMs             = 0;
  uint32_t lastRailWarnMs         = 0;

  void resetSession() {
    for (int i = 0; i < 2; i++) {
      sessionMaxPeakDelta[i] = 0;
      wasPiezoActive[i]      = false;
      strcpy(lastPiezoLevel[i], "DIAM");
      lastReportedRmsMv[i]   = 0.0f;
    }
  }
} tracker;

void printPinoutAndHelp() {
  Serial.println();
  Serial.println("====================================================================");
  Serial.println("  KELOMPOK 4 - IIoT MACHINE HEALTH MONITORING (ESP32-S3)            ");
  Serial.println("  Mode: AC-RMS Responsif (~30 ms) | 2x Piezo + 2x DS18B20           ");
  Serial.println("====================================================================");
  Serial.printf("  Piezo 1 (ADC1_CH1) : GPIO %d\n", AppConfig::PIEZO_1_PIN);
  Serial.printf("  Piezo 2 (ADC1_CH3) : GPIO %d\n", AppConfig::PIEZO_2_PIN);
  Serial.printf("  DS18B20 1 (1-Wire) : GPIO %d (pull-up 4.7kOhm ke 3.3V)\n", AppConfig::DS18B20_1_PIN);
  Serial.printf("  DS18B20 2 (1-Wire) : GPIO %d (pull-up 4.7kOhm ke 3.3V)\n", AppConfig::DS18B20_2_PIN);
  Serial.println("--------------------------------------------------------------------");
  Serial.println("  Perintah: [c] Kalibrasi | [d] Diagnostik | [p] CSV | [u] Upload Firestore | [r] Reset | [h] Help");
  Serial.println("====================================================================");
}

void syncTempTracker() {
  for (uint8_t ch = 0; ch < 2; ch++) {
    const TempReading& t = tempMonitor.getReading(ch);
    tracker.lastTempConnected[ch] = t.connected;
    tracker.lastReportedTempC[ch] = t.tempC;
  }
}

void runPiezoCalibration() {
  Serial.println("\n[Kalibrasi] JANGAN sentuh/getarkan sensor Piezo (~0.8 detik)...");
  piezoMonitor.calibrate();
  for (uint8_t ch = 0; ch < 2; ch++) {
    const PiezoReading& r = piezoMonitor.getReading(ch);
    Serial.printf(
      "  -> Piezo %d | DC: %4d ADC (%4d mV) | Range: %4d..%4d | Noise AC: %.1f mVrms (+/-%d ADC)\n",
      ch + 1, r.baselineAdc, r.baselineMv, r.minAdc, r.maxAdc, r.noiseRmsMv, r.noisePeakAdc
    );

    if (r.railClipping || r.noiseRmsMv > 150.0f) {
      Serial.printf(
        "  [PERINGATAN P%d] Noise diam terlalu besar (%.1f mVrms, Range %d..%d)!\n"
        "     Kemungkinan penyebab:\n"
        "     1) Kabel (-) Piezo / R1 10kOhm belum terhubung ke GND ESP32-S3 (atau kabel GND putus).\n"
        "     2) Pin ADC menangkap hum 50Hz / masih mengambang (floating).\n"
        "     3) Jika memakai modul sensor 3-pin aktif, cek potensiometer sensitivitas / tegangan VCC.\n",
        ch + 1, r.noiseRmsMv, r.minAdc, r.maxAdc
      );
    }
  }
  tracker.resetSession();
  tracker.lastReportMs = millis();
}

void printInitialTempStatus() {
  Serial.println("[DS18B20] Cek koneksi sensor suhu:");
  for (uint8_t ch = 0; ch < 2; ch++) {
    const TempReading& t = tempMonitor.getReading(ch);
    if (t.connected) {
      Serial.printf("  -> Suhu %d : OK (%.2f C)\n", ch + 1, t.tempC);
    } else {
      Serial.printf("  -> Suhu %d : TIDAK TERDETEKSI di GPIO %d! Cek kabel & pull-up 4.7k.\n",
                    ch + 1, (ch == 0) ? AppConfig::DS18B20_1_PIN : AppConfig::DS18B20_2_PIN);
    }
  }
  syncTempTracker();
  Serial.println("--------------------------------------------------------------------");
  Serial.println("Siap! Ketik 'd' jika ingin melihat raw Min/Avg/Max ADC setiap 300ms.");
}

void printCsvHeader() {
  Serial.println("p1_rms_mv,p2_rms_mv,p1_peak_delta,p2_peak_delta,t1_c,t2_c");
}

void printPlotterSample() {
  const PiezoReading& p1 = piezoMonitor.getReading(0);
  const PiezoReading& p2 = piezoMonitor.getReading(1);
  const TempReading&  t1 = tempMonitor.getReading(0);
  const TempReading&  t2 = tempMonitor.getReading(1);

  Serial.printf("%.2f,%.2f,%d,%d,%.2f,%.2f\n",
                p1.rmsMv,
                p2.rmsMv,
                p1.peakDeltaAdc,
                p2.peakDeltaAdc,
                t1.connected ? t1.tempC : -127.0f,
                t2.connected ? t2.tempC : -127.0f);
}

void printDiagnosticLine() {
  const PiezoReading& p1 = piezoMonitor.getReading(0);
  const PiezoReading& p2 = piezoMonitor.getReading(1);

  Serial.printf(
    "[DIAG %7.3fs] "
    "P1[min:%4d avg:%4d max:%4d | AC:%5.1fmVrms pk:+%4d] | "
    "P2[min:%4d avg:%4d max:%4d | AC:%5.1fmVrms pk:+%4d]\n",
    millis() / 1000.0f,
    p1.minAdc, p1.meanAdc, p1.maxAdc, p1.rmsMv, p1.peakDeltaAdc,
    p2.minAdc, p2.meanAdc, p2.maxAdc, p2.rmsMv, p2.peakDeltaAdc
  );
}

void printSnapshot(const char* tag, const char* lvl1, const char* lvl2) {
  const PiezoReading& p1 = piezoMonitor.getReading(0);
  const PiezoReading& p2 = piezoMonitor.getReading(1);
  const TempReading&  t1 = tempMonitor.getReading(0);
  const TempReading&  t2 = tempMonitor.getReading(1);

  char t1Str[12];
  char t2Str[12];
  if (t1.connected) snprintf(t1Str, sizeof(t1Str), "%.2fC", t1.tempC);
  else              snprintf(t1Str, sizeof(t1Str), "ERR");

  if (t2.connected) snprintf(t2Str, sizeof(t2Str), "%.2fC", t2.tempC);
  else              snprintf(t2Str, sizeof(t2Str), "ERR");

  Serial.printf(
    "[%7.3fs] %-10s | "
    "P1: %5.1f mVrms (+%4d ADC, %-6s) | "
    "P2: %5.1f mVrms (+%4d ADC, %-6s) | "
    "T1: %-7s | T2: %-7s\n",
    millis() / 1000.0f,
    tag,
    p1.rmsMv, p1.peakDeltaAdc, lvl1,
    p2.rmsMv, p2.peakDeltaAdc, lvl2,
    t1Str, t2Str
  );

  const uint32_t now = millis();
  if ((p1.nearRail || p2.nearRail) && (now - tracker.lastRailWarnMs >= 5000)) {
    tracker.lastRailWarnMs = now;
    Serial.printf("  [Info] Sinyal ADC (%s%s) mendekati batas atas 3.3V (max %d/%d). Cek R1/GND atau benturan.\n",
                  p1.nearRail ? "P1" : "",
                  (p1.nearRail && p2.nearRail) ? "&P2" : (p2.nearRail ? "P2" : ""),
                  p1.maxAdc, p2.maxAdc);
  }
}

void handleSerialCommands() {
  while (Serial.available() > 0) {
    char cmd = static_cast<char>(tolower(Serial.read()));
    if (cmd == '\n' || cmd == '\r' || cmd == ' ') {
      continue;
    }

    switch (cmd) {
      case 'c':
        runPiezoCalibration();
        break;
      case 'd':
        diagnosticMode = !diagnosticMode;
        if (diagnosticMode) {
          plotterMode = false;
          Serial.println("\n[Diagnostik] Menampilkan raw Min/Avg/Max ADC setiap 300ms (ketik 'd' lagi untuk keluar)...");
        } else {
          Serial.println("\n[Diagnostik] Kembali ke mode Event-Driven Responsif.");
        }
        break;
      case 'p':
        plotterMode = !plotterMode;
        if (plotterMode) {
          diagnosticMode = false;
          printCsvHeader();
        } else {
          Serial.println("\n[Mode] Beralih ke mode Event-Driven Responsif.");
        }
        break;
      case 'r':
        tracker.resetSession();
        Serial.println("\n[Reset] Statistik puncak sesi di-reset.");
        break;
      case 'u':
        Serial.println("\n[Firestore] Mengirim ringkasan manual ke Firestore...");
        cloudSync.uploadNow(true);
        break;
      case 'h':
        printPinoutAndHelp();
        break;
      default:
        break;
    }
  }
}

void setup() {
  Serial.begin(AppConfig::SERIAL_BAUD);

  uint32_t waitStart = millis();
  while (!Serial && (millis() - waitStart < 2500)) {
    delay(10);
  }

  printPinoutAndHelp();

  // Sambungkan Wi-Fi & NTP terlebih dahulu sebelum kalibrasi ADC
  cloudSync.begin();

  piezoMonitor.begin();
  runPiezoCalibration();

  tempMonitor.begin(AppConfig::DS18B20_RESOLUTION_BITS);
  printInitialTempStatus();

  if (plotterMode) {
    printCsvHeader();
  }

  tracker.lastReportMs = millis();
}

void loop() {
  handleSerialCommands();

  // 1. Update konversi suhu DS18B20 secara asinkron (non-blocking)
  tempMonitor.update(AppConfig::DS18B20_CONV_TIME_MS);

  // 2. Ambil 1 jendela cepat (30 ms @ 2 kHz) dengan AC-coupled RMS & anti-crosstalk
  piezoMonitor.sampleWindow(AppConfig::VIBRATION_WINDOW_MS, AppConfig::SAMPLE_INTERVAL_US);

  // 3. Rekam sampel ke akumulator harian & jalankan sync berkala ke Firestore
  {
    const PiezoReading& p1 = piezoMonitor.getReading(0);
    const PiezoReading& p2 = piezoMonitor.getReading(1);
    const TempReading&  t1 = tempMonitor.getReading(0);
    const TempReading&  t2 = tempMonitor.getReading(1);
    cloudSync.recordSample(t1.tempC, t1.connected, t2.tempC, t2.connected, p1.rmsMv, p2.rmsMv);
    cloudSync.update(AppConfig::FIRESTORE_SYNC_INTERVAL_MS);
  }

  if (plotterMode) {
    printPlotterSample();
    return;
  }

  const uint32_t now = millis();
  if (diagnosticMode) {
    if (now - tracker.lastDiagMs >= 300) {
      tracker.lastDiagMs = now;
      printDiagnosticLine();
    }
    return;
  }

  const char* lvl[2];
  bool piezoTriggered[2] = {false, false};
  bool piezoSettled[2]   = {false, false};

  for (uint8_t ch = 0; ch < 2; ch++) {
    const PiezoReading& r = piezoMonitor.getReading(ch);
    lvl[ch] = DualPiezoMonitor::classifyLevel(r.peakDeltaAdc, r.noisePeakAdc);

    if (r.peakDeltaAdc > tracker.sessionMaxPeakDelta[ch]) {
      tracker.sessionMaxPeakDelta[ch] = r.peakDeltaAdc;
    }

    const bool  isActive  = (strcmp(lvl[ch], "DIAM") != 0);
    const bool  lvlChange = (strcmp(lvl[ch], tracker.lastPiezoLevel[ch]) != 0);
    const float rmsDiff   = fabsf(r.rmsMv - tracker.lastReportedRmsMv[ch]);
    const float minDelta  = fmaxf(AppConfig::PIEZO_RMS_CHANGE_MV, tracker.lastReportedRmsMv[ch] * 0.25f);

    if (isActive) {
      const bool debouncePassed = (now - tracker.lastPiezoPrintMs[ch] >= AppConfig::PIEZO_EVENT_DEBOUNCE_MS);
      if (!tracker.wasPiezoActive[ch] || (debouncePassed && (lvlChange || rmsDiff >= minDelta))) {
        piezoTriggered[ch] = true;
      }
    } else if (tracker.wasPiezoActive[ch]) {
      piezoSettled[ch] = true;
    }
  }

  bool tempChanged = false;
  for (uint8_t ch = 0; ch < 2; ch++) {
    const TempReading& t = tempMonitor.getReading(ch);
    if (t.connected != tracker.lastTempConnected[ch]) {
      tempChanged = true;
    } else if (t.connected && (isnan(tracker.lastReportedTempC[ch]) ||
                               fabsf(t.tempC - tracker.lastReportedTempC[ch]) >= AppConfig::TEMP_CHANGE_THRESHOLD_C)) {
      tempChanged = true;
    }
  }

  const bool anyPiezoEvent = piezoTriggered[0] || piezoTriggered[1];
  const bool anySettled    = piezoSettled[0] || piezoSettled[1];
  const bool heartbeatDue  = (AppConfig::HEARTBEAT_INTERVAL_MS > 0) &&
                             (now - tracker.lastReportMs >= AppConfig::HEARTBEAT_INTERVAL_MS);

  if (anyPiezoEvent || anySettled || tempChanged || heartbeatDue) {
    const char* tag = "[IDLE]";
    if (piezoTriggered[0] && piezoTriggered[1]) tag = "[P1+P2]";
    else if (piezoTriggered[0])                 tag = "[GETAR P1]";
    else if (piezoTriggered[1])                 tag = "[GETAR P2]";
    else if (anySettled)                        tag = "[REDA]";
    else if (tempChanged)                       tag = "[SUHU]";

    printSnapshot(tag, lvl[0], lvl[1]);

    for (uint8_t ch = 0; ch < 2; ch++) {
      const PiezoReading& r = piezoMonitor.getReading(ch);
      const bool isActive   = (strcmp(lvl[ch], "DIAM") != 0);
      tracker.wasPiezoActive[ch]    = isActive;
      strncpy(tracker.lastPiezoLevel[ch], lvl[ch], sizeof(tracker.lastPiezoLevel[ch]) - 1);
      tracker.lastPiezoLevel[ch][sizeof(tracker.lastPiezoLevel[ch]) - 1] = '\0';
      tracker.lastReportedRmsMv[ch] = r.rmsMv;
      if (piezoTriggered[ch]) {
        tracker.lastPiezoPrintMs[ch] = now;
      }
    }

    syncTempTracker();
    tracker.lastReportMs = now;
  }
}
