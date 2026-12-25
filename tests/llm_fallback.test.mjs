import assert from 'node:assert/strict';
import {
  DEFAULT_ATTEMPT_TIMEOUT_MS,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_MODEL,
  PROVIDER_ORDER,
  SERVICE_BUSY_MESSAGE,
  generateWithFallback,
  generateStreamWithFallback,
} from '../lib/llm.js';
import handler, { resetRateLimiter } from '../api/gemini.js';

function createMockLogger() {
  const logs = [];
  const warns = [];
  const errors = [];
  return {
    logs,
    warns,
    errors,
    log: (...args) => logs.push(args.join(' ')),
    warn: (...args) => warns.push(args.join(' ')),
    error: (...args) => errors.push(args.join(' ')),
  };
}

// Verify defaults
assert.equal(DEFAULT_ATTEMPT_TIMEOUT_MS, 10_000);
assert.deepEqual(PROVIDER_ORDER, ['gemini', 'groq', 'fallback']);

// 1. Gemini succeeds on first attempt
{
  const logger = createMockLogger();
  let groqCalled = false;
  const mockClient = {
    models: {
      async generateContent({ model }) {
        assert.equal(model, DEFAULT_GEMINI_MODEL);
        return { text: 'Hello from Gemini' };
      },
    },
  };
  const mockFetch = async () => {
    groqCalled = true;
    throw new Error('Should not call Groq');
  };

  const res = await generateWithFallback({
    contents: 'Hi',
    env: { GEMINI_API_KEY: 'g-key', GROQ_API_KEY: 'q-key' },
    client: mockClient,
    fetchImpl: mockFetch,
    logger,
  });

  assert.equal(res.provider, 'gemini');
  assert.equal(res.text, 'Hello from Gemini');
  assert.equal(groqCalled, false);
  assert.ok(logger.logs.some((l) => l.includes('provider=gemini')));
}

// 2. Gemini 503 twice, succeeds on 3rd attempt (2x retry with backoff)
{
  const logger = createMockLogger();
  const sleepCalls = [];
  let attempts = 0;
  const mockClient = {
    models: {
      async generateContent() {
        attempts += 1;
        if (attempts < 3) {
          const err = new Error('503 Service Unavailable');
          err.status = 503;
          throw err;
        }
        return { text: 'Recovered on retry 2' };
      },
    },
  };

  const res = await generateWithFallback({
    contents: 'Hi',
    env: { GEMINI_API_KEY: 'g-key', GROQ_API_KEY: 'q-key' },
    client: mockClient,
    retryDelaysMs: [10, 20],
    sleep: async (ms) => sleepCalls.push(ms),
    logger,
  });

  assert.equal(attempts, 3);
  assert.deepEqual(sleepCalls, [10, 20]);
  assert.equal(res.provider, 'gemini');
  assert.equal(res.text, 'Recovered on retry 2');
}

// 3. Gemini 429 x3 -> falls back to Groq -> Groq succeeds
{
  const logger = createMockLogger();
  let geminiAttempts = 0;
  let groqBody = null;
  const mockClient = {
    models: {
      async generateContent() {
        geminiAttempts += 1;
        const err = new Error('429 Too Many Requests');
        err.status = 429;
        throw err;
      },
    },
  };
  const mockFetch = async (url, opts) => {
    assert.match(url, /api\.groq\.com/);
    groqBody = JSON.parse(opts.body);
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          choices: [{ message: { content: 'Hello from Groq' } }],
          usage: { total_tokens: 12 },
        };
      },
    };
  };

  const res = await generateWithFallback({
    contents: 'Remember my tea at 4pm',
    config: { systemInstruction: 'You are a helpful assistant.' },
    env: { GEMINI_API_KEY: 'g-key', GROQ_API_KEY: 'q-key' },
    client: mockClient,
    fetchImpl: mockFetch,
    retryDelaysMs: [1, 1],
    sleep: async () => {},
    logger,
  });

  assert.equal(geminiAttempts, 3);
  assert.equal(groqBody.model, DEFAULT_GROQ_MODEL);
  assert.equal(groqBody.messages[0].role, 'system');
  assert.equal(groqBody.messages[1].role, 'user');
  assert.equal(res.provider, 'groq');
  assert.equal(res.text, 'Hello from Groq');
  assert.ok(logger.logs.some((l) => l.includes('provider=groq')));
}

