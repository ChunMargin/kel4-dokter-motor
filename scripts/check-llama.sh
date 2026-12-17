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
MODEL="${VITE_LLAMA_MODEL:-nemotron-3.5-bolt-e4b-q4_k_m}"
TEMPERATURE="${VITE_LLAMA_TEMPERATURE:-0.15}"
MAX_TOKENS="${VITE_LLAMA_MAX_TOKENS:-8192}"
ENABLE_THINKING="${VITE_LLAMA_ENABLE_THINKING:-false}"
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
        meta = m.get("meta", {})
        n_ctx = meta.get("n_ctx", "?")
        ftype = meta.get("ftype", "?")
        print(f"  /v1/models : id={m.get('id')} | n_ctx={n_ctx} | quant={ftype}")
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

system_prompt = """Anda adalah AI Prescriptive Maintenance Engineer untuk Industrial IoT Motor Listrik (mengacu pedoman ISO 20816-1 dan batas operasi prototipe).
Tugas Anda menganalisis deret waktu 7 hari terakhir (2 sensor suhu DS18B20, 2 sensor getaran Piezo V_rms dalam mV, dan sensor arus beban dalam Ampere) dengan korelasi silang multi-variabel (Cross-Parameter Semantic Correlation):
- Skenario A: Getaran meningkat tajam, Suhu stabil, Arus stabil -> Indikasi Mechanical Unbalance / Baut Mounting Kendur.
- Skenario B: Getaran meningkat dan Suhu meningkat bersamaan, Arus relatif stabil -> Indikasi Degradasi Bearing / Kurang Pelumasan.
- Skenario C: Suhu meningkat dan Arus beban meningkat, Getaran relatif stabil -> Indikasi Electrical Overload / Fluktuasi Tegangan.

Batas referensi prototipe:
- Suhu: Normal < 40 C, Hangat/Waspada 40-50 C, Panas > 50 C.
- Arus beban: Ringan < 1.5 A, Normal 1.5-2.5 A, Berat/Overload > 2.5 A.
- Getaran Piezo (mVrms): Stabil < 55 mVrms, Waspada 55-150 mVrms, Tinggi > 150 mVrms.

ATURAN KETAT:
1. Jawab HANYA dengan objek JSON valid tanpa teks pengantar/penutup di luar JSON.
2. Skema JSON wajib:
{
  "health_index": <integer 0 sampai 100>,
  "status": <"NORMAL" | "WARNING" | "CRITICAL">,
  "root_cause": "<analisis ringkas penyebab utama dalam Bahasa Indonesia>",
  "action_items": ["<instruksi kerja teknis konkret & terukur untuk teknisi>"]
}"""

payload = {
    "model": model,
    "temperature": temperature,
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
