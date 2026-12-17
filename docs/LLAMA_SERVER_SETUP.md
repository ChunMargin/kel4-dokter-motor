# Panduan Server LLM Lokal

[English](LLAMA_SERVER_SETUP.en.md) | Bahasa Indonesia

Dokumen ini menjelaskan koneksi dashboard ke server model bahasa lokal melalui API chat-completions yang kompatibel dengan OpenAI. Pilih salah satu backend—`llama.cpp`, Ollama, atau LM Studio—dan jalankan server model pada komputer yang dapat dijangkau browser/dashboard.

## Arsitektur koneksi

Saat development, endpoint bawaan melewati proxy Vite untuk menghindari CORS:

```text
Browser → React dashboard (/api/llm/v1/chat/completions)
        → Vite proxy (VITE_LLAMA_PROXY_TARGET)
        → server LLM (/v1/chat/completions)
```

Proxy menghapus prefix `/api/llm` dari path sebelum meneruskan request. Proxy ini hanya ada pada `npm run dev`, bukan pada build statis yang di-deploy.

## Prasyarat

- Dashboard dijalankan dari root repository (`npm run dev`).
- Backend LLM dijalankan dan model sudah dimuat.
- API backend menerima `POST /v1/chat/completions`, daftar model melalui `GET /v1/models`, dan respons JSON yang kompatibel dengan OpenAI.
- Context window cukup untuk system prompt dan data historis (hingga tujuh hari) beserta completion.

## Pilih backend

| Backend | Alamat lokal umum | Catatan |
|---|---|---|
| `llama.cpp` (`llama-server`) | `http://127.0.0.1:8080` | Pastikan model GGUF telah dimuat oleh `llama-server`. |
| Ollama OpenAI-compatible API | `http://127.0.0.1:11434` | Model harus tersedia di Ollama; gunakan nama model yang terdaftar. |
| LM Studio local server | `http://127.0.0.1:1234` | Aktifkan Local Server dan muat model di LM Studio. |

Port dan cara mengaktifkan server dapat berbeda menurut instalasi; gunakan alamat yang benar-benar dilaporkan backend.

## Konfigurasi dashboard

### Cara mudah: pengaturan dalam dashboard

1. Jalankan `npm run dev` dan buka **Pengaturan Server**.
2. Pilih preset `llama.cpp (:8080 proxy)`, `Ollama (:11434)`, atau `LM Studio (:1234)`.
3. Klik **Test Koneksi LLaMA**. Jika berhasil dan endpoint menyediakan daftar model, pilih model yang dimuat.
4. Atur temperature dan jumlah token. Pilih mode thinking sesuai kemampuan server/model; untuk model reasoning, nonaktifkan jika konten JSON kosong atau token habis.
5. Simpan pengaturan, lalu jalankan diagnosis dari panel dashboard.

Pengaturan UI disimpan di browser `localStorage` dengan key `kel4_llama_settings_v2`. Pengaturan yang disimpan dapat tetap mengesampingkan `.env.local`; pilih preset dan simpan kembali bila endpoint lama masih digunakan.

### Melalui `.env.local`

Salin `.env.example` sebagai `.env.local`, lalu atur contoh konfigurasi `llama.cpp`:

```dotenv
VITE_LLAMA_PROXY_TARGET=http://127.0.0.1:8080
VITE_LLAMA_ENDPOINT=/api/llm/v1/chat/completions
VITE_LLAMA_MODEL=nama-model-yang-dimuat
VITE_LLAMA_API_KEY=
VITE_LLAMA_TEMPERATURE=0.15
VITE_LLAMA_MAX_TOKENS=8192
VITE_LLAMA_ENABLE_THINKING=false
```

Mulai ulang Vite setelah file diubah. Untuk Ollama atau LM Studio, gunakan preset UI atau sesuaikan endpoint/target dengan instalasi yang digunakan. Jangan set `VITE_LLAMA_ENDPOINT` ke alamat lokal langsung jika browser akan menolak request karena CORS; gunakan proxy saat development.

### Arti pengaturan

