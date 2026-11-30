import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compressImage,
  MAX_INPUT_BYTES,
  MAX_OUTPUT_BYTES,
  MAX_DIMENSION_PX,
} from '../src/utils/imageCompression.js';
import {
  sanitizeCaption,
  validateTakenYear,
  validatePhotoLimits,
  buildMemoryPhotoRecord,
} from '../src/utils/memoryPhotoValidation.js';
import {
  uploadMemoryPhoto,
  listPhotosByPerson,
  listPhotosByMemory,
  clearMemoryPhotoCache,
} from '../src/services/memoryPhotoService.js';
import { matchPhotoVoiceIntent } from '../src/utils/seniorNavigation.js';

function makeFakeJpegDataUrl(byteSize, { includeExif = false } = {}) {
  const buf = Buffer.alloc(byteSize, 0xaa);
  // JPEG SOI marker: FF D8
  buf[0] = 0xff;
  buf[1] = 0xd8;
  if (includeExif) {
    // EXIF APP1 marker: FF E1 + "Exif\0\0"
    buf[2] = 0xff;
    buf[3] = 0xe1;
    Buffer.from('Exif\0\0', 'ascii').copy(buf, 4);
  } else {
    // JFIF APP0 marker: FF E0 (no EXIF)
    buf[2] = 0xff;
    buf[3] = 0xe0;
    Buffer.from('JFIF\0', 'ascii').copy(buf, 4);
  }
  // JPEG EOI marker: FF D9
  buf[byteSize - 2] = 0xff;
  buf[byteSize - 1] = 0xd9;
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

function createMockCompressionDeps({
  srcWidth = 4032,
  srcHeight = 3024,
  sizeByQuality = { 0.75: 180 * 1024, 0.6: 140 * 1024, 0.5: 110 * 1024 },
  onDecode = null,
  decodeError = null,
} = {}) {
  let closed = false;
  const calls = [];

  const createImageBitmap = async (file, options) => {
    if (onDecode) onDecode(file, options);
    if (decodeError) throw decodeError;
    return {
      width: srcWidth,
      height: srcHeight,
      close() {
        closed = true;
      },
    };
  };

  const createCanvas = (width, height) => ({
    width,
    height,
    getContext(type) {
      assert.equal(type, '2d');
      return {
        drawImage() {},
      };
    },
    toDataURL(mime, quality) {
      assert.equal(mime, 'image/jpeg');
      calls.push({ width, height, quality });
      const targetBytes = sizeByQuality[quality] ?? 150 * 1024;
      return makeFakeJpegDataUrl(targetBytes, { includeExif: false });
    },
  });

  return {
    deps: { createImageBitmap, createCanvas },
    calls,
    wasClosed: () => closed,
  };
}

test('T1: 5 MB JPEG is resized so longest side <= 1024 and bytes <= 350 KB', async () => {
  let decodeOptions = null;
  const mock = createMockCompressionDeps({
    srcWidth: 4032,
    srcHeight: 3024,
    sizeByQuality: { 0.75: 290 * 1024, 0.6: 210 * 1024, 0.5: 160 * 1024 },
    onDecode: (_file, opts) => {
      decodeOptions = opts;
    },
  });

  const fiveMbFile = { type: 'image/jpeg', size: 5 * 1024 * 1024 };
  const result = await compressImage(fiveMbFile, mock.deps);

  assert.deepEqual(decodeOptions, { imageOrientation: 'from-image' });
  assert.ok(Math.max(result.width, result.height) <= MAX_DIMENSION_PX);
  assert.equal(result.width, 1024);
  assert.equal(result.height, 768);
  assert.ok(result.bytes <= MAX_OUTPUT_BYTES);
  assert.equal(result.bytes, 210 * 1024);
  assert.deepEqual(
    mock.calls.map((c) => c.quality),
    [0.75, 0.6]
  );
  assert.equal(mock.wasClosed(), true);
});

test('T1b: rejects with "Photo too large, try another." if 0.5 quality still exceeds 350 KB', async () => {
  const mock = createMockCompressionDeps({
    srcWidth: 2048,
    srcHeight: 1536,
    sizeByQuality: { 0.75: 450 * 1024, 0.6: 400 * 1024, 0.5: 360 * 1024 },
  });

  await assert.rejects(
    () => compressImage({ type: 'image/jpeg', size: 5 * 1024 * 1024 }, mock.deps),
    /Photo too large, try another\./
  );
});

test('T2: 13 MB file is rejected before decode', async () => {
  let decoded = false;
  const mock = createMockCompressionDeps({
    onDecode: () => {
      decoded = true;
    },
  });

  const thirteenMbFile = { type: 'image/jpeg', size: 13 * 1024 * 1024 };
  assert.ok(thirteenMbFile.size > MAX_INPUT_BYTES);

  await assert.rejects(() => compressImage(thirteenMbFile, mock.deps), /12 MB/i);
  assert.equal(decoded, false, 'createImageBitmap must not be called for >12 MB files');
});

test('T3: unsupported type (application/pdf) is rejected with a clear message', async () => {
  let decoded = false;
  const mock = createMockCompressionDeps({
    onDecode: () => {
      decoded = true;
    },
  });

  await assert.rejects(
    () => compressImage({ type: 'application/pdf', size: 250 * 1024 }, mock.deps),
    /Unsupported file type/i
  );
  assert.equal(decoded, false);

  const heicFailMock = createMockCompressionDeps({
    decodeError: new Error('ImageDecoder error'),
  });
  await assert.rejects(
    () => compressImage({ type: 'image/heic', size: 1024 * 1024 }, heicFailMock.deps),
    /Could not decode image\/heic/i
  );
});

test('T4: caption with <script> and 300 chars is sanitized and capped at 140', () => {
  const dirty = `  <script>alert("xss")</script><b>Grandma</b> in the rose garden \u0007${'x'.repeat(300)}  `;
  const clean = sanitizeCaption(dirty);

  assert.equal(clean.includes('<script>'), false);
  assert.equal(clean.includes('<b>'), false);
  assert.equal(clean.includes('alert'), false);
  assert.equal(clean.includes('\u0007'), false);
  assert.ok(clean.startsWith('Grandma in the rose garden'));
  assert.equal(clean.length, 140);
});

test('T5: 41st photo total is rejected; 6th for one person or memory is rejected', async () => {
  const fortyPhotos = Array.from({ length: 40 }, (_, i) => ({
    id: `mp-${i + 1}`,
    owner: 'primary',
    person_id: `fm-${(i % 10) + 1}`,
    memory_id: null,
  }));

  assert.throws(
    () => validatePhotoLimits({ existingPhotos: fortyPhotos, person_id: 'fm-99' }),
    /maximum 40 photos total/i
  );

  const fiveForPerson = Array.from({ length: 5 }, (_, i) => ({
    id: `mp-p-${i + 1}`,
    owner: 'primary',
    person_id: 'fm-1',
    memory_id: null,
  }));

  assert.throws(
    () => validatePhotoLimits({ existingPhotos: fiveForPerson, person_id: 'fm-1' }),
    /maximum 5 photos per person/i
  );

  const fiveForMemory = Array.from({ length: 5 }, (_, i) => ({
    id: `mp-m-${i + 1}`,
    owner: 'primary',
    person_id: null,
    memory_id: 'pf-1',
  }));

  assert.throws(
    () => validatePhotoLimits({ existingPhotos: fiveForMemory, memory_id: 'pf-1' }),
    /maximum 5 photos per memory/i
  );

  // Full uploadMemoryPhoto pipeline rejects 6th photo for one person
  const store = [...fiveForPerson];
  const mockAdapter = {
    async listPhotos() {
      return [...store];
    },
    async addPhoto(id, data) {
      const rec = { id, ...data };
      store.push(rec);
      return rec;
    },
  };
  const mock = createMockCompressionDeps();

  await assert.rejects(
    () =>
      uploadMemoryPhoto(
        {
          file: { type: 'image/jpeg', size: 1024 * 1024 },
          caption: 'Sunday visit',
          person_id: 'fm-1',
        },
        { adapter: mockAdapter, compressionDeps: mock.deps }
      ),
    /maximum 5 photos per person/i
  );
});

test('T6: output JPEG has no EXIF (re-encoded via canvas, never original)', async () => {
  // Simulate an original file with EXIF APP1 bytes
  const originalWithExif = makeFakeJpegDataUrl(600 * 1024, { includeExif: true });
  const originalBytes = Buffer.from(originalWithExif.split(',')[1], 'base64');
  assert.equal(originalBytes.includes(Buffer.from('Exif', 'ascii')), true);

  const mock = createMockCompressionDeps({
    srcWidth: 1600,
    srcHeight: 1200,
    sizeByQuality: { 0.75: 120 * 1024 },
  });

  const result = await compressImage(
    { type: 'image/jpeg', size: originalBytes.length },
    mock.deps
  );

  const outBase64 = result.dataUrl.split(',')[1];
  const outBytes = Buffer.from(outBase64, 'base64');

  // Verify SOI marker and absence of EXIF APP1 (0xFF 0xE1) / "Exif" string
  assert.equal(outBytes[0], 0xff);
  assert.equal(outBytes[1], 0xd8);
  assert.equal(outBytes.includes(Buffer.from([0xff, 0xe1])), false);
  assert.equal(outBytes.includes(Buffer.from('Exif', 'ascii')), false);
  assert.notEqual(result.dataUrl, originalWithExif);
});

test('Pipeline: uploadMemoryPhoto builds exact schema and enforces caregiver-only', async () => {
  const store = [];
  const mockAdapter = {
    async listPhotos() {
      return [...store];
    },
    async addPhoto(id, data) {
      const rec = { id, ...data };
      store.push(rec);
      return rec;
    },
  };
  const mock = createMockCompressionDeps({ srcWidth: 800, srcHeight: 600 });

  await assert.rejects(
    () =>
      uploadMemoryPhoto(
        {
          file: { type: 'image/png', size: 500 * 1024 },
          caption: 'Garden',
          created_by: 'senior',
        },
        { adapter: mockAdapter, compressionDeps: mock.deps }
      ),
    /Only caregivers/i
  );

  const saved = await uploadMemoryPhoto(
    {
      file: { type: 'image/png', size: 500 * 1024 },
      caption: '  Rose garden in summer  ',
      memory_id: 'pf-3',
      taken_year: 1998,
    },
    {
      adapter: mockAdapter,
      compressionDeps: mock.deps,
      now: () => '2026-12-01T00:00:00.000Z',
    }
  );

  assert.equal(saved.owner, 'primary');
  assert.equal(saved.memory_id, 'pf-3');
  assert.equal(saved.person_id, null);
  assert.equal(saved.caption, 'Rose garden in summer');
  assert.equal(saved.taken_year, 1998);
  assert.equal(saved.width, 800);
  assert.equal(saved.height, 600);
  assert.equal(saved.created_at, '2026-12-01T00:00:00.000Z');
  assert.equal(saved.created_by, 'caregiver');
  assert.equal(saved.live, true);
  assert.equal(store.length, 1);

  assert.throws(() => validateTakenYear('98'), /4-digit year/);
  assert.throws(
    () => buildMemoryPhotoRecord({ compressed: { dataUrl: 'bad', width: 10, height: 10, bytes: 10 } }),
    /base64 data URL/
  );
});

test('Scoped query + cache: writes sample photo doc and reads back by person_id', async () => {
  clearMemoryPhotoCache();
  const docs = new Map();
  let personQueryCount = 0;

  const adapter = {
    async listPhotos() {
      return Array.from(docs.values());
    },
    async listPhotosByPerson(pid) {
      personQueryCount += 1;
      return Array.from(docs.values()).filter((d) => d.person_id === pid);
    },
    async listPhotosByMemory(mid) {
      return Array.from(docs.values()).filter((d) => d.memory_id === mid);
    },
    async addPhoto(id, data) {
      const rec = { id, ...data };
      docs.set(id, rec);
      return rec;
    },
  };

  const mock = createMockCompressionDeps({ srcWidth: 800, srcHeight: 600 });
  const saved = await uploadMemoryPhoto(
    {
      file: { type: 'image/jpeg', size: 400 * 1024 },
      caption: 'Sarah at the park',
      person_id: 'fm-1',
      taken_year: 2022,
    },
    { adapter, compressionDeps: mock.deps }
  );

  // First read hits scoped person query
  const firstRead = await listPhotosByPerson('fm-1', { adapter });
  assert.equal(firstRead.length, 1);
  assert.equal(firstRead[0].id, saved.id);
  assert.equal(firstRead[0].caption, 'Sarah at the park');
  assert.equal(personQueryCount, 1);

  // Second read hits session cache (no extra adapter query)
  const secondRead = await listPhotosByPerson('fm-1', { adapter });
  assert.equal(secondRead.length, 1);
  assert.equal(personQueryCount, 1);

  // Memory-scoped query returns empty for unlinked memory
  const memRead = await listPhotosByMemory('pf-1', { adapter });
  assert.equal(memRead.length, 0);
});

test('Voice photo fast-path: matches general, person fuzzy match, ambiguous, and ignores normal questions', () => {
  const family = [
    { id: 'fm-1', name: 'Sarah Vance', relationship: 'Daughter' },
    { id: 'fm-2', name: 'Michael Vance', relationship: 'Son' },
    { id: 'fm-3', name: 'Sarah Jane', relationship: 'Niece' },
  ];

  // General photos
  const gen = matchPhotoVoiceIntent('show me my photos', family);
  assert.equal(gen?.type, 'photos_general');
  assert.equal(gen?.screen, 'memories');

  // Unique fuzzy match ("mikael" -> Michael Vance)
  const unique = matchPhotoVoiceIntent('show me photos of mikael', family);
  assert.equal(unique?.type, 'person_photos');
  assert.equal(unique?.screen, 'family');
  assert.equal(unique?.personId, 'fm-2');

  // Ambiguous match ("sarah" -> Sarah Vance or Sarah Jane)
  const ambig = matchPhotoVoiceIntent('show me photos of sarah', family);
  assert.equal(ambig?.type, 'ambiguous_person');
  assert.equal(ambig?.matches.length, 2);

  // Normal questions unaffected
  assert.equal(matchPhotoVoiceIntent('tell me about Michael', family), null);
  assert.equal(matchPhotoVoiceIntent('when did Sarah visit last week?', family), null);
});
