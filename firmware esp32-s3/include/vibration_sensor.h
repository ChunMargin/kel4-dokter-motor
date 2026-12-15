#pragma once

#include <Arduino.h>

/**
 * Hasil pengukuran satu channel sensor getaran piezo dalam satu jendela waktu.
 */
struct PiezoReading {
  int      baselineAdc;     // Nilai ADC rata-rata saat diam (kalibrasi)
  int      baselineMv;      // Tegangan baseline saat diam (mV)
  int      noisePeakAdc;    // Lonjakan ADC tertinggi saat kalibrasi diam
  float    rmsAdc;          // Nilai RMS deviasi ADC terhadap baseline
  float    rmsMv;           // Nilai RMS deviasi tegangan terhadap baseline (mV)
  int      peakDeltaAdc;    // Lonjakan puncak terbesar terhadap baseline pada jendela terakhir
  int      peakMv;          // Tegangan puncak absolut pada jendela terakhir (mV)
  uint16_t sampleCount;     // Jumlah sampel yang terkumpul pada jendela terakhir
  bool     nearRail;        // True jika peakMv >= batas atas ADC
};

/**
 * Mengelola akuisisi & kalibrasi 2 sensor piezo secara interleaved (simultan dalam 1 jendela).
 */
class DualPiezoMonitor {
public:
  DualPiezoMonitor(uint8_t pin1, uint8_t pin2);

  // Konfigurasi resolusi & atenuasi ADC1 ESP32-S3
  void begin();

  // Kalibrasi baseline kedua sensor saat motor/sensor dalam kondisi diam
  void calibrate();

  // Mengambil 1 jendela sampel (AppConfig::VIBRATION_WINDOW_MS) untuk kedua channel bersamaan
  void sampleWindow(uint16_t windowMs, uint16_t sampleIntervalUs);

  // Mengembalikan hasil pengukuran terakhir untuk channel 0 (Piezo 1) atau 1 (Piezo 2)
  const PiezoReading& getReading(uint8_t index) const;

  // Klasifikasi intensitas getaran berdasarkan peakDeltaAdc terhadap baseline
  static const char* classifyLevel(int peakDeltaAdc, int noiseMarginAdc);

private:
  uint8_t      _pins[2];
  PiezoReading _readings[2];
};
