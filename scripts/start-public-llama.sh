#!/usr/bin/env bash
# ==============================================================================
# Menyalakan Local LLaMA Server, verifikasi Cloudflare Tunnel, & pantau respon
# model secara live di terminal.
#
# Penggunaan:
#   ./scripts/start-public-llama.sh                  # Nyalakan + cek tunnel + tampilkan respon AI live
#   ./scripts/start-public-llama.sh --restart        # Restart llama-server (muat ulang model/config) + pantau live
#   ./scripts/start-public-llama.sh --model <id|nama># Ganti model aktif via llama-cli lalu cek tunnel + pantau live
#   ./scripts/start-public-llama.sh --unload         # Unload model aktif dari VRAM (server tetap online)
#   ./scripts/start-public-llama.sh --test           # Sama + jalankan 1 uji diagnosa via tunnel dulu
#   ./scripts/start-public-llama.sh --watch          # Langsung tampilkan respon AI live di terminal
#   ./scripts/start-public-llama.sh --no-watch       # Nyalakan/restart + cek tunnel lalu keluar (tanpa monitor)
#   ./scripts/start-public-llama.sh --status         # Cek status saja lalu keluar
#   ./scripts/start-public-llama.sh --stop           # Matikan llama-server
# ==============================================================================
set -euo pipefail

export PATH="$HOME/.local/bin:$PATH"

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

LOCAL_TARGET="${VITE_LLAMA_PROXY_TARGET:-http://127.0.0.1:8080}"
LOCAL_TARGET="${LOCAL_TARGET%/}"

DEFAULT_PUBLIC_URL="https://llama-server.chunmargin.my.id"
if [ -n "${LLAMA_PUBLIC_URL:-}" ]; then
  PUBLIC_URL="${LLAMA_PUBLIC_URL%/}"
elif [[ "${VITE_LLAMA_ENDPOINT:-}" =~ ^https?:// ]]; then
  PUBLIC_URL="${VITE_LLAMA_ENDPOINT%/v1/chat/completions}"
  PUBLIC_URL="${PUBLIC_URL%/}"
else
  PUBLIC_URL="$DEFAULT_PUBLIC_URL"
fi

CORS_ORIGIN="${LLAMA_CORS_ORIGIN:-https://projek-iiot-kelompok-4.web.app}"
API_KEY="${VITE_LLAMA_API_KEY:-}"

MODE="start"
RUN_INFERENCE_TEST=false
WATCH_RESPONSES=true
FORCE_RESTART=false
SWITCH_MODEL=""

while [ $# -gt 0 ]; do
  arg="$1"
  case "$arg" in
    --test)
      RUN_INFERENCE_TEST=true
      ;;
    --restart)
      FORCE_RESTART=true
      ;;
    --model)
      shift
      if [ $# -eq 0 ]; then
        echo "ERROR: --model membutuhkan argumen (index atau nama model)." >&2
        exit 1
      fi
      SWITCH_MODEL="$1"
      ;;
    --watch|--logs)
      MODE="watch"
      WATCH_RESPONSES=true
      ;;
    --no-watch)
      WATCH_RESPONSES=false
      ;;
    --status)
      MODE="status"
      WATCH_RESPONSES=false
      ;;
    --stop)
      MODE="stop"
      WATCH_RESPONSES=false
      ;;
    --unload)
      MODE="unload"
      WATCH_RESPONSES=false
      ;;
    -h|--help)
      sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Argumen tidak dikenal: $arg (gunakan --help)" >&2
      exit 1
      ;;
  esac
  shift
done

