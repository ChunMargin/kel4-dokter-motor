import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X,
  Server,
  CheckCircle2,
  AlertCircle,
  Database,
  RefreshCw,
  PowerOff,
  Play,
  LoaderCircle,
  Cpu,
  AlertTriangle,
} from 'lucide-react';
import {
  fetchLlamaServerStatus,
  loadLlamaModel,
  unloadLlamaModel,
  getDefaultLlamaConfig,
} from '../services/llmService';

const DEFAULT_PUBLIC_ENDPOINT = (() => {
  const envEndpoint = getDefaultLlamaConfig().endpoint;
  if (/^https?:\/\//i.test(envEndpoint)) return envEndpoint;
  return 'https://llama-server.chunmargin.my.id/v1/chat/completions';
})();

const ENDPOINT_PRESETS = [
  { label: 'Tunnel Publik', endpoint: DEFAULT_PUBLIC_ENDPOINT },
  { label: 'Proxy Lokal (/api/llm)', endpoint: '/api/llm/v1/chat/completions' },
  { label: 'Ollama (:11434)', endpoint: 'http://127.0.0.1:11434/v1/chat/completions' },
  { label: 'LM Studio (:1234)', endpoint: 'http://127.0.0.1:1234/v1/chat/completions' },
];

function formatBytesGB(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return null;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

function getModelStateBadge(status) {
  switch (status) {
    case 'loaded':
      return {
        label: 'Aktif di VRAM',
        dot: 'bg-emerald-400',
        pill: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300',
      };
    case 'loading':
      return {
        label: 'Memuat ke VRAM...',
        dot: 'bg-cyan-400 animate-pulse',
        pill: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-200',
      };
    case 'sleeping':
      return {
        label: 'Sleeping',
        dot: 'bg-amber-400',
        pill: 'border-amber-400/25 bg-amber-400/10 text-amber-200',
      };
    case 'failed':
      return {
        label: 'Gagal dimuat',
        dot: 'bg-rose-400',
        pill: 'border-rose-400/25 bg-rose-400/10 text-rose-300',
      };
    default:
      return {
        label: 'Standby (Unloaded)',
        dot: 'bg-slate-500',
        pill: 'border-slate-700 bg-slate-900 text-slate-400',
      };
  }
}

function normalizeFormConfig(form) {
  return {
    ...form,
    endpoint: String(form.endpoint || '').trim(),
    model: String(form.model || '').trim(),
    temperature: Number.isFinite(Number(form.temperature)) ? Number(form.temperature) : 0.15,
    maxTokens:
      Number.isFinite(Number(form.maxTokens)) && Number(form.maxTokens) > 0
        ? Math.round(Number(form.maxTokens))
        : 8192,
    enableThinking: Boolean(form.enableThinking),
  };
}

export default function LlamaSettingsModal({
  open,
  onClose,
  config,
  onSave,
  onApplyConfig,
  serverStatus,
  onServerStatusChange,
  firebaseConfigured,
  onSeedFirestore,
  seeding,
}) {
  const [form, setForm] = useState(config);
  const [liveStatus, setLiveStatus] = useState(serverStatus);
  const [syncing, setSyncing] = useState(false);
  const [actionState, setActionState] = useState(null); // { type: 'load'|'unload', modelId, elapsedMs }
  const [actionMessage, setActionMessage] = useState(null); // { tone: 'ok'|'err', text }
  const abortRef = useRef(null);

  const cancelPendingOp = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  };

  const syncWithServer = useCallback(
    async (targetForm, { autoSyncModel = true } = {}) => {
      setSyncing(true);
      try {
        const status = await fetchLlamaServerStatus(targetForm);
        setLiveStatus(status);
        if (targetForm.endpoint === config.endpoint) {
          onServerStatusChange?.(status);
        }
        if (status.ok && autoSyncModel && status.models.length > 0) {
          setForm((prev) => {
            if (status.activeModelId && prev.model !== status.activeModelId) {
              return { ...prev, model: status.activeModelId };
            }
            if (!status.activeModelId && !status.modelIds.includes(prev.model)) {
              return { ...prev, model: status.modelIds[0] };
            }
            return prev;
          });
        }
        return status;
      } finally {
        setSyncing(false);
      }
    },
    [config.endpoint, onServerStatusChange]
  );

  useEffect(() => {
    if (open) {
      setForm(config);
      setLiveStatus(serverStatus);
      setActionState(null);
      setActionMessage(null);
      syncWithServer(config, { autoSyncModel: true });
    } else {
      cancelPendingOp();
    }
    return () => cancelPendingOp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Auto-refresh jika ada model sedang dimuat dari klien lain (mis. llama-cli / tab lain)
  useEffect(() => {
    if (!open || actionState || !liveStatus?.ok || !liveStatus.loadingModelIds?.length) {
      return undefined;
    }
    const timer = setTimeout(() => {
      syncWithServer(form, { autoSyncModel: true });
    }, 1500);
    return () => clearTimeout(timer);
  }, [open, actionState, liveStatus, form, syncWithServer]);

  if (!open) return null;

  const isBusy = Boolean(actionState);

  const handleLoadModel = async (modelId) => {
    cancelPendingOp();
    const controller = new AbortController();
    abortRef.current = controller;
    setActionMessage(null);
    setActionState({ type: 'load', modelId, elapsedMs: 0 });

    try {
      const updatedStatus = await loadLlamaModel(form, modelId, {
        signal: controller.signal,
        onProgress: ({ elapsedMs, serverStatus: partialStatus }) => {
          setActionState({ type: 'load', modelId, elapsedMs });
          if (partialStatus) {
            setLiveStatus(partialStatus);
          }
        },
      });

      setLiveStatus(updatedStatus);
      onServerStatusChange?.(updatedStatus);

      const nextCfg = normalizeFormConfig({ ...form, model: modelId });
      setForm(nextCfg);
      onApplyConfig?.(nextCfg);

      setActionMessage({
        tone: 'ok',
        text: `Model '${modelId}' aktif di VRAM dan langsung disinkronkan ke dashboard.`,
      });
    } catch (err) {
      if (err?.message !== 'Operasi dibatalkan.') {
        setActionMessage({
          tone: 'err',
          text: err?.message || `Gagal memuat model '${modelId}'.`,
        });
        await syncWithServer(form, { autoSyncModel: false });
      }
    } finally {
      abortRef.current = null;
      setActionState(null);
    }
  };

  const handleUnloadModel = async (modelId) => {
    cancelPendingOp();
    const controller = new AbortController();
    abortRef.current = controller;
    setActionMessage(null);
    setActionState({ type: 'unload', modelId, elapsedMs: 0 });

    try {
      const updatedStatus = await unloadLlamaModel(form, modelId, {
        signal: controller.signal,
        onProgress: ({ elapsedMs, serverStatus: partialStatus }) => {
          setActionState({ type: 'unload', modelId, elapsedMs });
          if (partialStatus) {
            setLiveStatus(partialStatus);
          }
        },
      });

      setLiveStatus(updatedStatus);
      onServerStatusChange?.(updatedStatus);
      setActionMessage({
        tone: 'ok',
        text: `Model '${modelId}' berhasil di-unload dari VRAM. Server tetap online (mode standby).`,
      });
    } catch (err) {
      if (err?.message !== 'Operasi dibatalkan.') {
        setActionMessage({
          tone: 'err',
          text: err?.message || `Gagal unload model '${modelId}'.`,
        });
        await syncWithServer(form, { autoSyncModel: false });
      }
    } finally {
      abortRef.current = null;
      setActionState(null);
    }
  };

  const handleSelectModelOnly = (modelId) => {
    const nextCfg = normalizeFormConfig({ ...form, model: modelId });
    setForm(nextCfg);
    onApplyConfig?.(nextCfg);
    setActionMessage({
      tone: 'ok',
      text: `Target model diatur ke '${modelId}'${
        liveStatus?.modelsAutoload ? ' (akan dimuat otomatis saat diagnosis dijalankan).' : '.'
      }`,
    });
  };

  const handlePresetClick = (endpoint) => {
    const nextForm = { ...form, endpoint };
    setForm(nextForm);
    setActionMessage(null);
    syncWithServer(nextForm, { autoSyncModel: true });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const normalized = normalizeFormConfig(form);
    onSave(normalized);
    if (liveStatus) {
      onServerStatusChange?.(liveStatus);
    }
    onClose();
  };

  const selectedModelObj = liveStatus?.models?.find((m) => m.id === form.model) || null;
  const effectiveCtx = selectedModelObj?.ctxSize || liveStatus?.activeContextSize || null;
  const maxTokensExceedsCtx =
    effectiveCtx && Number(form.maxTokens) > Math.floor(effectiveCtx * 0.85);

  const loadedModels = liveStatus?.ok
    ? liveStatus.models.filter((m) => m.status === 'loaded' || m.status === 'sleeping')
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[calc(100vh-32px)] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-cyan-400" />
            <div>
              <h3 className="text-sm font-medium text-slate-100">
                Pengaturan &amp; Kontrol Server LLaMA
              </h3>
              <p className="text-xs text-slate-400">
                Sinkronisasi live status server, ganti model, unload VRAM, &amp; Firestore
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={syncing || isBusy}
              onClick={() => syncWithServer(form, { autoSyncModel: false })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors duration-150 hover:bg-slate-700 disabled:opacity-50"
              title="Ambil status terbaru dari server"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin text-cyan-300' : ''}`} />
              {syncing ? 'Menyinkronkan...' : 'Sinkronkan'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-2 text-slate-400 transition-colors duration-150 hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Live Server Status Banner */}
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {syncing && !liveStatus ? (
                <span className="inline-flex items-center gap-1.5 text-cyan-300">
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                  Menghubungi server...
                </span>
              ) : liveStatus?.ok ? (
                <>
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    Server Online
                  </span>
                  <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                    {liveStatus.isRouter ? 'Router Mode (Multi-Model)' : 'Single-Model Mode'}
                  </span>
                  {liveStatus.buildInfo && (
                    <span className="font-mono text-[11px] text-slate-500">
                      {liveStatus.buildInfo.split('-')[0]}
                    </span>
                  )}
                  {liveStatus.modelsAutoload && (
                    <span className="rounded-md border border-cyan-500/20 bg-cyan-500/10 px-2 py-0.5 text-[11px] text-cyan-200">
                      Auto-load aktif
                    </span>
                  )}
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-medium text-rose-300">
                  <AlertCircle className="h-4 w-4" />
                  Server tidak terjangkau{liveStatus?.error ? ` (${liveStatus.error})` : ''}
                </span>
              )}
            </div>

            {liveStatus?.ok && liveStatus.slotsSummary && (
              <span className="font-mono text-[11px] text-slate-400">
                Slots: {liveStatus.slotsSummary.busy}/{liveStatus.slotsSummary.total} sibuk
              </span>
            )}
          </div>

          {liveStatus?.ok && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
              {loadedModels.length > 0 ? (
                <>
                  <div className="space-y-0.5 text-xs">
                    <div className="text-slate-400">
                      Aktif di VRAM:{' '}
                      <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-emerald-300">
                        {loadedModels[0].id}
                      </code>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {loadedModels[0].ctxSize ? `Context: ${loadedModels[0].ctxSize.toLocaleString('id-ID')} tok` : 'Context: -'}
                      {loadedModels[0].quant ? ` · ${loadedModels[0].quant}` : ''}
                      {formatBytesGB(loadedModels[0].sizeBytes)
                        ? ` · ${formatBytesGB(loadedModels[0].sizeBytes)}`
                        : ''}
                    </div>
                  </div>

                  {liveStatus.canManageModels && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleUnloadModel(loadedModels[0].id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors duration-150 hover:bg-amber-400/20 disabled:opacity-50"
                    >
                      <PowerOff className="h-3.5 w-3.5" />
                      Unload dari VRAM
                    </button>
                  )}
                </>
              ) : (
                <div className="flex items-center gap-2 text-xs text-amber-200/90">
                  <Cpu className="h-4 w-4 shrink-0 text-amber-300" />
                  <span>
                    Mode Standby — <strong>0 model dimuat di VRAM</strong> (memori GPU bebas).
                    Muat model di bawah ini atau langsung jalankan diagnosis.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Live Action Progress / Feedback */}
        {actionState && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2.5 text-xs text-cyan-100">
            <div className="flex items-center gap-2">
              <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-cyan-300" />
              <span>
                {actionState.type === 'load'
                  ? `Memuat model '${actionState.modelId}' ke VRAM (HDD/GPU butuh beberapa detik)...`
                  : `Melepas model '${actionState.modelId}' dari VRAM...`}
              </span>
            </div>
            <span className="shrink-0 font-mono tabular-nums text-cyan-300">
              {(actionState.elapsedMs / 1000).toFixed(1)} dtk
            </span>
          </div>
        )}

        {actionMessage && !actionState && (
          <div
            className={`mt-3 flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
              actionMessage.tone === 'ok'
                ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200'
                : 'border-rose-400/25 bg-rose-400/10 text-rose-200'
            }`}
          >
            {actionMessage.tone === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{actionMessage.text}</span>
          </div>
        )}

        {/* Model Management List */}
        {liveStatus?.ok && liveStatus.models.length > 0 && (
          <div className="mt-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-medium text-slate-200">
                Daftar Model di Server ({liveStatus.models.length})
              </h4>
              {liveStatus.isRouter ? (
                <span className="text-[11px] text-slate-400">
                  Maks. {liveStatus.maxInstances || 1} model di VRAM · ganti model otomatis unload model sebelumnya
                </span>
              ) : (
                <span className="text-[11px] text-slate-500">
                  Kontrol load/unload tersedia jika llama-server berjalan di Router Mode
                </span>
              )}
            </div>

            <div className="space-y-2">
              {liveStatus.models.map((m) => {
                const badge = getModelStateBadge(m.status);
                const isSelected = form.model === m.id;
                const isThisBusy = actionState?.modelId === m.id;
                const sizeLabel = formatBytesGB(m.sizeBytes);

                return (
                  <div
                    key={m.id}
                    className={`flex flex-col justify-between gap-3 rounded-lg border p-3 sm:flex-row sm:items-center ${
                      m.status === 'loaded'
                        ? 'border-emerald-500/30 bg-emerald-950/15'
                        : isSelected
                        ? 'border-cyan-500/35 bg-slate-950'
                        : 'border-slate-800 bg-slate-950'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-mono text-xs font-medium text-slate-100">
                          {m.id}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${badge.pill}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                          {badge.label}
                        </span>
                        {isSelected && (
                          <span className="rounded-md border border-cyan-400/25 bg-cyan-400/10 px-1.5 py-0.5 text-[10px] font-medium text-cyan-200">
                            Target diagnosis
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-slate-400">
                        {m.ctxSize && <span>ctx {m.ctxSize.toLocaleString('id-ID')}</span>}
                        {m.quant && <span>{m.quant}</span>}
                        {sizeLabel && <span>{sizeLabel}</span>}
                        {m.error && <span className="text-rose-300">Error: {m.error}</span>}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {liveStatus.canManageModels ? (
                        m.status === 'loaded' || m.status === 'sleeping' ? (
                          <>
                            {!isSelected && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSelectModelOnly(m.id)}
                                className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-500/20 disabled:opacity-50"
                              >
                                Pakai
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleUnloadModel(m.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-400/10 px-2.5 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-400/20 disabled:opacity-50"
                            >
                              {isThisBusy ? (
                                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <PowerOff className="h-3.5 w-3.5" />
                              )}
                              Unload
                            </button>
                          </>
                        ) : m.status === 'loading' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUnloadModel(m.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-700 disabled:opacity-50"
                          >
                            <LoaderCircle className="h-3.5 w-3.5 animate-spin text-cyan-300" />
                            Batal / Unload
                          </button>
                        ) : (
                          <>
                            {!isSelected && liveStatus.modelsAutoload && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSelectModelOnly(m.id)}
                                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-700 disabled:opacity-50"
                                title="Pilih model tanpa memuat sekarang (auto-load saat diagnosis)"
                              >
                                Pilih saja
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleLoadModel(m.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-medium text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-50"
                            >
                              {isThisBusy ? (
                                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Play className="h-3.5 w-3.5 fill-current" />
                              )}
                              Muat &amp; Pakai
                            </button>
                          </>
                        )
                      ) : (
                        <button
                          type="button"
                          disabled={isSelected}
                          onClick={() => handleSelectModelOnly(m.id)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                            isSelected
                              ? 'border border-emerald-400/25 bg-emerald-400/10 text-emerald-300'
                              : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                          }`}
                        >
                          {isSelected ? 'Terpilih' : 'Pilih'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Settings Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4 border-t border-slate-800 pt-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Endpoint Chat Completions (OpenAI-compatible)
            </label>
            <input
              type="text"
              value={form.endpoint}
              onChange={(e) => {
                setForm({ ...form, endpoint: e.target.value });
                setLiveStatus(null);
                setActionMessage(null);
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500"
              placeholder="/api/llm/v1/chat/completions"
              required
            />
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500">Preset cepat:</span>
              {ENDPOINT_PRESETS.map((preset) => {
                const active = form.endpoint.trim() === preset.endpoint;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={isBusy}
                    onClick={() => handlePresetClick(preset.endpoint)}
                    className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                      active
                        ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Model Target Diagnosis
              </label>
              {liveStatus?.ok && liveStatus.modelIds?.length ? (
                <select
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500"
                >
                  {form.model && !liveStatus.modelIds.includes(form.model) && (
                    <option value={form.model}>{form.model} (tidak di server)</option>
                  )}
                  {liveStatus.models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id} [{m.status === 'loaded' ? 'AKTIF VRAM' : m.status}]
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500"
                  placeholder="Klik Sinkronkan untuk memuat daftar model"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Temperatur
              </label>
              <input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={form.temperature}
                onChange={(e) => setForm({ ...form, temperature: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Batas token keluaran
              </label>
              <input
                type="number"
                step="256"
                min="256"
                max="32768"
                value={form.maxTokens ?? 8192}
                onChange={(e) => setForm({ ...form, maxTokens: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500"
              />
              {maxTokensExceedsCtx ? (
                <p className="mt-1.5 flex items-start gap-1.5 text-xs text-amber-300">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Batas token mendekati/melebihi context model ({effectiveCtx.toLocaleString('id-ID')} tok).
                    Sisakan ruang untuk prompt (~1.800 tok).
                  </span>
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-slate-400">
                  {effectiveCtx
                    ? `Context model terpilih: ${effectiveCtx.toLocaleString('id-ID')} token.`
                    : 'Pastikan context size (n_ctx) server mencukupi prompt + output.'}
                </p>
              )}
            </div>

            <div className="flex flex-col justify-start">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Penalaran (Reasoning / Thinking)
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={Boolean(form.enableThinking)}
                  onChange={(e) => setForm({ ...form, enableThinking: e.target.checked })}
                  className="h-3.5 w-3.5 accent-cyan-500"
                />
                <span>Aktifkan mode penalaran</span>
              </label>
              <p className="mt-1.5 text-xs text-slate-400">
                Mengirim <code className="text-slate-300">enable_thinking</code> ke model reasoning (Qwen3.5/Nemotron).
              </p>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Kunci API Bearer (opsional)
            </label>
            <input
              type="password"
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500"
              placeholder="Kosongkan jika server lokal tanpa auth"
            />
          </div>

          {/* Status Firestore */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 p-3.5">
            <div className="flex items-center gap-2 text-xs">
              <Database className="h-4 w-4 text-slate-400" />
              <span className="text-slate-300">
                Firestore:{' '}
                <strong
                  className={
                    firebaseConfigured
                      ? 'font-medium text-emerald-300'
                      : 'font-medium text-amber-300'
                  }
                >
                  {firebaseConfigured ? 'Terkonfigurasi (.env.local)' : 'Mode Demo (Belum diisi)'}
                </strong>
              </span>
            </div>

            {firebaseConfigured && (
              <button
                type="button"
                disabled={seeding}
                onClick={onSeedFirestore}
                className="rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors duration-150 hover:bg-amber-400/10 disabled:opacity-50"
              >
                {seeding ? 'Mengirim...' : 'Seed Demo 7 Hari ke Firestore'}
              </button>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 transition-colors duration-150 hover:bg-slate-800"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-medium text-slate-950 transition-colors duration-150 hover:bg-cyan-400 disabled:opacity-50"
            >
              Simpan Pengaturan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
