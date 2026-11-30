import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db } from './firebase.js';
import { compressImage } from '../utils/imageCompression.js';
import {
  buildMemoryPhotoRecord,
  validatePhotoLimits,
} from '../utils/memoryPhotoValidation.js';

export const MEMORY_PHOTOS_COLLECTION = 'memory_photos';
const LOCAL_MEMORY_PHOTOS_KEY = 'eldervoice_memory_photos_data';

// Per-session cache keyed by `person:<id>` or `memory:<id>` to avoid repeat Firestore reads.
const sessionPhotoCache = new Map();

export function clearMemoryPhotoCache() {
  sessionPhotoCache.clear();
}

function getStorage(storageOverride) {
  if (storageOverride) return storageOverride;
  if (typeof localStorage !== 'undefined') return localStorage;
  return null;
}

function readLocalPhotos(storage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOCAL_MEMORY_PHOTOS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalPhotos(storage, photos) {
  if (!storage) return;
  try {
    storage.setItem(LOCAL_MEMORY_PHOTOS_KEY, JSON.stringify(photos));
  } catch {
    // Ignore localStorage quota errors
  }
}

function sortPhotosDesc(photos) {
  return [...photos].sort((a, b) =>
    String(b?.created_at || '').localeCompare(String(a?.created_at || ''))
  );
}

function defaultFirestoreAdapter() {
  if (!db) return null;
  return {
    async listPhotos() {
      const q = query(
        collection(db, MEMORY_PHOTOS_COLLECTION),
        where('owner', '==', 'primary')
      );
      const snap = await getDocs(q);
      return sortPhotosDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    async listPhotosByPerson(personId) {
      const q = query(
        collection(db, MEMORY_PHOTOS_COLLECTION),
        where('owner', '==', 'primary'),
        where('person_id', '==', personId)
      );
      const snap = await getDocs(q);
      return sortPhotosDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    async listPhotosByMemory(memoryId) {
      const q = query(
        collection(db, MEMORY_PHOTOS_COLLECTION),
        where('owner', '==', 'primary'),
        where('memory_id', '==', memoryId)
      );
      const snap = await getDocs(q);
      return sortPhotosDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    async addPhoto(id, data) {
      await setDoc(doc(db, MEMORY_PHOTOS_COLLECTION, id), data);
      return { id, ...data };
    },
    async removePhoto(id) {
      await deleteDoc(doc(db, MEMORY_PHOTOS_COLLECTION, id));
    },
  };
}

/**
 * Senior-safe scoped query by person_id (no full-collection read), cached per session.
 */
export async function listPhotosByPerson(personId, deps = {}) {
  if (!personId) return [];
  const cacheKey = `person:${personId}`;
  if (!deps.bypassCache && sessionPhotoCache.has(cacheKey)) {
    return sessionPhotoCache.get(cacheKey);
  }

  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  let photos = null;
  if (adapter?.listPhotosByPerson) {
    try {
      photos = sortPhotosDesc(await adapter.listPhotosByPerson(personId));
    } catch (err) {
      console.warn('[memoryPhotoService] Scoped person query fallback:', err?.message || err);
    }
  }

  if (!photos) {
    photos = sortPhotosDesc(
      readLocalPhotos(storage).filter((p) => p && p.person_id === personId)
    );
  }

  sessionPhotoCache.set(cacheKey, photos);
  return photos;
}

/**
 * Senior-safe scoped query by memory_id (no full-collection read), cached per session.
 */
export async function listPhotosByMemory(memoryId, deps = {}) {
  if (!memoryId) return [];
  const cacheKey = `memory:${memoryId}`;
  if (!deps.bypassCache && sessionPhotoCache.has(cacheKey)) {
    return sessionPhotoCache.get(cacheKey);
  }

  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  let photos = null;
  if (adapter?.listPhotosByMemory) {
    try {
      photos = sortPhotosDesc(await adapter.listPhotosByMemory(memoryId));
    } catch (err) {
      console.warn('[memoryPhotoService] Scoped memory query fallback:', err?.message || err);
    }
  }

  if (!photos) {
    photos = sortPhotosDesc(
      readLocalPhotos(storage).filter((p) => p && p.memory_id === memoryId)
    );
  }

  sessionPhotoCache.set(cacheKey, photos);
  return photos;
}

export async function listMemoryPhotos(deps = {}) {
  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  if (adapter?.listPhotos) {
    try {
      const photos = sortPhotosDesc(await adapter.listPhotos());
      writeLocalPhotos(storage, photos);
      return photos;
    } catch (err) {
      console.warn('[memoryPhotoService] Firestore list fallback to local cache:', err?.message || err);
    }
  }
  return sortPhotosDesc(readLocalPhotos(storage));
}

export function subscribeToMemoryPhotos(onUpdate, onError, deps = {}) {
  const storage = getStorage(deps.storage);
  let unsubscribe = () => {};

  if (!db) {
    onUpdate(sortPhotosDesc(readLocalPhotos(storage)), false);
    return unsubscribe;
  }

  try {
    const q = query(
      collection(db, MEMORY_PHOTOS_COLLECTION),
      where('owner', '==', 'primary')
    );
    unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = sortPhotosDesc(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
        writeLocalPhotos(storage, list);
        onUpdate(list, true);
      },
      (error) => {
        console.warn('[memoryPhotoService] Firestore subscription fallback:', error?.message || error);
        onUpdate(sortPhotosDesc(readLocalPhotos(storage)), false);
        if (onError) onError(error);
      }
    );
  } catch (error) {
    console.warn('[memoryPhotoService] Firestore subscription init failed:', error);
    onUpdate(sortPhotosDesc(readLocalPhotos(storage)), false);
  }

  return () => unsubscribe();
}

/**
 * Caregiver-only photo upload pipeline:
 * 1. Enforce caregiver role + total (40) and per-person/per-memory (5) limits.
 * 2. Compress client-side (never uploads original).
 * 3. Sanitize caption & validate schema.
 * 4. Persist one doc per photo in Firestore `memory_photos/{id}` (with local fallback).
 */
export async function uploadMemoryPhoto(
  {
    file,
    caption = '',
    memory_id = null,
    person_id = null,
    taken_year = null,
    created_by = 'caregiver',
  },
  deps = {}
) {
  if (created_by !== 'caregiver') {
    throw new Error('Only caregivers may upload memory photos.');
  }

  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);
  const existingPhotos = await listMemoryPhotos({ adapter, storage });

  validatePhotoLimits({ existingPhotos, memory_id, person_id });

  const compress = deps.compressImage || compressImage;
  const compressed = await compress(file, deps.compressionDeps);

  const payload = buildMemoryPhotoRecord({
    compressed,
    caption,
    memory_id,
    person_id,
    taken_year,
    created_at: deps.now ? deps.now() : new Date().toISOString(),
    created_by,
  });

  const id = `mp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  let live = false;
  if (adapter?.addPhoto) {
    try {
      await adapter.addPhoto(id, payload);
      live = true;
    } catch (err) {
      console.warn('[memoryPhotoService] Firestore save fallback to local cache:', err?.message || err);
    }
  }

  const saved = { id, ...payload };
  const nextLocal = sortPhotosDesc([saved, ...readLocalPhotos(storage).filter((p) => p.id !== id)]);
  writeLocalPhotos(storage, nextLocal);
  clearMemoryPhotoCache();

  return { ...saved, live };
}

export async function deleteMemoryPhoto(id, deps = {}) {
  if (!id) throw new Error('Photo id is required.');
  const adapter = deps.adapter !== undefined ? deps.adapter : defaultFirestoreAdapter();
  const storage = getStorage(deps.storage);

  if (adapter?.removePhoto) {
    try {
      await adapter.removePhoto(id);
    } catch (err) {
      console.warn('[memoryPhotoService] Firestore delete fallback:', err?.message || err);
    }
  }

  const remaining = readLocalPhotos(storage).filter((p) => p.id !== id);
  writeLocalPhotos(storage, remaining);
  clearMemoryPhotoCache();
  return { id, deleted: true };
}
