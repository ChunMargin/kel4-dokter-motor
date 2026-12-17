# IIoT Machine Health Monitoring — Dokter Motor

**Dokumentasi:** Bahasa Indonesia | [English](README.en.md)

**Jenis proyek:** Prototipe pemantauan kondisi motor listrik dan pemeliharaan preskriptif

**Perangkat utama:** ESP32-S3, sensor piezoelektrik, DS18B20, Firebase Firestore, React, dan Vite

Dokter Motor mengumpulkan atau menyimulasikan data suhu dan getaran motor, merangkum data harian ke Firestore, lalu menampilkannya pada dashboard. Operator dapat meminta analisis kondisi tujuh hari terakhir dari server LLM lokal yang kompatibel dengan OpenAI, atau menggunakan analisis aturan offline.

> **Status prototipe:** firmware sensor nyata saat ini membaca dua piezo dan dua DS18B20, menampilkan data di Serial Monitor, dan mencoba sinkronisasi Firestore. Sensor arus, kipas, dan relay belum diimplementasikan; nilai arus/PWM yang dikirim firmware nyata masih nilai bawaan nol dan trip darurat tidak diukur. Gunakan firmware simulasi untuk mencoba skenario data dashboard. Hasil diagnosis AI adalah dukungan keputusan, bukan pengganti pemeriksaan teknisi atau perangkat proteksi keselamatan.

## Daftar isi

