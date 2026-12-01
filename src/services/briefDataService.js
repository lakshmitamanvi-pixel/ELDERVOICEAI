import { collection, getDocs } from 'firebase/firestore';
import { db } from './firebase.js';

async function safeReadCollection(name) {
  if (!db) return [];
  try {
    const snap = await getDocs(collection(db, name));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.warn(`[briefDataService] Could not read ${name}:`, err?.message || err);
    return [];
  }
}

/**
 * Fetch historical collections needed by `buildBrief`.
 * Never reads chat transcripts, raw question text, or photos.
 */
export async function fetchBriefCollections() {
  const [dose_logs, routine_logs, routines, sos_events, activity_events, caregiver_flags] =
    await Promise.all([
      safeReadCollection('dose_logs'),
      safeReadCollection('routine_logs'),
      safeReadCollection('routines'),
      safeReadCollection('sos_events'),
      safeReadCollection('activity_events'),
      safeReadCollection('caregiver_flags'),
    ]);

  return {
    dose_logs,
    routine_logs,
    routines,
    sos_events,
    activity_events,
    caregiver_flags,
  };
}
