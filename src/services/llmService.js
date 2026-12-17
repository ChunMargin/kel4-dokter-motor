/**
 * Adapter Local LLaMA Server (llama.cpp `llama-server`, Ollama `/v1`, LM Studio, dll.)
 * Menerapkan:
 *   1. Structured Prompt dengan standar ISO 20816-1 & Cross-Parameter Semantic Correlation
 *   2. Low Temperature (0.1 - 0.2) untuk meminimalkan halusinasi
 *   3. JSON Schema Parsing & Validation
 *   4. Rule-based Offline Fallback jika server LLaMA belum dinyalakan saat demo UI
 */

const STORAGE_KEY = 'kel4_llama_settings_v2';
const LEGACY_STORAGE_KEY = 'kel4_llama_settings_v1';

export function getDefaultLlamaConfig() {
  const rawEnableThinking = String(
    import.meta.env.VITE_LLAMA_ENABLE_THINKING ?? 'true'
  ).toLowerCase();

  return {
    endpoint: import.meta.env.VITE_LLAMA_ENDPOINT || '/api/llm/v1/chat/completions',
    model: import.meta.env.VITE_LLAMA_MODEL || 'nemotron-3.5-bolt-e4b-q4_k_m',
    apiKey: import.meta.env.VITE_LLAMA_API_KEY || '',
    temperature: Number(import.meta.env.VITE_LLAMA_TEMPERATURE ?? 0.15),
    maxTokens: Number(import.meta.env.VITE_LLAMA_MAX_TOKENS ?? 8000),
    enableThinking: rawEnableThinking === 'true',
  };
}

export function loadLlamaConfig() {
  const defaults = getDefaultLlamaConfig();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      return {
        ...defaults,
        ...saved,
        temperature: Number.isFinite(Number(saved.temperature))
          ? Number(saved.temperature)
          : defaults.temperature,
        maxTokens:
          Number.isFinite(Number(saved.maxTokens)) && Number(saved.maxTokens) > 0
            ? Number(saved.maxTokens)
            : defaults.maxTokens,
        enableThinking:
          typeof saved.enableThinking === 'boolean'
            ? saved.enableThinking
            : defaults.enableThinking,
      };
    }

    // Migrasi halus dari v1: pertahankan endpoint/model/apiKey/temperature user,
    // sambil melonggarkan maxTokens & mengaktifkan thinking.
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      const migrated = {
        ...defaults,
        endpoint: legacy.endpoint || defaults.endpoint,
        model: legacy.model || defaults.model,
        apiKey: legacy.apiKey ?? defaults.apiKey,
        temperature: Number.isFinite(Number(legacy.temperature))
          ? Number(legacy.temperature)
          : defaults.temperature,
        maxTokens: Math.max(Number(legacy.maxTokens) || 0, 8000),
        enableThinking: true,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }

    return defaults;
  } catch {
    return defaults;
  }
}

export function saveLlamaConfig(cfg) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

export function buildPrescriptivePrompt(dailyRows) {
  const compactRows = dailyRows.map((d) => ({
    date: d.date,
    t_avg_c: Number(d.t_avg?.toFixed?.(2) ?? d.t_avg),
    t_max_c: Number(d.t_max?.toFixed?.(2) ?? d.t_max),
    t1_c: Number((d.t1_avg ?? d.t_avg)?.toFixed?.(2) ?? d.t_avg),
    t2_c: Number((d.t2_avg ?? d.t_avg)?.toFixed?.(2) ?? d.t_avg),
    v_rms_mv: Number(d.v_rms?.toFixed?.(2) ?? d.v_rms),
    v1_rms_mv: Number((d.v1_rms ?? d.v_rms)?.toFixed?.(2) ?? d.v_rms),
    v2_rms_mv: Number((d.v2_rms ?? d.v_rms)?.toFixed?.(2) ?? d.v_rms),
    i_avg_a: Number(d.i_avg?.toFixed?.(2) ?? d.i_avg),
    i_max_a: Number((d.i_max ?? d.i_avg)?.toFixed?.(2) ?? d.i_avg),
    emergency_trip: Boolean(d.emergency_trip),
  }));

  const systemPrompt = `Anda adalah AI Prescriptive Maintenance Engineer untuk Industrial IoT Motor Listrik (mengacu pedoman ISO 20816-1 dan batas operasi prototipe).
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
}`;

  const userPrompt = `Analisis data ringkasan harian 7 hari terakhir berikut dan keluarkan JSON sesuai skema:\n${JSON.stringify(compactRows, null, 2)}`;

  return { systemPrompt, userPrompt, compactRows };
}

