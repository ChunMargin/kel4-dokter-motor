# Panduan Setup & Konfigurasi Local LLaMA Server

Dokumentasi ini menjelaskan setup **Local LLaMA Server (`llama.cpp`)** yang telah disesuaikan untuk PC server pengembangan proyek **kel4-dokter-motor** (*Industrial IoT Machine Health Monitoring — Kelompok 4*), beserta konfigurasi dashboard, cara verifikasi, dan troubleshooting.

---

## 1. Profil Hardware & Environment PC Ini

| Komponen | Spesifikasi |
| :--- | :--- |
| **OS** | openSUSE Tumbleweed (Linux `x86_64`) |
| **CPU** | AMD Ryzen 5 5500 (6 Core / 12 Thread) |
| **RAM** | 16 GB (15 GiB usable) |
| **GPU** | AMD Radeon RX 6600 — 8 GB VRAM (`RADV NAVI23`, Mesa Vulkan) |
| **Inference Engine** | `llama.cpp` (`llama-server` build `b12032`, akselerasi GPU Vulkan) |
| **Service Manager** | `systemd --user` (`llama-server.service`) & CLI `llama-cli` |

---

## 2. Arsitektur Integrasi

```text
Dashboard React/Vite (http://localhost:5173)
  │  POST /api/llm/v1/chat/completions
  ▼
Vite Dev Proxy (vite.config.js -> VITE_LLAMA_PROXY_TARGET)
  │  POST http://127.0.0.1:8080/v1/chat/completions
  ▼
llama-server (systemd --user, Vulkan RADV)
  │  GPU Offload (-ngl 99) -> AMD Radeon RX 6600 (8 GB VRAM)
  ▼
JSON Prescriptive Diagnosis { health_index, status, root_cause, action_items }
```

Penggunaan Vite proxy `/api/llm` memastikan browser bebas dari kendala CORS saat `npm run dev`.

---

## 3. Setup `llama-server` di PC Ini

Pada PC ini, `llama-server` dijalankan sebagai background user service melalui `systemd` dan dikelola menggunakan `llama-cli`.

### Lokasi Komponen Lokal
- **Systemd Unit**: `~/.config/systemd/user/llama-server.service`
- **Starter Script**: `~/llama-server/start_server.sh`
- **CLI Manager**: `~/.local/bin/llama-cli`
- **Config Model Aktif**: `~/llama-server/models/current_model.env`
- **Direktori Model `.gguf`**:
  - `~/llama-server/models`
  - `/mnt/WD-HDD_Storage/AI Tools/Llama/models`

### Parameter Optimasi AMD Radeon RX 6600 (Vulkan)
Di `~/llama-server/start_server.sh`, server dijalankan dengan flag optimal untuk GPU AMD 8 GB VRAM:

```bash
export VK_LOADER_LAYERS_DISABLE="*mangohud*,*vkbasalt*"
export DISABLE_MANGOHUD=1
export MANGOHUD=0

exec "$BIN" \
  -m "$MODEL_PATH" \
  --host 0.0.0.0 \
  --port 8080 \
  -ngl 99 \
  -c "$CTX" \
  -b 2048 \
  -ub 512 \
  --alias "$ALIAS" \
  --flash-attn auto \
  --metrics
```

> **Catatan Vulkan:** Menonaktifkan layer gaming (`*mangohud*`, `*vkbasalt*`) penting di Linux/RADV untuk mencegah *segfault* saat `vkCreateDevice` pada proses compute headless.

### Daftar Model `.gguf` di PC Ini

| Model File | Ukuran | Alias (`VITE_LLAMA_MODEL`) | Context (`-c`) | Rekomendasi Penggunaan |
| :--- | :---: | :--- | :---: | :--- |
| `Nemotron-3.5-Bolt-E4B-Q4_K_M.gguf` | 5.76 GB | `nemotron-3.5-bolt-e4b-q4_k_m` | `4096` | **Default / Utama** — akurasi korelasi silang & Bahasa Indonesia terbaik |
| `LFM3-1.7B-Q4_K_M.gguf` | 1.02 GB | `lfm3-1.7b-q4_k_m` | `8192` | Alternatif ringan & hemat VRAM saat menjalankan beban GPU lain |

### Perintah Operasional Harian (`llama-cli`)

```bash
llama-cli status          # Cek status systemd, HTTP API, model aktif, & VRAM
llama-cli list            # Tampilkan semua model .gguf yang tersedia
llama-cli use 2           # Aktifkan Nemotron-3.5-Bolt-E4B-Q4_K_M.gguf
llama-cli use 1           # Beralih ke LFM3-1.7B-Q4_K_M.gguf
llama-cli start           # Nyalakan service llama-server
llama-cli stop            # Matikan service llama-server
llama-cli restart         # Restart service llama-server
llama-cli logs            # Pantau log inferensi real-time
```

---

## 4. Konfigurasi Repository (`.env.local` & Adapter LLM)

Salin `.env.example` menjadi `.env.local` (file `.env.local` diabaikan Git dan sudah disiapkan di PC ini):

```env
VITE_LLAMA_PROXY_TARGET=http://127.0.0.1:8080
VITE_LLAMA_ENDPOINT=/api/llm/v1/chat/completions
VITE_LLAMA_MODEL=nemotron-3.5-bolt-e4b-q4_k_m
VITE_LLAMA_API_KEY=
VITE_LLAMA_TEMPERATURE=0.15
VITE_LLAMA_MAX_TOKENS=8192
VITE_LLAMA_ENABLE_THINKING=false
```

