# Dokumentasi

[English](README.en.md) | Bahasa Indonesia

Dokumentasi proyek disusun mengikuti komponen agar panduan penggunaan, diagram, dan firmware mudah ditemukan.

| Dokumen | Isi |
|---|---|
| [README utama](../README.md) | Ringkasan sistem, mulai cepat, konfigurasi, penggunaan, skema Firestore, deployment, keamanan, dan troubleshooting |
| [Diagram alur sistem](diagrams/system-flow.svg) | Alur firmware sensor/simulasi → Firestore → dashboard → diagnosis |
| [Server LLM lokal](LLAMA_SERVER_SETUP.md) | Setup dan verifikasi server `llama.cpp`, Ollama, atau LM Studio |
| [Firmware ESP32-S3](../firmware%20esp32-s3/README.md) | Perbandingan kedua firmware dan persiapan umum |
| [Firmware sensor nyata](../firmware%20esp32-s3/Data%20Real-with%20sensor/README.md) | Wiring, sensor, sampling, perintah Serial, dan upload cloud |
| [Firmware simulasi](../firmware%20esp32-s3/Simulate-tanpa%20sensor/README.md) | Skenario data, kontrol Serial, agregasi, dan upload Firestore |

Setiap panduan utama tersedia dalam Bahasa Indonesia dan English. Gunakan template `secrets.example.h` untuk setup lokal; jangan menaruh kredensial pada dokumentasi atau commit.