function extractJsonFromText(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('Respons model kosong.');
  }

  // Hapus blok <think>...</think> jika model mengeluarkan reasoning inline
  const trimmed = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!trimmed) {
    throw new Error('Respons model kosong setelah memisahkan blok thinking.');
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    // Ekstrak blok ```json ... ``` atau substring { ... }
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      return JSON.parse(fenced[1].trim());
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Output LLM bukan format JSON yang valid.');
  }
}

function normalizeDiagnosis(parsed) {
  const healthRaw = Number(parsed.health_index);
  const health_index = Number.isFinite(healthRaw)
    ? Math.max(0, Math.min(100, Math.round(healthRaw)))
    : 50;

  let status = String(parsed.status || 'WARNING').toUpperCase().trim();
  if (status === 'WARN') status = 'WARNING';
  if (!['NORMAL', 'WARNING', 'CRITICAL'].includes(status)) {
    status = health_index >= 80 ? 'NORMAL' : health_index >= 50 ? 'WARNING' : 'CRITICAL';
  }

  const root_cause =
    typeof parsed.root_cause === 'string' && parsed.root_cause.trim()
      ? parsed.root_cause.trim()
      : 'Tidak ada keterangan akar masalah dari model.';

  const action_items = Array.isArray(parsed.action_items)
    ? parsed.action_items.map((x) => String(x).trim()).filter(Boolean)
    : [];

  return {
    health_index,
    status,
    root_cause,
    action_items: action_items.length
      ? action_items
      : ['Lakukan inspeksi visual kondisi motor dan verifikasi pembacaan sensor.'],
  };
}

/**
 * Menguji apakah Local LLaMA Server dapat dijangkau (via /v1/models atau /health).
 */
export async function testLlamaConnection(config) {
  const baseEndpoint = config.endpoint.replace(/\/v1\/chat\/completions\/?$/, '');
  const headers = {};
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }

  const candidates = [`${baseEndpoint}/v1/models`, `${baseEndpoint}/health`];
  let lastErr = 'Tidak ada respons';

  for (const url of candidates) {
    try {
      const res = await fetch(url, { method: 'GET', headers });
      if (res.ok) {
        let modelIds = [];
        let contextSize = null;
        try {
          const body = await res.json();
          if (Array.isArray(body?.data)) {
            modelIds = body.data.map((m) => m.id).filter(Boolean);
            contextSize = body.data[0]?.meta?.n_ctx ?? null;
          }
        } catch {
          // /health pada llama-server bisa berupa {"status":"ok"} tanpa data[]
        }
        return { ok: true, url, modelIds, contextSize };
      }
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err.message || 'Gagal terhubung';
    }
  }

  return { ok: false, error: lastErr };
}

/**
 * Mengirim 7-day summary ke Local LLaMA Server (OpenAI-compatible /v1/chat/completions).
 */
