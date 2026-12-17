# Industrial IoT Machine Health Monitoring — Kelompok 4

Sistem pemantauan kondisi motor listrik berbasis Industrial IoT dengan metode **Prescriptive Maintenance** menggunakan **Local LLaMA Server (LLM)**, **Firebase Firestore**, dan **ESP32-S3**.

## Struktur Repository

- **`firmware esp32-s3/`** — Project PlatformIO untuk mikrokontroler `ESP32-S3-DevKitC-1`: firmware sensor nyata ada di `Data Real-with sensor/`, sedangkan firmware simulasi tanpa sensor yang mengirim data demo ke Firestore ada di `Simulate-tanpa sensor/`.
- **Root (`src/`, `index.html`, `package.json`)** — Web App Dashboard (React + Vite + Tailwind CSS).
- **Konfigurasi Firebase (`firebase.json`, `firestore.rules`, `firestore.indexes.json`, `.firebaserc`)** — Konfigurasi Firestore & Firebase Hosting.

---

## 1. Menjalankan Web App Dashboard

```bash
npm install
cp .env.example .env.local   # atau salin manual menjadi .env.local di Windows
npm run dev
```

Buka `http://localhost:5173`.
- Tanpa konfigurasi Firebase, dashboard otomatis berjalan di **Mode Demo (7 Hari)** dengan 4 skenario uji (`Normal`, `Unbalance`, `Bearing`, `Overload`).
- Setelah membuat project di Firebase Console, isi variabel `VITE_FIREBASE_*` pada `.env.local` agar dashboard tersambung ke koleksi Firestore `daily_summary`.

---

## 2. Menghubungkan ke Local LLaMA Server (Di Komputer Server)

Saat repository ini di-clone di komputer yang menjalankan Local LLaMA Server:

### Opsi A — `llama.cpp` (`llama-server`, default port `8080` — Rekomendasi PC Server)
Pada PC server Linux dengan `systemd` + `llama-cli` (AMD RX 6600 Vulkan):
```bash
llama-cli start
llama-cli status
./scripts/check-llama.sh
```
Atau jalankan manual model GGUF:
```bash
./llama-server -m /path/to/model.gguf --host 127.0.0.1 --port 8080 -ngl 99
```
Dashboard sudah menyediakan proxy Vite di `/api/llm` → `http://127.0.0.1:8080`, sehingga tidak terkena error CORS saat menjalankan `npm run dev`. Untuk model *reasoning* seperti `Nemotron-3.5-Bolt-E4B`, gunakan `VITE_LLAMA_MAX_TOKENS=8192` (default) pada `.env.local` dan pastikan context size `llama-server` cukup besar jika *thinking* diaktifkan.

Panduan lengkap setup hardware, optimasi Vulkan, manajemen model, benchmark, dan troubleshooting tersedia di [`docs/LLAMA_SERVER_SETUP.md`](docs/LLAMA_SERVER_SETUP.md).

### Opsi B — Ollama (`port 11434`) / LM Studio (`port 1234`)
Ubah `VITE_LLAMA_PROXY_TARGET=http://127.0.0.1:11434` pada `.env.local` (atau langsung pilih preset **Ollama / LM Studio** di menu **Pengaturan Server** pada dashboard).

---

## 3. Deploy Firestore Rules & Firebase Hosting

1. Install Firebase CLI (jika belum ada):
   ```bash
   npm install -g firebase-tools
   firebase login
   ```
2. Ganti `your-firebase-project-id` di `.firebaserc` dengan Project ID Firebase Anda.
3. Build dan deploy:
   ```bash
   npm run build
   firebase deploy --only firestore,hosting
   ```

---

## 4. Kontrak Dokumen Firestore (`daily_summary`)

Setiap dokumen mewakili ringkasan harian (misalnya ID dokumen `2026-12-15`):

```json
{
  "date": "2026-12-15",
  "timestamp": "2026-12-15T23:59:00Z",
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
  "emergency_trip": false
}
```
