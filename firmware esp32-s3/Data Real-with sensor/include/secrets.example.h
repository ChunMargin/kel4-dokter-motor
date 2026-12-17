#pragma once

/**
 * ============================================================================
 * TEMPLATE KREDENSIAL WI-FI & FIREBASE (JANGAN COMMITsecrets.h KE GITHUB!)
 * ============================================================================
 * Cara pakai:
 *   1. Salin file ini menjadi "secrets.h" di folder yang sama:
 *      firmware esp32-s3/include/secrets.h
 *   2. Isi SSID Wi-Fi, Password Wi-Fi, Firebase Project ID, dan Firebase Web API Key.
 *      (File secrets.h sudah otomatis diabaikan oleh .gitignore di root repo.)
 */

#define SECRET_WIFI_SSID       "NAMA_WIFI_KAMU"
#define SECRET_WIFI_PASSWORD   "PASSWORD_WIFI_KAMU"

// Ambil dari Firebase Console -> Project Settings (General)
#define SECRET_FIREBASE_PROJECT_ID "your-firebase-project-id"
#define SECRET_FIREBASE_API_KEY    "your-firebase-web-api-key"
