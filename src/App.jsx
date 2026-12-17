import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Thermometer,
  Zap,
  Waves,
  Fan,
  Database,
  Settings,
  ShieldAlert,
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
  runOfflineRuleFallback,
} from './services/llmService';
import TrendCharts from './components/TrendCharts';
import PrescriptivePanel from './components/PrescriptivePanel';
import LlamaSettingsModal from './components/LlamaSettingsModal';

function KpiCard({ title, value, sub, icon: Icon, accent, statusText, statusTone }) {
  const toneClasses = {
    normal: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    warn: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    crit: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-medium text-slate-400">{title}</div>
        <div className={`rounded-lg p-2 ${accent}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-white">{value}</div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-400">{sub}</span>
        {statusText && (
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
              toneClasses[statusTone] || toneClasses.normal
            }`}
          >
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
    latest.t_avg >= 50 ? 'PANAS' : latest.t_avg >= 40 ? 'HANGAT' : 'NORMAL';

  const vibTone =
    latest.v_rms >= 180 ? 'crit' : latest.v_rms >= 60 ? 'warn' : 'normal';
  const vibLabel =
    latest.v_rms >= 180 ? 'TINGGI' : latest.v_rms >= 60 ? 'WASPADA' : 'STABIL';

  const currTone =
    latest.emergency_trip || latest.i_avg >= 2.5
      ? 'crit'
      : latest.i_avg >= 2.0
      ? 'warn'
      : 'normal';
  const currLabel = latest.emergency_trip
    ? 'TRIP!'
    : latest.i_avg >= 2.5
    ? 'BERAT'
    : 'NORMAL';

  const handleSelectScenario = (key) => {
    setDemoScenarioKey(key);
    setAiResult(null);
    setAiError('');
  };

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
    }
  };

  const handleRunOfflineFallback = () => {
    setAiError('');
    const res = runOfflineRuleFallback(activeRows);
    setAiResult(res);
  };

  const handleSaveSettings = (nextCfg) => {
    saveLlamaConfig(nextCfg);
    setLlamaConfig(nextCfg);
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
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-500/30">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                  IIoT Machine Health Monitoring
                </h1>
                <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                  Kelompok 4
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Condition-Based Prescriptive Maintenance • ESP32-S3 + Firestore + Local LLaMA
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Switch sumber data */}
            <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs">
              <button
                type="button"
                onClick={() => setDataSource('demo')}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  dataSource === 'demo'
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Mode Demo (7 Hari)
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
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  dataSource === 'firestore'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Database className="h-3 w-3" />
                Firestore Live
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800"
            >
              <Settings className="h-3.5 w-3.5 text-cyan-400" />
              Pengaturan Server
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Banner Skenario Demo / Info Firestore */}
        {dataSource === 'demo' ? (
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:flex-row lg:items-center">
            <div>
              <div className="text-xs font-semibold text-cyan-300">
                Simulasi Dataset 7 Hari ({DEMO_SCENARIOS[demoScenarioKey]?.label})
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                {DEMO_SCENARIOS[demoScenarioKey]?.description}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Object.values(DEMO_SCENARIOS).map((sc) => (
                <button
                  key={sc.key}
                  type="button"
                  onClick={() => handleSelectScenario(sc.key)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                    demoScenarioKey === sc.key
                      ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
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
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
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
            title="Suhu Motor (2x DS18B20)"
            value={`${Number(latest.t_avg ?? 0).toFixed(1)} °C`}
            sub={`T1: ${Number(latest.t1_avg ?? latest.t_avg ?? 0).toFixed(1)}°C • T2: ${Number(
              latest.t2_avg ?? latest.t_avg ?? 0
            ).toFixed(1)}°C • Max ${Number(latest.t_max ?? 0).toFixed(1)}°C`}
            icon={Thermometer}
            accent="bg-sky-500/15 text-sky-400"
            statusText={tempLabel}
            statusTone={tempTone}
          />

          <KpiCard
            title="Getaran RMS (2x Piezo)"
            value={`${Number(latest.v_rms ?? 0).toFixed(1)} mV`}
            sub={`P1: ${Number(latest.v1_rms ?? latest.v_rms ?? 0).toFixed(0)} mV • P2: ${Number(
              latest.v2_rms ?? latest.v_rms ?? 0
            ).toFixed(0)} mV`}
            icon={Waves}
            accent="bg-violet-500/15 text-violet-400"
            statusText={vibLabel}
            statusTone={vibTone}
          />

          <KpiCard
            title="Arus Beban Motor"
            value={`${Number(latest.i_avg ?? 0).toFixed(2)} A`}
            sub={`Puncak harian: ${Number(latest.i_max ?? 0).toFixed(2)} A`}
            icon={Zap}
            accent="bg-emerald-500/15 text-emerald-400"
            statusText={currLabel}
            statusTone={currTone}
          />

          <KpiCard
            title="Kontrol Kipas & Proteksi"
            value={`${Number(latest.fan_pwm_avg ?? 0).toFixed(0)}% PWM`}
            sub={
              latest.emergency_trip
                ? 'Relay Emergency Trip Aktif!'
                : `Data terakhir: ${latest.date || '-'}`
            }
            icon={latest.emergency_trip ? ShieldAlert : Fan}
            accent={
              latest.emergency_trip
                ? 'bg-rose-500/15 text-rose-400'
                : 'bg-amber-500/15 text-amber-400'
            }
            statusText={latest.emergency_trip ? 'ALARM' : 'AMAN'}
            statusTone={latest.emergency_trip ? 'crit' : 'normal'}
          />
        </section>

        {/* Grafik Historis 7 Hari */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <CalendarDays className="h-4 w-4 text-cyan-400" />
              Visualisasi Riwayat 7 Hari Terakhir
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
          onRunLlama={handleRunLlama}
          onRunOfflineFallback={handleRunOfflineFallback}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {/* Tabel Ringkasan 7 Hari */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-200">
            Log Dokumen <code className="text-cyan-300">daily_summary</code> (7 Hari)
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
              <tbody className="divide-y divide-slate-800/70 font-mono text-slate-300">
                {activeRows.map((r) => (
                  <tr key={r.date} className="hover:bg-slate-800/30">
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
                      {Number(r.v1_rms ?? r.v_rms).toFixed(0)} /{' '}
                      {Number(r.v2_rms ?? r.v_rms).toFixed(0)}
                    </td>
                    <td className="py-2 pr-4">
                      {Number(r.i_avg).toFixed(2)} / {Number(r.i_max ?? r.i_avg).toFixed(2)}
                    </td>
                    <td className="py-2 pr-4">{Number(r.fan_pwm_avg ?? 0)}%</td>
                    <td className="py-2">
                      {r.emergency_trip ? (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                          TRIP
                        </span>
                      ) : (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                          OK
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
        firebaseConfigured={isFirebaseConfigured}
        onSeedFirestore={handleSeedFirestore}
        seeding={seeding}
      />
    </div>
  );
}
