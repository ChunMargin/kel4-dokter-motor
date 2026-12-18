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
    model: import.meta.env.VITE_LLAMA_MODEL || 'qwen3.5-9b-ud-q4_k_xl',
    apiKey: import.meta.env.VITE_LLAMA_API_KEY || '',
    temperature: Number(import.meta.env.VITE_LLAMA_TEMPERATURE ?? 0.15),
maxTokens: Number(import.meta.env.VITE_LLAMA_MAX_TOKENS ?? 8192),
    enableThinking: rawEnableThinking === 'true',
  };
}

export function loadLlamaConfig() {
  const defaults = getDefaultLlamaConfig();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
if (!raw) {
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
          maxTokens: Math.max(Number(legacy.maxTokens) || 0, defaults.maxTokens),
          enableThinking: true,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
      return defaults;
    }

    const saved = JSON.parse(raw);
    return {
      ...defaults,
      ...saved,
      temperature: Number.isFinite(Number(saved.temperature))
        ? Number(saved.temperature)
        : defaults.temperature,
      maxTokens:
        Number.isFinite(Number(saved.maxTokens)) && Number(saved.maxTokens) > 0
          ? Math.round(Number(saved.maxTokens))
          : defaults.maxTokens,
      enableThinking:
        typeof saved.enableThinking === 'boolean'
          ? saved.enableThinking
          : defaults.enableThinking,
    };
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
    ...(d.fan_pwm_avg != null ? { fan_pwm_pct: Math.round(Number(d.fan_pwm_avg)) } : {}),
    emergency_trip: Boolean(d.emergency_trip),
  }));

  const systemPrompt = `Anda adalah AI Prescriptive Maintenance Engineer untuk Industrial IoT Motor Listrik yang bekerja berdasarkan standar internasional **ISO 20816-1:2016** (General Guidelines) dan **ISO 20816-3** (Industrial Machines / Electric Motors).

=== 1. DEFINISI SENSOR & SATUAN PROTOTIPE (WAJIB DIPAHAMI) ===
Data ringkasan 7 hari terdiri dari:
- Suhu casing/bearing (2 sensor DS18B20, °C): \`t_avg_c\`, \`t_max_c\`, \`t1_c\` (Sisi 1 / Depan-DE), \`t2_c\` (Sisi 2 / Belakang-NDE).
- Getaran mekanis non-rotasi (2 sensor Piezoelektrik pada casing/housing, **mVrms**): \`v_rms_mv\`, \`v1_rms_mv\` (Sisi 1 / Depan-DE), \`v2_rms_mv\` (Sisi 2 / Belakang-NDE).
  PERHATIAN: \`v_rms_mv\`, \`v1_rms_mv\`, dan \`v2_rms_mv\` adalah **magnitudo GETARAN mekanis piezoelektrik (mVrms)**, BUKAN tegangan listrik suplai motor!
- Arus beban listrik motor (Ampere): \`i_avg_a\`, \`i_max_a\`.
- Pendinginan & proteksi: \`fan_pwm_pct\` (jika tersedia, 0–100%) dan \`emergency_trip\` (boolean trip darurat).

=== 2. KERANGKA EVALUASI ISO 20816-1:2016 & ISO 20816-3 ===
Gunakan DUA kriteria evaluasi resmi ISO 20816-1 Klausul 6.3 sekaligus:

A. KRITERIA I — Magnitudo Absolut & Vibration Severity (Klausul 4.3.3 & 6.3.2):
- Nilai **Vibration Severity** mesin ditentukan oleh **magnitudo getaran maksimum** antar titik sensor (\`max(v1_rms_mv, v2_rms_mv)\`) dan rata-rata \`v_rms_mv\`.
- Referensi industri motor listrik kecil–menengah (ISO 20816-1 Annex C Tabel C.1 & ISO 20816-3 Group 2 Rigid Support): batas A/B ≈ 0.71–1.4 mm/s, B/C ≈ 1.8–2.8 mm/s, C/D ≈ 4.5 mm/s. Sesuai Klausul 5 ISO 20816-1 (skala satuan instrumen situs), zona evaluasi dipetakan ke sensor Piezo prototipe:
  - **Zone A (As-New / Optimal)**: \`< 40 mVrms\` — kondisi mesin baru/prima.
  - **Zone B (Layak Kontinu)**: \`40 – 55 mVrms\` — dapat diterima untuk operasi jangka panjang tanpa batas waktu.
  - **Zone C (Waspada / ALARM)**: \`55 – 150 mVrms\` — tidak layak untuk operasi kontinu jangka panjang; operasi hanya boleh terbatas sampai tindakan perbaikan dijadwalkan.
  - **Zone D (Bahaya / TRIP)**: \`> 150 mVrms\` — cukup parah untuk menyebabkan kerusakan struktural/mekanis; butuh tindakan segera atau penghentian mesin.

B. KRITERIA II — Perubahan Magnitudo Terhadap Baseline / Tren (Klausul 6.3.3 & 6.4.2):
- Perubahan signifikan dari baseline awal (baik naik progresif/mendadak maupun turun drastis tidak wajar) **wajib diinvestigasi dan memicu status minimal WARNING meskipun nilai absolut belum masuk Zone C/D**.
- Pedoman 25% ISO 20816: kenaikan getaran \`≥ +25%\` dari baseline stabil (atau \`Δv_rms ≥ +15 mVrms\`, atau tren naik monoton ≥ 3 hari berturut-turut) adalah indikator kuat kerusakan yang sedang berkembang (*incipient fault*).

C. BATAS OPERASIONAL ALARM & TRIP (Klausul 6.4.1–6.4.3):
- **Batas Suhu Prototipe**: Normal \`< 40 °C\`, Hangat/ALARM \`40 – 50 °C\`, Panas/TRIP \`> 50 °C\`.
- **Batas Arus Beban Prototipe**: Ringan \`< 1.5 A\`, Normal \`1.5 – 2.5 A\`, Berat/ALARM \`2.5 – 2.8 A\`, Overload/TRIP \`> 2.8 A\`.
- **ALARM (\`WARNING\`)**: Masuk Zone C, ATAU melanggar Kriteria II (tren naik >25% / monoton), ATAU suhu 40–50 °C, ATAU arus 2.5–2.8 A. Operasi boleh berlanjut terbatas sambil investigasi & penjadwalan maintenance.
- **TRIP (\`CRITICAL\`)**: Masuk Zone D (\`v_rms > 150 mVrms\` atau sensor lokal \`v1_rms/v2_rms > 180 mVrms\` ≈ 1.25× batas C/D), ATAU suhu \`> 50 °C\`, ATAU arus \`> 2.8 A\`, ATAU \`emergency_trip: true\`. Wajib penghentian segera / penurunan beban darurat.

=== 3. MATRIKS POLA DETEKSI KERUSAKAN (ISO 20816-1 Annex B + Korelasi Multi-Variabel) ===
Sesuai ISO 20816-1 Klausul 6.5.3 & Annex B, getaran broadband saja perlu dikorelasikan dengan suhu casing/bearing, asimetri sensor (Sisi 1 vs Sisi 2), dan arus beban untuk membedakan akar masalah:

1. **Pola Normal (Zone A/B Stabil)**:
   - Getaran \`< 55 mVrms\` tanpa tren naik Kriteria II, suhu \`< 40 °C\`, arus \`≤ 2.5 A\`, \`emergency_trip: false\`.
   - Diagnosis: Operasi stabil sesuai ISO 20816 Zone A/B.
2. **Pola A — Mechanical Unbalance / Baut Mounting Kendur / Misalignment**:
   - Ciri: **Getaran naik tajam/progresif** (Kriteria I Zone C/D atau Kriteria II naik >25%), **suhu stabil (< 40 °C, ΔT kecil)**, dan **arus stabil (1.5–2.5 A)**.
   - Catatan lokalisasi: Bandingkan \`v1_rms_mv\` vs \`v2_rms_mv\` untuk mengidentifikasi sisi dudukan/rotor yang paling terdampak. Rekomendasi teknis mencakup cek torsi baut mounting/baseplate, kebersihan rotor/kipas & *rotor balancing* (ISO 21940), serta pengecekan kelurusan poros (*shaft alignment*).
3. **Pola B — Degradasi Rolling Element Bearing / Kurang Pelumasan (ISO 20816-1 Annex B)**:
   - Ciri: **Getaran meningkat DAN suhu meningkat bersamaan** akibat gesekan mekanis internal, sementara **arus beban relatif stabil** (atau naik tipis).
   - Catatan lokalisasi: Perhatikan asimetri lokal (mis. \`v1_rms_mv > v2_rms_mv\` bersamaan dengan \`t1_c > t2_c\` menandakan degradasi terpusat pada bearing Sisi 1/DE). Rekomendasi teknis mencakup pelumasan ulang (*re-greasing*), inspeksi akustik/impak frekuensi tinggi/termografi (Annex B.4–B.5), cek *shaft alignment*, dan penjadwalan penggantian bearing bila sudah Zone D atau T > 50 °C.
4. **Pola C — Electrical Overload / Beban Mekanis Macet / Fluktuasi Tegangan**:
   - Ciri: **Suhu meningkat DAN arus beban meningkat bersamaan** (\`i_avg_a > 2.5 A\` / \`i_max_a\` tinggi, \`fan_pwm_pct\` tinggi), sementara **getaran tetap stabil di Zone A/B (< 55 mVrms)** dan suhu \`t1_c ≈ t2_c\` naik merata.
   - Rekomendasi teknis mencakup inspeksi kemacetan beban mekanis (conveyor/pompa/transmisi), pengukuran keseimbangan tegangan & koneksi terminal 3-fasa, pengecekan pendinginan/ventilasi motor, serta evaluasi setting relay proteksi arus.
5. **Pola D — Kegagalan Campuran / Kritis Lanjutan (Seized Bearing / Rotor Rubbing)**:
   - Ciri: **KETIGA parameter sekaligus tinggi** (Getaran Zone D > 150 mVrms + Suhu > 50 °C + Arus ikut melonjak > 2.5 A) ATAU \`emergency_trip: true\` disertai getaran Zone D. (Catatan: jika getaran Zone D + suhu > 50 °C tetapi arus masih stabil ≤ 2.5 A dan \`emergency_trip: false\`, klasifikasikan tetap sebagai **Pola B — Degradasi Bearing tahap CRITICAL**, bukan Pola D.)
   - Rekomendasi: Hentikan motor segera (*emergency shutdown*), lakukan LOTO, dan inspeksi menyeluruh bearing serta celah rotor-stator sebelum dioperasikan kembali.
6. **Pola E — Peringatan Dini Kriteria II (Incipient Fault)**:
   - Ciri: Nilai getaran masih di Zone B atau awal Zone C, tetapi sudah naik >25% dari hari pertama atau naik berturut-turut ≥ 3 hari.
   - Rekomendasi: Tetapkan status \`WARNING\`, perketat interval pemantauan, dan jadwalkan inspeksi preventif sebelum masuk Zone C/D.

=== 4. ATURAN PENENTUAN SKOR & FORMAT OUTPUT KETAT ===
1. Kalibrasi \`health_index\` (integer 0–100) & \`status\`:
   - \`80–100\` → \`"NORMAL"\` (Zone A/B, tidak melanggar Kriteria II, T < 40 °C, I ≤ 2.5 A, tanpa trip)
   - \`50–79\` → \`"WARNING"\` (Zone C / ALARM, atau pelanggaran Kriteria II, atau T 40–50 °C, atau I 2.5–2.8 A)
   - \`0–49\` → \`"CRITICAL"\` (Zone D / TRIP > 150 mVrms, atau T > 50 °C, atau I > 2.8 A, atau \`emergency_trip: true\`)
2. Pada \`root_cause\`, jelaskan secara ringkas dan teknis dalam Bahasa Indonesia dengan menyertakan: (a) Zona ISO 20816 (A/B/C/D) & kriteria yang terpicu (Kriteria I / Kriteria II), (b) angka tren 7 hari (hari awal → hari akhir), dan (c) sisi sensor dominan (Sisi 1/DE vs Sisi 2/NDE) jika ada perbedaan mencolok.
3. PROSES BERPIKIR RINGKAS (SATU KALI JALAN): Lakukan penalaran secara linear, padat, dan sekali jalan (maksimal 5–6 poin singkat: Kriteria I/Zona, Kriteria II/Tren, Suhu & Arus, Asimetri DE/NDE, Pola, Skor MHI). DILARANG mengulang pengecekan yang sama, berputar-putar, atau ragu-ragu ("Wait, actually...", "Let me double check..."). Begitu kesimpulan didapat, langsung akhiri proses berpikir dan cetak JSON.
4. Jawab HANYA dengan objek JSON valid tanpa teks pengantar/penutup di luar JSON:
{
  "health_index": <integer 0 sampai 100>,
  "status": <"NORMAL" | "WARNING" | "CRITICAL">,
  "root_cause": "<analisis ringkas berbasis ISO 20816 dalam Bahasa Indonesia>",
  "action_items": ["<instruksi kerja teknis konkret, terukur, & berprioritas untuk teknisi>"]
}`;

  const userPrompt = `Analisis data ringkasan harian 7 hari terakhir berikut menggunakan Kriteria I & II ISO 20816 serta korelasi silang multi-variabel, lalu keluarkan JSON sesuai skema:\n${JSON.stringify(compactRows, null, 2)}`;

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