watch_model_responses() {
  echo ""
  echo "======================================================================"
  echo "  LIVE MONITOR RESPON MODEL (llama-server.service)"
  echo "  Menunggu request masuk... (Tekan Ctrl+C untuk keluar tanpa mematikan server)"
  echo "======================================================================"

  python3 -u - <<'PY'
import json
import re
import signal
import subprocess
import sys
from datetime import datetime

IS_TTY = sys.stdout.isatty()
BOLD = "\033[1m" if IS_TTY else ""
CYAN = "\033[96m" if IS_TTY else ""
GREEN = "\033[92m" if IS_TTY else ""
YELLOW = "\033[93m" if IS_TTY else ""
DIM = "\033[2m" if IS_TTY else ""
RESET = "\033[0m" if IS_TTY else ""

RE_LAUNCH = re.compile(r"slot launch_slot_: id\s+(\d+)\s+\|\s+task\s+(\d+)\s+\|\s+processing task")
RE_PROMPT = re.compile(r"slot\s+operator\(\): id\s+(\d+)\s+\|\s+task\s+(\d+)\s+\|\s+new prompt,.*task\.n_tokens\s*=\s*(\d+)")
RE_TOKEN = re.compile(r"slot process_toke: id\s+(\d+)\s+\|\s+task\s+(\d+)\s+\|\s+n_gen\s*=\s*(\d+),\s+n_remaining\s*=\s*(\d+),\s+next token:\s+\d+\s+'(.*)$")
RE_STOP = re.compile(r"slot process_toke: id\s+(\d+)\s+\|\s+task\s+(\d+)\s+\|\s+(stopped by .+)")
RE_TIMING_PROMPT = re.compile(r"slot print_timing:.*prompt eval time\s*=\s*([0-9.]+)\s*ms\s*/\s*(\d+)\s*tokens.*,\s*([0-9.]+)\s*tokens per second")
RE_TIMING_EVAL = re.compile(r"slot print_timing:.*\beval time\s*=\s*([0-9.]+)\s*ms\s*/\s*(\d+)\s*tokens.*,\s*([0-9.]+)\s*tokens per second")
RE_TIMING_TOTAL = re.compile(r"slot print_timing:.*total time\s*=\s*([0-9.]+)\s*ms\s*/\s*(\d+)\s*tokens")
RE_PARSED = re.compile(r"D Parsed message:\s*(\{.*\})\s*$")

proc = subprocess.Popen(
    ["journalctl", "--user", "-u", "llama-server.service", "-f", "-n", "0", "--output=cat"],
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
    text=True,
    bufsize=1,
)

def handle_sigint(_sig, _frame):
    proc.terminate()
    print(f"\n{YELLOW}Monitor dihentikan (llama-server tetap berjalan di background).{RESET}")
    sys.exit(0)

signal.signal(signal.SIGINT, handle_sigint)
signal.signal(signal.SIGTERM, handle_sigint)

streaming_output = False
in_multiline_token = False
timing = {}

def finish_stream_line():
    global streaming_output, in_multiline_token
    if streaming_output:
        print(RESET)
        streaming_output = False
    in_multiline_token = False

try:
    assert proc.stdout is not None
    for raw_line in proc.stdout:
        line = raw_line.rstrip("\r\n")

        if in_multiline_token:
            if line.endswith("'"):
                piece = "\n" + line[:-1]
                sys.stdout.write(piece)
                sys.stdout.flush()
                in_multiline_token = False
            else:
                sys.stdout.write("\n" + line)
                sys.stdout.flush()
            continue

        m_launch = RE_LAUNCH.search(line)
        if m_launch:
            finish_stream_line()
            timing = {}
            now = datetime.now().strftime("%H:%M:%S")
            print(f"\n{CYAN}{BOLD}──────────────────────────────────────────────────────────────────────{RESET}")
            print(f"{CYAN}{BOLD}[{now}] Request baru (slot {m_launch.group(1)} | task {m_launch.group(2)}){RESET}")
            continue

        m_prompt = RE_PROMPT.search(line)
        if m_prompt:
            print(f"{DIM}Prompt: {m_prompt.group(3)} token — menghasilkan respon...{RESET}")
            continue

        m_tok = RE_TOKEN.search(line)
        if m_tok:
            rest = m_tok.group(5)
            if not streaming_output:
                print(f"{GREEN}{BOLD}Respon Model (Live):{RESET}")
                sys.stdout.write(GREEN)
                streaming_output = True
            if rest.endswith("'"):
                piece = rest[:-1]
                if piece:
                    sys.stdout.write(piece)
                    sys.stdout.flush()
            else:
                if rest:
                    sys.stdout.write(rest)
                    sys.stdout.flush()
                in_multiline_token = True
            continue

        m_stop = RE_STOP.search(line)
        if m_stop:
            timing["stop_reason"] = m_stop.group(3)
            continue

        m_tp = RE_TIMING_PROMPT.search(line)
        if m_tp:
            finish_stream_line()
            timing["prompt_ms"] = float(m_tp.group(1))
            timing["prompt_toks"] = int(m_tp.group(2))
            timing["prompt_tps"] = float(m_tp.group(3))
            continue

        m_te = RE_TIMING_EVAL.search(line)
        if m_te:
            timing["eval_ms"] = float(m_te.group(1))
            timing["eval_toks"] = int(m_te.group(2))
            timing["eval_tps"] = float(m_te.group(3))
            continue

        m_tt = RE_TIMING_TOTAL.search(line)
        if m_tt:
            finish_stream_line()
            timing["total_ms"] = float(m_tt.group(1))
            timing["total_toks"] = int(m_tt.group(2))
            parts = []
            if "prompt_toks" in timing:
                parts.append(f"Prompt: {timing['prompt_toks']} tok ({timing['prompt_ms']:.0f} ms)")
            if "eval_toks" in timing:
                parts.append(f"Output: {timing['eval_toks']} tok ({timing['eval_tps']:.1f} tok/s)")
            parts.append(f"Total: {timing['total_ms']/1000:.2f} dtk")
            if "stop_reason" in timing:
                parts.append(timing["stop_reason"])
            print(f"{DIM}Statistik: {' | '.join(parts)}{RESET}")
            continue

        m_parsed = RE_PARSED.search(line)
        if m_parsed:
            finish_stream_line()
            try:
                msg = json.loads(m_parsed.group(1))
            except json.JSONDecodeError:
                continue

            reasoning = (msg.get("reasoning_content") or "").strip()
            content = (msg.get("content") or "").strip()

            if reasoning:
                print(f"{YELLOW}{BOLD}Reasoning / Thinking:{RESET}")
                print(f"{DIM}{reasoning}{RESET}")

            if content:
                try:
                    parsed_json = json.loads(content)
                    print(f"{CYAN}{BOLD}Ringkasan JSON Terformat:{RESET}")
                    print(json.dumps(parsed_json, indent=2, ensure_ascii=False))
                except json.JSONDecodeError:
                    pass
finally:
    proc.terminate()
PY
}