- [Alur sistem](#alur-sistem)
- [Fitur](#fitur)
- [Komponen dan dokumentasi](#komponen-dan-dokumentasi)
- [Mulai cepat: dashboard](#mulai-cepat-dashboard)
- [Menghubungkan Firebase](#menghubungkan-firebase)
- [Menjalankan firmware](#menjalankan-firmware)
- [Menggunakan dashboard](#menggunakan-dashboard)
- [Menyiapkan server LLM lokal](#menyiapkan-server-llm-lokal)
- [Skema Firestore](#skema-firestore)
- [Build dan deploy](#build-dan-deploy)
- [Keamanan dan batasan](#keamanan-dan-batasan)
- [Struktur repository](#struktur-repository)
- [Pemecahan masalah](#pemecahan-masalah)

## Alur sistem

<p align="center">
  <img src="docs/diagrams/system-flow.svg" alt="Flowchart alur sistem Dokter Motor dari sensor nyata atau simulator ESP32-S3, melalui Firestore ke dashboard, lalu ke analisis LLM lokal atau aturan offline." width="100%">
</p>

Diagram sumber berada di [`docs/diagrams/system-flow.svg`](docs/diagrams/system-flow.svg).

1. **Sumber telemetri:** firmware nyata membaca sensor suhu dan getaran; firmware simulasi menghasilkan empat skenario uji.
2. **Penyimpanan:** firmware simulasi dan firmware sensor nyata (setelah Wi-Fi, NTP, dan Firebase dikonfigurasi) menulis agregat harian ke `daily_summary`.
3. **Visualisasi:** dashboard menerima data Firestore secara real-time, atau menggunakan dataset demo lokal jika Firebase tidak diaktifkan / belum memiliki data.
4. **Diagnosis:** tombol diagnosis mengirim maksimal tujuh baris data ke server LLM lokal. Tombol **Simulasi Offline** menjalankan aturan lokal tanpa server LLM.
5. **Riwayat diagnosis:** saat Firebase dikonfigurasi, hasil diagnosis juga dicoba untuk disimpan ke `ai_diagnoses`.

## Fitur

- Dashboard untuk suhu, getaran RMS, arus, PWM kipas, dan status trip.
- Grafik tren tujuh hari serta tabel ringkasan harian.
- Empat skenario demo: normal, unbalance, bearing, dan overload.
- Pembacaan real-time Firestore melalui listener `daily_summary`.
- Analisis preskriptif berbasis LLM lokal melalui endpoint chat-completions yang kompatibel dengan OpenAI.
- Fallback diagnosis berbasis aturan yang dapat dipakai offline.
- Dua firmware ESP32-S3: akuisisi sensor nyata dan generator data tanpa sensor.

## Komponen dan dokumentasi

| Komponen | Fungsi | Panduan |
|---|---|---|
| Dashboard web | Antarmuka React + Vite, grafik tren, pengaturan LLM | Panduan ini |
| Firmware data nyata | 2× piezo + 2× DS18B20; Serial dan sinkronisasi ringkasan Firestore | [Panduan firmware](firmware%20esp32-s3/Data%20Real-with%20sensor/README.md) |
| Firmware simulasi | Data empat skenario, agregasi dan upload Firestore | [Panduan firmware simulasi](firmware%20esp32-s3/Simulate-tanpa%20sensor/README.md) |
| Folder firmware | Ringkasan pilihan firmware dan alur PlatformIO | [firmware esp32-s3/](firmware%20esp32-s3/README.md) |
| Server LLM lokal | Konfigurasi `llama.cpp`, Ollama, LM Studio, pengujian dan troubleshooting | [Panduan server LLM](docs/LLAMA_SERVER_SETUP.md) |
| Pusat dokumentasi | Indeks panduan dan diagram | [docs/](docs/README.md) |

Panduan terjemahan:

- [README in English](README.en.md)
- [Real-sensor firmware — English](firmware%20esp32-s3/Data%20Real-with%20sensor/README.en.md)
- [Simulation firmware — English](firmware%20esp32-s3/Simulate-tanpa%20sensor/README.en.md)
- [Firmware index — English](firmware%20esp32-s3/README.en.md)
- [Local LLM server — English](docs/LLAMA_SERVER_SETUP.en.md)

## Mulai cepat: dashboard

### Prasyarat

- Node.js 18 atau lebih baru dan npm.
- Browser modern.
- Firebase dan/atau server LLM hanya diperlukan untuk fitur cloud terkait; dashboard tetap dapat dijalankan dalam mode demo tanpa keduanya.

### Instalasi dan jalankan

```bash
npm install
npm run dev
```

Buka URL yang ditampilkan Vite, umumnya <http://localhost:5173>. Buat `.env.local` dari `.env.example` bila ingin mengubah pengaturan Firebase atau server LLM. Vite membaca ulang environment saat startup; mulai ulang `npm run dev` setelah mengubah file tersebut.

### Build lokal

```bash
npm run build
npm run preview
```

Hasil build berada di `dist/`.

## Menghubungkan Firebase

1. Buat project Firebase dan aktifkan Cloud Firestore.
2. Salin `.env.example` menjadi `.env.local`.
3. Isi variabel `VITE_FIREBASE_*` dari Firebase Console → **Project settings** → **General** → aplikasi web.
4. Pastikan rules yang diterapkan sesuai kebutuhan. Aturan contoh repository membolehkan pembacaan publik dan penulisan `daily_summary` tanpa autentikasi selama skema valid; aturan ini **hanya layak untuk prototipe**.
5. Jalankan ulang Vite. Dashboard memilih sumber **Firestore Live** secara otomatis ketika konfigurasi Firebase tersedia. Gunakan tombol **Mode Demo (7 Hari)** untuk kembali ke data lokal.

Variabel yang diperlukan untuk mengaktifkan koneksi:

```dotenv
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_PROJECT_ID=
```

Field lainnya (`AUTH_DOMAIN`, `STORAGE_BUCKET`, `MESSAGING_SENDER_ID`, `APP_ID`) dapat diisi dari konfigurasi aplikasi Firebase. `VITE_*` masuk ke bundle browser dan bukan tempat menyimpan kredensial rahasia.

Jika koleksi `daily_summary` kosong, dashboard memakai skenario demo terpilih sampai Firestore berisi dokumen. Untuk mengisi data uji dari UI, buka **Pengaturan Server → Seed Demo 7 Hari ke Firestore**. Aksi ini menulis ulang dokumen untuk tanggal demo yang dipilih.

### Koneksi Firestore dari firmware

Setiap project firmware memiliki direktori `include/` sendiri:

1. Salin `include/secrets.example.h` menjadi `include/secrets.h`.
2. Isi SSID, kata sandi Wi-Fi, Firebase Project ID, dan Firebase Web API Key.
3. Jangan commit `secrets.h`; `.gitignore` root mengabaikan kedua berkas firmware tersebut.
4. ESP32 perlu jaringan Wi-Fi yang dapat menjangkau Firestore dan waktu NTP yang sudah tersinkron.

Firmware berkomunikasi langsung dengan Firestore REST API. Implementasi prototipe memanggil `setInsecure()` untuk TLS dan API key Firebase bukan mekanisme otorisasi tulis. Terapkan autentikasi, validasi server-side, pembatasan akses, dan verifikasi sertifikat sebelum penggunaan produksi.

## Menjalankan firmware

Pasang PlatformIO Core (`pio`) atau ekstensi PlatformIO IDE di VS Code. Kedua project menargetkan **ESP32-S3-DevKitC-1** dengan framework Arduino. Buka folder firmware yang dipilih sebagai project PlatformIO atau gunakan perintah berikut dari root repository:

```powershell
pio run -d "firmware esp32-s3\Data Real-with sensor"
pio run -d "firmware esp32-s3\Simulate-tanpa sensor"
```

Unggah ke board dan buka Serial Monitor (`115200` baud):

```powershell
pio run -d "firmware esp32-s3\Data Real-with sensor" -t upload
pio device monitor -d "firmware esp32-s3\Data Real-with sensor" -b 115200
```

Ganti folder dengan `firmware esp32-s3\Simulate-tanpa sensor` untuk project simulasi. Port upload dapat ditentukan melalui pengaturan PlatformIO bila auto-detection tidak menemukan board. Perintah, pin, wiring, dan kontrol Serial lengkap ada pada README masing-masing firmware.

## Menggunakan dashboard

1. Jalankan dashboard dengan `npm run dev`.
2. Pilih **Mode Demo (7 Hari)** untuk dataset lokal. Pilih **Normal**, **Skenario A (Unbalance)**, **Skenario B (Bearing)**, atau **Skenario C (Overload)**.
3. Jika Firebase aktif, pilih **Firestore Live** untuk memantau tujuh dokumen bertanggal terbaru. Saat koleksi kosong, data demo ditampilkan sebagai fallback.
4. Periksa kartu KPI, grafik suhu/getaran/arus, dan tabel harian.
5. Klik **Diagnosa Kondisi Motor (AI)** untuk meminta diagnosis server LLM; atur endpoint dan model melalui **Pengaturan Server**.
6. Klik **Simulasi Offline** untuk melihat diagnosis lokal tanpa server LLM.
7. Jika Firebase aktif, pengisian demo dapat dilakukan melalui **Pengaturan Server → Seed Demo 7 Hari ke Firestore**. Diagnosis AI yang dihasilkan juga dicoba dicatat ke `ai_diagnoses`.

**Simulasi Offline bukan inferensi model:** hasilnya dibuat oleh aturan yang tertanam di aplikasi. Diagnosis AI membutuhkan endpoint model yang aktif serta format respons JSON yang dapat diproses aplikasi.

## Menyiapkan server LLM lokal

Dashboard mendukung server chat-completions yang kompatibel dengan OpenAI, misalnya `llama.cpp`, Ollama, dan LM Studio. Untuk pengembangan lokal, endpoint bawaan `/api/llm/v1/chat/completions` diteruskan oleh Vite ke `VITE_LLAMA_PROXY_TARGET`.

Contoh `.env.local` untuk `llama-server`:

```dotenv
VITE_LLAMA_PROXY_TARGET=http://127.0.0.1:8080
VITE_LLAMA_ENDPOINT=/api/llm/v1/chat/completions
VITE_LLAMA_MODEL=nama-model-yang-dimuat
VITE_LLAMA_API_KEY=
VITE_LLAMA_TEMPERATURE=0.15
VITE_LLAMA_MAX_TOKENS=8192
VITE_LLAMA_ENABLE_THINKING=false
```

Model harus sudah dimuat oleh server dan context window harus cukup untuk prompt serta output. Pengaturan endpoint, model, temperature, token maksimum, mode thinking, dan API key juga tersedia di modal **Pengaturan Server**; konfigurasi UI disimpan di `localStorage` browser.

> Proxy Vite hanya tersedia ketika menjalankan development server. Build statis yang di-host memerlukan endpoint LLM yang dapat dijangkau browser, konfigurasi CORS yang sesuai, dan pengamanan endpoint. Jangan menaruh API key privat dalam variabel `VITE_*` pada aplikasi publik.

Lihat [panduan server LLM](docs/LLAMA_SERVER_SETUP.md) untuk langkah pengaturan, pemeriksaan koneksi, dan pemecahan masalah. Pada Linux/macOS, skrip pemeriksaan tersedia melalui `./scripts/check-llama.sh`.

## Skema Firestore

Koleksi telemetry: `daily_summary`. ID dokumen yang digunakan firmware dan UI seed adalah tanggal `YYYY-MM-DD`. Contoh:

```json
{
  "date": "2026-12-15",
  "timestamp": "2026-12-15T23:59:00+07:00",
  "t_avg": 42.3,
  "t_max": 45.1,
  "t1_avg": 43.0,
  "t2_avg": 41.6,
  "v_rms": 148.5,
  "v1_rms": 162.0,
  "v2_rms": 135.0,
  "i_avg": 1.85,
  "i_max": 2.15,
  "fan_pwm_avg": 55,
  "emergency_trip": false,
  "sample_count": 120
}
```

| Field | Keterangan | Unit / tipe |
|---|---|---|
| `date` | Tanggal agregat dan biasanya ID dokumen | String `YYYY-MM-DD` |
| `timestamp` | Waktu pembaruan dokumen | String tanggal/waktu |
| `t_avg`, `t_max` | Rata-rata dan maksimum suhu valid | °C |
| `t1_avg`, `t2_avg` | Rata-rata suhu sensor 1 dan 2 | °C |
| `v_rms`, `v1_rms`, `v2_rms` | RMS getaran piezo agregat dan per sensor | mVrms |
| `i_avg`, `i_max` | Rata-rata dan maksimum arus | A |
| `fan_pwm_avg` | Rata-rata PWM kipas | Persen (0–100) |
| `emergency_trip` | Indikator trip pada periode agregasi | Boolean |
| `sample_count` | Jumlah sampel yang terakumulasi (firmware) | Integer |

`sample_count` dapat tidak ada pada data demo yang dibuat dashboard. Nilai arus, kipas, dan trip pada firmware sensor nyata belum berasal dari sensor/aktuator terpasang.

Koleksi opsional `ai_diagnoses` menyimpan `health_index`, `status`, `root_cause`, `action_items`, `model`, dan `created_at`.

## Build dan deploy

Build aplikasi:

```bash
npm run build
```

Deploy Hosting dan Firestore rules/indexes dengan Firebase CLI:

```bash
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only hosting,firestore
```

Periksa alias project Firebase sebelum deploy; `.firebaserc` dapat berisi placeholder. Firebase Hosting menyajikan `dist/`. `firebase deploy --only firestore` menerapkan rules dan indexes—rules bawaan harus terlebih dahulu diperketat untuk deployment publik.

## Keamanan dan batasan

- Jangan commit `.env.local`, `include/secrets.h`, service-account key, atau kredensial lainnya. Jika kredensial pernah masuk ke commit atau log, anggap bocor dan rotasi.
- `.env.example` hanya berisi template; semua variabel `VITE_*` terekspos ke browser.
- Rules contoh mengizinkan pembacaan tanpa autentikasi dan menerima penulisan harian yang memenuhi validasi dasar. Jangan deploy rules tersebut sebagai kontrol akses produksi.
- Firmware memakai TLS tanpa validasi sertifikat (`setInsecure()`); data dapat rentan terhadap intersepsi jaringan.
- Firmware real belum membaca arus, mengendalikan kipas/relay, atau menghasilkan trip; nilai-nilai tersebut bukan hasil pengukuran hardware.
- Piezo menghasilkan magnitudo mVrms prototipe; jangan menganggapnya langsung setara dengan standar getaran industri tanpa kalibrasi dan instrumentasi yang sesuai.
- Diagnosis berbasis model dan ambang prototipe bersifat indikatif. Validasi kondisi motor dan prosedur keselamatan dengan teknisi berwenang.

## Struktur repository

```text
.
├── docs/
│   ├── diagrams/system-flow.svg
│   ├── LLAMA_SERVER_SETUP.md
│   └── LLAMA_SERVER_SETUP.en.md
├── firmware esp32-s3/
│   ├── Data Real-with sensor/
│   └── Simulate-tanpa sensor/
├── scripts/                    # Pemeriksaan / helper server LLM
├── src/
│   ├── components/             # Dashboard, grafik, dan modal konfigurasi
│   ├── config/                 # Integrasi Firebase
│   ├── data/                   # Dataset demo 7 hari
│   └── services/               # Firestore dan adapter LLM
├── firebase.json
├── firestore.rules
├── index.html
├── package.json
├── vite.config.js
├── README.md
└── README.en.md
```

## Pemecahan masalah

| Gejala | Yang perlu diperiksa |
|---|---|
| `npm run dev` gagal | Versi Node.js/npm dan apakah `npm install` selesai tanpa error. |
| Firestore Live tidak aktif | Isi `VITE_FIREBASE_API_KEY` dan `VITE_FIREBASE_PROJECT_ID`, lalu mulai ulang Vite. |
| Firestore gagal membaca/menulis | Periksa project yang dipilih, status Firestore, rules, dan pesan error di dashboard/Serial Monitor. |
| Dashboard tetap menampilkan demo | Firestore belum dikonfigurasi, koleksi kosong, atau belum ada pembaruan listener. |
| LLM tidak merespons | Pastikan server hidup, model sudah dimuat, endpoint benar, context/token cukup, dan CORS sesuai. Di lokal gunakan endpoint proxy `/api/llm/...`. |
| Piezo bising atau nilai jenuh | Periksa rangkaian, ground, resistor, noise floor; jalankan kalibrasi ulang saat sensor diam. |
| DS18B20 tidak terdeteksi | Periksa GPIO, wiring 1-Wire, resistor pull-up 4.7 kΩ, dan Serial Monitor. |