export function getLlamaBaseUrl(endpoint = '') {
  return String(endpoint || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/v1\/chat\/completions$/i, '')
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/v1\/completions$/i, '')
    .replace(/\/v1\/models$/i, '')
    .replace(/\/models$/i, '')
    .replace(/\/+$/, '');
}

function buildAuthHeaders(apiKey, extra = {}) {
  const headers = { ...extra };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

function parseArgValue(args, flags) {
  if (!Array.isArray(args)) return null;
  for (let i = 0; i < args.length; i += 1) {
    if (flags.includes(args[i]) && i + 1 < args.length) {
      return args[i + 1];
    }
  }
  return null;
}

async function fetchJsonSafe(url, { method = 'GET', headers = {}, body, signal, timeoutMs = 8000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      return { ok: false, status: 0, error: 'Dibatalkan' };
    }
    signal.addEventListener('abort', onParentAbort, { once: true });
  }

  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text().catch(() => '');
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!res.ok) {
      const msg = data?.error?.message || data?.error || text || `HTTP ${res.status}`;
      return { ok: false, status: res.status, data, error: String(msg).trim() };
    }
    return { ok: true, status: res.status, data };
  } catch (err) {
    const msg =
      err?.name === 'AbortError'
        ? signal?.aborted
          ? 'Dibatalkan'
          : 'Timeout menghubungi server'
        : err?.message || 'Gagal terhubung';
    return { ok: false, status: 0, error: msg };
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onParentAbort);
    }
  }
}

