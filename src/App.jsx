import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Database,
  Settings,
  CalendarDays,
} from 'lucide-react';
import { isFirebaseConfigured } from './config/firebase';
import { DEMO_SCENARIOS } from './data/demoScenarios';
import {
  subscribeDailySummary,
  seedDemoSummaryToFirestore,
  saveDiagnosisToFirestore,
} from './services/firestoreService';
import {
  loadLlamaConfig,
  saveLlamaConfig,
  requestLlamaDiagnosis,
  fetchLlamaServerStatus,
} from './services/llmService';
import TrendCharts from './components/TrendCharts';
import PrescriptivePanel from './components/PrescriptivePanel';
import LlamaSettingsModal from './components/LlamaSettingsModal';

function KpiCard({ title, value, sub, statusText, statusTone, pairedSensors = false }) {
  const toneClasses = {
    normal: 'bg-emerald-400',
    warn: 'bg-amber-400',
    crit: 'bg-rose-400',
  };
  const textToneClasses = {
    normal: 'text-emerald-300',
    warn: 'text-amber-300',
    crit: 'text-rose-300',
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className="text-xs font-medium text-slate-400">{title}</div>
      <div className="mt-3 font-mono text-2xl font-medium tabular-nums text-slate-100">{value}</div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="inline-flex min-w-0 items-center gap-2 text-xs text-slate-400">
          {pairedSensors && (
            <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
              <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
            </span>
          )}
          {sub}
        </span>
        {statusText && (
          <span className={`inline-flex shrink-0 items-center gap-2 text-xs ${textToneClasses[statusTone] || textToneClasses.normal}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${toneClasses[statusTone] || toneClasses.normal}`} />
            {statusText}
          </span>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [dataSource, setDataSource] = useState(isFirebaseConfigured ? 'firestore' : 'demo');
  const [demoScenarioKey, setDemoScenarioKey] = useState('bearing');
  const [firestoreRows, setFirestoreRows] = useState([]);
  const [firestoreError, setFirestoreError] = useState('');

  const [llamaConfig, setLlamaConfig] = useState(() => loadLlamaConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [serverStatus, setServerStatus] = useState(null);
  const [serverSyncing, setServerSyncing] = useState(false);

  const [aiResult, setAiResult] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStreamProgress, setAiStreamProgress] = useState(null);
  const [aiError, setAiError] = useState('');
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    if (!isFirebaseConfigured || dataSource !== 'firestore') {
      return undefined;
    }

    const unsub = subscribeDailySummary(
      (rows) => {
        setFirestoreRows(rows);
        setFirestoreError('');
      },
      (err) => {
        setFirestoreError(err.message || 'Gagal membaca koleksi daily_summary.');
      }
    );

    return () => unsub();
  }, [dataSource]);

  const activeRows = useMemo(() => {
    if (dataSource === 'firestore' && firestoreRows.length > 0) {
      return firestoreRows;
    }
    return DEMO_SCENARIOS[demoScenarioKey]?.data || [];
  }, [dataSource, firestoreRows, demoScenarioKey]);

  const latest = activeRows[activeRows.length - 1] || {};

  const tempTone =
    latest.t_avg >= 50 ? 'crit' : latest.t_avg >= 40 ? 'warn' : 'normal';
  const tempLabel =
    latest.t_avg >= 50 ? 'Panas' : latest.t_avg >= 40 ? 'Hangat' : 'Normal';

  const vibTone =
    latest.v_rms >= 180 ? 'crit' : latest.v_rms >= 60 ? 'warn' : 'normal';
  const vibLabel =
    latest.v_rms >= 180 ? 'Tinggi' : latest.v_rms >= 60 ? 'Waspada' : 'Stabil';

  const currTone =
    latest.emergency_trip || latest.i_avg >= 2.5
      ? 'crit'
      : latest.i_avg >= 2.0
      ? 'warn'
      : 'normal';
  const currLabel = latest.emergency_trip
    ? 'Trip'
    : latest.i_avg >= 2.5
    ? 'Berat'
    : 'Normal';

  const handleSelectScenario = (key) => {
    setDemoScenarioKey(key);
    setAiResult(null);
    setAiError('');
  };

  const syncServerStatus = useCallback(async (cfg, { autoSyncModel = true } = {}) => {
    setServerSyncing(true);
    try {
      const status = await fetchLlamaServerStatus(cfg);
      setServerStatus(status);

      if (status.ok && autoSyncModel && status.models.length > 0) {
        if (status.activeModelId && cfg.model !== status.activeModelId) {
          const synced = { ...cfg, model: status.activeModelId };
          saveLlamaConfig(synced);
          setLlamaConfig(synced);
        } else if (!status.activeModelId && !status.modelIds.includes(cfg.model)) {
          const synced = { ...cfg, model: status.modelIds[0] };
          saveLlamaConfig(synced);
          setLlamaConfig(synced);
        }
      }
      return status;
    } finally {
      setServerSyncing(false);
    }
  }, []);

  useEffect(() => {
    syncServerStatus(llamaConfig, { autoSyncModel: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRunLlama = async () => {
    setAiLoading(true);
    setAiError('');
    setAiStreamProgress({
      phase: 'waiting',
      reasoningText: '',
      contentText: '',
      reasoningChars: 0,
      contentChars: 0,
      elapsedMs: 0,
    });
    try {
      const res = await requestLlamaDiagnosis(activeRows, llamaConfig, {
        onProgress: (progress) => setAiStreamProgress(progress),
      });
      setAiResult(res);
      if (isFirebaseConfigured) {
        saveDiagnosisToFirestore(res.diagnosis, res.model).catch(() => {});
      }
    } catch (err) {
      setAiError(err.message || 'Terjadi kesalahan saat memanggil Local LLaMA Server.');
    } finally {
      setAiLoading(false);
      setAiStreamProgress(null);
      // Sinkronkan ulang status server (mis. jika auto-load baru saja memuat model ke VRAM)
      syncServerStatus(llamaConfig, { autoSyncModel: false });
    }
  };

  const handleApplyConfig = useCallback((nextCfg) => {
    saveLlamaConfig(nextCfg);
    setLlamaConfig(nextCfg);
  }, []);

  const handleSaveSettings = (nextCfg) => {
    const endpointChanged =
      nextCfg.endpoint !== llamaConfig.endpoint || nextCfg.apiKey !== llamaConfig.apiKey;
    saveLlamaConfig(nextCfg);
    setLlamaConfig(nextCfg);
    if (endpointChanged) {
      syncServerStatus(nextCfg, { autoSyncModel: false });
    }
  };

  const handleSeedFirestore = async () => {
    setSeeding(true);
    try {
      await seedDemoSummaryToFirestore(DEMO_SCENARIOS[demoScenarioKey].data);
      setDataSource('firestore');
      setSettingsOpen(false);
    } catch (err) {
      setFirestoreError(err.message || 'Gagal seed ke Firestore.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-3 sm:px-8">
          <div className="flex items-center gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold text-slate-100">
                  Dokter Motor
                </h1>
                <span className="text-xs text-slate-500">
                  Kelompok 4
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Pemantauan kondisi motor · ESP32-S3 · Firestore · LLaMA lokal
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Switch sumber data */}
            <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-1 text-xs">
              <button
                type="button"
                onClick={() => setDataSource('demo')}
                className={`rounded-md px-3 py-2 font-medium transition-colors duration-150 ${
                  dataSource === 'demo'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Mode demo · 7 hari
              </button>
              <button
                type="button"
                disabled={!isFirebaseConfigured}
                onClick={() => setDataSource('firestore')}
                title={
                  isFirebaseConfigured
                    ? 'Tampilkan koleksi daily_summary dari Firestore'
                    : 'Isi .env.local untuk mengaktifkan Firestore live'
                }
                className={`inline-flex items-center gap-2 rounded-md px-3 py-2 font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
                  dataSource === 'firestore'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Database className="h-4 w-4 text-slate-400" />
                Firestore live
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={
                serverSyncing
                  ? 'Menyinkronkan status LLaMA Server...'
                  : serverStatus?.ok
                  ? serverStatus.activeModelId
                    ? `Server Online · Aktif: ${serverStatus.activeModelId}`
                    : 'Server Online · Mode Standby (0 model di VRAM)'
                  : serverStatus
                  ? `Server Offline (${serverStatus.error})`
                  : 'Buka pengaturan & kontrol server LLaMA'
              }
              className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors duration-150 hover:bg-slate-800"
            >
              <Settings className="h-4 w-4 text-slate-400" />
              <span>Pengaturan server</span>
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  serverSyncing
                    ? 'animate-pulse bg-cyan-400'
                    : serverStatus?.ok
                    ? serverStatus.activeModelId
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                    : serverStatus
                    ? 'bg-rose-400'
                    : 'bg-slate-600'
                }`}
              />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-8 px-6 py-8 sm:px-8">
        {/* Banner Skenario Demo / Info Firestore */}
        {dataSource === 'demo' ? (
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-5 lg:flex-row lg:items-center">
            <div>
              <div className="text-sm font-medium text-slate-200">
                Data simulasi · 7 hari · {DEMO_SCENARIOS[demoScenarioKey]?.label}
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {DEMO_SCENARIOS[demoScenarioKey]?.description}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {Object.values(DEMO_SCENARIOS).map((sc) => (
                <button
                  key={sc.key}
                  type="button"
                  onClick={() => handleSelectScenario(sc.key)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors duration-150 ${
                    demoScenarioKey === sc.key
                      ? 'border-slate-600 bg-slate-800 text-slate-100'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  {sc.key === 'normal'
                    ? 'Normal'
                    : sc.key === 'unbalance'
                    ? 'Skenario A (Unbalance)'
                    : sc.key === 'bearing'
                    ? 'Skenario B (Bearing)'
                    : 'Skenario C (Overload)'}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-xs text-slate-300">
            {firestoreError ? (
              <span className="text-rose-300">Error Firestore: {firestoreError}</span>
            ) : firestoreRows.length === 0 ? (
              <span>
                Terhubung ke Firestore, namun koleksi <code>daily_summary</code> masih kosong (menampilkan fallback data demo sementara). Klik{' '}
                <strong>Pengaturan Server → Seed Demo 7 Hari ke Firestore</strong> untuk mengisi data uji.
              </span>
            ) : (
              <span>
                Menampilkan <strong>{firestoreRows.length} dokumen</strong> terakhir secara real-time dari koleksi Firestore <code>daily_summary</code>.
              </span>
            )}
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            title="Suhu motor (2× DS18B20)"
            value={`${Number(latest.t_avg ?? 0).toFixed(1)} °C`}
            sub={`T1: ${Number(latest.t1_avg ?? latest.t_avg ?? 0).toFixed(1)}°C • T2: ${Number(
              latest.t2_avg ?? latest.t_avg ?? 0
            ).toFixed(1)}°C • Maks. ${Number(latest.t_max ?? 0).toFixed(1)}°C`}
            pairedSensors
            statusText={tempLabel}
            statusTone={tempTone}
          />

          <KpiCard
            title="Getaran RMS (2× piezo)"
            value={`${Number(latest.v_rms ?? 0).toFixed(1)} mV`}
            sub={`P1: ${Number(latest.v1_rms ?? latest.v_rms ?? 0).toFixed(1)} mV • P2: ${Number(
              latest.v2_rms ?? latest.v_rms ?? 0
            ).toFixed(1)} mV`}
            pairedSensors
            statusText={vibLabel}
            statusTone={vibTone}
          />

          <KpiCard
            title="Arus Beban Motor"
            value={`${Number(latest.i_avg ?? 0).toFixed(2)} A`}
            sub={`Puncak harian: ${Number(latest.i_max ?? 0).toFixed(2)} A`}
            statusText={currLabel}
            statusTone={currTone}
          />

          <KpiCard
            title="Kontrol Kipas & Proteksi"
            value={`${Number(latest.fan_pwm_avg ?? 0).toFixed(0)}% PWM`}
            sub={
              latest.emergency_trip
                ? 'Proteksi trip aktif'
                : `Data terakhir: ${latest.date || '-'}`
            }
            statusText={latest.emergency_trip ? 'Alarm' : 'Aman'}
            statusTone={latest.emergency_trip ? 'crit' : 'normal'}
          />
        </section>

        {/* Grafik Historis 7 Hari */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-medium text-slate-200">
              <CalendarDays className="h-4 w-4 text-slate-400" />
              Tren sensor · 7 hari terakhir
            </h2>
            <span className="text-xs text-slate-500">
              Arahkan kursor ke grafik untuk melihat rincian per tanggal
            </span>
          </div>
          <TrendCharts rows={activeRows} />
        </section>

        {/* Panel Prescriptive Maintenance AI */}
        <PrescriptivePanel
          result={aiResult}
          loading={aiLoading}
          streamProgress={aiStreamProgress}
          error={aiError}
          llamaConfig={llamaConfig}
          serverStatus={serverStatus}
          onRunLlama={handleRunLlama}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {/* Tabel Ringkasan 7 Hari */}
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h3 className="mb-4 text-sm font-medium text-slate-200">
            Ringkasan harian <code className="font-mono text-slate-400">daily_summary</code> · 7 hari
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-4 font-medium">Tanggal</th>
                  <th className="py-2 pr-4 font-medium">T_avg / T_max (°C)</th>
                  <th className="py-2 pr-4 font-medium">T1 / T2 (°C)</th>
                  <th className="py-2 pr-4 font-medium">V_rms (mV)</th>
                  <th className="py-2 pr-4 font-medium">P1 / P2 (mV)</th>
                  <th className="py-2 pr-4 font-medium">I_avg / I_max (A)</th>
                  <th className="py-2 pr-4 font-medium">Fan PWM</th>
                  <th className="py-2 font-medium">Proteksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 font-mono tabular-nums text-slate-300">
                {activeRows.map((r) => (
                  <tr key={r.date} className="transition-colors duration-150 hover:bg-slate-800/50">
                    <td className="py-2 pr-4 text-slate-200">{r.date}</td>
                    <td className="py-2 pr-4">
                      {Number(r.t_avg).toFixed(1)} / {Number(r.t_max).toFixed(1)}
                    </td>
                    <td className="py-2 pr-4 text-slate-400">
                      {Number(r.t1_avg ?? r.t_avg).toFixed(1)} /{' '}
                      {Number(r.t2_avg ?? r.t_avg).toFixed(1)}
                    </td>
                    <td className="py-2 pr-4">{Number(r.v_rms).toFixed(1)}</td>
                    <td className="py-2 pr-4 text-slate-400">
                      {Number(r.v1_rms ?? r.v_rms).toFixed(1)} /{' '}
                      {Number(r.v2_rms ?? r.v_rms).toFixed(1)}
                    </td>
                    <td className="py-2 pr-4">
                      {Number(r.i_avg).toFixed(2)} / {Number(r.i_max ?? r.i_avg).toFixed(2)}
                    </td>
                    <td className="py-2 pr-4">{Number(r.fan_pwm_avg ?? 0)}%</td>
                    <td className="py-2">
                      {r.emergency_trip ? (
                        <span className="text-xs font-medium text-rose-300">
                          Trip
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-emerald-300">
                          Normal
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <LlamaSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={llamaConfig}
        onSave={handleSaveSettings}
        onApplyConfig={handleApplyConfig}
        serverStatus={serverStatus}
        onServerStatusChange={setServerStatus}
        firebaseConfigured={isFirebaseConfigured}
        onSeedFirestore={handleSeedFirestore}
        seeding={seeding}
      />
    </div>
  );
}
