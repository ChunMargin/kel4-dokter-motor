import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  AlertTriangle,
  OctagonAlert,
  Play,
  Cpu,
  ChevronDown,
  ChevronUp,
  Sparkles,
  LoaderCircle,
  Braces,
  Radio,
} from 'lucide-react';

function getStatusBadge(status) {
  switch (status) {
    case 'CRITICAL':
      return {
        label: 'CRITICAL',
        classes: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
        barColor: 'stroke-rose-500',
        Icon: OctagonAlert,
      };
    case 'WARNING':
      return {
        label: 'WARNING',
        classes: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
        barColor: 'stroke-amber-400',
        Icon: AlertTriangle,
      };
    default:
      return {
        label: 'NORMAL',
        classes: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
        barColor: 'stroke-emerald-400',
        Icon: CheckCircle2,
      };
  }
}

function HealthGauge({ score, status }) {
  const { barColor } = getStatusBadge(status);
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
      <svg className="h-28 w-28 -rotate-90" viewBox="0 0 110 110">
        <circle
          cx="55"
          cy="55"
          r={radius}
          fill="none"
          stroke="#1e293b"
          strokeWidth="10"
        />
        <circle
          cx="55"
          cy="55"
          r={radius}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className={`${barColor} transition-all duration-500`}
        />
      </svg>
      <div className="absolute text-center">
        <div className="text-2xl font-bold tracking-tight text-white">{clamped}%</div>
        <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
          MHI Score
        </div>
      </div>
    </div>
  );
}