/**
 * Menyinkronkan status live dari LLaMA Server (Router Mode maupun Single-Model Mode).
 * Mengambil daftar model + status VRAM (loaded/loading/unloaded/sleeping/failed),
 * metadata props, n_ctx aktif, dan status slot jika tersedia.
 */
export async function fetchLlamaServerStatus(config, options = {}) {
  const { signal, includeActiveProps = true } = options;
  const baseUrl = getLlamaBaseUrl(config?.endpoint);
  if (!baseUrl) {
    return { ok: false, checkedAt: Date.now(), baseUrl: '', error: 'Endpoint belum diisi.' };
  }

  const headers = buildAuthHeaders(config?.apiKey);

  const [propsRes, modelsRes, healthRes] = await Promise.all([
    fetchJsonSafe(`${baseUrl}/props`, { headers, signal, timeoutMs: 6000 }),
    fetchJsonSafe(`${baseUrl}/models`, { headers, signal, timeoutMs: 6000 }),
    fetchJsonSafe(`${baseUrl}/health`, { headers, signal, timeoutMs: 5000 }),
  ]);

  let finalModelsRes = modelsRes;
  if (!finalModelsRes.ok || !Array.isArray(finalModelsRes.data?.data)) {
    const v1ModelsRes = await fetchJsonSafe(`${baseUrl}/v1/models`, {
      headers,
      signal,
      timeoutMs: 6000,
    });
    if (v1ModelsRes.ok && Array.isArray(v1ModelsRes.data?.data)) {
      finalModelsRes = v1ModelsRes;
    }
  }

  const anyOk = propsRes.ok || finalModelsRes.ok || healthRes.ok;
  if (!anyOk) {
    return {
      ok: false,
      checkedAt: Date.now(),
      baseUrl,
      error: finalModelsRes.error || healthRes.error || propsRes.error || 'Server tidak merespons',
    };
  }

  const props = propsRes.ok && propsRes.data ? propsRes.data : null;
  const rawModels = Array.isArray(finalModelsRes.data?.data) ? finalModelsRes.data.data : [];

  const isRouter =
    props?.role === 'router' ||
    rawModels.some((m) => m?.status && typeof m.status.value === 'string');

  const models = rawModels
    .filter((m) => m?.id)
    .map((m) => {
      const statusObj = m.status || {};
      const args = Array.isArray(statusObj.args) ? statusObj.args : [];
      const meta = m.meta || {};
      const argCtxRaw = parseArgValue(args, ['--ctx-size', '-c']);
      const argCtx = argCtxRaw && Number.isFinite(Number(argCtxRaw)) ? Number(argCtxRaw) : null;
      const metaCtx = Number.isFinite(Number(meta.n_ctx)) && Number(meta.n_ctx) > 0 ? Number(meta.n_ctx) : null;
      const singlePropsCtx =
        !isRouter && Number.isFinite(Number(props?.default_generation_settings?.n_ctx))
          ? Number(props.default_generation_settings.n_ctx)
          : null;

      let status = isRouter ? String(statusObj.value || 'unloaded').toLowerCase() : 'loaded';
      if (statusObj.failed && status !== 'failed') {
        status = 'failed';
      }

      return {
        id: m.id,
        status,
        ctxSize: metaCtx || argCtx || singlePropsCtx || null,
        contextLength: Number(m.context_length || meta.n_ctx_train) || null,
        sizeBytes: Number(meta.size) || null,
        paramsCount: Number(meta.n_params) || null,
        quant: meta.ftype || (!isRouter ? props?.model_ftype : null) || null,
        modelPath: parseArgValue(args, ['--model', '-m']) || (!isRouter ? props?.model_path : null) || null,
        error: typeof statusObj.error === 'string' && statusObj.error ? statusObj.error : null,
        source: m.source || null,
      };
    });

  // Jika single-model mode tidak mengembalikan /v1/models tapi /props punya model_alias
  if (!isRouter && models.length === 0 && props?.model_alias && props.model_alias !== 'llama-server') {
    models.push({
      id: props.model_alias,
      status: props.is_sleeping ? 'sleeping' : 'loaded',
      ctxSize: Number(props?.default_generation_settings?.n_ctx) || null,
      contextLength: null,
      sizeBytes: null,
      paramsCount: null,
      quant: props.model_ftype || null,
      modelPath: props.model_path || null,
      error: null,
      source: 'single',
    });
  }

  const loadedModelIds = models.filter((m) => m.status === 'loaded').map((m) => m.id);
  const loadingModelIds = models.filter((m) => m.status === 'loading').map((m) => m.id);
  const sleepingModelIds = models.filter((m) => m.status === 'sleeping').map((m) => m.id);

  let activeModelId =
    loadedModelIds[0] ||
    sleepingModelIds[0] ||
    (!isRouter ? models[0]?.id || props?.model_alias || null : null);

  let activeProps = !isRouter ? props : null;
  let slotsSummary = null;

  if (includeActiveProps && activeModelId) {
    if (isRouter) {
      const modelPropsRes = await fetchJsonSafe(
        `${baseUrl}/props?model=${encodeURIComponent(activeModelId)}`,
        { headers, signal, timeoutMs: 5000 }
      );
      if (modelPropsRes.ok && modelPropsRes.data) {
        activeProps = modelPropsRes.data;
        const target = models.find((m) => m.id === activeModelId);
        if (target) {
          const liveCtx = Number(activeProps?.default_generation_settings?.n_ctx);
          if (Number.isFinite(liveCtx) && liveCtx > 0) target.ctxSize = liveCtx;
          if (activeProps?.model_ftype && !target.quant) target.quant = activeProps.model_ftype;
          if (activeProps?.is_sleeping) target.status = 'sleeping';
        }
      }
    }

    const slotsEnabled = activeProps?.endpoint_slots !== false;
    if (slotsEnabled) {
      const slotsUrl = isRouter
        ? `${baseUrl}/slots?model=${encodeURIComponent(activeModelId)}`
        : `${baseUrl}/slots`;
      const slotsRes = await fetchJsonSafe(slotsUrl, { headers, signal, timeoutMs: 4000 });
      if (slotsRes.ok && Array.isArray(slotsRes.data)) {
        const total = slotsRes.data.length;
        const busy = slotsRes.data.filter((s) => Boolean(s?.is_processing)).length;
        slotsSummary = { total, busy, idle: Math.max(0, total - busy) };
      }
    }
  }

  const activeModelObj = models.find((m) => m.id === activeModelId) || null;
  const activeContextSize =
    activeModelObj?.ctxSize ||
    Number(activeProps?.default_generation_settings?.n_ctx) ||
    null;

  return {
    ok: true,
    checkedAt: Date.now(),
    baseUrl,
    url: finalModelsRes.ok ? `${baseUrl}/models` : `${baseUrl}/health`,
    healthStatus: healthRes.ok ? healthRes.data?.status || 'ok' : 'ok',
    isRouter,
    canManageModels: isRouter,
    maxInstances:
      Number.isFinite(Number(props?.max_instances)) ? Number(props.max_instances) : isRouter ? 1 : null,
    modelsAutoload: typeof props?.models_autoload === 'boolean' ? props.models_autoload : null,
    buildInfo: props?.build_info || activeProps?.build_info || null,
    models,
    modelIds: models.map((m) => m.id),
    loadedModelIds,
    loadingModelIds,
    sleepingModelIds,
    activeModelId,
    activeContextSize,
    contextSize: activeContextSize,
    activeProps,
    slotsSummary,
  };
}

