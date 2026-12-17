# Firmware ESP32-S3 — Data Real dengan Sensor

[English](README.en.md) | Bahasa Indonesia

Firmware PlatformIO ini membaca **dua sensor piezoelektrik** untuk getaran dan **dua DS18B20** untuk suhu. Pembacaan ditampilkan pada Serial Monitor dan diakumulasikan menjadi ringkasan harian. Jika Wi-Fi, NTP, dan Firebase dikonfigurasi, ringkasan dikirim ke koleksi Firestore `daily_summary`.

> **Batas implementasi:** sensor arus, kipas, relay pemutus, dan buzzer belum diaktifkan. Parameter arus/PWM yang tercatat memakai nilai default `0`; `emergency_trip` tetap `false`. Firmware ini bukan sistem proteksi motor.

## Kebutuhan

- ESP32-S3-DevKitC-1.
- 2× piezoelektrik dengan rangkaian pembagi/bias yang aman untuk ADC 3.3 V.
- 2× DS18B20 dan resistor pull-up 4.7 kΩ untuk setiap jalur 1-Wire.
- PlatformIO Core atau PlatformIO IDE.
- Wi-Fi, Firebase project/Firestore, dan kredensial Firebase hanya jika ingin upload cloud.

## Peta pin dan wiring

| Sinyal | GPIO ESP32-S3 | Keterangan |
|---|---:|---|
| Piezo 1 | GPIO 2 (ADC1) | Kanal getaran pertama |
| Piezo 2 | GPIO 4 (ADC1) | Kanal getaran kedua |
| DS18B20 1 | GPIO 6 | Bus 1-Wire khusus sensor pertama |
| DS18B20 2 | GPIO 7 | Bus 1-Wire khusus sensor kedua |

Untuk masing-masing DS18B20, hubungkan jalur data ke GPIO terkait dan pasang pull-up 4.7 kΩ dari data ke 3.3 V. Pastikan GND sensor dan ESP32 tersambung.

Piezo adalah elemen analog: gunakan rangkaian conditioning yang sesuai, batasi tegangan pin ADC agar tidak melampaui rentang board, dan ikuti skema rangkaian tim. Contoh konfigurasi source mengasumsikan R1 10 kΩ paralel pada piezo dan R2 1 kΩ seri ke GPIO. Jangan hubungkan piezo mentah ke GPIO tanpa memastikan tegangan transien aman.

## Build, upload, dan Serial Monitor

Buka folder ini di PlatformIO IDE, pilih environment `esp32-s3-devkitc-1`, lalu **Build**, **Upload**, dan **Monitor** pada `115200` baud. Atau jalankan dari root repository:

```powershell
pio run -d "firmware esp32-s3\Data Real-with sensor"
pio run -d "firmware esp32-s3\Data Real-with sensor" -t upload
pio device monitor -d "firmware esp32-s3\Data Real-with sensor" -b 115200
```

Set port serial melalui pengaturan PlatformIO jika port tidak terdeteksi otomatis. Opsi `ARDUINO_USB_MODE` dan `ARDUINO_USB_CDC_ON_BOOT` di `platformio.ini` hanya perlu dipertimbangkan jika menggunakan USB Native dan Serial Monitor kosong.

Saat boot, firmware mencoba memulai Wi-Fi/NTP bila secrets tersedia, mengkalibrasi baseline piezo selama sekitar 0,8 detik, dan memeriksa DS18B20. Letakkan sensor piezo dalam kondisi diam saat kalibrasi.

## Perintah Serial

Kirim karakter melalui Serial Monitor; akhiran baris diabaikan.

| Perintah | Fungsi |
|---|---|
| `h` | Tampilkan bantuan dan peta pin |
| `c` | Kalibrasi ulang baseline dan noise floor piezo; pastikan sensor diam selama proses |
| `d` | Aktif/nonaktifkan diagnostik Min/Mean/Max ADC dan RMS setiap sekitar 300 ms |
| `p` | Aktif/nonaktifkan CSV untuk Arduino Serial Plotter; output sampel sekitar setiap 30 ms |
| `u` | Paksa upload ringkasan hari ini; butuh Wi-Fi, NTP, dan Firebase. Jika suhu belum valid, perintah uji ini dapat memakai suhu fallback 0 °C |
| `r` | Reset statistik puncak sesi yang ditampilkan |