### Penjelasan Parameter Penting
- **`VITE_LLAMA_TEMPERATURE=0.15`**: Menjaga output tetap deterministik dan meminimalkan halusinasi diagnosis.
- **`VITE_LLAMA_MAX_TOKENS=8192`**: Batas output default untuk model reasoning. Total prompt dan output harus muat dalam `n_ctx`; untuk menggunakan batas ini, naikkan `-c` pada `llama-server` secukupnya (misalnya 12288 atau lebih) dan pastikan RAM/VRAM tersedia. Pengaturan Server di Dashboard menerima hingga 32768 token.
- **`VITE_LLAMA_ENABLE_THINKING=false`**: **Sangat penting untuk model reasoning** seperti `Nemotron-3.5-Bolt-E4B` (atau Qwen3/DeepSeek-R1).
  - Saat *thinking* aktif, model menghabiskan >512–1024 token untuk `reasoning_content` sehingga field `content` bisa kosong (`finish_reason: "length"`).
  - Dengan nilai `false`, `src/services/llmService.js` mengirimkan `chat_template_kwargs: { enable_thinking: false }` ke `llama-server` sehingga model langsung mengeluarkan JSON terstruktur (~170 token).
  - Jika dipakai dengan server OpenAI-compatible lain yang menolak `chat_template_kwargs`, adapter otomatis melakukan fallback tanpa field tersebut.

### Override Runtime via UI Dashboard
Seluruh parameter (`Endpoint`, `Model`, `Temperature`, `Max Tokens`, `Mode Thinking`, dan `Bearer API Key`) juga dapat diubah langsung lewat tombol **Pengaturan Server** di Dashboard. Perubahan disimpan di `localStorage` dengan key `kel4_llama_settings_v1` dan menimpa default `.env.local`.

---

## 5. Verifikasi & Hasil Benchmark di PC Ini

### Menjalankan Skrip Uji End-to-End
Jalankan skrip verifikasi yang tersedia di repository:

```bash
./scripts/check-llama.sh
```

Skrip tersebut akan:
1. Mengecek status `systemd` & VRAM melalui `llama-cli status`.
2. Menguji endpoint `GET /health` dan `GET /v1/models`.
3. Mengirim payload 7 hari (Skenario B: Degradasi Bearing) ke `/v1/chat/completions` dengan konfigurasi dari `.env.local`, lalu memvalidasi skema JSON (`health_index`, `status`, `root_cause`, `action_items`).

### Uji Manual dengan `curl`
```bash
curl -s http://127.0.0.1:8080/health
curl -s http://127.0.0.1:8080/v1/models
```

### Hasil Pengujian Aktual (RX 6600 Vulkan + `nemotron-3.5-bolt-e4b-q4_k_m`)
- **Penggunaan VRAM**: ~3,80 GB / 7,98 GB
- **Prompt Tokens**: ~1.653 token (System Prompt ISO 20816-1 + 7 hari data sensor)
- **Completion Tokens**: ~160–168 token (total ~1.813 token — aman di bawah limit `n_ctx: 4096`)
- **Kecepatan Generasi**: ~27–52,5 token/detik
- **Latensi Total**: ~4,7 detik (*warm*) hingga ~11,7 detik (*cold prompt*)
- **Hasil Diagnosa (Skenario B)**: `status: "CRITICAL"`, `health_index: 30`, akar masalah teridentifikasi akurat sebagai degradasi bearing / kurang pelumasan beserta 4 langkah kerja teknisi dalam Bahasa Indonesia.

---

## 6. Troubleshooting

| Gejala | Penyebab | Solusi |
| :--- | :--- | :--- |
| `Failed to connect to 127.0.0.1:8080` | Service `llama-server` sedang mati (`inactive`) | Jalankan `llama-cli start`, tunggu ~10–15 detik sampai model termuat ke VRAM, lalu cek `llama-cli status`. |
| `Respons model kosong` / `finish_reason: length` | Model reasoning menghabiskan `max_tokens` di `reasoning_content` | Pastikan `VITE_LLAMA_ENABLE_THINKING=false` (nonaktifkan **Mode Thinking / Reasoning** di modal Pengaturan Server) atau naikkan **Max Tokens**. |
| Error CORS di browser | Endpoint mengarah langsung ke `http://127.0.0.1:...` bukan lewat proxy | Gunakan endpoint `/api/llm/v1/chat/completions` dan atur target server di `VITE_LLAMA_PROXY_TARGET` pada `.env.local`. |
| Dashboard masih memakai setting lama (`local-model`) | Cache pengaturan lama masih tersimpan di `localStorage` browser | Buka **Pengaturan Server** → klik preset **llama.cpp (:8080 proxy)** → **Test Koneksi LLaMA** → **Simpan Pengaturan**. |
| Model gagal dimuat / OOM VRAM | Aplikasi lain memakai VRAM besar di RX 6600 (8 GB) | Beralih ke model ringan `llama-cli use 1` (`lfm3-1.7b-q4_k_m`, hanya ~1 GB VRAM) lalu perbarui nama model di pengaturan. |
