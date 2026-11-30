export const MAX_TOTAL_PHOTOS = 40;
export const MAX_PHOTOS_PER_TARGET = 5;
export const MAX_CAPTION_LENGTH = 140;
export const MAX_PHOTO_BYTES = 350 * 1024; // 350 KB
export const MAX_DIMENSION_PX = 1024;

/**
 * Sanitize a photo caption: strip <script>/<style> blocks, HTML tags,
 * control characters, trim whitespace, and cap at 140 characters.
 *
 * @param {unknown} rawCaption
 * @returns {string}
 */
export function sanitizeCaption(rawCaption) {
  if (rawCaption === null || rawCaption === undefined) {
    return '';
  }
  const cleaned = String(rawCaption)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();

  return cleaned.slice(0, MAX_CAPTION_LENGTH).trim();
}

/**
 * Validate optional 4-digit taken_year.
 *
 * @param {unknown} rawYear
 * @returns {number|null}
 */
export function validateTakenYear(rawYear) {
  if (rawYear === null || rawYear === undefined || String(rawYear).trim() === '') {
    return null;
  }
  const str = String(rawYear).trim();
  if (!/^\d{4}$/.test(str)) {
    throw new Error('Year taken must be a 4-digit year.');
  }
  return Number(str);
}

/**
 * Enforce total (40) and per-person / per-memory (5) photo limits.
 *
 * @param {{ existingPhotos?: Array, memory_id?: string|null, person_id?: string|null }} params
 */
export function validatePhotoLimits({ existingPhotos = [], memory_id = null, person_id = null } = {}) {
  const list = Array.isArray(existingPhotos) ? existingPhotos : [];

  if (list.length >= MAX_TOTAL_PHOTOS) {
    throw new Error(`Photo limit reached: maximum ${MAX_TOTAL_PHOTOS} photos total.`);
  }

  if (person_id) {
    const personCount = list.filter((p) => p && p.person_id === person_id).length;
    if (personCount >= MAX_PHOTOS_PER_TARGET) {
      throw new Error(`Photo limit reached: maximum ${MAX_PHOTOS_PER_TARGET} photos per person.`);
    }
  }

  if (memory_id) {
    const memoryCount = list.filter((p) => p && p.memory_id === memory_id).length;
    if (memoryCount >= MAX_PHOTOS_PER_TARGET) {
      throw new Error(`Photo limit reached: maximum ${MAX_PHOTOS_PER_TARGET} photos per memory.`);
    }
  }
}

/**
 * Build and validate a Firestore memory_photos/{id} document payload.
 *
 * @param {{
 *   compressed: { dataUrl: string, width: number, height: number, bytes: number },
 *   caption?: string,
 *   memory_id?: string|null,
 *   person_id?: string|null,
 *   taken_year?: number|string|null,
 *   created_at?: string,
 *   created_by?: string,
 * }} input
 */
export function buildMemoryPhotoRecord(input = {}) {
  const {
    compressed,
    caption = '',
    memory_id = null,
    person_id = null,
    taken_year = null,
    created_at,
    created_by = 'caregiver',
  } = input;

  if (created_by !== 'caregiver') {
    throw new Error('Only caregivers may upload memory photos.');
  }

  if (!compressed || typeof compressed !== 'object') {
    throw new Error('Compressed photo data is required.');
  }

  const { dataUrl, width, height, bytes } = compressed;
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/jpeg;base64,')) {
    throw new Error('Photo must be a compressed JPEG base64 data URL.');
  }

  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error('Photo dimensions must be positive integers.');
  }

  if (width > MAX_DIMENSION_PX || height > MAX_DIMENSION_PX) {
    throw new Error(`Photo dimensions must not exceed ${MAX_DIMENSION_PX}px.`);
  }

  if (!Number.isInteger(bytes) || bytes <= 0 || bytes > MAX_PHOTO_BYTES) {
    throw new Error('Photo size exceeds the 350 KB limit.');
  }

  const normalizedMemoryId = memory_id ? String(memory_id).trim() : null;
  const normalizedPersonId = person_id ? String(person_id).trim() : null;

  return {
    owner: 'primary',
    memory_id: normalizedMemoryId || null,
    person_id: normalizedPersonId || null,
    caption: sanitizeCaption(caption),
    taken_year: validateTakenYear(taken_year),
    data_url: dataUrl,
    width,
    height,
    bytes,
    created_at: created_at || new Date().toISOString(),
    created_by: 'caregiver',
  };
}
