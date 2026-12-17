# Firmware ESP32-S3

[English](README.en.md) | Bahasa Indonesia

Folder ini berisi dua project PlatformIO untuk board **ESP32-S3-DevKitC-1**:

| Project | Gunakan untuk | Dokumentasi |
|---|---|---|
| `Data Real-with sensor/` | Akuisisi dua sensor piezo dan dua sensor suhu DS18B20. Membaca dan mengagregasi data, mencetak event ke Serial, serta mencoba sinkronisasi Firestore bila kredensial tersedia. | [README firmware sensor nyata](Data%20Real-with%20sensor/README.md) |
| `Simulate-tanpa sensor/` | Pengujian end-to-end tanpa sensor: menghasilkan skenario motor dan menulis ringkasan ke `daily_summary`. | [README firmware simulasi](Simulate-tanpa%20sensor/README.md) |

## Persiapan umum

- Pasang PlatformIO Core (`pio`) atau ekstensi PlatformIO IDE pada VS Code.
- Setiap subfolder firmware adalah project terpisah; buka subfolder yang dipilih, bukan folder `firmware esp32-s3/` sebagai satu project.
- Buat file `include/secrets.h` dari `include/secrets.example.h` hanya untuk project yang perlu Wi-Fi/Firestore. Setiap project memiliki file secrets sendiri.
- Jangan commit `secrets.h`; gunakan template yang disediakan dan periksa `git status` sebelum melakukan commit.
- Kedua project memakai Serial Monitor `115200` baud. Pilih port upload yang sesuai bila PlatformIO tidak mendeteksinya otomatis.

Build dari root repository:

```powershell
pio run -d "firmware esp32-s3\Data Real-with sensor"
pio run -d "firmware esp32-s3\Simulate-tanpa sensor"
```

Pilih dokumentasi project sebelum wiring, upload, atau mencoba perintah Serial. Firmware sensor nyata belum membaca sensor arus dan belum mengendalikan kipas maupun relay.

