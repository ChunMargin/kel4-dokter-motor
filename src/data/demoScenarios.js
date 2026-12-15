/**
 * Dataset simulasi 7 hari terakhir untuk pengujian UI Dashboard dan Local LLaMA Server
 * sebelum hardware & Firestore aktif 24/7.
 *
 * Struktur setiap item mengikuti kontrak dokumen koleksi Firestore `daily_summary`.
 */

function buildSevenDays(rows) {
  const today = new Date();
  return rows.map((row, idx) => {
    const d = new Date(today);
    d.setDate(today.getDate() - (rows.length - 1 - idx));
    const isoDate = d.toISOString().slice(0, 10);
    return {
      id: isoDate,
      date: isoDate,
      timestamp: `${isoDate}T23:59:00Z`,
      ...row,
    };
  });
}

export const DEMO_SCENARIOS = {
  normal: {
    key: 'normal',
    label: 'Normal (Operasi Stabil)',
    description: 'Suhu, getaran RMS, dan arus beban berada dalam batas operasional aman.',
    data: buildSevenDays([
      { t_avg: 36.4, t_max: 38.1, t1_avg: 36.8, t2_avg: 36.0, v_rms: 34.2, v1_rms: 36.5, v2_rms: 31.9, i_avg: 1.42, i_max: 1.55, fan_pwm_avg: 25, emergency_trip: false },
      { t_avg: 36.8, t_max: 38.4, t1_avg: 37.2, t2_avg: 36.4, v_rms: 35.0, v1_rms: 37.1, v2_rms: 32.9, i_avg: 1.45, i_max: 1.58, fan_pwm_avg: 28, emergency_trip: false },
      { t_avg: 37.1, t_max: 38.9, t1_avg: 37.5, t2_avg: 36.7, v_rms: 36.1, v1_rms: 38.0, v2_rms: 34.2, i_avg: 1.48, i_max: 1.62, fan_pwm_avg: 30, emergency_trip: false },
      { t_avg: 36.9, t_max: 38.6, t1_avg: 37.3, t2_avg: 36.5, v_rms: 35.4, v1_rms: 37.4, v2_rms: 33.4, i_avg: 1.44, i_max: 1.59, fan_pwm_avg: 28, emergency_trip: false },
      { t_avg: 37.3, t_max: 39.0, t1_avg: 37.8, t2_avg: 36.8, v_rms: 36.8, v1_rms: 38.9, v2_rms: 34.7, i_avg: 1.47, i_max: 1.60, fan_pwm_avg: 32, emergency_trip: false },
      { t_avg: 37.0, t_max: 38.7, t1_avg: 37.4, t2_avg: 36.6, v_rms: 35.9, v1_rms: 37.8, v2_rms: 34.0, i_avg: 1.46, i_max: 1.61, fan_pwm_avg: 30, emergency_trip: false },
      { t_avg: 37.2, t_max: 38.8, t1_avg: 37.6, t2_avg: 36.8, v_rms: 36.3, v1_rms: 38.2, v2_rms: 34.4, i_avg: 1.45, i_max: 1.58, fan_pwm_avg: 30, emergency_trip: false },
    ]),
  },

  unbalance: {
    key: 'unbalance',
    label: 'Skenario A: Getaran ↑ + Suhu → + Arus →',
    description: 'Indikasi Mechanical Unbalance / Baut Dudukan Mounting Kendur.',
    data: buildSevenDays([
      { t_avg: 37.2, t_max: 38.9, t1_avg: 37.6, t2_avg: 36.8, v_rms: 42.0, v1_rms: 45.0, v2_rms: 39.0, i_avg: 1.48, i_max: 1.62, fan_pwm_avg: 30, emergency_trip: false },
      { t_avg: 37.5, t_max: 39.1, t1_avg: 37.9, t2_avg: 37.1, v_rms: 58.4, v1_rms: 64.2, v2_rms: 52.6, i_avg: 1.49, i_max: 1.65, fan_pwm_avg: 32, emergency_trip: false },
      { t_avg: 37.4, t_max: 39.0, t1_avg: 37.8, t2_avg: 37.0, v_rms: 82.1, v1_rms: 94.0, v2_rms: 70.2, i_avg: 1.50, i_max: 1.66, fan_pwm_avg: 32, emergency_trip: false },
      { t_avg: 37.8, t_max: 39.4, t1_avg: 38.2, t2_avg: 37.4, v_rms: 112.5, v1_rms: 129.0, v2_rms: 96.0, i_avg: 1.52, i_max: 1.68, fan_pwm_avg: 35, emergency_trip: false },
      { t_avg: 37.9, t_max: 39.5, t1_avg: 38.3, t2_avg: 37.5, v_rms: 148.0, v1_rms: 171.5, v2_rms: 124.5, i_avg: 1.51, i_max: 1.69, fan_pwm_avg: 35, emergency_trip: false },
      { t_avg: 38.1, t_max: 39.6, t1_avg: 38.5, t2_avg: 37.7, v_rms: 189.4, v1_rms: 218.0, v2_rms: 160.8, i_avg: 1.53, i_max: 1.72, fan_pwm_avg: 36, emergency_trip: false },
      { t_avg: 38.2, t_max: 39.8, t1_avg: 38.6, t2_avg: 37.8, v_rms: 224.8, v1_rms: 258.4, v2_rms: 191.2, i_avg: 1.54, i_max: 1.74, fan_pwm_avg: 38, emergency_trip: false },
    ]),
  },

  bearing: {
    key: 'bearing',
    label: 'Skenario B: Getaran ↑ + Suhu ↑ + Arus →',
    description: 'Indikasi Degradasi Bearing / Kurang Pelumasan pada Bantalan Poros.',
    data: buildSevenDays([
      { t_avg: 38.0, t_max: 39.8, t1_avg: 38.9, t2_avg: 37.1, v_rms: 44.5, v1_rms: 48.0, v2_rms: 41.0, i_avg: 1.52, i_max: 1.68, fan_pwm_avg: 35, emergency_trip: false },
      { t_avg: 39.6, t_max: 41.5, t1_avg: 41.0, t2_avg: 38.2, v_rms: 62.0, v1_rms: 71.5, v2_rms: 52.5, i_avg: 1.55, i_max: 1.70, fan_pwm_avg: 42, emergency_trip: false },
      { t_avg: 41.4, t_max: 43.8, t1_avg: 43.2, t2_avg: 39.6, v_rms: 86.4, v1_rms: 102.0, v2_rms: 70.8, i_avg: 1.56, i_max: 1.72, fan_pwm_avg: 52, emergency_trip: false },
      { t_avg: 43.5, t_max: 46.0, t1_avg: 45.8, t2_avg: 41.2, v_rms: 118.2, v1_rms: 141.0, v2_rms: 95.4, i_avg: 1.58, i_max: 1.75, fan_pwm_avg: 64, emergency_trip: false },
      { t_avg: 45.9, t_max: 48.7, t1_avg: 48.5, t2_avg: 43.3, v_rms: 152.6, v1_rms: 184.0, v2_rms: 121.2, i_avg: 1.60, i_max: 1.79, fan_pwm_avg: 74, emergency_trip: false },
      { t_avg: 48.2, t_max: 51.4, t1_avg: 51.1, t2_avg: 45.3, v_rms: 184.0, v1_rms: 222.5, v2_rms: 145.5, i_avg: 1.61, i_max: 1.81, fan_pwm_avg: 85, emergency_trip: false },
      { t_avg: 50.6, t_max: 53.9, t1_avg: 53.8, t2_avg: 47.4, v_rms: 215.3, v1_rms: 261.0, v2_rms: 169.6, i_avg: 1.63, i_max: 1.84, fan_pwm_avg: 95, emergency_trip: false },
    ]),
  },

  overload: {
    key: 'overload',
    label: 'Skenario C: Suhu ↑ + Arus ↑ + Getaran →',
    description: 'Indikasi Electrical Overload / Beban Berlebih atau Fluktuasi Tegangan.',
    data: buildSevenDays([
      { t_avg: 39.1, t_max: 41.0, t1_avg: 39.4, t2_avg: 38.8, v_rms: 38.0, v1_rms: 39.5, v2_rms: 36.5, i_avg: 1.78, i_max: 1.95, fan_pwm_avg: 45, emergency_trip: false },
      { t_avg: 41.5, t_max: 43.8, t1_avg: 41.9, t2_avg: 41.1, v_rms: 39.2, v1_rms: 40.8, v2_rms: 37.6, i_avg: 2.04, i_max: 2.24, fan_pwm_avg: 58, emergency_trip: false },
      { t_avg: 44.2, t_max: 46.9, t1_avg: 44.6, t2_avg: 43.8, v_rms: 40.1, v1_rms: 41.6, v2_rms: 38.6, i_avg: 2.28, i_max: 2.48, fan_pwm_avg: 70, emergency_trip: false },
      { t_avg: 47.0, t_max: 49.8, t1_avg: 47.4, t2_avg: 46.6, v_rms: 41.4, v1_rms: 43.0, v2_rms: 39.8, i_avg: 2.52, i_max: 2.75, fan_pwm_avg: 82, emergency_trip: false },
      { t_avg: 49.8, t_max: 52.6, t1_avg: 50.2, t2_avg: 49.4, v_rms: 42.0, v1_rms: 43.5, v2_rms: 40.5, i_avg: 2.74, i_max: 2.96, fan_pwm_avg: 92, emergency_trip: false },
      { t_avg: 52.4, t_max: 55.3, t1_avg: 52.8, t2_avg: 52.0, v_rms: 43.1, v1_rms: 44.6, v2_rms: 41.6, i_avg: 2.91, i_max: 3.15, fan_pwm_avg: 100, emergency_trip: false },
      { t_avg: 54.8, t_max: 58.1, t1_avg: 55.2, t2_avg: 54.4, v_rms: 44.2, v1_rms: 45.8, v2_rms: 42.6, i_avg: 3.08, i_max: 3.42, fan_pwm_avg: 100, emergency_trip: true },
    ]),
  },
};