/**
 * Menguji apakah Local LLaMA Server dapat dijangkau (wrapper kompatibilitas).
 */
export async function testLlamaConnection(config, options = {}) {
  return fetchLlamaServerStatus(config, options);
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Operasi dibatalkan.'));
      return;
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Operasi dibatalkan.'));
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Memerintahkan llama-server Router Mode untuk memuat model ke VRAM (`POST /models/load`)
 * lalu memantau progres sampai status menjadi `loaded`.
 */
export async function loadLlamaModel(config, modelId, options = {}) {
  const { onProgress, timeoutMs = 180000, pollIntervalMs = 1200, signal } = options;
  const baseUrl = getLlamaBaseUrl(config?.endpoint);
  if (!baseUrl) throw new Error('Endpoint server belum diisi.');
  if (!modelId) throw new Error('ID model belum dipilih.');

  const headers = buildAuthHeaders(config?.apiKey, { 'Content-Type': 'application/json' });
  const startedAt = Date.now();

  onProgress?.({ phase: 'requesting', modelId, elapsedMs: 0 });

  const loadRes = await fetchJsonSafe(`${baseUrl}/models/load`, {
    method: 'POST',
    headers,
    body: { model: modelId },
    signal,
    timeoutMs: 20000,
  });

  if (!loadRes.ok) {
    throw new Error(
      `Gagal memerintahkan load model '${modelId}': ${loadRes.error || `HTTP ${loadRes.status}`}`
    );
  }

  while (Date.now() - startedAt < timeoutMs) {
    const status = await fetchLlamaServerStatus(config, { signal, includeActiveProps: false });
    if (status.ok) {
      const target = status.models.find((m) => m.id === modelId);
      const state = target?.status || 'unknown';
      onProgress?.({
        phase: state,
        modelId,
        elapsedMs: Date.now() - startedAt,
        serverStatus: status,
      });

      if (state === 'loaded') {
        return fetchLlamaServerStatus(config, { signal, includeActiveProps: true });
      }
      if (state === 'failed') {
        throw new Error(
          target?.error || `Server gagal memuat model '${modelId}' ke VRAM (cek log llama-server).`
        );
      }
    }
    await sleep(pollIntervalMs, signal);
  }

  throw new Error(
    `Timeout menunggu model '${modelId}' selesai dimuat ke VRAM (${Math.round(timeoutMs / 1000)} dtk).`
  );
}

/**
 * Memerintahkan llama-server Router Mode untuk melepas model dari VRAM (`POST /models/unload`)
 * lalu memantau sampai status menjadi `unloaded`.
 */
export async function unloadLlamaModel(config, modelId, options = {}) {
  const { onProgress, timeoutMs = 30000, pollIntervalMs = 600, signal } = options;
  const baseUrl = getLlamaBaseUrl(config?.endpoint);
  if (!baseUrl) throw new Error('Endpoint server belum diisi.');
  if (!modelId) throw new Error('ID model yang akan di-unload tidak valid.');

  const headers = buildAuthHeaders(config?.apiKey, { 'Content-Type': 'application/json' });
  const startedAt = Date.now();

  onProgress?.({ phase: 'unloading', modelId, elapsedMs: 0 });

  const unloadRes = await fetchJsonSafe(`${baseUrl}/models/unload`, {
    method: 'POST',
    headers,
    body: { model: modelId },
    signal,
    timeoutMs: 15000,
  });

  if (!unloadRes.ok) {
    throw new Error(
      `Gagal memerintahkan unload model '${modelId}': ${unloadRes.error || `HTTP ${unloadRes.status}`}`
    );
  }

  while (Date.now() - startedAt < timeoutMs) {
    const status = await fetchLlamaServerStatus(config, { signal, includeActiveProps: false });
    if (status.ok) {
      const target = status.models.find((m) => m.id === modelId);
      const state = target?.status || 'unloaded';
      onProgress?.({
        phase: state,
        modelId,
        elapsedMs: Date.now() - startedAt,
        serverStatus: status,
      });
      if (state === 'unloaded') {
        return fetchLlamaServerStatus(config, { signal, includeActiveProps: true });
      }
    }
    await sleep(pollIntervalMs, signal);
  }

  return fetchLlamaServerStatus(config, { signal, includeActiveProps: true });
}

/**
 * Membaca stream SSE (Server-Sent Events) dari endpoint OpenAI-compatible (`/v1/chat/completions` dengan `stream: true`)
 * agar bebas dari HTTP 524 timeout Cloudflare Tunnel sekaligus mengirim progres live ke UI.
 */
async function readChatCompletionStream(res, startedAt, onProgress) {
  const reader = res.body?.getReader?.();
  if (!reader) {
    throw new Error('Browser tidak mendukung ReadableStream untuk SSE.');
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let rawContent = '';
  let reasoningContent = '';
  let finishReason = '';
  let usage = null;
  let timings = null;
  let model = '';
  let lastEmitAt = 0;

  const emitProgress = (force = false) => {
    if (typeof onProgress !== 'function') return;
    const now = performance.now();
    if (!force && now - lastEmitAt < 120) return;
    lastEmitAt = now;
    const phase = rawContent ? 'json' : reasoningContent ? 'thinking' : 'waiting';
    onProgress({
      phase,
      reasoningText: reasoningContent,
      contentText: rawContent,
      reasoningChars: reasoningContent.length,
      contentChars: rawContent.length,
      elapsedMs: Math.round(now - startedAt),
    });
  };

  emitProgress(true);

  const processLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line || line.startsWith(':') || !line.startsWith('data:')) return;
    const dataStr = line.slice(5).trim();
    if (!dataStr || dataStr === '[DONE]') return;

    let chunk;
    try {
      chunk = JSON.parse(dataStr);
    } catch {
      return;
    }

    if (chunk.model) model = chunk.model;
    if (chunk.usage) usage = chunk.usage;
    if (chunk.timings) timings = chunk.timings;

    const choice = chunk.choices?.[0];
    if (!choice) return;

    const delta = choice.delta || {};
    const rPiece = delta.reasoning_content ?? delta.reasoning ?? '';
    const cPiece = delta.content ?? '';

    if (rPiece) reasoningContent += rPiece;
    if (cPiece) rawContent += cPiece;
    if (choice.finish_reason) finishReason = choice.finish_reason;

    if (rPiece || cPiece) {
      emitProgress(false);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      processLine(line);
    }
  }

  if (buffer.trim()) {
    processLine(buffer);
  }

  emitProgress(true);

  return { rawContent, reasoningContent, finishReason, usage, timings, model };
}

