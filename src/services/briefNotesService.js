import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase.js';
import { validateAndSanitizeBriefNotes } from '../utils/briefNotes.js';

export const BRIEF_NOTES_COLLECTION = 'brief_notes';
export const BRIEF_NOTES_DOC_ID = 'primary';
const LOCAL_BRIEF_NOTES_KEY = 'eldervoice_brief_notes_primary';

function getStorage(storageOverride) {
  if (storageOverride) return storageOverride;
  if (typeof localStorage !== 'undefined') return localStorage;
  return null;
}

function readLocal(storage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(LOCAL_BRIEF_NOTES_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeLocal(storage, data) {
  if (!storage) return;
  try {
    storage.setItem(LOCAL_BRIEF_NOTES_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function defaultFirestoreAdapter() {
  if (!db) return null;
  return {
    async getBriefNotes() {
      const ref = doc(db, BRIEF_NOTES_COLLECTION, BRIEF_NOTES_DOC_ID);
      const snap = await getDoc(ref);
      return snap.exists() ? snap.data() : null;
    },
    async saveBriefNotes(payload) {
      const ref = doc(db, BRIEF_NOTES_COLLECTION, BRIEF_NOTES_DOC_ID);
      await setDoc(ref, payload);
    },
  };
}

/**
 * Read `brief_notes/primary` from Firestore (falling back to localStorage).
 */
export async function getBriefNotes(deps = {}) {
  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  let raw = null;
  if (adapter?.getBriefNotes) {
    try {
      raw = await adapter.getBriefNotes();
    } catch (err) {
      console.warn('[briefNotesService] Firestore read failed, using local cache:', err?.message || err);
    }
  }

  if (!raw) {
    raw = readLocal(storage);
  }

  if (!raw) {
    return {
      caregiver_observations: '',
      doctor_questions_custom: [],
      senior_age: null,
      known_conditions_text: '',
      updated_at: null,
    };
  }

  const normalized = validateAndSanitizeBriefNotes(raw, raw.updated_at || new Date());
  return normalized.valid ? normalized.data : raw;
}

/**
 * Validate, sanitize, and persist `brief_notes/primary` to Firestore (and localStorage).
 * Throws if validation fails (e.g. >5 custom questions or invalid age).
 */
export async function saveBriefNotes(input, deps = {}) {
  const result = validateAndSanitizeBriefNotes(input, deps.now || new Date());
  if (!result.valid) {
    throw new Error(result.errors.join(' '));
  }

  const payload = result.data;
  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  writeLocal(storage, payload);

  if (adapter?.saveBriefNotes) {
    await adapter.saveBriefNotes(payload);
  }

  return payload;
}
