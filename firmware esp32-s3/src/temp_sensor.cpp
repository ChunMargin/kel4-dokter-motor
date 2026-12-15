#include "temp_sensor.h"
#include "config.h"

DualTempMonitor::DualTempMonitor(uint8_t pin1, uint8_t pin2)
    : _wire{OneWire(pin1), OneWire(pin2)},
      _sensors{DallasTemperature(&_wire[0]), DallasTemperature(&_wire[1])},
      _lastRequestMs(0),
      _lastRescanMs{0, 0},
      _conversionPending(false) {
  for (uint8_t ch = 0; ch < 2; ch++) {
    _readings[ch] = {false, NAN, NAN, NAN};
  }
}

void DualTempMonitor::begin(uint8_t resolutionBits) {
  for (uint8_t ch = 0; ch < 2; ch++) {
    _sensors[ch].begin();
    if (_sensors[ch].getDeviceCount() > 0) {
      _sensors[ch].setResolution(resolutionBits);
    }
    // Lakukan konversi pertama secara sinkron agar nilai awal valid (bukan 85.0 C)
    _sensors[ch].setWaitForConversion(true);
    _sensors[ch].requestTemperatures();
    readChannel(ch);

    // Setelah init, aktifkan mode asinkron agar loop() tidak pernah terblokir 750 ms
    _sensors[ch].setWaitForConversion(false);
  }

  // Mulai permintaan konversi asinkron berikutnya
  for (uint8_t ch = 0; ch < 2; ch++) {
    _sensors[ch].requestTemperatures();
  }
  _lastRequestMs     = millis();
  _conversionPending = true;
}

void DualTempMonitor::readChannel(uint8_t ch) {
  if (_sensors[ch].getDeviceCount() == 0) {
    // Scan ulang maks tiap 5 detik jika kabel belum dipasang agar tidak memblokir loop 30ms
    const uint32_t now = millis();
    if (now - _lastRescanMs[ch] >= 5000) {
      _lastRescanMs[ch] = now;
      _sensors[ch].begin();
      if (_sensors[ch].getDeviceCount() > 0) {
        _sensors[ch].setResolution(AppConfig::DS18B20_RESOLUTION_BITS);
        _sensors[ch].setWaitForConversion(false);
      }
    }
    if (_sensors[ch].getDeviceCount() == 0) {
      _readings[ch].connected = false;
      _readings[ch].tempC     = NAN;
      return;
    }
  }

  const float t = _sensors[ch].getTempCByIndex(0);
  // DS18B20 valid range: -55 C .. +125 C; DEVICE_DISCONNECTED_C = -127
  if (t == DEVICE_DISCONNECTED_C || isnan(t) || t < -55.0f || t > 125.0f) {
    _readings[ch].connected = false;
    _readings[ch].tempC     = NAN;
    return;
  }

  _readings[ch].connected = true;
  _readings[ch].tempC     = t;
  if (isnan(_readings[ch].minC) || t < _readings[ch].minC) {
    _readings[ch].minC = t;
  }
  if (isnan(_readings[ch].maxC) || t > _readings[ch].maxC) {
    _readings[ch].maxC = t;
  }
}

void DualTempMonitor::update(uint32_t convTimeMs) {
  const uint32_t now = millis();

  if (!_conversionPending) {
    for (uint8_t ch = 0; ch < 2; ch++) {
      _sensors[ch].requestTemperatures();
    }
    _lastRequestMs     = now;
    _conversionPending = true;
    return;
  }

  if (now - _lastRequestMs >= convTimeMs) {
    for (uint8_t ch = 0; ch < 2; ch++) {
      readChannel(ch);
      // Segera mulai konversi siklus berikutnya
      _sensors[ch].requestTemperatures();
    }
    _lastRequestMs     = now;
    _conversionPending = true;
  }
}

const TempReading& DualTempMonitor::getReading(uint8_t index) const {
  return _readings[(index < 2) ? index : 0];
}

float DualTempMonitor::getAverageTempC(bool* ok) const {
  float sum   = 0.0f;
  int   valid = 0;
  for (uint8_t ch = 0; ch < 2; ch++) {
    if (_readings[ch].connected && !isnan(_readings[ch].tempC)) {
      sum += _readings[ch].tempC;
      valid++;
    }
  }
  if (ok) {
    *ok = (valid > 0);
  }
  return (valid > 0) ? (sum / valid) : NAN;
}

float DualTempMonitor::getMaxTempC(bool* ok) const {
  float maxVal = NAN;
  bool  any    = false;
  for (uint8_t ch = 0; ch < 2; ch++) {
    if (_readings[ch].connected && !isnan(_readings[ch].tempC)) {
      if (!any || _readings[ch].tempC > maxVal) {
        maxVal = _readings[ch].tempC;
      }
      any = true;
    }
  }
  if (ok) {
    *ok = any;
  }
  return maxVal;
}

const char* DualTempMonitor::classifyTemp(float tempC, bool connected) {
  if (!connected || isnan(tempC)) {
    return "ERR";
  }
  if (tempC >= AppConfig::TEMP_HIGH_C) {
    return "PANAS";
  }
  if (tempC >= AppConfig::TEMP_WARN_C) {
    return "HANGAT";
  }
  return "NORMAL";
}