/**
 * Mengirim 7-day summary ke Local LLaMA Server (OpenAI-compatible /v1/chat/completions)
 * menggunakan SSE Streaming (`stream: true`) agar bebas timeout Cloudflare Tunnel (HTTP 524).
 */
export async function requestLlamaDiagnosis(dailyRows, config, options = {}) {
  const { onProgress } = options;

  if (!dailyRows?.length) {
    throw new Error('Data harian belum tersedia untuk dianalisis.');
  }

  const { systemPrompt, userPrompt } = buildPrescriptivePrompt(dailyRows);

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream, application/json',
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
    presence_penalty: 0.6,
    max_tokens: maxTokens,
    stream: true,
    stream_options: { include_usage: true },
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  };

  // Untuk llama.cpp (llama-server) dengan model reasoning seperti Qwen3.5/Nemotron:
  payload.chat_template_kwargs = { enable_thinking: enableThinking };

  const startedAt = performance.now();
  let activePayload = { ...payload };

  let res = await fetch(config.endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(activePayload),
  });

  // Fallback otomatis jika server OpenAI-compatible lain menolak field opsional tertentu
  if (res.status === 400) {
    const errPreview = await res.text().catch(() => '');
    const stripped = { ...activePayload };
    let retried = false;

    if (/chat_template_kwargs/i.test(errPreview) && stripped.chat_template_kwargs) {
      delete stripped.chat_template_kwargs;
      retried = true;
    }
    if (/stream_options/i.test(errPreview) && stripped.stream_options) {
      delete stripped.stream_options;
      retried = true;
    }
    if (/presence_penalty/i.test(errPreview) && stripped.presence_penalty !== undefined) {
      delete stripped.presence_penalty;
      retried = true;
    }

    if (retried) {
      activePayload = stripped;
      res = await fetch(config.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(activePayload),
      });
    } else {
      throw new Error(`Local LLaMA Server error (HTTP 400): ${errPreview || res.statusText}`);
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Local LLaMA Server error (HTTP ${res.status}): ${errText || res.statusText}`);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  let rawContent = '';
  let reasoningContent = '';
  let finishReason = '';
  let usage = null;
  let timings = null;
  let responseModel = config.model;

  if (contentType.includes('text/event-stream')) {
    const streamed = await readChatCompletionStream(res, startedAt, onProgress);
    rawContent = streamed.rawContent;
    reasoningContent = streamed.reasoningContent;
    finishReason = streamed.finishReason;
    usage = streamed.usage;
    timings = streamed.timings;
    responseModel = streamed.model || config.model;
  } else {
    const data = await res.json();
    const choice = data?.choices?.[0];
    rawContent = choice?.message?.content ?? data?.content ?? '';
    reasoningContent = choice?.message?.reasoning_content ?? '';
    finishReason = choice?.finish_reason ?? '';
    usage = data?.usage || null;
    timings = data?.timings || null;
    responseModel = data?.model || config.model;
  }

  if (!rawContent && finishReason === 'length' && reasoningContent) {
    throw new Error(
      `Output JSON terpotong karena batas max_tokens (${maxTokens}) habis dipakai proses reasoning model. Naikkan Max Tokens dan pastikan context size (n_ctx) llama-server cukup besar, atau nonaktifkan "Mode Thinking".`
    );
  }

  const parsed = extractJsonFromText(rawContent);
  const diagnosis = normalizeDiagnosis(parsed);
  const latencyMs = Math.round(performance.now() - startedAt);

  const computedTps = Number.isFinite(Number(timings?.predicted_per_second))
    ? Number(timings.predicted_per_second.toFixed(1))
    : usage?.completion_tokens && latencyMs > 0
    ? Number(((usage.completion_tokens / latencyMs) * 1000).toFixed(1))
    : null;

  return {
    diagnosis,
    rawContent,
    reasoningContent,
    latencyMs,
    tokensPerSecond: computedTps,
    usage,
    source: 'local-llama',
    model: responseModel,
    promptPreview: { systemPrompt, userPrompt },
  };
}