export default function PrescriptivePanel({
  result,
  loading,
  streamProgress,
  error,
  llamaConfig,
  onRunLlama,
  onRunOfflineFallback,
  onOpenSettings,
}) {
  const [showInspector, setShowInspector] = useState(false);
  const streamOutputRef = useRef(null);
  const streamText = streamProgress?.contentText || streamProgress?.reasoningText;

  const diagnosis = result?.diagnosis;
  const badge = diagnosis ? getStatusBadge(diagnosis.status) : null;
  const StatusIcon = badge?.Icon;

  useEffect(() => {
    if (streamText && streamOutputRef.current) {
      streamOutputRef.current.scrollTop = streamOutputRef.current.scrollHeight;
    }
  }, [streamText]);

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-4 md:flex-row md:items-center">
        <div className="flex items-start gap-3">
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-2.5 text-cyan-300">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">
              Panel Rekomendasi Preskriptif (Local LLaMA AI)
            </h2>
            <p className="text-xs text-slate-400">
              Korelasi silang 7 hari (Suhu, RMS Getaran, Arus) + ISO 20816-1 • Model:{' '}
              <code className="rounded bg-slate-800 px-1.5 py-0.5 text-cyan-300">
                {llamaConfig.model}
              </code>{' '}
              • Endpoint:{' '}
              <code className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                {llamaConfig.endpoint}
              </code>{' '}
              • Temp: <span className="font-mono text-slate-300">{llamaConfig.temperature}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
          >
            Atur LLaMA Server
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={onRunOfflineFallback}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
            title="Uji alur UI tanpa menyalakan server LLaMA"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            Simulasi Offline
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={onRunLlama}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-md shadow-cyan-500/20 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {loading ? 'Menganalisis via LLaMA...' : 'Diagnosa Kondisi Motor (AI)'}
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          <p className="font-semibold">Gagal menghubungi Local LLaMA Server</p>
          <p className="mt-1 text-rose-300/90">{error}</p>
          <p className="mt-1.5 text-slate-300">
            Pastikan <code className="rounded bg-slate-900 px-1">llama-server</code> / Ollama sedang berjalan di komputer server, atau klik{' '}
            <strong>Simulasi Offline</strong> untuk preview hasil preskriptif.
          </p>
        </div>
      )}

      {loading && (
        <div
          role="status"
          aria-live="polite"
          className="relative mt-5 overflow-hidden rounded-2xl border border-cyan-400/25 bg-gradient-to-br from-cyan-950/50 via-slate-950/90 to-indigo-950/40 p-5 shadow-lg shadow-cyan-950/30"
        >
          <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-cyan-400/10 blur-3xl" />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="relative mx-auto flex h-24 w-24 shrink-0 items-center justify-center sm:mx-0">
              <div className="absolute inset-1 rounded-full border border-cyan-300/15" />
              <div className="absolute inset-1 animate-spin rounded-full border-2 border-transparent border-t-cyan-300 border-r-cyan-500/50" />
              <div className="absolute inset-3 animate-[spin_3s_linear_infinite_reverse] rounded-full border border-dashed border-indigo-300/40" />
              <div className="absolute inset-5 animate-pulse rounded-full bg-cyan-400/10" />
              <div className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-300/30 bg-slate-950/80 text-cyan-200 shadow-[0_0_24px_rgba(34,211,238,0.2)]">
                <Braces className="h-6 w-6" />
              </div>
              <Sparkles className="absolute right-1 top-2 h-4 w-4 animate-pulse text-cyan-200" />
              <span className="absolute bottom-1 left-2 h-2 w-2 animate-ping rounded-full bg-indigo-300" />
            </div>

            <div className="min-w-0 flex-1 text-center sm:text-left">
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-cyan-300/20 bg-cyan-300/10 px-2.5 py-1 text-[10px] font-semibold tracking-widest text-cyan-200">
                <Radio className="h-3 w-3 animate-pulse" />
                LOCAL INFERENCE • LIVE
              </div>
              <h3 className="text-base font-semibold text-white">
                LLaMA sedang meracik diagnosis
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Menganalisis korelasi sensor dan menyiapkan structured JSON. Proses bisa memerlukan waktu beberapa saat.
              </p>

              <div className="mt-4 grid grid-cols-1 gap-2 text-left text-[11px] sm:grid-cols-3">
                <div className="flex items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-950/50 px-2.5 py-2 text-slate-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  Ringkasan terkirim
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-cyan-400/20 bg-cyan-400/5 px-2.5 py-2 text-cyan-100">
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin text-cyan-300" />
                  Analisis model
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-950/50 px-2.5 py-2 text-slate-400">
                  <Braces className="h-3.5 w-3.5" />
                  JSON menunggu
                </div>
              </div>
              <div className="mt-3 h-1 overflow-hidden rounded-full bg-slate-800">
                <div className="h-full w-1/3 animate-pulse rounded-full bg-gradient-to-r from-cyan-500 via-sky-300 to-indigo-400" />
              </div>
            </div>
          </div>
        </div>
      )}

      {loading && (
        <div className="mt-4 rounded-xl border border-cyan-500/30 bg-slate-950/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-medium text-cyan-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-400" />
              <span>
                {streamProgress?.phase === 'json'
                  ? 'Menyusun JSON diagnosa preskriptif...'
                  : streamProgress?.phase === 'thinking'
                  ? 'AI sedang melakukan penalaran ISO 20816 (SSE streaming)...'
                  : 'Menghubungkan & memproses prompt di LLaMA Server...'}
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              {((streamProgress?.elapsedMs || 0) / 1000).toFixed(1)} dtk
              {streamProgress?.reasoningChars
                ? ` • reasoning ${streamProgress.reasoningChars} kar`
                : ''}
              {streamProgress?.contentChars
                ? ` • JSON ${streamProgress.contentChars} kar`
                : ''}
            </span>
          </div>
          {streamText && (
            <pre
              ref={streamOutputRef}
              className="mt-2.5 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-300"
            >
              {streamText}
            </pre>
          )}
        </div>
      )}

      {!diagnosis && !loading && (
        <div className="mt-5 rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-6 text-center">
          <Cpu className="mx-auto h-8 w-8 text-slate-500" />
          <p className="mt-2 text-sm font-medium text-slate-300">
            Belum ada diagnosa AI untuk dataset aktif
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Klik <strong>Diagnosa Kondisi Motor (AI)</strong> untuk mengirim ringkasan 7 hari ke Local LLaMA Server dan mendapatkan Machine Health Index serta rencana aksi teknisi.
          </p>
        </div>
      )}

      {diagnosis && (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Kiri: Gauge MHI + Status */}
            <div className="flex items-center gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4 lg:col-span-4">
              <HealthGauge score={diagnosis.health_index} status={diagnosis.status} />
              <div className="space-y-2">
                <div
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${badge.classes}`}
                >
                  <StatusIcon className="h-3.5 w-3.5" />
                  {badge.label}
                </div>
                <div className="text-xs text-slate-400">
                  Sumber:{' '}
                  <span className="font-medium text-slate-200">
                    {result.source === 'local-llama' ? 'Local LLaMA Server' : 'Simulasi Rule-Based'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">
                  Model: <span className="font-mono">{result.model}</span> • {result.latencyMs} ms
                  {result.tokensPerSecond ? ` • ${result.tokensPerSecond} tok/s` : ''}
                </div>
              </div>
            </div>

            {/* Kanan: Root Cause + Action Items */}
            <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4 lg:col-span-8">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                  Root Cause Analysis
                </div>
                <p className="mt-1 text-sm leading-relaxed text-slate-200">
                  {diagnosis.root_cause}
                </p>
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  Prescriptive Action Plan (Instruksi Teknisi)
                </div>
                <ul className="mt-2 space-y-2">
                  {diagnosis.action_items.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 rounded-lg border border-slate-800/80 bg-slate-900/70 px-3 py-2 text-xs text-slate-200"
                    >
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[10px] font-bold text-emerald-300">
                        {idx + 1}
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Inspector Prompt & JSON */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/50">
            <button
              type="button"
              onClick={() => setShowInspector((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-slate-400 hover:text-slate-200"
            >
              <span>Inspector Structured Prompt &amp; Raw JSON Output</span>
              {showInspector ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {showInspector && (
              <div className="space-y-3 border-t border-slate-800 p-4">
                {result.reasoningContent && (
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-amber-300">
                      Proses Penalaran (Thinking Trace)
                    </div>
                    <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-950 p-3 text-[11px] text-slate-300">
                      {result.reasoningContent}
                    </pre>
                  </div>
                )}
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-slate-400">
                      Structured Prompt (System + 7-Day Payload)
                    </div>
                    <pre className="max-h-56 overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] text-slate-300">
                      {`${result.promptPreview?.systemPrompt || ''}\n\n---\n\n${result.promptPreview?.userPrompt || ''}`}
                    </pre>
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-slate-400">
                      JSON Output dari Model
                    </div>
                    <pre className="max-h-56 overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] text-cyan-300">
                      {result.rawContent}
                    </pre>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