if [ "$MODE" = "watch" ]; then
  watch_model_responses
  exit 0
fi

echo "======================================================================"
echo "  kel4-dokter-motor — Public LLaMA Server (Cloudflare Tunnel)"
echo "======================================================================"
echo "Local Origin    : $LOCAL_TARGET"
echo "Public URL      : $PUBLIC_URL"
echo "CORS Test Origin: $CORS_ORIGIN"
echo ""

if ! command -v llama-cli >/dev/null 2>&1; then
  echo "ERROR: 'llama-cli' tidak ditemukan di PATH ($HOME/.local/bin)." >&2
  exit 1
fi

if [ "$MODE" = "stop" ]; then
  echo "Menghentikan llama-server..."
  llama-cli stop
  exit 0
fi

if [ "$MODE" = "unload" ]; then
  echo "Melepas (unload) model aktif dari VRAM..."
  llama-cli unload
  exit 0
fi

# 1. Pastikan llama-server berjalan (atau ganti model / restart jika diminta)
if [ "$MODE" = "start" ]; then
  echo "[1/4] Memastikan service llama-server aktif..."
  if [ -n "$SWITCH_MODEL" ]; then
    echo "  Beralih model aktif ke '$SWITCH_MODEL' via llama-cli..."
    llama-cli use "$SWITCH_MODEL"
  elif [ "$FORCE_RESTART" = true ]; then
    echo "  Menjalankan 'llama-cli restart' untuk memuat ulang model & konfigurasi..."
    llama-cli restart
  elif systemctl --user is-active --quiet llama-server.service 2>/dev/null; then
    echo "  llama-server.service sudah berjalan (active)."
  else
    echo "  llama-server.service belum aktif, menjalankan 'llama-cli start'..."
    llama-cli start
  fi
else
  echo "[1/4] Mengecek status llama-server..."
  llama-cli status || true
fi

# 2. Tunggu local /health siap (HTTP 200)
echo "[2/4] Mengecek origin lokal ($LOCAL_TARGET/health)..."
LOCAL_READY=false
MAX_ATTEMPTS=60
[ "$MODE" = "status" ] && MAX_ATTEMPTS=3

for attempt in $(seq 1 "$MAX_ATTEMPTS"); do
  HTTP_CODE="$(curl -sS --max-time 5 -o /tmp/kel4_local_health.json -w '%{http_code}' "$LOCAL_TARGET/health" 2>/dev/null || true)"
  HTTP_CODE="${HTTP_CODE:-000}"
  if [ "$HTTP_CODE" = "200" ]; then
    echo "  Lokal /health : OK ($(cat /tmp/kel4_local_health.json))"
    LOCAL_READY=true
    break
  elif [ "$HTTP_CODE" = "503" ]; then
    echo "  Lokal /health : HTTP 503 (memuat model ke VRAM... $attempt/$MAX_ATTEMPTS)"
    sleep 2
  else
    if [ "$MODE" = "status" ]; then
      echo "  Lokal /health : GAGAL (HTTP $HTTP_CODE)" >&2
      break
    fi
    echo "  Lokal /health : menunggu port siap (HTTP $HTTP_CODE)... $attempt/$MAX_ATTEMPTS"
    sleep 2
  fi
done
rm -f /tmp/kel4_local_health.json

if [ "$LOCAL_READY" != true ]; then
  echo "ERROR: Origin lokal $LOCAL_TARGET tidak siap." >&2
  exit 1
fi

