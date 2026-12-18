import React, { useState, useEffect } from 'react';
import { X, Server, CheckCircle2, AlertCircle, Database } from 'lucide-react';
import { testLlamaConnection } from '../services/llmService';

export default function LlamaSettingsModal({
  open,
  onClose,
  config,
  onSave,
  firebaseConfigured,
  onSeedFirestore,
  seeding,
}) {
  const [form, setForm] = useState(config);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    if (open) {
      setForm(config);
      setTestResult(null);
    }
  }, [open, config]);

  if (!open) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testLlamaConnection(form);
    setTestResult(res);
    if (res.ok && res.modelIds?.length && (!form.model || form.model === 'local-model')) {
      setForm((prev) => ({ ...prev, model: res.modelIds[0] }));
    }
    setTesting(false);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({
      ...form,
      temperature: Number.isFinite(Number(form.temperature)) ? Number(form.temperature) : 0.15,
      maxTokens:
        Number.isFinite(Number(form.maxTokens)) && Number(form.maxTokens) > 0
          ? Math.round(Number(form.maxTokens))
: 8192,
      enableThinking: Boolean(form.enableThinking),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[calc(100vh-32px)] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-slate-400" />
            <h3 className="text-sm font-medium text-slate-100">
              Konfigurasi server LLaMA lokal dan Firestore
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-2 text-slate-400 transition-colors duration-150 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Endpoint Chat Completions (OpenAI-compatible)
            </label>
            <input
              type="text"
              value={form.endpoint}
              onChange={(e) => {
                setForm({ ...form, endpoint: e.target.value });
                setTestResult(null);
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500"
              placeholder="/api/llm/v1/chat/completions"
              required
            />
            <p className="mt-2 text-xs text-slate-400">
              Default <code className="text-slate-300">/api/llm/v1/chat/completions</code> melewati Vite proxy ke{' '}
              <code className="text-slate-300">VITE_LLAMA_PROXY_TARGET</code> (bebas CORS).
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Nama Model
              </label>
              {testResult?.ok && testResult.modelIds?.length ? (
                <select
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500"
                >
                  {form.model && !testResult.modelIds.includes(form.model) && (
                    <option value={form.model}>{form.model} (saat ini)</option>
                  )}
                  {testResult.modelIds.map((modelId) => (
                    <option key={modelId} value={modelId}>
                      {modelId}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500"
                  placeholder="Uji koneksi untuk memuat model"
                />
              )}
              <p className="mt-2 text-xs text-slate-400">
                {testResult?.ok && testResult.modelIds?.length
                  ? `${testResult.modelIds.length} model ditemukan di server.`
                  : 'Klik Test Koneksi LLaMA untuk memuat daftar model dari server.'}
              </p>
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

          <div className="grid grid-cols-2 gap-3">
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
              <p className="mt-2 text-xs text-slate-400">
                Mode Thinking memakai token output; pastikan context size (n_ctx) server juga mencukupi.
              </p>
            </div>

            <div className="flex flex-col justify-end">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={Boolean(form.enableThinking)}
                  onChange={(e) => setForm({ ...form, enableThinking: e.target.checked })}
                  className="h-3.5 w-3.5 accent-cyan-500"
                />
                <span>Mode penalaran</span>
              </label>
              <p className="mt-2 text-xs text-slate-400">
                Aktifkan dengan Max Tokens besar (default 8000) agar proses reasoning &amp; output JSON selesai utuh.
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

          {/* Test Connection */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 p-4">
            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition-colors duration-150 hover:bg-slate-700 disabled:opacity-50"
            >
              {testing ? 'Menguji...' : 'Uji koneksi LLaMA'}
            </button>

            {testResult && (
              <div
                className={`flex items-center gap-1.5 text-xs ${
                  testResult.ok ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {testResult.ok ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Terhubung{' '}
                      {testResult.modelIds?.length
                        ? `Model: ${testResult.modelIds.join(', ')}`
                        : 'Server siap'}
                      {testResult.contextSize ? ` (ctx ${testResult.contextSize})` : ''}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>Gagal ({testResult.error})</span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Status Firestore */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 p-4">
            <div className="flex items-center gap-2 text-xs">
              <Database className="h-4 w-4 text-slate-400" />
              <span className="text-slate-300">
                Firestore:{' '}
                <strong className={firebaseConfigured ? 'font-medium text-emerald-300' : 'font-medium text-amber-300'}>
                  {firebaseConfigured ? 'Terkonfigurasi (.env.local)' : 'Mode Demo (Belum diisi)'}
                </strong>
              </span>
            </div>

            {firebaseConfigured && (
              <button
                type="button"
                disabled={seeding}
                onClick={onSeedFirestore}
                className="rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs font-medium text-amber-200 transition-colors duration-150 hover:bg-amber-400/10 disabled:opacity-50"
              >
                {seeding ? 'Mengirim...' : 'Seed Demo 7 Hari ke Firestore'}
              </button>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 transition-colors duration-150 hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-medium text-slate-950 transition-colors duration-150 hover:bg-cyan-400"
            >
              Simpan Pengaturan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
