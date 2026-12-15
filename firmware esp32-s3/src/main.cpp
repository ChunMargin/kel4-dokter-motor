/**
 * ============================================================================
 * Firmware ESP32-S3 - Industrial IoT Machine Health Monitoring (Kelompok 4)
 * Tahap 1: Akuisisi & Kalibrasi 4 Sensor (2x Piezo RMS + 2x DS18B20)
 * ============================================================================
 * Perintah via Serial Monitor (115200 baud):
 *   c -> Kalibrasi ulang baseline kedua sensor Piezo (saat motor diam)
 *   p -> Toggle mode tampilan (Tabel Ringkas <-> CSV / Serial Plotter)
 *   r -> Reset catatan puncak (Peak/Min/Max) sesi pengujian
 *   h -> Tampilkan petunjuk & peta pin GPIO
 */

#include <Arduino.h>
#include "config.h"
#include "vibration_sensor.h"
#include "temp_sensor.h"

DualPiezoMonitor piezoMonitor(AppConfig::PIEZO_1_PIN, AppConfig::PIEZO_2_PIN);
DualTempMonitor  tempMonitor(AppConfig::DS18B20_1_PIN, AppConfig::DS18B20_2_PIN);

bool plotterMode = AppConfig::DEFAULT_PLOTTER;

// Akumulator metrik antar interval cetak (agar lonjakan singkat tetap tertangkap)
struct WindowStats {
  float maxRmsMv[2]      = {0.0f, 0.0f};
  float maxRmsAdc[2]     = {0.0f, 0.0f};
  int   maxPeakDelta[2]  = {0, 0};
  int   maxPeakMv[2]     = {0, 0};
  bool  anyNearRail[2]   = {false, false};

  void reset() {
    for (int i = 0; i < 2; i++) {
      maxRmsMv[i]     = 0.0f;
      maxRmsAdc[i]    = 0.0f;
      maxPeakDelta[i] = 0;
      maxPeakMv[i]    = 0;
      anyNearRail[i]  = false;
    }
  }
} intervalStats;

// Rekor sesi pengujian (sejak boot atau perintah 'r')
int sessionMaxPeakDelta[2] = {0, 0};
uint32_t lastReportMs      = 0;

void printPinoutAndHelp() {
  Serial.println();
  Serial.println("====================================================================");
  Serial.println("  KELOMPOK 4 - IIoT MACHINE HEALTH MONITORING (ESP32-S3)            ");
  Serial.println("  Tahap 1: Kalibrasi & Uji Baca 2x Piezo + 2x DS18B20               ");
  Serial.println("====================================================================");
  Serial.printf("  Piezo 1 (ADC1_CH1) : GPIO %d\n", AppConfig::PIEZO_1_PIN);
  Serial.printf("  Piezo 2 (ADC1_CH3) : GPIO %d\n", AppConfig::PIEZO_2_PIN);
  Serial.printf("  DS18B20 1 (1-Wire) : GPIO %d (butuh pull-up 4.7kOhm ke 3.3V)\n", AppConfig::DS18B20_1_PIN);
  Serial.printf("  DS18B20 2 (1-Wire) : GPIO %d (butuh pull-up 4.7kOhm ke 3.3V)\n", AppConfig::DS18B20_2_PIN);
  Serial.println("--------------------------------------------------------------------");
  Serial.println("  Perintah Serial: [c] Kalibrasi Piezo | [p] CSV/Plotter | [r] Reset | [h] Help");
  Serial.println("====================================================================");
}

void runPiezoCalibration() {
  Serial.println("\n[Kalibrasi] JANGAN sentuh/getarkan sensor Piezo (~0.8 detik)...");
  piezoMonitor.calibrate();
  for (uint8_t ch = 0; ch < 2; ch++) {
    const PiezoReading& r = piezoMonitor.getReading(ch);
    Serial.printf("  -> Piezo %d | Baseline: %4d ADC (%4d mV) | Noise diam: +/-%d ADC\n",
                  ch + 1, r.baselineAdc, r.baselineMv, r.noisePeakAdc);
  }
  intervalStats.reset();
}

