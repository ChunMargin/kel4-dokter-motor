# Firmware ESP32-S3 — Simulasi Tanpa Sensor

[English](README.en.md) | Bahasa Indonesia

Project PlatformIO ini menghasilkan data motor sintetis tanpa sensor fisik. Firmware mencetak sampel ke Serial Monitor, menghitung ringkasan harian, dan mengirimkannya ke koleksi Firestore `daily_summary`. Gunakan untuk menguji tampilan Firestore Live dan grafik dashboard; data yang dihasilkan **bukan pengukuran motor nyata**.

## Kebutuhan

- ESP32-S3-DevKitC-1 dan kabel USB.
- PlatformIO Core (`pio`) atau PlatformIO IDE di VS Code.
- Jaringan Wi-Fi dengan akses internet.
- Firebase project dengan Cloud Firestore aktif untuk upload cloud.

## Build, upload, dan monitor

1. Salin `include/secrets.example.h` menjadi `include/secrets.h`.
2. Isi SSID, kata sandi Wi-Fi, Firebase Project ID, dan Firebase Web API Key.
3. Buka folder ini sebagai project PlatformIO, pilih `esp32-s3-devkitc-1`, lalu build dan upload.
4. Buka Serial Monitor pada `115200` baud.

Perintah dari root repository:

```powershell
pio run -d "firmware esp32-s3\Simulate-tanpa sensor"
pio run -d "firmware esp32-s3\Simulate-tanpa sensor" -t upload
pio device monitor -d "firmware esp32-s3\Simulate-tanpa sensor" -b 115200
```

Port serial bisa dipilih di PlatformIO bila deteksi otomatis gagal. Firmware tetap menghasilkan dan mencetak data tanpa Wi-Fi, tetapi tidak dapat mengunggahnya ke Firestore.

## Pilih skenario

Ketik karakter berikut di Serial Monitor:

| Input | Skenario | Pola data |
|---|---|---|
| `1` | Normal | Nilai suhu, getaran, dan arus stabil |
| `2` | Unbalance | Getaran meningkat |
| `3` | Bearing | Suhu dan getaran meningkat |
| `4` | Overload | Suhu dan arus meningkat; trip aktif jika arus simulasi mencapai 3 A |
| `u` | Seed tujuh tanggal terakhir ke Firestore memakai skenario aktif |
| `h` | Tampilkan bantuan |

Firmware sampling setiap 5 detik. Setiap skenario bergerak melalui tujuh titik data dengan transisi sekitar 30 detik per tahap (sekitar tiga menit hingga titik terakhir), lalu mempertahankan kondisi terakhir. Memilih skenario baru mengulang progresi skenario dari awal.

Perintah `u` menulis satu sampel sintetis untuk setiap tanggal dari enam hari lalu hingga hari ini, berdasarkan tujuh titik skenario. Dokumen pada tanggal-tanggal itu ditulis ulang untuk field yang dikirim. Jalankan perintah ini hanya di project/test database yang sesuai.

## Koneksi Firestore dan agregasi

- Isi `include/secrets.h` berdasarkan template. Jangan commit file tersebut.
- Firmware memakai Wi-Fi, waktu NTP dengan offset WIB (UTC+7), dan Firebase Firestore REST API.
- Ringkasan tanggal berjalan dikirim sekitar setiap 60 detik ke `daily_summary`; ID dokumen adalah `YYYY-MM-DD`.
- Jika Wi-Fi terputus, firmware mencoba sambung kembali. Upload memerlukan internet, waktu NTP valid, Firebase Project ID/API Key, dan Firestore rules yang menerima data.
- Sampel dikumpulkan dalam RAM; siklus reboot menghapus agregat hari yang belum berhasil diunggah.

Skema dokumen mencakup `date`, `timestamp`, `t_avg`, `t_max`, `t1_avg`, `t2_avg`, `v_rms`, `v1_rms`, `v2_rms`, `i_avg`, `i_max`, `fan_pwm_avg`, `emergency_trip`, dan `sample_count`. Lihat [skema di README utama](../../README.md#skema-firestore).

## Jika tidak berfungsi

- **Wi-Fi gagal:** periksa SSID/password di secrets dan kekuatan sinyal; logika simulasi lokal tetap berjalan.
- **Firestore menolak upload:** periksa Project ID/API key, koneksi internet, rules, dan pesan HTTP pada Serial Monitor.
- **Tanggal belum tersedia / `u` dibatalkan:** tunggu sinkronisasi NTP setelah Wi-Fi terhubung.
- **Dashboard tidak berubah:** pastikan **Firestore Live** aktif, project web dan firmware sama, koleksi `daily_summary` terisi, dan listener tidak menampilkan error.

> Sama seperti project lain, firmware prototipe ini menggunakan TLS tanpa validasi sertifikat dan API key Firebase bukan autentikasi. Perketat akses serta verifikasi sertifikat sebelum digunakan di lingkungan produksi.
