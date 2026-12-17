#pragma once

#include <Arduino.h>
#include <OneWire.h>
#include <DallasTemperature.h>

/**
 * Status & nilai pembacaan satu sensor suhu DS18B20.
 */
struct TempReading {
  bool  connected;  // True jika sensor terdeteksi & pembacaan valid
  float tempC;      // Suhu terakhir (Celcius)
  float minC;       // Suhu terendah sejak boot/reset
  float maxC;       // Suhu tertinggi sejak boot/reset
};

/**
 * Mengelola 2 sensor suhu DS18B20 pada 2 pin GPIO terpisah dengan konversi asinkron
 * (non-blocking) agar tidak mengganggu sampling getaran piezo.
 */
class DualTempMonitor {
public:
  DualTempMonitor(uint8_t pin1, uint8_t pin2);

  // Inisialisasi bus 1-Wire, atur resolusi, dan lakukan pembacaan awal
  void begin(uint8_t resolutionBits);

  // Dipanggil rutin di loop(); memicu dan mengambil hasil konversi tiap ~750 ms tanpa blocking
  void update(uint32_t convTimeMs);

  const TempReading& getReading(uint8_t index) const;
  float getAverageTempC(bool* ok = nullptr) const;
  float getMaxTempC(bool* ok = nullptr) const;
  static const char* classifyTemp(float tempC, bool connected);

private:
  void readChannel(uint8_t ch);

  OneWire           _wire[2];
  DallasTemperature _sensors[2];
  TempReading       _readings[2];
  uint32_t          _lastRequestMs;
  uint32_t          _lastRescanMs[2];
  bool              _conversionPending;
};