| Variabel / UI | Tujuan |
|---|---|
| `VITE_LLAMA_PROXY_TARGET` | Origin server upstream untuk proxy Vite `/api/llm`. |
| `VITE_LLAMA_ENDPOINT` | Endpoint chat-completions yang dipanggil dashboard. |
| `VITE_LLAMA_MODEL` | ID model yang sudah dimuat pada server. |
| `VITE_LLAMA_API_KEY` | Bearer key jika backend memang mengaktifkan autentikasi. |
| `VITE_LLAMA_TEMPERATURE` | Mengatur variasi output; nilai awal repository `0.15`. |
| `VITE_LLAMA_MAX_TOKENS` | Batas token output. Pastikan cukup untuk JSON diagnosis dan sesuai context window model. |
| `VITE_LLAMA_ENABLE_THINKING` | Mengirim `chat_template_kwargs.enable_thinking` bila dinonaktifkan; backend yang tidak mendukung parameter ini dapat memicu percobaan ulang tanpa parameter tersebut. |

Respons model diharapkan berisi JSON dengan `health_index` (0–100), `status` (`NORMAL`, `WARNING`, `CRITICAL`), `root_cause`, dan `action_items`. Aplikasi mem-parsing dan menormalkan bentuk keluaran, tetapi respons yang kosong atau bukan JSON valid tetap menghasilkan error. Prompt membandingkan data tujuh hari dan menyertakan ambang prototipe—bukan pengganti evaluasi instrumen atau teknisi.

## Verifikasi

### Dari UI

Klik **Test Koneksi LLaMA** dalam modal pengaturan. Hasil uji dan daftar model akan ditampilkan di modal. Setelah koneksi berhasil, jalankan diagnosis dari panel utama untuk menguji request penuh dan parsing diagnosis.

### Dari terminal Linux/macOS/WSL

Skrip Bash memeriksa status server (jika `llama-cli` tersedia), `/health`, `/v1/models`, lalu mengirim diagnosis contoh ke `/v1/chat/completions`:

```bash
./scripts/check-llama.sh
```

Skrip memakai konfigurasi `.env.local` jika tersedia, lalu `.env.example`. Untuk mengganti alamat khusus pemeriksaan, set `LLAMA_CHECK_TARGET` sebelum menjalankan skrip.

### Pemeriksaan manual

```bash
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/v1/models
```

Path health/model dan autentikasi dapat berbeda antar backend. Sesuaikan port, API key, dan endpoint dengan dokumentasi backend yang dipakai.

## Deployment / akses jaringan

- Vite proxy hanya untuk development lokal. Pada hosting statis, browser perlu mengakses endpoint LLM secara langsung atau melalui reverse proxy yang Anda kelola.
- Konfigurasikan HTTPS, CORS hanya untuk origin yang dibutuhkan, autentikasi, rate limit, dan firewall sebelum membuka server ke jaringan.
- Jangan mengekspos server inference tanpa kontrol akses: request publik dapat memakai sumber daya komputasi dan mengekspos layanan internal.
- Jangan menaruh API key privat pada variabel `VITE_*`; nilainya dapat dibaca dari bundle browser.
- Skrip `scripts/start-public-llama.sh` adalah helper opsional untuk lingkungan Linux tertentu yang telah memiliki `llama-cli`, `systemd`, dan konfigurasi tunnel. Skrip itu bukan setup universal atau kebutuhan dashboard.

## Troubleshooting

| Masalah | Pemeriksaan / tindakan |
|---|---|
| Tidak bisa terhubung ke `127.0.0.1:8080` | Nyalakan `llama-server`, pastikan model telah dimuat, lalu cek port `/health`. |
| Error CORS di browser | Saat development pakai endpoint `/api/llm/v1/chat/completions` dan target `VITE_LLAMA_PROXY_TARGET`; untuk production konfigurasi CORS di reverse proxy/backend. |
| Daftar model kosong atau model ditolak | Pastikan model aktif di server dan `model` sama dengan ID yang diterima backend. |
| Model menghabiskan token atau respons kosong | Nonaktifkan thinking, naikkan token output/context secukupnya, atau gunakan model yang mampu menghasilkan JSON sesuai prompt. |
| Respons tidak dapat diparse | Uji bahwa server mengembalikan JSON pada `choices[0].message.content`; jangan hanya mengandalkan reasoning field. |
| Nilai pengaturan lama tetap muncul | Periksa Pengaturan Server yang tersimpan di browser, pilih preset/endpoint baru dan simpan. |
