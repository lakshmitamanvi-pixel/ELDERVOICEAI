import assert from 'node:assert/strict';
import handler, { createRateLimiter, resetRateLimiter } from '../api/gemini.js';

function createMockRes() {
  const headers = {};
  const chunks = [];
  let statusCode = 200;
  let jsonBody = null;
  let ended = false;

  return {
    get statusCode() {
      return statusCode;
    },
    get headers() {
      return headers;
    },
    get jsonBody() {
      return jsonBody;
    },
    get chunks() {
      return chunks;
    },
    get ended() {
      return ended;
    },
    setHeader(name, value) {
      headers[name.toLowerCase()] = value;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      jsonBody = payload;
      ended = true;
      return this;
    },
    write(chunk) {
      chunks.push(String(chunk));
      return true;
    },
    end() {
      ended = true;
    },
  };
}

// 1. Missing server API key returns 503 without leaking env
{
  resetRateLimiter();
  const req = { method: 'POST', headers: { 'x-forwarded-for': '1.2.3.4' }, body: { action: 'listModels' } };
  const res = createMockRes();
  await handler(req, res, { env: {} });
  assert.equal(res.statusCode, 503);
  assert.match(res.jsonBody.error, /not configured/i);
}

// 2. Per-IP rate limiting returns 429 with Retry-After and isolates IPs
{
  let nowMs = 1_000_000;
  const limiter = createRateLimiter({ maxRequests: 2, windowMs: 10_000, now: () => nowMs });
  const mockClient = {
    models: {
      async list() {
        return [{ name: 'models/gemini-2.5-flash', supportedActions: ['generateContent'] }];
      },
    },
  };

  for (let i = 0; i < 2; i++) {
    const req = { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.1' }, body: { action: 'listModels' } };
    const res = createMockRes();
    await handler(req, res, { env: { GEMINI_API_KEY: 'test-key' }, client: mockClient, rateLimiter: limiter });
    assert.equal(res.statusCode, 200);
  }

  // 3rd request from same IP -> 429
  const blockedReq = { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.1' }, body: { action: 'listModels' } };
  const blockedRes = createMockRes();
  await handler(blockedReq, blockedRes, { env: { GEMINI_API_KEY: 'test-key' }, client: mockClient, rateLimiter: limiter });
  assert.equal(blockedRes.statusCode, 429);
  assert.ok(Number(blockedRes.headers['retry-after']) >= 1);

  // Different IP is still allowed
  const otherIpReq = { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.2' }, body: { action: 'listModels' } };
  const otherIpRes = createMockRes();
  await handler(otherIpReq, otherIpRes, { env: { GEMINI_API_KEY: 'test-key' }, client: mockClient, rateLimiter: limiter });
  assert.equal(otherIpRes.statusCode, 200);

  // After window expires, first IP is allowed again
  nowMs += 10_001;
  const resetReq = { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.1' }, body: { action: 'listModels' } };
  const resetRes = createMockRes();
  await handler(resetReq, resetRes, { env: { GEMINI_API_KEY: 'test-key' }, client: mockClient, rateLimiter: limiter });
  assert.equal(resetRes.statusCode, 200);
}

// 3. generateContentStream emits NDJSON chunks
{
  resetRateLimiter();
  const mockClient = {
    models: {
      async generateContentStream() {
        return (async function* () {
          yield { text: 'Hello ' };
          yield { text: 'Ellie.', candidates: [{ finishReason: 'STOP' }] };
        })();
      },
    },
  };
  const req = {
    method: 'POST',
    headers: { 'x-forwarded-for': '10.0.0.3' },
    body: { action: 'generateContentStream', model: 'gemini-2.5-flash', contents: 'Hi' },
  };
  const res = createMockRes();
  await handler(req, res, { env: { GEMINI_API_KEY: 'test-key' }, client: mockClient });
  assert.equal(res.statusCode, 200);
  assert.equal(res.ended, true);
  assert.equal(res.chunks.length, 2);
  assert.equal(JSON.parse(res.chunks[0]).text, 'Hello ');
  assert.equal(JSON.parse(res.chunks[1]).text, 'Ellie.');
}

// 4. Unsupported HTTP method returns 405
{
  resetRateLimiter();
  const req = { method: 'DELETE', headers: { 'x-forwarded-for': '10.0.0.4' } };
  const res = createMockRes();
  await handler(req, res, { env: { GEMINI_API_KEY: 'test-key' } });
  assert.equal(res.statusCode, 405);
}

// 5. Oversized payload returns 413
{
  resetRateLimiter();
  const req = {
    method: 'POST',
    headers: { 'x-forwarded-for': '10.0.0.5' },
    body: { action: 'generateContent', model: 'gemini-2.5-flash', contents: 'x'.repeat(40_000) },
  };
  const res = createMockRes();
  await handler(req, res, { env: { GEMINI_API_KEY: 'test-key' }, client: { models: {} } });
  assert.equal(res.statusCode, 413);
}

console.log('ALL_GEMINI_PROXY_TESTS_PASSED');
