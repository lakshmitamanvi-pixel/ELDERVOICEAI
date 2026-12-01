import {
  collection,
  doc,
  addDoc,
  setDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
} from 'firebase/firestore';
import { db } from './firebase.js';
import { ROUTINE_LOG_STATUSES, validateRoutine } from '../utils/routineSchedule.js';

export const ROUTINES_COLLECTION = 'routines';
export const ROUTINE_LOGS_COLLECTION = 'routine_logs';

const LOCAL_ROUTINES_KEY = 'eldervoice_routines_data';
const LOCAL_ROUTINE_LOGS_KEY = 'eldervoice_routine_logs_data';

function getStorage(storageOverride) {
  if (storageOverride) return storageOverride;
  if (typeof localStorage !== 'undefined') return localStorage;
  return null;
}

function readLocalArray(storage, key) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalArray(storage, key, arr) {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(arr));
  } catch {
    // Ignore storage quota errors
  }
}

function defaultFirestoreAdapter() {
  if (!db) return null;
  return {
    async listRoutines() {
      const snap = await getDocs(collection(db, ROUTINES_COLLECTION));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    async saveRoutine(id, data) {
      await setDoc(doc(db, ROUTINES_COLLECTION, id), data);
      return { id, ...data };
    },
    async removeRoutine(id) {
      await deleteDoc(doc(db, ROUTINES_COLLECTION, id));
    },
    async addRoutineLog(data) {
      const ref = await addDoc(collection(db, ROUTINE_LOGS_COLLECTION), data);
      return { id: ref.id, ...data };
    },
  };
}

export async function saveRoutine(routineData, deps = {}) {
  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  let existingRoutines = [];
  if (adapter?.listRoutines) {
    try {
      existingRoutines = await adapter.listRoutines();
    } catch {
      existingRoutines = readLocalArray(storage, LOCAL_ROUTINES_KEY);
    }
  } else {
    existingRoutines = readLocalArray(storage, LOCAL_ROUTINES_KEY);
  }

  const validation = validateRoutine(routineData, existingRoutines);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const id = validation.routine.id || `rt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const payload = { ...validation.routine, id };

  const localList = readLocalArray(storage, LOCAL_ROUTINES_KEY);
  const idx = localList.findIndex((r) => r.id === id);
  if (idx >= 0) {
    localList[idx] = payload;
  } else {
    localList.push(payload);
  }
  writeLocalArray(storage, LOCAL_ROUTINES_KEY, localList);

  if (adapter?.saveRoutine) {
    await adapter.saveRoutine(id, payload);
  }

  return payload;
}

export async function deleteRoutine(id, deps = {}) {
  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  const localList = readLocalArray(storage, LOCAL_ROUTINES_KEY).filter((r) => r.id !== id);
  writeLocalArray(storage, LOCAL_ROUTINES_KEY, localList);

  if (adapter?.removeRoutine) {
    await adapter.removeRoutine(id);
  }
}

export async function logRoutineEvent(
  { routine_id, scheduled_at, status, logged_at, nudge_stage } = {},
  deps = {}
) {
  if (!routine_id) throw new Error('routine_id is required.');
  if (!scheduled_at) throw new Error('scheduled_at is required.');
  if (!ROUTINE_LOG_STATUSES.includes(status)) {
    throw new Error(`Invalid routine log status: ${status}`);
  }

  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  const payload = {
    routine_id: String(routine_id),
    scheduled_at: new Date(scheduled_at).toISOString(),
    status,
    logged_at: new Date(logged_at || Date.now()).toISOString(),
    ...(nudge_stage ? { nudge_stage } : {}),
  };

  const localLogs = readLocalArray(storage, LOCAL_ROUTINE_LOGS_KEY);
  const localRecord = { id: `rl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ...payload };
  writeLocalArray(storage, LOCAL_ROUTINE_LOGS_KEY, [localRecord, ...localLogs]);

  if (adapter?.addRoutineLog) {
    return await adapter.addRoutineLog(payload);
  }

  return localRecord;
}

export function subscribeToRoutines(onUpdate, onError) {
  let unsubscribe = () => {};
  const storage = getStorage();

  if (!db) {
    onUpdate(readLocalArray(storage, LOCAL_ROUTINES_KEY));
    return unsubscribe;
  }

  try {
    const q = query(collection(db, ROUTINES_COLLECTION), orderBy('created_at', 'asc'));
    unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        writeLocalArray(storage, LOCAL_ROUTINES_KEY, list);
        onUpdate(list);
      },
      (err) => {
        console.warn('[routineService] Routines subscription error:', err?.message || err);
        onUpdate(readLocalArray(storage, LOCAL_ROUTINES_KEY));
        if (onError) onError(err);
      }
    );
  } catch (err) {
    console.warn('[routineService] Routines init failed:', err);
    onUpdate(readLocalArray(storage, LOCAL_ROUTINES_KEY));
  }

  return () => unsubscribe();
}

export function subscribeToRoutineLogs(onUpdate, onError) {
  let unsubscribe = () => {};
  const storage = getStorage();

  if (!db) {
    onUpdate(readLocalArray(storage, LOCAL_ROUTINE_LOGS_KEY));
    return unsubscribe;
  }

  try {
    const q = query(collection(db, ROUTINE_LOGS_COLLECTION), orderBy('logged_at', 'desc'));
    unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        writeLocalArray(storage, LOCAL_ROUTINE_LOGS_KEY, list);
        onUpdate(list);
      },
      (err) => {
        console.warn('[routineService] Routine logs subscription error:', err?.message || err);
        onUpdate(readLocalArray(storage, LOCAL_ROUTINE_LOGS_KEY));
        if (onError) onError(err);
      }
    );
  } catch (err) {
    console.warn('[routineService] Routine logs init failed:', err);
    onUpdate(readLocalArray(storage, LOCAL_ROUTINE_LOGS_KEY));
  }

  return () => unsubscribe();
}
