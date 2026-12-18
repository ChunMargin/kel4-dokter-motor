#!/usr/bin/env bash
# ==============================================================================
# Verifikasi koneksi & respons JSON Local LLaMA Server untuk kel4-dokter-motor
# Menggunakan konfigurasi dari .env.local (fallback ke .env.example / default).
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Muat variabel lingkungan jika tersedia
if [ -f "$REPO_ROOT/.env.local" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$REPO_ROOT/.env.local"
  set +a
elif [ -f "$REPO_ROOT/.env.example" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$REPO_ROOT/.env.example"
  set +a
fi

TARGET="${LLAMA_CHECK_TARGET:-${VITE_LLAMA_PROXY_TARGET:-http://127.0.0.1:8080}}"
TARGET="${TARGET%/}"
MODEL="${LLAMA_CHECK_MODEL:-${VITE_LLAMA_MODEL:-qwen3.5-9b-ud-q4_k_xl}}"
TEMPERATURE="${VITE_LLAMA_TEMPERATURE:-0.15}"
MAX_TOKENS="${LLAMA_CHECK_MAX_TOKENS:-${VITE_LLAMA_MAX_TOKENS:-8000}}"
ENABLE_THINKING="${LLAMA_CHECK_ENABLE_THINKING:-${VITE_LLAMA_ENABLE_THINKING:-true}}"
API_KEY="${VITE_LLAMA_API_KEY:-}"

echo "======================================================================"
echo "  kel4-dokter-motor — Local LLaMA Server Health & Diagnosis Check"
echo "======================================================================"
echo "Target Server   : $TARGET"
echo "Model           : $MODEL"
echo "Temperature     : $TEMPERATURE"
echo "Max Tokens      : $MAX_TOKENS"
echo "Enable Thinking : $ENABLE_THINKING"
echo ""

if command -v llama-cli >/dev/null 2>&1; then
  echo "[1/3] Status systemd service via llama-cli:"
  llama-cli status || true
else
  echo "[1/3] llama-cli tidak ditemukan di PATH (melewati cek systemd)."
fi

echo "[2/3] Mengecek endpoint /health dan /v1/models..."
HEALTH_JSON=""
for attempt in $(seq 1 30); do
  HTTP_CODE="$(curl -sS --max-time 5 -o /tmp/kel4_llama_health.json -w '%{http_code}' "$TARGET/health" || echo 000)"
  if [ "$HTTP_CODE" = "200" ]; then
    HEALTH_JSON="$(cat /tmp/kel4_llama_health.json)"
    break
  elif [ "$HTTP_CODE" = "503" ]; then
    echo "  /health    : HTTP 503 (model masih dimuat ke VRAM, menunggu... $attempt/30)"
    sleep 2
  else
    echo "  ERROR: gagal mengakses $TARGET/health (HTTP $HTTP_CODE)" >&2
    rm -f /tmp/kel4_llama_health.json
    exit 1
  fi
done
rm -f /tmp/kel4_llama_health.json

if [ -z "$HEALTH_JSON" ]; then
  echo "  ERROR: timeout menunggu model selesai dimuat di $TARGET/health" >&2
  exit 1
fi
echo "  /health    : $HEALTH_JSON"

MODELS_JSON="$(curl -fsS --max-time 5 "$TARGET/v1/models")"
python3 - "$MODELS_JSON" <<'PY'
import json, sys
data = json.loads(sys.argv[1])
models = data.get("data", [])
if not models:
    print("  /v1/models : tidak ada model terdeteksi")
else:
    for m in models:
        meta = m.get("meta") or {}
        st = (m.get("status") or {}).get("value")
        n_ctx = meta.get("n_ctx")
        if not n_ctx:
            args = (m.get("status") or {}).get("args") or []
            for i, a in enumerate(args):
                if a in ("--ctx-size", "-c") and i + 1 < len(args):
                    n_ctx = args[i + 1]
                    break
        ftype = meta.get("ftype", "?")
        st_str = f" | status={st}" if st else ""
        print(f"  /v1/models : id={m.get('id')} | n_ctx={n_ctx or '?'} | quant={ftype}{st_str}")
PY

echo ""
echo "[3/3] Uji end-to-end diagnosa preskriptif (Skenario B: Bearing)..."
TARGET="$TARGET" \
MODEL="$MODEL" \
TEMPERATURE="$TEMPERATURE" \
MAX_TOKENS="$MAX_TOKENS" \
ENABLE_THINKING="$ENABLE_THINKING" \
API_KEY="$API_KEY" \
python3 - <<'PY'
import json
import os
import re
import subprocess
import sys
import time

target = os.environ["TARGET"].rstrip("/")
model = os.environ["MODEL"]
temperature = float(os.environ["TEMPERATURE"])
max_tokens = int(os.environ["MAX_TOKENS"])
enable_thinking = os.environ["ENABLE_THINKING"].lower() == "true"
api_key = os.environ.get("API_KEY", "")

rows = [
    {"date": "2026-12-09", "t_avg_c": 38.0, "t_max_c": 39.8, "t1_c": 38.9, "t2_c": 37.1, "v_rms_mv": 44.5, "v1_rms_mv": 48.0, "v2_rms_mv": 41.0, "i_avg_a": 1.52, "i_max_a": 1.68, "emergency_trip": False},
    {"date": "2026-12-10", "t_avg_c": 39.6, "t_max_c": 41.5, "t1_c": 41.0, "t2_c": 38.2, "v_rms_mv": 62.0, "v1_rms_mv": 71.5, "v2_rms_mv": 52.5, "i_avg_a": 1.55, "i_max_a": 1.70, "emergency_trip": False},
    {"date": "2026-12-11", "t_avg_c": 41.4, "t_max_c": 43.8, "t1_c": 43.2, "t2_c": 39.6, "v_rms_mv": 86.4, "v1_rms_mv": 102.0, "v2_rms_mv": 70.8, "i_avg_a": 1.56, "i_max_a": 1.72, "emergency_trip": False},
    {"date": "2026-12-12", "t_avg_c": 43.5, "t_max_c": 46.0, "t1_c": 45.8, "t2_c": 41.2, "v_rms_mv": 118.2, "v1_rms_mv": 141.0, "v2_rms_mv": 95.4, "i_avg_a": 1.58, "i_max_a": 1.75, "emergency_trip": False},
    {"date": "2026-12-13", "t_avg_c": 45.9, "t_max_c": 48.7, "t1_c": 48.5, "t2_c": 43.3, "v_rms_mv": 152.6, "v1_rms_mv": 184.0, "v2_rms_mv": 121.2, "i_avg_a": 1.60, "i_max_a": 1.79, "emergency_trip": False},
    {"date": "2026-12-14", "t_avg_c": 48.2, "t_max_c": 51.4, "t1_c": 51.1, "t2_c": 45.3, "v_rms_mv": 184.0, "v1_rms_mv": 222.5, "v2_rms_mv": 145.5, "i_avg_a": 1.61, "i_max_a": 1.81, "emergency_trip": False},
    {"date": "2026-12-15", "t_avg_c": 50.6, "t_max_c": 53.9, "t1_c": 53.8, "t2_c": 47.4, "v_rms_mv": 215.3, "v1_rms_mv": 261.0, "v2_rms_mv": 169.6, "i_avg_a": 1.63, "i_max_a": 1.84, "emergency_trip": False},
]

system_prompt = """Anda adalah AI Prescriptive Maintenance Engineer untuk Industrial IoT Motor Listrik yang bekerja berdasarkan standar internasional **ISO 20816-1:2016** (General Guidelines) dan **ISO 20816-3** (Industrial Machines / Electric Motors).

=== 1. DEFINISI SENSOR & SATUAN PROTOTIPE (WAJIB DIPAHAMI) ===
Data ringkasan 7 hari terdiri dari:
- Suhu casing/bearing (2 sensor DS18B20, °C): `t_avg_c`, `t_max_c`, `t1_c` (Sisi 1 / Depan-DE), `t2_c` (Sisi 2 / Belakang-NDE).
- Getaran mekanis non-rotasi (2 sensor Piezoelektrik pada casing/housing, **mVrms**): `v_rms_mv`, `v1_rms_mv` (Sisi 1 / Depan-DE), `v2_rms_mv` (Sisi 2 / Belakang-NDE).
  PERHATIAN: `v_rms_mv`, `v1_rms_mv`, dan `v2_rms_mv` adalah **magnitudo GETARAN mekanis piezoelektrik (mVrms)**, BUKAN tegangan listrik suplai motor!
- Arus beban listrik motor (Ampere): `i_avg_a`, `i_max_a`.
- Pendinginan & proteksi: `fan_pwm_pct` (jika tersedia, 0–100%) dan `emergency_trip` (boolean trip darurat).

=== 2. KERANGKA EVALUASI ISO 20816-1:2016 & ISO 20816-3 ===
Gunakan DUA kriteria evaluasi resmi ISO 20816-1 Klausul 6.3 sekaligus:

A. KRITERIA I — Magnitudo Absolut & Vibration Severity (Klausul 4.3.3 & 6.3.2):
- Nilai **Vibration Severity** mesin ditentukan oleh **magnitudo getaran maksimum** antar titik sensor (`max(v1_rms_mv, v2_rms_mv)`) dan rata-rata `v_rms_mv`.
- Referensi industri motor listrik kecil–menengah (ISO 20816-1 Annex C Tabel C.1 & ISO 20816-3 Group 2 Rigid Support): batas A/B ≈ 0.71–1.4 mm/s, B/C ≈ 1.8–2.8 mm/s, C/D ≈ 4.5 mm/s. Sesuai Klausul 5 ISO 20816-1 (skala satuan instrumen situs), zona evaluasi dipetakan ke sensor Piezo prototipe:
  - **Zone A (As-New / Optimal)**: `< 40 mVrms` — kondisi mesin baru/prima.
  - **Zone B (Layak Kontinu)**: `40 – 55 mVrms` — dapat diterima untuk operasi jangka panjang tanpa batas waktu.
  - **Zone C (Waspada / ALARM)**: `55 – 150 mVrms` — tidak layak untuk operasi kontinu jangka panjang; operasi hanya boleh terbatas sampai tindakan perbaikan dijadwalkan.
  - **Zone D (Bahaya / TRIP)**: `> 150 mVrms` — cukup parah untuk menyebabkan kerusakan struktural/mekanis; butuh tindakan segera atau penghentian mesin.

B. KRITERIA II — Perubahan Magnitudo Terhadap Baseline / Tren (Klausul 6.3.3 & 6.4.2):
- Perubahan signifikan dari baseline awal (baik naik progresif/mendadak maupun turun drastis tidak wajar) **wajib diinvestigasi dan memicu status minimal WARNING meskipun nilai absolut belum masuk Zone C/D**.
- Pedoman 25% ISO 20816: kenaikan getaran `≥ +25%` dari baseline stabil (atau `Δv_rms ≥ +15 mVrms`, atau tren naik monoton ≥ 3 hari berturut-turut) adalah indikator kuat kerusakan yang sedang berkembang (*incipient fault*).

C. BATAS OPERASIONAL ALARM & TRIP (Klausul 6.4.1–6.4.3):
- **Batas Suhu Prototipe**: Normal `< 40 °C`, Hangat/ALARM `40 – 50 °C`, Panas/TRIP `> 50 °C`.
- **Batas Arus Beban Prototipe**: Ringan `< 1.5 A`, Normal `1.5 – 2.5 A`, Berat/ALARM `2.5 – 2.8 A`, Overload/TRIP `> 2.8 A`.
- **ALARM (`WARNING`)**: Masuk Zone C, ATAU melanggar Kriteria II (tren naik >25% / monoton), ATAU suhu 40–50 °C, ATAU arus 2.5–2.8 A. Operasi boleh berlanjut terbatas sambil investigasi & penjadwalan maintenance.
- **TRIP (`CRITICAL`)**: Masuk Zone D (`v_rms > 150 mVrms` atau sensor lokal `v1_rms/v2_rms > 180 mVrms` ≈ 1.25× batas C/D), ATAU suhu `> 50 °C`, ATAU arus `> 2.8 A`, ATAU `emergency_trip: true`. Wajib penghentian segera / penurunan beban darurat.

=== 3. MATRIKS POLA DETEKSI KERUSAKAN (ISO 20816-1 Annex B + Korelasi Multi-Variabel) ===
Sesuai ISO 20816-1 Klausul 6.5.3 & Annex B, getaran broadband saja perlu dikorelasikan dengan suhu casing/bearing, asimetri sensor (Sisi 1 vs Sisi 2), dan arus beban untuk membedakan akar masalah:

1. **Pola Normal (Zone A/B Stabil)**:
   - Getaran `< 55 mVrms` tanpa tren naik Kriteria II, suhu `< 40 °C`, arus `≤ 2.5 A`, `emergency_trip: false`.
   - Diagnosis: Operasi stabil sesuai ISO 20816 Zone A/B.
2. **Pola A — Mechanical Unbalance / Baut Mounting Kendur / Misalignment**:
   - Ciri: **Getaran naik tajam/progresif** (Kriteria I Zone C/D atau Kriteria II naik >25%), **suhu stabil (< 40 °C, ΔT kecil)**, dan **arus stabil (1.5–2.5 A)**.
   - Catatan lokalisasi: Bandingkan `v1_rms_mv` vs `v2_rms_mv` untuk mengidentifikasi sisi dudukan/rotor yang paling terdampak. Rekomendasi teknis mencakup cek torsi baut mounting/baseplate, kebersihan rotor/kipas & *rotor balancing* (ISO 21940), serta pengecekan kelurusan poros (*shaft alignment*).
3. **Pola B — Degradasi Rolling Element Bearing / Kurang Pelumasan (ISO 20816-1 Annex B)**:
   - Ciri: **Getaran meningkat DAN suhu meningkat bersamaan** akibat gesekan mekanis internal, sementara **arus beban relatif stabil** (atau naik tipis).
   - Catatan lokalisasi: Perhatikan asimetri lokal (mis. `v1_rms_mv > v2_rms_mv` bersamaan dengan `t1_c > t2_c` menandakan degradasi terpusat pada bearing Sisi 1/DE). Rekomendasi teknis mencakup pelumasan ulang (*re-greasing*), inspeksi akustik/impak frekuensi tinggi/termografi (Annex B.4–B.5), cek *shaft alignment*, dan penjadwalan penggantian bearing bila sudah Zone D atau T > 50 °C.
4. **Pola C — Electrical Overload / Beban Mekanis Macet / Fluktuasi Tegangan**:
   - Ciri: **Suhu meningkat DAN arus beban meningkat bersamaan** (`i_avg_a > 2.5 A` / `i_max_a` tinggi, `fan_pwm_pct` tinggi), sementara **getaran tetap stabil di Zone A/B (< 55 mVrms)** dan suhu `t1_c ≈ t2_c` naik merata.
   - Rekomendasi teknis mencakup inspeksi kemacetan beban mekanis (conveyor/pompa/transmisi), pengukuran keseimbangan tegangan & koneksi terminal 3-fasa, pengecekan pendinginan/ventilasi motor, serta evaluasi setting relay proteksi arus.
5. **Pola D — Kegagalan Campuran / Kritis Lanjutan (Seized Bearing / Rotor Rubbing)**:
   - Ciri: **KETIGA parameter sekaligus tinggi** (Getaran Zone D > 150 mVrms + Suhu > 50 °C + Arus ikut melonjak > 2.5 A) ATAU `emergency_trip: true` disertai getaran Zone D. (Catatan: jika getaran Zone D + suhu > 50 °C tetapi arus masih stabil ≤ 2.5 A dan `emergency_trip: false`, klasifikasikan tetap sebagai **Pola B — Degradasi Bearing tahap CRITICAL**, bukan Pola D.)
   - Rekomendasi: Hentikan motor segera (*emergency shutdown*), lakukan LOTO, dan inspeksi menyeluruh bearing serta celah rotor-stator sebelum dioperasikan kembali.
6. **Pola E — Peringatan Dini Kriteria II (Incipient Fault)**:
   - Ciri: Nilai getaran masih di Zone B atau awal Zone C, tetapi sudah naik >25% dari hari pertama atau naik berturut-turut ≥ 3 hari.
   - Rekomendasi: Tetapkan status `WARNING`, perketat interval pemantauan, dan jadwalkan inspeksi preventif sebelum masuk Zone C/D.

=== 4. ATURAN PENENTUAN SKOR & FORMAT OUTPUT KETAT ===
1. Kalibrasi `health_index` (integer 0–100) & `status`:
   - `80–100` → `"NORMAL"` (Zone A/B, tidak melanggar Kriteria II, T < 40 °C, I ≤ 2.5 A, tanpa trip)
   - `50–79` → `"WARNING"` (Zone C / ALARM, atau pelanggaran Kriteria II, atau T 40–50 °C, atau I 2.5–2.8 A)
   - `0–49` → `"CRITICAL"` (Zone D / TRIP > 150 mVrms, atau T > 50 °C, atau I > 2.8 A, atau `emergency_trip: true`)
2. Pada `root_cause`, jelaskan secara ringkas dan teknis dalam Bahasa Indonesia dengan menyertakan: (a) Zona ISO 20816 (A/B/C/D) & kriteria yang terpicu (Kriteria I / Kriteria II), (b) angka tren 7 hari (hari awal → hari akhir), dan (c) sisi sensor dominan (Sisi 1/DE vs Sisi 2/NDE) jika ada perbedaan mencolok.
3. PROSES BERPIKIR RINGKAS (SATU KALI JALAN): Lakukan penalaran secara linear, padat, dan sekali jalan (maksimal 5–6 poin singkat: Kriteria I/Zona, Kriteria II/Tren, Suhu & Arus, Asimetri DE/NDE, Pola, Skor MHI). DILARANG mengulang pengecekan yang sama, berputar-putar, atau ragu-ragu ("Wait, actually...", "Let me double check..."). Begitu kesimpulan didapat, langsung akhiri proses berpikir dan cetak JSON.
4. Jawab HANYA dengan objek JSON valid tanpa teks pengantar/penutup di luar JSON:
{
  "health_index": <integer 0 sampai 100>,
  "status": <"NORMAL" | "WARNING" | "CRITICAL">,
  "root_cause": "<analisis ringkas berbasis ISO 20816 dalam Bahasa Indonesia>",
  "action_items": ["<instruksi kerja teknis konkret, terukur, & berprioritas untuk teknisi>"]
}"""

payload = {
    "model": model,
    "temperature": temperature,
    "presence_penalty": 0.6,
    "max_tokens": max_tokens,
    "response_format": {"type": "json_object"},
    "messages": [
        {"role": "system", "content": system_prompt},
        {
            "role": "user",
            "content": "Analisis data ringkasan harian 7 hari terakhir berikut dan keluarkan JSON sesuai skema:\n"
            + json.dumps(rows, indent=2),
        },
    ],
}
if not enable_thinking:
    payload["chat_template_kwargs"] = {"enable_thinking": False}

curl_cmd = [
    "curl", "-fsS", "--max-time", "240",
    "-X", "POST",
    "-H", "Content-Type: application/json",
]
if api_key:
    curl_cmd.extend(["-H", f"Authorization: Bearer {api_key}"])
curl_cmd.extend(["--data-binary", "@-", f"{target}/v1/chat/completions"])

t0 = time.time()
proc = subprocess.run(
    curl_cmd,
    input=json.dumps(payload).encode("utf-8"),
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
    check=False,
)
elapsed_ms = round((time.time() - t0) * 1000)

if proc.returncode != 0:
    print(f"ERROR: request gagal: {proc.stderr.decode('utf-8', errors='replace').strip()}", file=sys.stderr)
    sys.exit(1)

body = json.loads(proc.stdout.decode("utf-8"))

choice = body["choices"][0]
content = (choice.get("message", {}).get("content") or "").strip()
content = re.sub(r"<think>[\s\S]*?</think>", "", content, flags=re.I).strip()

if not content:
    print(f"ERROR: Konten kosong (finish_reason={choice.get('finish_reason')}).", file=sys.stderr)
    sys.exit(1)

parsed = json.loads(content)
required_keys = ["health_index", "status", "root_cause", "action_items"]
missing = [k for k in required_keys if k not in parsed]
if missing:
    print(f"ERROR: Key JSON wajib tidak ditemukan: {missing}", file=sys.stderr)
    sys.exit(1)

timings = body.get("timings", {})
tps = timings.get("predicted_per_second")
usage = body.get("usage", {})

print(f"  Status      : OK (finish_reason={choice.get('finish_reason')})")
print(f"  Latency     : {elapsed_ms} ms" + (f" ({tps:.1f} tok/s)" if isinstance(tps, (int, float)) else ""))
print(f"  Tokens      : prompt={usage.get('prompt_tokens', '?')}, completion={usage.get('completion_tokens', '?')}, total={usage.get('total_tokens', '?')}")
print(f"  Health Idx  : {parsed['health_index']}% ({parsed['status']})")
print(f"  Root Cause  : {parsed['root_cause']}")
print(f"  Action Items: {len(parsed['action_items'])} langkah")
PY

echo ""
echo "✓ Semua pengecekan Local LLaMA Server berhasil!"
