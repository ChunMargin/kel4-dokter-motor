#pragma once

#include <Arduino.h>

// Muat kredensial lokal jika file include/secrets.h sudah dibuat
#if __has_include("secrets.h")
  #include "secrets.h"
#endif

#ifndef SECRET_WIFI_SSID
  #define SECRET_WIFI_SSID ""
#endif
#ifndef SECRET_WIFI_PASSWORD
  #define SECRET_WIFI_PASSWORD ""
#endif
#ifndef SECRET_FIREBASE_PROJECT_ID
  #define SECRET_FIREBASE_PROJECT_ID ""
#endif
#ifndef SECRET_FIREBASE_API_KEY
  #define SECRET_FIREBASE_API_KEY ""
#endif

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
constexpr uint32_t SERIAL_BAUD             = 115200;
constexpr uint32_t HEARTBEAT_INTERVAL_MS   = 5000;  // Ringkasan saat diam tiap 5 detik (0 = hanya cetak saat ada event)
constexpr bool     DEFAULT_PLOTTER         = false; // false = event-driven responsif, true = CSV tiap 30ms untuk Plotter

// ------------------------- Konfigurasi Piezo (ADC & RMS) --------------------
constexpr uint8_t  ADC_BITS                 = 12;     // 0 - 4095
constexpr float    ADC_VREF_APPROX_MV       = 3100.0f;// Perkiraan full-scale ADC_11db ESP32-S3 (mV)
constexpr uint16_t CALIBRATION_SAMPLES      = 400;    // ~800 ms saat kalibrasi diam
constexpr uint16_t CALIBRATION_DELAY_MS     = 2;
constexpr uint16_t VIBRATION_WINDOW_MS      = 30;     // Jendela respons cepat (30 ms)
constexpr uint16_t SAMPLE_INTERVAL_US       = 500;    // 2 kHz per pasangan channel (500 us)
constexpr uint32_t PIEZO_EVENT_DEBOUNCE_MS  = 120;    // Jeda minimum antar event ketukan agar 1 ketukan tidak double-print
constexpr float    PIEZO_RMS_CHANGE_MV      = 20.0f;  // Selisih AC RMS (mV) minimum untuk memicu update instan

// Ambang batas delta AC ADC di atas noise baseline diam (kalibrasi awal untuk R1 = 10 kOhm)
constexpr int PIEZO_THRESHOLD_HALUS_ADC  = 45;
constexpr int PIEZO_THRESHOLD_SEDANG_ADC = 350;
constexpr int PIEZO_THRESHOLD_KERAS_ADC  = 1200;
constexpr int PIEZO_OVER_LIMIT_MV        = 3000; // Peringatan sinyal mendekati batas atas ADC (~3.1-3.3V)

// ------------------------- Konfigurasi DS18B20 ------------------------------
constexpr uint8_t  DS18B20_RESOLUTION_BITS  = 12;    // 9..12 bit (12 bit = 0.0625 C)
constexpr uint32_t DS18B20_CONV_TIME_MS     = 750;   // Waktu konversi maksimum untuk 12-bit
constexpr float    TEMP_CHANGE_THRESHOLD_C  = 0.25f; // Cetak instan jika suhu berubah >= 0.25 C
constexpr float    TEMP_WARN_C              = 40.0f; // Batas Normal -> Hangat/Waspada (sesuai rancangan)
constexpr float    TEMP_HIGH_C              = 50.0f; // Batas Panas (sesuai rancangan Fuzzy)

// ------------------------- Konfigurasi Wi-Fi, NTP & Firestore ---------------
constexpr bool     ENABLE_CLOUD_SYNC          = true;
constexpr uint32_t WIFI_CONNECT_TIMEOUT_MS    = 8000;   // Batas tunggu Wi-Fi saat boot agar sensor tetap jalan jika offline
constexpr uint32_t WIFI_RECONNECT_INTERVAL_MS = 15000;  // Coba sambung ulang tiap 15 detik jika terputus
constexpr long     NTP_GMT_OFFSET_SEC         = 7L * 3600L; // WIB (UTC+7)
constexpr int      NTP_DAYLIGHT_OFFSET_SEC    = 0;
constexpr uint32_t FIRESTORE_SYNC_INTERVAL_MS = 60000;  // Upload ringkasan harian tiap 60 detik (ubah ke 300000 untuk 5 menit)
constexpr char     FIRESTORE_COLLECTION[]     = "daily_summary";

} // namespace AppConfig