// 4. Both Gemini and Groq fail -> returns "Service busy, try again in a minute." and logs error
{
  const logger = createMockLogger();
  const mockClient = {
    models: {
      async generateContent() {
        const err = new Error('503 Unavailable');
        err.status = 503;
        throw err;
      },
    },
  };
  const mockFetch = async () => ({
    ok: false,
    status: 503,
    async json() {
      return { error: { message: 'Groq overloaded' } };
    },
  });

  const res = await generateWithFallback({
    contents: 'Hi',
    env: { GEMINI_API_KEY: 'g-key', GROQ_API_KEY: 'q-key' },
    client: mockClient,
    fetchImpl: mockFetch,
    retryDelaysMs: [1, 1],
    sleep: async () => {},
    logger,
  });

  assert.equal(res.provider, 'fallback');
  assert.equal(res.text, SERVICE_BUSY_MESSAGE);
  assert.ok(logger.errors.length >= 2);
}

// 5. Per-attempt timeout aborts slow Gemini and falls back to Groq
{
  const logger = createMockLogger();
  const mockClient = {
    models: {
      async generateContent({ config }) {
        return new Promise((_, reject) => {
          config.abortSignal.addEventListener('abort', () => {
            reject(config.abortSignal.reason || new Error('Aborted'));
          });
        });
      },
    },
  };
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      return { choices: [{ message: { content: 'Groq after timeout' } }] };
    },
  });

  const res = await generateWithFallback({
    contents: 'Hi',
    env: { GEMINI_API_KEY: 'g-key', GROQ_API_KEY: 'q-key' },
    client: mockClient,
    fetchImpl: mockFetch,
    attemptTimeoutMs: 25,
    retryDelaysMs: [1, 1],
    sleep: async () => {},
    logger,
  });

  assert.equal(res.provider, 'groq');
  assert.equal(res.text, 'Groq after timeout');
}

// 6. Stream fallback: Gemini 503 -> Groq stream; both fail -> busy message
{
  const logger = createMockLogger();
  const mockClient = {
    models: {
      async generateContentStream() {
        const err = new Error('503 Unavailable');
        err.status = 503;
        throw err;
      },
    },
  };
  const mockFetchOk = async () => ({
    ok: true,
    status: 200,
    async json() {
      return { choices: [{ message: { content: 'Streamed from Groq' } }] };
    },
  });

  const okRes = await generateStreamWithFallback({
    contents: 'Hi',
    env: { GEMINI_API_KEY: 'g-key', GROQ_API_KEY: 'q-key' },
    client: mockClient,
    fetchImpl: mockFetchOk,
    retryDelaysMs: [1, 1],
    sleep: async () => {},
    logger,
  });
  assert.equal(okRes.provider, 'groq');
  const chunks = [];
  for await (const c of okRes.stream) chunks.push(c.text);
  assert.deepEqual(chunks, ['Streamed from Groq']);

  const failRes = await generateStreamWithFallback({
    contents: 'Hi',
    env: { GEMINI_API_KEY: 'g-key', GROQ_API_KEY: 'q-key' },
    client: mockClient,
    fetchImpl: async () => {
      throw new Error('Network down');
    },
    retryDelaysMs: [1, 1],
    sleep: async () => {},
    logger,
  });
  assert.equal(failRes.provider, 'fallback');
  const failChunks = [];
  for await (const c of failRes.stream) failChunks.push(c.text);
  assert.deepEqual(failChunks, [SERVICE_BUSY_MESSAGE]);
}

// 7. api/gemini.js handler integration with Groq fallback
{
  resetRateLimiter();
  const mockClient = {
    models: {
      async generateContent() {
        const err = new Error('503');
        err.status = 503;
        throw err;
      },
    },
  };
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      return { choices: [{ message: { content: 'Handler Groq reply' } }] };
    },
  });

  let statusCode = 200;
  let jsonBody = null;
  const req = {
    method: 'POST',
    headers: { 'x-forwarded-for': '10.0.0.99' },
    body: { action: 'generateContent', model: 'gemini-3.5-flash-lite', contents: 'Hello' },
  };
  const res = {
    setHeader() {},
    status(c) {
      statusCode = c;
      return this;
    },
    json(b) {
      jsonBody = b;
      return this;
    },
  };

  await handler(req, res, {
    env: { GEMINI_API_KEY: 'g-key', GROQ_API_KEY: 'q-key' },
    client: mockClient,
    fetchImpl: mockFetch,
  });

  assert.equal(statusCode, 200);
  assert.equal(jsonBody.provider, 'groq');
  assert.equal(jsonBody.text, 'Handler Groq reply');
}

console.log('ALL_LLM_FALLBACK_TESTS_PASSED');
