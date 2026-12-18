import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  OctagonAlert,
  Play,
  Cpu,
  ChevronDown,
  ChevronUp,
  Activity,
  FlaskConical,
  LoaderCircle,
} from 'lucide-react';

function getStatusBadge(status) {
  switch (status) {
    case 'CRITICAL':
      return {
        label: 'Kritis',
        classes: 'border-rose-400/20 bg-rose-400/5 text-rose-300',
        barColor: 'stroke-rose-500',
        Icon: OctagonAlert,
      };
    case 'WARNING':
      return {
        label: 'Waspada',
        classes: 'border-amber-400/20 bg-amber-400/5 text-amber-300',
        barColor: 'stroke-amber-400',
        Icon: AlertTriangle,
      };
    default:
      return {
        label: 'Normal',
        classes: 'border-emerald-400/20 bg-emerald-400/5 text-emerald-300',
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
          stroke="#343438"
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
          className={`${barColor} transition-[stroke-dashoffset] duration-300`}
        />
      </svg>
      <div className="absolute text-center">
        <div className="font-mono text-2xl font-medium tabular-nums text-slate-100">{clamped}%</div>
        <div className="text-xs text-slate-400">
          Indeks kesehatan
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
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-5 md:flex-row md:items-center">
        <div className="flex items-start gap-3">
          <div className="pt-1 text-slate-400">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-medium text-slate-100">
              Rekomendasi perawatan
            </h2>
            <p className="text-xs text-slate-400">
              Analisis sensor 7 hari · ISO 20816-1 · Model:{' '}
              <code className="rounded bg-slate-800 px-1.5 py-0.5 text-cyan-300">
                {llamaConfig.model}
              </code>{' '}
              · Endpoint:{' '}
              <code className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                {llamaConfig.endpoint}
              </code>{' '}
              · Temperatur: <span className="font-mono tabular-nums text-slate-300">{llamaConfig.temperature}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition-colors duration-150 hover:bg-slate-700"
          >
            Atur LLaMA Server
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={onRunOfflineFallback}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-300 transition-colors duration-150 hover:bg-slate-700 disabled:opacity-50"
            title="Uji alur UI tanpa menyalakan server LLaMA"
          >
            <FlaskConical className="h-4 w-4 text-slate-400" />
            Simulasi Offline
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={onRunLlama}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-medium text-slate-950 transition-colors duration-150 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Play className="h-4 w-4 fill-current" />
            {loading ? 'Menganalisis…' : 'Jalankan diagnosis'}
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-400/20 bg-rose-400/5 p-4 text-xs text-rose-200">
          <p className="font-medium">Tidak dapat menghubungi server LLaMA lokal</p>
          <p className="mt-2 text-rose-300">{error}</p>
          <p className="mt-2 text-slate-300">
            Pastikan <code className="rounded bg-slate-900 px-1">llama-server</code> atau Ollama sedang berjalan, atau gunakan{' '}
            <strong>Simulasi Offline</strong> untuk melihat pratinjau hasil.
          </p>
        </div>
      )}

      {loading && (
        <div role="status" aria-live="polite" className="mt-5 rounded-lg border border-slate-800 bg-slate-950 p-5">
          <div className="flex items-start gap-3">
            <LoaderCircle className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-cyan-300" />
            <div>
              <h3 className="text-sm font-medium text-slate-100">Menganalisis kondisi motor</h3>
              <p className="mt-1 text-xs text-slate-400">
                Memeriksa korelasi sensor dan menyiapkan diagnosis. Proses dapat memerlukan waktu beberapa saat.
              </p>
              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-400">
                <span>Ringkasan terkirim</span>
                <span className="text-cyan-200">Analisis model</span>
                <span>Keluaran JSON menunggu</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {loading && (
        <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-medium text-slate-300">
              <span>
                {streamProgress?.phase === 'json'
                  ? 'Menyusun JSON diagnosa preskriptif...'
                  : streamProgress?.phase === 'thinking'
                  ? 'Model sedang menganalisis data ISO 20816 (SSE)...'
                  : 'Menghubungkan & memproses prompt di LLaMA Server...'}
              </span>
            </div>
            <span className="font-mono tabular-nums text-xs text-slate-400">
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
              className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-300"
            >
              {streamText}
            </pre>
          )}
        </div>
      )}

      {!diagnosis && !loading && (
        <div className="mt-5 rounded-lg border border-slate-800 bg-slate-950 p-6 text-center">
          <Cpu className="mx-auto h-6 w-6 text-slate-500" />
          <p className="mt-3 text-sm font-medium text-slate-300">
            Belum ada diagnosis untuk data ini
          </p>
          <p className="mx-auto mt-2 max-w-2xl text-xs leading-5 text-slate-400">
            Jalankan diagnosis untuk mengirim ringkasan sensor tujuh hari ke server LLaMA lokal dan menerima indeks kesehatan serta rencana tindakan teknisi.
          </p>
        </div>
      )}

      {diagnosis && (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Kiri: Gauge MHI + Status */}
            <div className="flex items-center gap-4 rounded-lg border border-slate-800 bg-slate-950 p-4 lg:col-span-4">
              <HealthGauge score={diagnosis.health_index} status={diagnosis.status} />
              <div className="space-y-2">
                <div
                  className={`inline-flex items-center gap-2 rounded-md border px-2 py-1 text-xs font-medium ${badge.classes}`}
                >
                  <StatusIcon className="h-4 w-4" />
                  {badge.label}
                </div>
                <div className="text-xs text-slate-400">
                  Sumber:{' '}
                  <span className="font-medium text-slate-200">
                    {result.source === 'local-llama' ? 'Server LLaMA lokal' : 'Simulasi berbasis aturan'}
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  Model: <span className="font-mono">{result.model}</span> • {result.latencyMs} ms
                  {result.tokensPerSecond ? ` • ${result.tokensPerSecond} tok/s` : ''}
                </div>
              </div>
            </div>

            {/* Kanan: Root Cause + Action Items */}
            <div className="space-y-4 rounded-lg border border-slate-800 bg-slate-950 p-4 lg:col-span-8">
              <div>
                <div className="text-xs font-medium text-slate-400">
                  Analisis penyebab
                </div>
                <p className="mt-1 text-sm leading-relaxed text-slate-200">
                  {diagnosis.root_cause}
                </p>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-400">
                  Rencana tindakan teknisi
                </div>
                <ul className="mt-2 space-y-2">
                  {diagnosis.action_items.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-3 rounded-md border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
                    >
                      <span className="mt-0.5 w-4 shrink-0 font-mono text-xs tabular-nums text-slate-500">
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
          <div className="rounded-lg border border-slate-800 bg-slate-950">
            <button
              type="button"
              onClick={() => setShowInspector((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-xs font-medium text-slate-400 transition-colors duration-150 hover:text-slate-200"
            >
              <span>Detail prompt dan keluaran JSON</span>
              {showInspector ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {showInspector && (
              <div className="space-y-3 border-t border-slate-800 p-4">
                {result.reasoningContent && (
                  <div>
                    <div className="mb-2 text-xs font-medium text-slate-400">
                      Proses penalaran
                    </div>
                    <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-slate-900 p-3 font-mono text-xs text-slate-300">
                      {result.reasoningContent}
                    </pre>
                  </div>
                )}
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <div>
                    <div className="mb-2 text-xs font-medium text-slate-400">
                      Prompt (sistem dan data tujuh hari)
                    </div>
                    <pre className="max-h-56 overflow-auto rounded-md bg-slate-900 p-3 font-mono text-xs text-slate-300">
                      {`${result.promptPreview?.systemPrompt || ''}\n\n---\n\n${result.promptPreview?.userPrompt || ''}`}
                    </pre>
                  </div>
                  <div>
                    <div className="mb-2 text-xs font-medium text-slate-400">
                      JSON keluaran model
                    </div>
                    <pre className="max-h-56 overflow-auto rounded-md bg-slate-900 p-3 font-mono text-xs text-slate-300">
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
