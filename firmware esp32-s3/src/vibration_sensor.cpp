#include "vibration_sensor.h"
#include "config.h"
#include <math.h>
#include <string.h>

namespace {
constexpr uint16_t MAX_WINDOW_SAMPLES = 256;
constexpr float MV_PER_ADC = AppConfig::ADC_VREF_APPROX_MV / 4095.0f;
} // namespace

DualPiezoMonitor::DualPiezoMonitor(uint8_t pin1, uint8_t pin2) {
  _pins[0] = pin1;
  _pins[1] = pin2;
  memset(_readings, 0, sizeof(_readings));
}

void DualPiezoMonitor::begin() {
  analogReadResolution(AppConfig::ADC_BITS);
  for (uint8_t ch = 0; ch < 2; ch++) {
    // Jangan panggil pinMode(INPUT) setelah analogSetPinAttenuation agar mode analog tetap utuh
    analogSetPinAttenuation(_pins[ch], ADC_11db);
  }
}

int DualPiezoMonitor::readAdcClean(uint8_t pin) const {
  // Dummy read untuk mengosongkan kapasitor Sample-and-Hold ADC setelah pindah channel (anti-crosstalk)
  (void)analogRead(pin);
  return analogRead(pin);
}

void DualPiezoMonitor::calibrate() {
  long sumAdc[2] = {0, 0};
  int  minAdc[2] = {4095, 4095};
  int  maxAdc[2] = {0, 0};

  // Buffer sementara untuk menghitung noise AC RMS sejati saat diam
  static int calBuf[2][AppConfig::CALIBRATION_SAMPLES];

  for (uint16_t i = 0; i < AppConfig::CALIBRATION_SAMPLES; i++) {
    for (uint8_t ch = 0; ch < 2; ch++) {
      int adc = readAdcClean(_pins[ch]);
      calBuf[ch][i] = adc;
      sumAdc[ch] += adc;
      if (adc < minAdc[ch]) minAdc[ch] = adc;
      if (adc > maxAdc[ch]) maxAdc[ch] = adc;
    }
    delay(AppConfig::CALIBRATION_DELAY_MS);
  }

  for (uint8_t ch = 0; ch < 2; ch++) {
    int avgAdc = static_cast<int>(sumAdc[ch] / AppConfig::CALIBRATION_SAMPLES);
    int avgMv  = static_cast<int>(avgAdc * MV_PER_ADC);

    double sumSq = 0.0;
    int maxDev   = 0;
    for (uint16_t i = 0; i < AppConfig::CALIBRATION_SAMPLES; i++) {
      int dev = abs(calBuf[ch][i] - avgAdc);
      sumSq += static_cast<double>(dev) * static_cast<double>(dev);
      if (dev > maxDev) {
        maxDev = dev;
      }
    }

    float noiseRmsAdc = sqrtf(static_cast<float>(sumSq / AppConfig::CALIBRATION_SAMPLES));

    _readings[ch].baselineAdc  = avgAdc;
    _readings[ch].baselineMv   = avgMv;
    _readings[ch].noisePeakAdc = maxDev;
    _readings[ch].noiseRmsMv   = noiseRmsAdc * MV_PER_ADC;
    _readings[ch].meanAdc      = avgAdc;
    _readings[ch].minAdc       = minAdc[ch];
    _readings[ch].maxAdc       = maxAdc[ch];
    _readings[ch].rmsAdc       = 0.0f;
    _readings[ch].rmsMv        = 0.0f;
    _readings[ch].peakDeltaAdc = 0;
    _readings[ch].peakMv       = avgMv;
    _readings[ch].sampleCount  = 0;
    _readings[ch].nearRail     = false;
    _readings[ch].railClipping = (minAdc[ch] <= 10 && maxAdc[ch] >= 4085);
  }
}

void DualPiezoMonitor::sampleWindow(uint16_t windowMs, uint16_t sampleIntervalUs) {
  int      samples[2][MAX_WINDOW_SAMPLES];
  long     sumAdc[2]  = {0, 0};
  int      minAdc[2]  = {4095, 4095};
  int      maxAdc[2]  = {0, 0};
  uint16_t count      = 0;

  const uint32_t startMs = millis();
  uint32_t nextTickUs    = micros();

  while ((millis() - startMs < windowMs) && (count < MAX_WINDOW_SAMPLES)) {
    uint32_t nowUs = micros();
    if (static_cast<int32_t>(nowUs - nextTickUs) < 0) {
      continue;
    }
    nextTickUs += sampleIntervalUs;
    if (static_cast<int32_t>(micros() - nextTickUs) >= 0) {
      nextTickUs = micros() + sampleIntervalUs;
    }

    for (uint8_t ch = 0; ch < 2; ch++) {
      int adc = readAdcClean(_pins[ch]);
      samples[ch][count] = adc;
      sumAdc[ch] += adc;
      if (adc < minAdc[ch]) minAdc[ch] = adc;
      if (adc > maxAdc[ch]) maxAdc[ch] = adc;
    }
    count++;
  }

  if (count == 0) {
    return;
  }

  // Hitung AC RMS sejati (mean-removed) terhadap rata-rata jendela saat ini
  for (uint8_t ch = 0; ch < 2; ch++) {
    int    meanAdc   = static_cast<int>(sumAdc[ch] / count);
    double sumSqAdc  = 0.0;
    int    peakDelta = 0;

    for (uint16_t i = 0; i < count; i++) {
      int dev = abs(samples[ch][i] - meanAdc);
      sumSqAdc += static_cast<double>(dev) * static_cast<double>(dev);
      if (dev > peakDelta) {
        peakDelta = dev;
      }
    }

    int peakMv = analogReadMilliVolts(_pins[ch]);
    int approxMaxMv = static_cast<int>(maxAdc[ch] * MV_PER_ADC);
    if (approxMaxMv > peakMv) {
      peakMv = approxMaxMv;
    }

    _readings[ch].meanAdc      = meanAdc;
    _readings[ch].minAdc       = minAdc[ch];
    _readings[ch].maxAdc       = maxAdc[ch];
    _readings[ch].rmsAdc       = sqrtf(static_cast<float>(sumSqAdc / count));
    _readings[ch].rmsMv        = _readings[ch].rmsAdc * MV_PER_ADC;
    _readings[ch].peakDeltaAdc = peakDelta;
    _readings[ch].peakMv       = peakMv;
    _readings[ch].sampleCount  = count;
    _readings[ch].nearRail     = (maxAdc[ch] >= 3950);
    _readings[ch].railClipping = (minAdc[ch] <= 10 && maxAdc[ch] >= 4085);
  }
}

const PiezoReading& DualPiezoMonitor::getReading(uint8_t index) const {
  return _readings[(index < 2) ? index : 0];
}

const char* DualPiezoMonitor::classifyLevel(int peakDeltaAdc, int noiseMarginAdc) {
  const int activeThreshold = max(AppConfig::PIEZO_THRESHOLD_HALUS_ADC, noiseMarginAdc + 20);
  if (peakDeltaAdc >= AppConfig::PIEZO_THRESHOLD_KERAS_ADC) {
    return "KERAS";
  }
  if (peakDeltaAdc >= AppConfig::PIEZO_THRESHOLD_SEDANG_ADC) {
    return "SEDANG";
  }
  if (peakDeltaAdc >= activeThreshold) {
    return "HALUS";
  }
  return "DIAM";
}
