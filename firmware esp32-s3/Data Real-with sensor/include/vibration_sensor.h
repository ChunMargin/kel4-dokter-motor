#pragma once

#include <Arduino.h>

/**
 * Hasil pengukuran satu channel sensor getaran piezo dalam satu jendela waktu.
 * Menggunakan AC-coupled RMS (mean-removed) agar pergeseran DC statis tidak terbaca
 * sebagai getaran palsu.
 */
struct PiezoReading {
  int      baselineAdc;     // Nilai DC rata-rata saat kalibrasi diam (ADC)
  int      baselineMv;      // Tegangan DC rata-rata saat kalibrasi diam (mV)
  int      noisePeakAdc;    // Simpangan puncak AC tertinggi saat kalibrasi diam (ADC)
  float    noiseRmsMv;      // Noise AC RMS saat kalibrasi diam (mV)

  int      meanAdc;         // Rata-rata DC pada jendela terakhir (ADC)
  int      minAdc;          // Nilai ADC terendah pada jendela terakhir
  int      maxAdc;          // Nilai ADC tertinggi pada jendela terakhir
  float    rmsAdc;          // Nilai AC RMS (terhadap meanAdc jendela)
  float    rmsMv;           // Nilai AC RMS dalam mV
  int      peakDeltaAdc;    // Simpangan puncak AC terbesar terhadap meanAdc jendela
  int      peakMv;          // Tegangan puncak absolut pada jendela terakhir (mV)
  uint16_t sampleCount;     // Jumlah sampel pada jendela terakhir
  bool     nearRail;        // True jika peakMv >= batas atas ADC
  bool     railClipping;    // True jika sinyal menyentuh 0 dan 4095 sekaligus (indikasi hum/gain berlebih)
};

/**
 * Mengelola akuisisi & kalibrasi 2 sensor piezo secara interleaved.
 */
class DualPiezoMonitor {
public:
  DualPiezoMonitor(uint8_t pin1, uint8_t pin2);

  // Konfigurasi resolusi & atenuasi ADC1 ESP32-S3
  void begin();

  // Kalibrasi baseline & noise floor AC saat sensor diam
  void calibrate();

  // Mengambil 1 jendela sampel (AC-coupled RMS, mean-removed) untuk kedua channel
  void sampleWindow(uint16_t windowMs, uint16_t sampleIntervalUs);

  // Mengembalikan hasil pengukuran terakhir untuk channel 0 (Piezo 1) atau 1 (Piezo 2)
  const PiezoReading& getReading(uint8_t index) const;

  // Klasifikasi intensitas getaran berdasarkan peakDeltaAdc terhadap noiseMarginAdc
  static const char* classifyLevel(int peakDeltaAdc, int noiseMarginAdc);

private:
  int readAdcClean(uint8_t pin) const;

  uint8_t      _pins[2];
  PiezoReading _readings[2];
};
