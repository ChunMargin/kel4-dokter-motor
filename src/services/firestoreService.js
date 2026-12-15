import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../config/firebase';

const DAILY_COLLECTION = 'daily_summary';
const DIAGNOSIS_COLLECTION = 'ai_diagnoses';

/**
 * Subscribe 7 dokumen terakhir dari koleksi Firestore `daily_summary`.
 * Mengembalikan fungsi unsubscribe.
 */
export function subscribeDailySummary(onData, onError) {
  if (!isFirebaseConfigured || !db) {
    return () => {};
  }

  const q = query(
    collection(db, DAILY_COLLECTION),
    orderBy('date', 'desc'),
    limit(7)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));
      // Urutkan kronologis (terlama -> terbaru) untuk grafik tren 7 hari
      rows.sort((a, b) => String(a.date).localeCompare(String(b.date)));
      onData(rows);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

/**
 * Simpan kumpulan data demo ke koleksi `daily_summary` (berguna untuk uji awal Firestore).
 */
export async function seedDemoSummaryToFirestore(rows) {
  if (!isFirebaseConfigured || !db) {
    throw new Error('Firebase belum dikonfigurasi pada .env.local');
  }

  await Promise.all(
    rows.map((row) =>
      setDoc(doc(db, DAILY_COLLECTION, row.date), {
        date: row.date,
        timestamp: row.timestamp || new Date().toISOString(),
        t_avg: Number(row.t_avg),
        t_max: Number(row.t_max),
        t1_avg: Number(row.t1_avg ?? row.t_avg),
        t2_avg: Number(row.t2_avg ?? row.t_avg),
        v_rms: Number(row.v_rms),
        v1_rms: Number(row.v1_rms ?? row.v_rms),
        v2_rms: Number(row.v2_rms ?? row.v_rms),
        i_avg: Number(row.i_avg),
        i_max: Number(row.i_max ?? row.i_avg),
        fan_pwm_avg: Number(row.fan_pwm_avg ?? 0),
        emergency_trip: Boolean(row.emergency_trip),
      })
    )
  );
}

/**
 * Simpan hasil diagnosa AI ke koleksi `ai_diagnoses` jika Firestore aktif.
 */
export async function saveDiagnosisToFirestore(diagnosis, sourceModel) {
  if (!isFirebaseConfigured || !db) return null;

  return addDoc(collection(db, DIAGNOSIS_COLLECTION), {
    health_index: diagnosis.health_index,
    status: diagnosis.status,
    root_cause: diagnosis.root_cause,
    action_items: diagnosis.action_items,
    model: sourceModel || 'local-llama',
    created_at: serverTimestamp(),
  });
}