export async function requestLlamaDiagnosis(dailyRows, config) {
  if (!dailyRows?.length) {
    throw new Error('Data harian belum tersedia untuk dianalisis.');
  }

  const { systemPrompt, userPrompt } = buildPrescriptivePrompt(dailyRows);

  const headers = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }

  const maxTokens =
    Number.isFinite(Number(config.maxTokens)) && Number(config.maxTokens) > 0
      ? Math.round(Number(config.maxTokens))
      : 8000;
  const enableThinking = Boolean(config.enableThinking);

  const payload = {
    model: config.model || 'local-model',
    temperature: Number.isFinite(Number(config.temperature)) ? Number(config.temperature) : 0.15,
    max_tokens: maxTokens,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  };

  // Untuk llama.cpp (llama-server) dengan model reasoning seperti Nemotron/Qwen3,
  // matikan thinking agar output JSON cepat, singkat, dan tidak menghabiskan max_tokens.
  if (!enableThinking) {
    payload.chat_template_kwargs = { enable_thinking: false };
  }

  const startedAt = performance.now();
  let res = await fetch(config.endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  // Fallback otomatis jika server OpenAI-compatible lain menolak field chat_template_kwargs
  if (res.status === 400 && payload.chat_template_kwargs) {
    const errPreview = await res.text().catch(() => '');
    if (/chat_template_kwargs/i.test(errPreview)) {
      const { chat_template_kwargs: _ignored, ...fallbackPayload } = payload;
      res = await fetch(config.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(fallbackPayload),
      });
    } else {
      throw new Error(`Local LLaMA Server error (HTTP 400): ${errPreview || res.statusText}`);
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Local LLaMA Server error (HTTP ${res.status}): ${errText || res.statusText}`);
  }

  const data = await res.json();
  const choice = data?.choices?.[0];
  const rawContent = choice?.message?.content ?? data?.content ?? '';
  const reasoningContent = choice?.message?.reasoning_content ?? '';
  const finishReason = choice?.finish_reason ?? '';

  if (!rawContent && finishReason === 'length' && reasoningContent) {
    throw new Error(
      `Output JSON terpotong karena batas max_tokens (${maxTokens}) habis dipakai proses reasoning model. Nonaktifkan "Mode Thinking" atau naikkan Max Tokens di Pengaturan Server.`
    );
  }

  const parsed = extractJsonFromText(rawContent);
  const diagnosis = normalizeDiagnosis(parsed);
  const latencyMs = Math.round(performance.now() - startedAt);

  return {
    diagnosis,
    rawContent,
    reasoningContent,
    latencyMs,
    tokensPerSecond: Number.isFinite(Number(data?.timings?.predicted_per_second))
      ? Number(data.timings.predicted_per_second.toFixed(1))
      : null,
    usage: data?.usage || null,
    source: 'local-llama',
    model: data?.model || config.model,
    promptPreview: { systemPrompt, userPrompt },
  };
}

/**
 * Simulasi deterministik lokal (hanya dipakai jika operator memilih Mode Simulasi
 * saat Local LLaMA Server belum dinyalakan).
 */
export function runOfflineRuleFallback(dailyRows) {
  const first = dailyRows[0];
  const last = dailyRows[dailyRows.length - 1];
  const vibDelta = last.v_rms - first.v_rms;
  const tempDelta = last.t_avg - first.t_avg;
  const currDelta = last.i_avg - first.i_avg;

  const vibHigh = last.v_rms > 150 || vibDelta > 70;
  const tempHigh = last.t_avg > 45 || tempDelta > 6;
  const currHigh = last.i_avg > 2.5 || currDelta > 0.7;

  let diagnosis;
  if (last.emergency_trip || (tempHigh && currHigh)) {
    diagnosis = {
      health_index: last.emergency_trip ? 28 : 42,
      status: last.emergency_trip || last.i_avg > 2.8 ? 'CRITICAL' : 'WARNING',
      root_cause:
        'Terdeteksi tren kenaikan arus beban dan suhu motor secara bersamaan sementara getaran relatif stabil (pola Electrical Overload / fluktuasi suplai daya).',
      action_items: [
        'Periksa beban mekanis conveyor/pompa dari potensi kemacetan dalam 24 jam.',
        'Ukur keseimbangan tegangan antar fasa dan periksa terminal kabel daya motor.',
        'Evaluasi ulang batas trip arus jika beban produksi memang meningkat.',
      ],
    };
  } else if (vibHigh && tempHigh) {
    diagnosis = {
      health_index: 54,
      status: last.t_avg >= 50 ? 'CRITICAL' : 'WARNING',
      root_cause:
        'Korelasi kenaikan getaran RMS dan suhu casing secara bersamaan menunjukkan indikasi degradasi bearing atau berkurangnya pelumasan bantalan poros.',
      action_items: [
        'Lakukan pelumasan ulang bantalan poros (bearing) dalam tempo maksimal 3–5 hari kerja.',
        'Inspeksi suara gesekan abnormal pada housing bearing sisi depan (Piezo 1 & Suhu 1).',
        'Jadwalkan pengecekan kelurusan poros (shaft alignment) pada jendela maintenance terdekat.',
      ],
    };
  } else if (vibHigh) {
    diagnosis = {
      health_index: 68,
      status: 'WARNING',
      root_cause:
        'Lonjakan getaran RMS signifikan tanpa diikuti kenaikan suhu maupun arus beban mengarah pada Mechanical Unbalance atau baut dudukan motor yang kendur.',
      action_items: [
        'Periksa torsi pengencangan seluruh baut mounting pada dudukan motor.',
        'Cek kebersihan rotor/kipas dari penumpukan kotoran yang memicu ketidakseimbangan massa.',
        'Ulangi kalibrasi baseline sensor piezo setelah baut dikencangkan.',
      ],
    };
  } else {
    diagnosis = {
      health_index: 94,
      status: 'NORMAL',
      root_cause:
        'Seluruh parameter suhu, getaran RMS, dan konsumsi arus selama 7 hari berada dalam rentang operasional normal sesuai pedoman ISO 20816-1.',
      action_items: [
        'Lanjutkan pemantauan otomatis 24/7 tanpa tindakan perbaikan darurat.',
        'Pertahankan jadwal inspeksi pelumasan preventif berkala.',
      ],
    };
  }

  const { systemPrompt, userPrompt } = buildPrescriptivePrompt(dailyRows);
  return {
    diagnosis,
    rawContent: JSON.stringify(diagnosis, null, 2),
    latencyMs: 12,
    source: 'offline-fallback',
    model: 'Rule-Based Fallback (LLaMA Offline)',
    promptPreview: { systemPrompt, userPrompt },
  };
}
