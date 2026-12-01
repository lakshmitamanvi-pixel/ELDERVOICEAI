import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteField,
  onSnapshot,
  query,
  orderBy,
  limit,
} from 'firebase/firestore';
import { db } from './firebase.js';
import { getISTParts } from '../utils/medicinePrediction.js';
import {
  DEFAULT_TIMEZONE,
  UNKNOWN_INTENT_KEY,
  formatIntentLabel,
  normalizeIntentKey,
  registerAsk,
} from '../utils/repeatAsk.js';

export const REPEAT_STATE_COLLECTION = 'repeat_state';
export const REPEAT_STATE_DOC_ID = 'primary';
export const CAREGIVER_FLAGS_COLLECTION = 'caregiver_flags';

const LOCAL_STATE_KEY = 'eldervoice_repeat_state_primary';
const LOCAL_FLAGS_KEY = 'eldervoice_caregiver_flags';

let inMemoryState = null;
let pendingStateSync = false;
let staleAnswersMigrationDone = false;

function sanitizeDocId(value) {
  return String(value).replace(/[^a-zA-Z0-9_-]/g, '_');
}

function getStorage(storageOverride) {
  if (storageOverride) return storageOverride;
  if (typeof localStorage !== 'undefined') return localStorage;
  return null;
}

function readJson(storage, key, fallback) {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(storage, key, value) {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function defaultFirestoreAdapter() {
  if (!db) return null;
  return {
    async getRepeatState() {
      const ref = doc(db, REPEAT_STATE_COLLECTION, REPEAT_STATE_DOC_ID);
      const snap = await getDoc(ref);
      return snap.exists() ? snap.data() : null;
    },
    async saveRepeatState(state) {
      const ref = doc(db, REPEAT_STATE_COLLECTION, REPEAT_STATE_DOC_ID);
      await setDoc(ref, state);
    },
    async writeCaregiverFlag(flagId, flagData) {
      const ref = doc(db, CAREGIVER_FLAGS_COLLECTION, flagId);
      const existing = await getDoc(ref);
      if (existing.exists()) {
        return { id: flagId, deduplicated: true };
      }
      await setDoc(ref, flagData);
      return { id: flagId, deduplicated: false };
    },
    async acknowledgeFlag(flagId) {
      const ref = doc(db, CAREGIVER_FLAGS_COLLECTION, flagId);
      await updateDoc(ref, { acknowledged: true });
    },
    async clearRepeatAnswers() {
      const ref = doc(db, REPEAT_STATE_COLLECTION, REPEAT_STATE_DOC_ID);
      const snap = await getDoc(ref);
      if (snap.exists() && snap.data()?.answers !== undefined) {
        await updateDoc(ref, { answers: deleteField() });
        return true;
      }
      return false;
    },
  };
}

/**
 * Reset in-memory cache (primarily for isolated tests).
 */
export function resetRepeatStateCache() {
  inMemoryState = null;
  pendingStateSync = false;
  staleAnswersMigrationDone = false;
}

/**
 * One-time startup migration: delete stale `repeat_state/primary.answers` in Firestore
 * and strip `answers` from localStorage so old cached LLM replies are never replayed.
 */
export async function clearStaleRepeatAnswersMigration(deps = {}) {
  if (staleAnswersMigrationDone && !deps.force) {
    return { migrated: false, skipped: true };
  }

  const storage = getStorage(deps.storage);
  const localState = readJson(storage, LOCAL_STATE_KEY, null);
  if (localState && typeof localState === 'object' && 'answers' in localState) {
    const { answers: _removed, ...rest } = localState;
    writeJson(storage, LOCAL_STATE_KEY, rest);
  }

  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  let clearedFirestore = false;
  if (adapter?.clearRepeatAnswers) {
    try {
      clearedFirestore = Boolean(await adapter.clearRepeatAnswers());
    } catch (err) {
      console.warn('[repeatAskService] Failed to clear stale repeat_state/primary.answers:', err?.message || err);
    }
  }

  staleAnswersMigrationDone = true;
  return { migrated: true, clearedFirestore };
}

/**
 * Read repeat_state/primary from Firestore (with local fallback), rolling over at IST midnight.
 */
export async function readRepeatState(deps = {}) {
  const nowUTC = deps.nowUTC ?? new Date();
  const tz = deps.tz || DEFAULT_TIMEZONE;
  const todayIST = getISTParts(nowUTC).dateStr;
  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  let rawState = null;

  // If a previous write failed, prefer the newer local/in-memory state so counts aren't lost
  if (pendingStateSync && inMemoryState) {
    rawState = inMemoryState;
  } else if (adapter?.getRepeatState) {
    try {
      rawState = await adapter.getRepeatState();
    } catch (err) {
      console.warn('[repeatAskService] Firestore read failed, using local cache:', err?.message || err);
    }
  }

  if (!rawState) {
    rawState = inMemoryState || readJson(storage, LOCAL_STATE_KEY, null);
  }

  if (!rawState || rawState.date !== todayIST) {
    const fresh = { date: todayIST, counts: {} };
    inMemoryState = fresh;
    return fresh;
  }

  const normalized = {
    date: rawState.date,
    counts: rawState.counts && typeof rawState.counts === 'object' ? { ...rawState.counts } : {},
  };
  inMemoryState = normalized;
  return normalized;
}

/**
 * Persist repeat_state/primary. Never throws; marks pendingStateSync to retry on next ask.
 */
export async function writeRepeatState(state, deps = {}) {
  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  inMemoryState = state;
  writeJson(storage, LOCAL_STATE_KEY, state);

  if (!adapter?.saveRepeatState) {
    pendingStateSync = false;
    return { persisted: false, localOnly: true };
  }

  try {
    await adapter.saveRepeatState(state);
    pendingStateSync = false;
    return { persisted: true };
  } catch (err) {
    pendingStateSync = true;
    console.warn('[repeatAskService] Firestore write failed, will retry on next ask:', err?.message || err);
    return { persisted: false, error: err };
  }
}

/**
 * Apply registerAsk to repeat_state/primary,
 * persist state (retrying on failure), and emit a deduplicated caregiver_flags doc at threshold 4.
 * Never stores raw question text or cached answers.
 */
export async function processRepeatAsk(
  {
    routeResult,
    nowUTC = new Date(),
    tz = DEFAULT_TIMEZONE,
    entityName = null,
  } = {},
  deps = {}
) {
  const key = normalizeIntentKey(routeResult);
  const currentState = await readRepeatState({ ...deps, nowUTC, tz });
  const { state: nextCoreState, repeatCount, isRepeat, shouldFlag } = registerAsk(
    currentState,
    key,
    nowUTC,
    tz
  );

  const sameDay = currentState.date === nextCoreState.date;
  const nextState = {
    date: nextCoreState.date,
    counts: nextCoreState.counts,
  };

  if (key !== UNKNOWN_INTENT_KEY || !sameDay || pendingStateSync) {
    await writeRepeatState(nextState, deps);
  }

  let flagResult = null;
  if (shouldFlag) {
    const flagId = `${nextState.date}__${sanitizeDocId(key)}`;
    const flagData = {
      type: 'repeat_ask',
      key,
      label: formatIntentLabel(key, { entityName }),
      count: repeatCount,
      date: nextState.date,
      created_at: new Date(nowUTC).toISOString(),
      acknowledged: false,
    };
    flagResult = await writeCaregiverFlag(flagId, flagData, deps);
  }

  return {
    key,
    repeatCount,
    isRepeat,
    shouldFlag,
    state: nextState,
    flagResult,
  };
}

async function writeCaregiverFlag(flagId, flagData, deps = {}) {
  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  const localFlags = readJson(storage, LOCAL_FLAGS_KEY, []);
  if (!localFlags.some((f) => f.id === flagId)) {
    writeJson(storage, LOCAL_FLAGS_KEY, [{ id: flagId, ...flagData }, ...localFlags]);
  }

  if (!adapter?.writeCaregiverFlag) {
    return { id: flagId, localOnly: true };
  }

  try {
    return await adapter.writeCaregiverFlag(flagId, flagData);
  } catch (err) {
    console.warn('[repeatAskService] Failed to write caregiver_flags doc:', err?.message || err);
    return { id: flagId, error: err };
  }
}

export async function acknowledgeCaregiverFlag(flagId, deps = {}) {
  if (!flagId) return;
  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  const localFlags = readJson(storage, LOCAL_FLAGS_KEY, []);
  if (localFlags.length > 0) {
    const updated = localFlags.map((f) => (f.id === flagId ? { ...f, acknowledged: true } : f));
    writeJson(storage, LOCAL_FLAGS_KEY, updated);
  }

  if (adapter?.acknowledgeFlag) {
    try {
      await adapter.acknowledgeFlag(flagId);
    } catch (err) {
      console.warn('[repeatAskService] Failed to acknowledge flag in Firestore:', err?.message || err);
    }
  }
}

export function subscribeToCaregiverFlags(onUpdate, onError) {
  let unsubscribe = () => {};
  const storage = getStorage();

  if (!db) {
    onUpdate(readJson(storage, LOCAL_FLAGS_KEY, []));
    return unsubscribe;
  }

  try {
    const q = query(
      collection(db, CAREGIVER_FLAGS_COLLECTION),
      orderBy('created_at', 'desc'),
      limit(25)
    );
    unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        onUpdate(list);
      },
      (err) => {
        console.warn('[repeatAskService] Flags subscription error:', err?.message || err);
        onUpdate(readJson(storage, LOCAL_FLAGS_KEY, []));
        if (onError) onError(err);
      }
    );
  } catch (err) {
    console.warn('[repeatAskService] Flags subscription init failed:', err);
    onUpdate(readJson(storage, LOCAL_FLAGS_KEY, []));
  }

  return () => unsubscribe();
}
