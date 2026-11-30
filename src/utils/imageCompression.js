export const MAX_INPUT_BYTES = 12 * 1024 * 1024; // 12 MB
export const MAX_DIMENSION_PX = 1024;
export const TARGET_OUTPUT_BYTES = 250 * 1024; // 250 KB
export const MAX_OUTPUT_BYTES = 350 * 1024; // 350 KB
export const QUALITY_STEPS = [0.75, 0.6, 0.5];

export const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
]);

/**
 * Compute the exact decoded binary byte length of a base64 JPEG data URL.
 * @param {string} dataUrl
 * @returns {number}
 */
export function getDataUrlByteLength(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/jpeg;base64,')) {
    throw new Error('Compressed output must be a base64 JPEG data URL.');
  }
  const base64 = dataUrl.slice('data:image/jpeg;base64,'.length).replace(/\s+/g, '');
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function defaultCreateCanvas(width, height) {
  if (typeof document === 'undefined') {
    throw new Error('Canvas is not available in this environment.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Compress and resize an image File client-side to a JPEG data URL.
 * Never uploads or returns the original file.
 *
 * @param {File|{ type: string, size: number }} file
 * @param {{ createImageBitmap?: Function, createCanvas?: Function }} [deps]
 * @returns {Promise<{ dataUrl: string, width: number, height: number, bytes: number }>}
 */
export async function compressImage(file, deps = {}) {
  if (!file || typeof file !== 'object') {
    throw new Error('No image file provided.');
  }

  const mimeType = String(file.type || '').toLowerCase().trim();
  if (!ALLOWED_IMAGE_TYPES.has(mimeType)) {
    throw new Error('Unsupported file type. Please upload a JPEG, PNG, WebP, or HEIC image.');
  }

  if (typeof file.size !== 'number' || Number.isNaN(file.size) || file.size <= 0) {
    throw new Error('Invalid image file size.');
  }

  // Reject files > 12 MB before decoding to avoid unnecessary memory pressure.
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('File exceeds the 12 MB limit.');
  }

  const decodeBitmap =
    deps.createImageBitmap ||
    (typeof globalThis.createImageBitmap === 'function' ? globalThis.createImageBitmap : null);

  if (!decodeBitmap) {
    throw new Error('Image decoding (createImageBitmap) is not supported in this environment.');
  }

  let bitmap = null;
  try {
    try {
      // Respect EXIF orientation BEFORE canvas re-encoding strips metadata.
      bitmap = await decodeBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      throw new Error(`Could not decode ${mimeType} image in this browser. Please try a JPEG or PNG photo.`);
    }

    const srcWidth = bitmap?.width;
    const srcHeight = bitmap?.height;
    if (!srcWidth || !srcHeight || srcWidth <= 0 || srcHeight <= 0) {
      throw new Error('Decoded image has invalid dimensions.');
    }

    const longestSide = Math.max(srcWidth, srcHeight);
    const scale = longestSide > MAX_DIMENSION_PX ? MAX_DIMENSION_PX / longestSide : 1;
    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));

    const createCanvas = deps.createCanvas || defaultCreateCanvas;
    const canvas = createCanvas(width, height);
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D canvas context.');
    }

    // Re-encoding pixels onto an HTML5 Canvas via toDataURL('image/jpeg', quality)
    // strips all EXIF, GPS, and other embedded metadata from the output JPEG.
    ctx.drawImage(bitmap, 0, 0, width, height);

    let lastResult = null;
    for (const quality of QUALITY_STEPS) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const bytes = getDataUrlByteLength(dataUrl);
      lastResult = { dataUrl, width, height, bytes };
      if (bytes <= TARGET_OUTPUT_BYTES) {
        return lastResult;
      }
    }

    if (lastResult && lastResult.bytes <= MAX_OUTPUT_BYTES) {
      return lastResult;
    }

    throw new Error('Photo too large, try another.');
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}
