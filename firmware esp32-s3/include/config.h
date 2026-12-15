#pragma once

#include <Arduino.h>

/**
 * ============================================================================
 * KONFIGURASI HARDWARE & PARAMETER SENSOR - KELOMPOK 4 (IIoT DOKTER MOTOR)
 * ============================================================================
 * Board target : ESP32-S3-DevKitC-1
 * Tahap saat ini: Akuisisi & kalibrasi 4 sensor (2 Piezo + 2 DS18B20)
 *
 * Catatan pemilihan GPIO ESP32-S3:
 *   - Hindari pin strapping: GPIO 0, 3, 45, 46
 *   - Hindari pin USB Native: GPIO 19, 20
 *   - Hindari pin Flash/PSRAM: GPIO 26..37
 *   - Gunakan ADC1 (GPIO 1..10) untuk analog agar tetap aman saat Wi-Fi aktif.
 */

namespace AppConfig {

// ------------------------- Pemetaan Pin GPIO --------------------------------
// 2x Sensor Getaran Piezo (ADC1 ESP32-S3)
// Rangkaian per sensor (Opsi 3):
//   (-) Piezo -> GND | R1 = 10 kOhm paralel (+ & -) | R2 = 1 kOhm seri ke GPIO
constexpr uint8_t PIEZO_1_PIN = 2;   // GPIO 2  (ADC1_CH1) - Piezo 1 (mis. sisi depan / bearing)
constexpr uint8_t PIEZO_2_PIN = 4;   // GPIO 4  (ADC1_CH3) - Piezo 2 (mis. sisi belakang / housing)

// 2x Sensor Suhu DS18B20 (1-Wire Digital, masing-masing pakai pull-up 4.7 kOhm ke 3.3V)
constexpr uint8_t DS18B20_1_PIN = 6; // GPIO 6  - Thermometer 1 (mis. bodi motor / bearing depan)
constexpr uint8_t DS18B20_2_PIN = 7; // GPIO 7  - Thermometer 2 (mis. stator / sisi belakang)

// Pin cadangan untuk tahap integrasi berikutnya (belum diaktifkan di tahap ini):
// constexpr uint8_t CURRENT_SENSOR_PIN = 5;  // GPIO 5 (ADC1_CH4)
// constexpr uint8_t FAN_PWM_PIN        = 15; // GPIO 15 (PWM DC Fan)
// constexpr uint8_t RELAY_PIN          = 16; // GPIO 16 (Emergency Cut-off)
// constexpr uint8_t BUZZER_PIN         = 17; // GPIO 17 (Alarm Buzzer)

// ------------------------- Konfigurasi Serial -------------------------------
constexpr uint32_t SERIAL_BAUD        = 115200;
constexpr uint32_t REPORT_INTERVAL_MS = 1000;   // Cetak ringkasan ke Serial tiap 1 detik
constexpr bool     DEFAULT_PLOTTER    = false;  // false = tabel rapi, true = CSV untuk Serial Plotter

// ------------------------- Konfigurasi Piezo (ADC & RMS) --------------------
constexpr uint8_t  ADC_BITS                 = 12;   // 0 - 4095
constexpr uint16_t CALIBRATION_SAMPLES      = 400;  // ~800 ms saat kalibrasi diam
constexpr uint16_t CALIBRATION_DELAY_MS     = 2;
constexpr uint16_t VIBRATION_WINDOW_MS      = 100;  // Jendela hitung RMS per batch (100 ms)
constexpr uint16_t SAMPLE_INTERVAL_US       = 1000; // Target 1 kHz per pasangan channel (1000 us)

// Ambang batas delta ADC di atas noise baseline (kalibrasi awal untuk R1 = 10 kOhm)
constexpr int PIEZO_THRESHOLD_HALUS_ADC  = 45;
constexpr int PIEZO_THRESHOLD_SEDANG_ADC = 350;
constexpr int PIEZO_THRESHOLD_KERAS_ADC  = 1200;
constexpr int PIEZO_OVER_LIMIT_MV        = 3000; // Peringatan sinyal mendekati batas atas ADC (~3.1-3.3V)

// ------------------------- Konfigurasi DS18B20 ------------------------------
constexpr uint8_t  DS18B20_RESOLUTION_BITS = 12;   // 9..12 bit (12 bit = 0.0625 C)
constexpr uint32_t DS18B20_CONV_TIME_MS    = 750;  // Waktu konversi maksimum untuk 12-bit
constexpr float    TEMP_WARN_C             = 40.0f; // Batas Normal -> Hangat/Waspada (sesuai rancangan)
constexpr float    TEMP_HIGH_C             = 50.0f; // Batas Panas (sesuai rancangan Fuzzy)

} // namespace AppConfig