void printInitialTempStatus() {
  Serial.println("[DS18B20] Cek koneksi sensor suhu:");
  for (uint8_t ch = 0; ch < 2; ch++) {
    const TempReading& t = tempMonitor.getReading(ch);
    if (t.connected) {
      Serial.printf("  -> Suhu %d : OK (%.2f C)\n", ch + 1, t.tempC);
    } else {
      Serial.printf("  -> Suhu %d : TIDAK TERDETEKSI di GPIO %d! Cek kabel & resistor pull-up 4.7k.\n",
                    ch + 1, (ch == 0) ? AppConfig::DS18B20_1_PIN : AppConfig::DS18B20_2_PIN);
    }
  }
  Serial.println("--------------------------------------------------------------------");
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

void printHumanReport() {
  const PiezoReading& p1Base = piezoMonitor.getReading(0);
  const PiezoReading& p2Base = piezoMonitor.getReading(1);
  const TempReading&  t1     = tempMonitor.getReading(0);
  const TempReading&  t2     = tempMonitor.getReading(1);

  const char* lvl1 = DualPiezoMonitor::classifyLevel(intervalStats.maxPeakDelta[0], p1Base.noisePeakAdc);
  const char* lvl2 = DualPiezoMonitor::classifyLevel(intervalStats.maxPeakDelta[1], p2Base.noisePeakAdc);

  char t1Str[16];
  char t2Str[16];
  if (t1.connected) {
    snprintf(t1Str, sizeof(t1Str), "%.2f C", t1.tempC);
  } else {
    snprintf(t1Str, sizeof(t1Str), "ERR");
  }
  if (t2.connected) {
    snprintf(t2Str, sizeof(t2Str), "%.2f C", t2.tempC);
  } else {
    snprintf(t2Str, sizeof(t2Str), "ERR");
  }

  bool avgOk = false;
  float avgTemp = tempMonitor.getAverageTempC(&avgOk);

  Serial.printf(
    "[%6lus] P1: %5.1f mVrms (Peak +%4d ADC, %-6s) | "
    "P2: %5.1f mVrms (Peak +%4d ADC, %-6s) | "
    "T1: %-8s (%s) | T2: %-8s (%s)",
    static_cast<unsigned long>(millis() / 1000),
    intervalStats.maxRmsMv[0], intervalStats.maxPeakDelta[0], lvl1,
    intervalStats.maxRmsMv[1], intervalStats.maxPeakDelta[1], lvl2,
    t1Str, DualTempMonitor::classifyTemp(t1.tempC, t1.connected),
    t2Str, DualTempMonitor::classifyTemp(t2.tempC, t2.connected)
  );

  if (avgOk) {
    Serial.printf(" | T_avg: %.2f C", avgTemp);
  }
  Serial.println();

  if (intervalStats.anyNearRail[0] || intervalStats.anyNearRail[1]) {
    Serial.printf("  [Info] Tegangan Piezo (%s%s) menyentuh >= %d mV. Hati-hati benturan keras (R2=1kOhm).\n",
                  intervalStats.anyNearRail[0] ? "P1" : "",
                  (intervalStats.anyNearRail[0] && intervalStats.anyNearRail[1]) ? "&P2" :
                  (intervalStats.anyNearRail[1] ? "P2" : ""),
                  AppConfig::PIEZO_OVER_LIMIT_MV);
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
      case 'p':
        plotterMode = !plotterMode;
        if (plotterMode) {
          printCsvHeader();
        } else {
          Serial.println("\n[Mode] Beralih ke tampilan Tabel Ringkas.");
        }
        break;
      case 'r':
        sessionMaxPeakDelta[0] = 0;
        sessionMaxPeakDelta[1] = 0;
        intervalStats.reset();
        Serial.println("\n[Reset] Statistik puncak sesi di-reset.");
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

  // Tunggu sebentar agar USB CDC ESP32-S3 siap
  uint32_t waitStart = millis();
  while (!Serial && (millis() - waitStart < 2500)) {
    delay(10);
  }

  printPinoutAndHelp();

  piezoMonitor.begin();
  runPiezoCalibration();

  tempMonitor.begin(AppConfig::DS18B20_RESOLUTION_BITS);
  printInitialTempStatus();

  if (plotterMode) {
    printCsvHeader();
  }

  lastReportMs = millis();
}

void loop() {
  handleSerialCommands();

  // 1. Update konversi suhu DS18B20 secara asinkron (non-blocking)
  tempMonitor.update(AppConfig::DS18B20_CONV_TIME_MS);

  // 2. Ambil 1 jendela sampel getaran (100 ms, ~100 sampel per channel @ 1 kHz)
  piezoMonitor.sampleWindow(AppConfig::VIBRATION_WINDOW_MS, AppConfig::SAMPLE_INTERVAL_US);

  // Simpan nilai maksimum pada interval berjalan agar tidak ada pulsa yang terlewat
  for (uint8_t ch = 0; ch < 2; ch++) {
    const PiezoReading& r = piezoMonitor.getReading(ch);
    if (r.rmsMv > intervalStats.maxRmsMv[ch])         intervalStats.maxRmsMv[ch]     = r.rmsMv;
    if (r.rmsAdc > intervalStats.maxRmsAdc[ch])       intervalStats.maxRmsAdc[ch]    = r.rmsAdc;
    if (r.peakDeltaAdc > intervalStats.maxPeakDelta[ch]) intervalStats.maxPeakDelta[ch] = r.peakDeltaAdc;
    if (r.peakMv > intervalStats.maxPeakMv[ch])       intervalStats.maxPeakMv[ch]    = r.peakMv;
    if (r.nearRail)                                   intervalStats.anyNearRail[ch]  = true;

    if (r.peakDeltaAdc > sessionMaxPeakDelta[ch]) {
      sessionMaxPeakDelta[ch] = r.peakDeltaAdc;
    }
  }

  // 3. Cetak output sesuai mode
  if (plotterMode) {
    printPlotterSample();
    return;
  }

  const uint32_t now = millis();
  if (now - lastReportMs >= AppConfig::REPORT_INTERVAL_MS) {
    lastReportMs = now;
    printHumanReport();
    intervalStats.reset();
  }
}
