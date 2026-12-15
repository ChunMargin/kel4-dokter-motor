#include "vibration_sensor.h"
#include "config.h"
#include <math.h>

DualPiezoMonitor::DualPiezoMonitor(uint8_t pin1, uint8_t pin2) {
  _pins[0] = pin1;
  _pins[1] = pin2;
  memset(_readings, 0, sizeof(_readings));
}

void DualPiezoMonitor::begin() {
  analogReadResolution(AppConfig::ADC_BITS);
  for (uint8_t ch = 0; ch < 2; ch++) {
    analogSetPinAttenuation(_pins[ch], ADC_11db);
    pinMode(_pins[ch], INPUT);
  }
}

void DualPiezoMonitor::calibrate() {
  long sumAdc[2] = {0, 0};
  long sumMv[2]  = {0, 0};
  int  minAdc[2] = {4095, 4095};
  int  maxAdc[2] = {0, 0};

  for (uint16_t i = 0; i < AppConfig::CALIBRATION_SAMPLES; i++) {
    for (uint8_t ch = 0; ch < 2; ch++) {
      int adc = analogRead(_pins[ch]);
      int mv  = analogReadMilliVolts(_pins[ch]);
      sumAdc[ch] += adc;
      sumMv[ch]  += mv;
      if (adc < minAdc[ch]) minAdc[ch] = adc;
      if (adc > maxAdc[ch]) maxAdc[ch] = adc;
    }
    delay(AppConfig::CALIBRATION_DELAY_MS);
  }

  for (uint8_t ch = 0; ch < 2; ch++) {
    int avgAdc = static_cast<int>(sumAdc[ch] / AppConfig::CALIBRATION_SAMPLES);
    int avgMv  = static_cast<int>(sumMv[ch] / AppConfig::CALIBRATION_SAMPLES);

    _readings[ch].baselineAdc  = avgAdc;
    _readings[ch].baselineMv   = avgMv;
    _readings[ch].noisePeakAdc = max(abs(maxAdc[ch] - avgAdc), abs(avgAdc - minAdc[ch]));
    _readings[ch].rmsAdc       = 0.0f;
    _readings[ch].rmsMv        = 0.0f;
    _readings[ch].peakDeltaAdc = 0;
    _readings[ch].peakMv       = avgMv;
    _readings[ch].sampleCount  = 0;
    _readings[ch].nearRail     = false;
  }
}

void DualPiezoMonitor::sampleWindow(uint16_t windowMs, uint16_t sampleIntervalUs) {
  double   sumSqAdc[2]  = {0.0, 0.0};
  double   sumSqMv[2]   = {0.0, 0.0};
  int      peakDelta[2] = {0, 0};
  int      peakMv[2]    = {0, 0};
  uint16_t count        = 0;

  const uint32_t startMs = millis();
  uint32_t nextTickUs    = micros();

  while (millis() - startMs < windowMs) {
    // Tunggu tick interval agar frekuensi sampling konsisten
    uint32_t nowUs = micros();
    if (static_cast<int32_t>(nowUs - nextTickUs) < 0) {
      continue;
    }
    nextTickUs += sampleIntervalUs;
    if (static_cast<int32_t>(micros() - nextTickUs) >= 0) {
      nextTickUs = micros() + sampleIntervalUs;
    }

    for (uint8_t ch = 0; ch < 2; ch++) {
      int adc = analogRead(_pins[ch]);
      int mv  = analogReadMilliVolts(_pins[ch]);

      int deltaAdc = abs(adc - _readings[ch].baselineAdc);
      int deltaMv  = abs(mv  - _readings[ch].baselineMv);

      sumSqAdc[ch] += static_cast<double>(deltaAdc) * static_cast<double>(deltaAdc);
      sumSqMv[ch]  += static_cast<double>(deltaMv) * static_cast<double>(deltaMv);

      if (deltaAdc > peakDelta[ch]) {
        peakDelta[ch] = deltaAdc;
      }
      if (mv > peakMv[ch]) {
        peakMv[ch] = mv;
      }
    }
    count++;
  }

  if (count == 0) {
    return;
  }

  for (uint8_t ch = 0; ch < 2; ch++) {
    _readings[ch].rmsAdc       = sqrtf(static_cast<float>(sumSqAdc[ch] / count));
    _readings[ch].rmsMv        = sqrtf(static_cast<float>(sumSqMv[ch] / count));
    _readings[ch].peakDeltaAdc = peakDelta[ch];
    _readings[ch].peakMv       = peakMv[ch];
    _readings[ch].sampleCount  = count;
    _readings[ch].nearRail     = (peakMv[ch] >= AppConfig::PIEZO_OVER_LIMIT_MV);
  }
}

const PiezoReading& DualPiezoMonitor::getReading(uint8_t index) const {
  return _readings[(index < 2) ? index : 0];
}

const char* DualPiezoMonitor::classifyLevel(int peakDeltaAdc, int noiseMarginAdc) {
  const int activeThreshold = max(AppConfig::PIEZO_THRESHOLD_HALUS_ADC, noiseMarginAdc + 15);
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