# 3. Cek service cloudflared (opsional/informatif)
echo "[3/4] Mengecek Cloudflare Tunnel & endpoint publik..."
if command -v systemctl >/dev/null 2>&1; then
  if systemctl is-active --quiet cloudflared.service 2>/dev/null; then
    echo "  cloudflared   : active (systemd)"
  elif pgrep -x cloudflared >/dev/null 2>&1; then
    echo "  cloudflared   : berjalan (proses aktif)"
  else
    echo "  PERINGATAN    : proses cloudflared tidak terdeteksi lokal." >&2
  fi
fi

# Cek publik /health (retry beberapa kali setelah origin baru nyala)
PUBLIC_READY=false
for attempt in $(seq 1 10); do
  PUB_CODE="$(curl -sS --max-time 10 -o /tmp/kel4_pub_health.json -w '%{http_code}' "$PUBLIC_URL/health" 2>/dev/null || true)"
  PUB_CODE="${PUB_CODE:-000}"
  if [ "$PUB_CODE" = "200" ]; then
    echo "  Publik /health: OK ($(cat /tmp/kel4_pub_health.json))"
    PUBLIC_READY=true
    break
  fi
  echo "  Publik /health: HTTP $PUB_CODE (mencoba ulang $attempt/10)..."
  sleep 2
done
rm -f /tmp/kel4_pub_health.json

if [ "$PUBLIC_READY" != true ]; then
  echo "ERROR: Endpoint publik $PUBLIC_URL/health belum merespons HTTP 200." >&2
  exit 1
fi

# Cek /v1/models publik
AUTH_ARGS=()
if [ -n "$API_KEY" ]; then
  AUTH_ARGS=(-H "Authorization: Bearer $API_KEY")
fi

MODELS_JSON="$(curl -fsS --max-time 10 "${AUTH_ARGS[@]}" "$PUBLIC_URL/v1/models")"
ACTIVE_MODEL_ID="$(python3 - "$MODELS_JSON" <<'PY'
import json, sys
data = json.loads(sys.argv[1])
models = data.get("data", [])
if not models:
    print("  Publik models : tidak ada model terdeteksi", file=sys.stderr)
else:
    loaded_id = ""
    for m in models:
        mid = m.get("id", "")
        st = (m.get("status") or {}).get("value")
        n_ctx = (m.get("meta") or {}).get("n_ctx")
        if not n_ctx:
            args = (m.get("status") or {}).get("args") or []
            for i, a in enumerate(args):
                if a in ("--ctx-size", "-c") and i + 1 < len(args):
                    n_ctx = args[i + 1]
                    break
        st_label = f" | status={st}" if st else ""
        print(f"  Publik models : id={mid} | n_ctx={n_ctx or '?'}{st_label}", file=sys.stderr)
        if st == "loaded" and not loaded_id:
            loaded_id = mid
    print(loaded_id or models[0].get("id", ""))
PY
)"
if [ "$MODE" = "start" ]; then
  llama-cli status || true
fi

# 4. Verifikasi CORS preflight dari Firebase Hosting origin
echo "[4/4] Memverifikasi header CORS untuk $CORS_ORIGIN..."
CORS_HEADERS="$(curl -sS -D - -o /dev/null --max-time 10 \
  -X OPTIONS \
  -H "Origin: $CORS_ORIGIN" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type,authorization" \
  "$PUBLIC_URL/v1/chat/completions")"

ACAO="$(printf '%s\n' "$CORS_HEADERS" | grep -i '^access-control-allow-origin:' | head -n1 | tr -d '\r' || true)"
if [ -n "$ACAO" ]; then
  echo "  CORS Preflight: OK ($ACAO)"
else
  echo "  PERINGATAN    : Header Access-Control-Allow-Origin tidak ditemukan pada OPTIONS preflight." >&2
fi

if [ "$RUN_INFERENCE_TEST" = true ]; then
  echo ""
  echo "[Bonus] Menjalankan uji end-to-end inferensi AI lewat URL publik..."
  LLAMA_CHECK_TARGET="$PUBLIC_URL" \
  LLAMA_CHECK_MODEL="${ACTIVE_MODEL_ID:-qwen3.5-9b-ud-q4_k_xl}" \
  LLAMA_CHECK_MAX_TOKENS="8000" \
  LLAMA_CHECK_ENABLE_THINKING="true" \
  "$SCRIPT_DIR/check-llama.sh"
fi

echo ""
echo "======================================================================"
echo "  SIAP DIGUNAKAN DARI SEGALA JARINGAN!"
echo "  Model Aktif       : ${ACTIVE_MODEL_ID:-unknown}"
echo "  Endpoint Dashboard:"
echo "    $PUBLIC_URL/v1/chat/completions"
echo "======================================================================"

if [ "$WATCH_RESPONSES" = true ]; then
  watch_model_responses
fi
