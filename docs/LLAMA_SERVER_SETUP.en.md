# Local LLM Server Guide

[Bahasa Indonesia](LLAMA_SERVER_SETUP.md) | English

This guide covers connecting the dashboard to a local language-model server through an OpenAI-compatible chat-completions API. Choose one backend—`llama.cpp`, Ollama, or LM Studio—and run the model server on a host reachable by the dashboard/browser.

## Connection architecture

During development, the default endpoint uses the Vite proxy to avoid CORS:

```text
Browser → React dashboard (/api/llm/v1/chat/completions)
        → Vite proxy (VITE_LLAMA_PROXY_TARGET)
        → LLM server (/v1/chat/completions)
```

The proxy strips the `/api/llm` prefix before forwarding the request. This proxy exists only under `npm run dev`, not in a deployed static build.

## Prerequisites

- The dashboard is running from the repository root (`npm run dev`).
- The LLM backend is running with a model loaded.
- The backend accepts `POST /v1/chat/completions`, lists models through `GET /v1/models`, and returns an OpenAI-compatible response.
- The context window is large enough for the system prompt and up to seven days of historical data plus the completion.

## Choose a backend

| Backend | Common local address | Notes |
|---|---|---|
| `llama.cpp` (`llama-server`) | `http://127.0.0.1:8080` | Ensure a GGUF model has been loaded by `llama-server`. |
| Ollama OpenAI-compatible API | `http://127.0.0.1:11434` | The model must be available in Ollama; use its registered model name. |
| LM Studio local server | `http://127.0.0.1:1234` | Enable Local Server and load a model in LM Studio. |

Ports and server startup vary by installation; use the address reported by the backend.

## Configure the dashboard

### Easy option: dashboard settings

1. Run `npm run dev` and open **Pengaturan Server** (Server Settings).
2. Choose the `llama.cpp (:8080 proxy)`, `Ollama (:11434)`, or `LM Studio (:1234)` preset.
3. Click **Test Koneksi LLaMA** (Test LLaMA Connection). If it succeeds and the endpoint lists models, select a loaded model.
4. Set temperature and maximum tokens. Choose thinking mode according to the server/model; for reasoning models, disable it if JSON content is empty or tokens are exhausted.
5. Save settings, then run a diagnosis from the dashboard panel.

UI settings are stored in browser `localStorage` under `kel4_llama_settings_v2`. Saved UI settings can override `.env.local`; reselect and save a preset if an old endpoint is still in use.

### Using `.env.local`

Copy `.env.example` to `.env.local`, then configure `llama.cpp`, for example:

```dotenv
VITE_LLAMA_PROXY_TARGET=http://127.0.0.1:8080
VITE_LLAMA_ENDPOINT=/api/llm/v1/chat/completions
VITE_LLAMA_MODEL=loaded-model-name
VITE_LLAMA_API_KEY=
VITE_LLAMA_TEMPERATURE=0.15
VITE_LLAMA_MAX_TOKENS=8192
VITE_LLAMA_ENABLE_THINKING=false
```

Restart Vite after editing the file. For Ollama or LM Studio, use a UI preset or adjust the endpoint/target for your installation. Avoid setting `VITE_LLAMA_ENDPOINT` to a direct local address if the browser blocks it with CORS; use the development proxy.

### Settings reference

| Variable / UI setting | Purpose |
|---|---|
| `VITE_LLAMA_PROXY_TARGET` | Upstream server origin for the Vite `/api/llm` proxy. |
| `VITE_LLAMA_ENDPOINT` | Chat-completions endpoint called by the dashboard. |
| `VITE_LLAMA_MODEL` | Model ID currently loaded on the server. |
| `VITE_LLAMA_API_KEY` | Bearer key if the backend has authentication enabled. |
| `VITE_LLAMA_TEMPERATURE` | Controls output variation; the repository default is `0.15`. |
| `VITE_LLAMA_MAX_TOKENS` | Maximum output tokens. Ensure this is enough for the diagnosis JSON and fits the model context window. |
| `VITE_LLAMA_ENABLE_THINKING` | Sends `chat_template_kwargs.enable_thinking` when disabled; an unsupported parameter may trigger a retry without it. |

The model is expected to return JSON containing `health_index` (0–100), `status` (`NORMAL`, `WARNING`, `CRITICAL`), `root_cause`, and `action_items`. The app parses and normalizes the output, but an empty or invalid-JSON response still results in an error. The prompt compares seven days of data and uses prototype thresholds—it does not replace instrument-based evaluation or a technician's judgment.

## Verify the connection

### From the UI

Click **Test Koneksi LLaMA** (Test LLaMA Connection) in the settings modal. The result and model list are shown in the modal. After connecting, run a diagnosis from the main panel to test the full request and response parsing.

### From a Linux/macOS/WSL terminal

The Bash script checks server status (if `llama-cli` is installed), `/health`, `/v1/models`, and then sends a sample diagnosis to `/v1/chat/completions`:

```bash
./scripts/check-llama.sh
```

The script loads `.env.local` when available, otherwise `.env.example`. Set `LLAMA_CHECK_TARGET` before running it to override the check target.

### Manual checks

```bash
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/v1/models
```

Health/model paths and authentication vary by backend. Adjust the port, API key, and endpoint to match the backend documentation.

## Deployment / network access

- The Vite proxy is for local development only. In static hosting, the browser must access the LLM endpoint directly or through a reverse proxy you operate.
- Configure HTTPS, CORS only for required origins, authentication, rate limiting, and firewall rules before exposing the server to a network.
- Do not expose an inference server without access controls: public requests can consume compute resources and expose internal services.
- Never put private API keys in `VITE_*` variables; they can be read from the browser bundle.
- `scripts/start-public-llama.sh` is an optional helper for certain Linux environments already configured with `llama-cli`, `systemd`, and a tunnel. It is not a universal setup or a dashboard requirement.

## Troubleshooting

| Problem | Check / action |
|---|---|
| Cannot connect to `127.0.0.1:8080` | Start `llama-server`, ensure the model is loaded, and check the `/health` port. |
| Browser CORS error | During development use `/api/llm/v1/chat/completions` and `VITE_LLAMA_PROXY_TARGET`; in production configure CORS at the reverse proxy/backend. |
| Empty model list or rejected model | Ensure a model is active and `model` matches the ID accepted by the backend. |
| Model runs out of tokens or returns empty content | Disable thinking, increase output/context limits as appropriate, or use a model that can produce the requested JSON. |
| Response cannot be parsed | Check that the server returns JSON in `choices[0].message.content`; do not rely only on a reasoning field. |
| Old settings keep appearing | Check saved Server Settings in the browser, choose the new preset/endpoint, and save. |