Mode `d` dan `p` saling menonaktifkan. Mode default event-driven menampilkan perubahan getaran/suhu dan heartbeat periodik lima detik.

## Pemrosesan data

- Piezo menggunakan ADC 12-bit dan jendela sampling sekitar 30 ms. RMS dihitung setelah rata-rata DC jendela dikurangi; satuan keluaran adalah **mVrms prototipe**.
- Baseline/noise floor piezo dikalibrasi saat boot dan dapat dikalibrasi ulang dengan `c`.
- DS18B20 menggunakan resolusi 12-bit dan pembacaan konversi asinkron (sekitar 750 ms).
- Sampel suhu valid dan RMS kedua piezo diakumulasikan dalam RAM untuk tanggal lokal WIB.
- Sinkronisasi Firestore berjalan kira-kira setiap 60 detik. Ringkasan akhir hari dicoba dikirim ketika firmware mendeteksi pergantian tanggal. Data agregasi disimpan di RAM; reboot menghapus sampel yang belum tersinkron.
- Upload berkala melewati ringkasan jika belum ada pembacaan suhu valid. Perintah manual `u` mengizinkan nilai suhu fallback `0 °C` untuk pengujian koneksi.

## Konfigurasi Wi-Fi dan Firestore

1. Salin `include/secrets.example.h` menjadi `include/secrets.h`.
2. Isi `SECRET_WIFI_SSID`, `SECRET_WIFI_PASSWORD`, `SECRET_FIREBASE_PROJECT_ID`, dan `SECRET_FIREBASE_API_KEY`.
3. Pastikan Firestore aktif dan rules menerima dokumen `daily_summary` sesuai skema.
4. Build dan upload ulang setelah mengubah kredensial.

Tanpa konfigurasi Wi-Fi, pengukuran sensor tetap tampil di Serial, tetapi tidak dikirim ke cloud. Waktu NTP diperlukan untuk membentuk tanggal dokumen `YYYY-MM-DD` dan timestamp WIB. Perintah `u` dapat digunakan untuk menguji upload setelah waktu dan koneksi siap.

Contoh field dokumen:

`date`, `timestamp`, `t_avg`, `t_max`, `t1_avg`, `t2_avg`, `v_rms`, `v1_rms`, `v2_rms`, `i_avg`, `i_max`, `fan_pwm_avg`, `emergency_trip`, `sample_count`.

Lihat [README utama](../../README.md#skema-firestore) untuk arti field. Implementasi memakai Firestore REST API dengan `WiFiClientSecure::setInsecure()`; jangan gunakan konfigurasi ini sebagai koneksi produksi tanpa autentikasi dan validasi sertifikat TLS yang benar.

## Diagnostik sensor

- **DS18B20 `ERR`:** periksa GPIO 6/7, suplai, ground, sambungan data, dan pull-up 4.7 kΩ.
- **Piezo noise tinggi saat diam:** periksa ground, kabel yang mengambang, interferensi, dan rangkaian conditioning. Jalankan `c` ketika kondisi stabil.
- **ADC mendekati rail / clipping:** kurangi penguatan dan pastikan tegangan masukan selalu dalam rentang ADC ESP32-S3.
- **Serial kosong:** pastikan baud `115200`, port yang benar, dan jenis USB yang digunakan; lihat catatan USB Native pada `platformio.ini`.
- **Upload Firestore gagal:** periksa Wi-Fi, waktu NTP, project ID/API key, koneksi internet, dan Firestore rules.

## Struktur project

```text
Data Real-with sensor/
├── include/       # konfigurasi, kredensial lokal, dan antarmuka sensor/cloud
├── src/           # main.cpp, pembaca sensor, dan sinkronisasi Firestore
├── platformio.ini
└── README.md
```

