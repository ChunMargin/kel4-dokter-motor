# Firmware Simulasi ESP32-S3 (tanpa sensor)

Firmware PlatformIO ini menghasilkan data suhu, getaran, arus, dan PWM kipas
secara lokal, lalu mengirim agregat harian ke koleksi Firestore
`daily_summary`. Tidak memerlukan sensor atau library sensor.

## Konfigurasi

1. Salin `include/secrets.example.h` menjadi `include/secrets.h`.
2. Isi SSID/password Wi-Fi dan Firebase Project ID/API Key.
3. Pastikan Firestore Rules mengizinkan `create` dan `update` pada
   `daily_summary`.
4. Buka folder ini di PlatformIO, pilih board ESP32-S3-DevKitC-1, lalu build
   dan upload.
5. Buka Serial Monitor pada 115200 baud. Simulasi mengirim ringkasan setiap
   60 detik setelah Wi-Fi dan waktu NTP tersedia.

`secrets.h` berisi kredensial privat; jangan commit file tersebut.

## Skenario melalui Serial Monitor

Kirim salah satu karakter berikut:

- `1`: normal
- `2`: unbalance (getaran meningkat)
- `3`: bearing (suhu dan getaran meningkat)
- `4`: overload (suhu dan arus meningkat)
- `u`: timpa/tulis tujuh dokumen harian terakhir memakai data dummy skenario aktif
- `h`: tampilkan bantuan

Setiap skenario bergerak melalui tujuh titik data dengan interval 30 detik,
kemudian mempertahankan kondisi terakhir. Agregat harian diperbarui setiap
menit pada dokumen dengan ID tanggal lokal WIB (`YYYY-MM-DD`).
Perintah `u` memakai tujuh titik data skenario yang sedang aktif untuk
mengisi tujuh tanggal terakhir (termasuk hari ini); setiap dokumen berisi satu
sampel dummy dan menggantikan field ringkasan pada dokumen tanggal tersebut.

## Bentuk data Firestore

Dokumen mengikuti skema dashboard: `date`, `timestamp`, `t_avg`, `t_max`,
`t1_avg`, `t2_avg`, `v_rms`, `v1_rms`, `v2_rms`, `i_avg`, `i_max`,
`fan_pwm_avg`, `emergency_trip`, dan `sample_count`.
