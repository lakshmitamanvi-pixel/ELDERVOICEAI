import { GoogleGenAI } from '@google/genai';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b';
export const DEFAULT_ATTEMPT_TIMEOUT_MS = 10_000;
export const DEFAULT_RETRY_DELAYS_MS = [500, 1000];
export const SERVICE_BUSY_MESSAGE = 'Service busy, try again in a minute.';
export const PROVIDER_ORDER = ['gemini', 'groq', 'fallback'];

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function getErrorStatus(err) {
  const status = Number(err?.status ?? err?.statusCode ?? err?.code);
  return Number.isFinite(status) ? status : 0;
}

export function isRetryableGeminiError(err) {
  const status = getErrorStatus(err);
  return status === 503 || status === 429;
}

function normalizeModelName(model, fallback = DEFAULT_GEMINI_MODEL) {
  const raw = String(model || fallback).trim();
  return raw.replace(/^models\//i, '') || fallback;
}

function extractPartsText(parts) {
  if (typeof parts === 'string') return parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((part) => (typeof part === 'string' ? part : part?.text || ''))
    .filter(Boolean)
    .join('');
}

export function toGroqMessages(contents, systemInstruction) {
  const messages = [];

  if (systemInstruction) {
    const sysText =
      typeof systemInstruction === 'string'
        ? systemInstruction
        : extractPartsText(systemInstruction?.parts || [systemInstruction]);
    if (sysText.trim()) {
      messages.push({ role: 'system', content: sysText.trim() });
    }
  }

  if (typeof contents === 'string') {
    messages.push({ role: 'user', content: contents });
    return messages;
  }

  if (Array.isArray(contents)) {
    for (const item of contents) {
      if (typeof item === 'string') {
        if (item.trim()) messages.push({ role: 'user', content: item });
        continue;
      }
      const role = item?.role === 'model' ? 'assistant' : 'user';
      const text = item?.parts ? extractPartsText(item.parts) : item?.text || '';
      if (text.trim()) {
        messages.push({ role, content: text });
      }
    }
    return messages.length > 0 ? messages : [{ role: 'user', content: '' }];
  }

  if (contents && typeof contents === 'object') {
    const text = contents.parts ? extractPartsText(contents.parts) : contents.text || '';
    messages.push({ role: 'user', content: text });
    return messages;
  }

  messages.push({ role: 'user', content: String(contents ?? '') });
  return messages;
}

export async function withAttemptTimeout(fn, timeoutMs = DEFAULT_ATTEMPT_TIMEOUT_MS, externalSignal) {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort(externalSignal?.reason);

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    const timeoutErr = new Error(`Attempt timed out after ${timeoutMs}ms`);
    timeoutErr.name = 'TimeoutError';
    timeoutErr.status = 504;
    controller.abort(timeoutErr);
  }, timeoutMs);

  try {
    return await fn(controller.signal);
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function callGeminiOnce({ client, model, contents, config, attemptTimeoutMs, signal }) {
  return withAttemptTimeout(
    async (attemptSignal) => {
      const resp = await client.models.generateContent({
        model,
        contents,
        config: {
          ...config,
          abortSignal: attemptSignal,
        },
      });
      return {
        text: resp?.text || '',
        candidates: resp?.candidates || [],
        promptFeedback: resp?.promptFeedback || null,
        usageMetadata: resp?.usageMetadata || null,
      };
    },
    attemptTimeoutMs,
    signal
  );
}

async function callGeminiStreamOnce({ client, model, contents, config, attemptTimeoutMs, signal }) {
  return withAttemptTimeout(
    async (attemptSignal) => {
      const stream = await client.models.generateContentStream({
        model,
        contents,
        config: {
          ...config,
          abortSignal: attemptSignal,
        },
      });
      return stream;
    },
    attemptTimeoutMs,
    signal
  );
}

export async function callGroq({
  apiKey,
  model = DEFAULT_GROQ_MODEL,
  contents,
  config = {},
  attemptTimeoutMs = DEFAULT_ATTEMPT_TIMEOUT_MS,
  fetchImpl = fetch,
  signal,
}) {
  if (!apiKey) {
    const err = new Error('GROQ_API_KEY is not configured');
    err.status = 503;
    throw err;
  }

  const messages = toGroqMessages(contents, config?.systemInstruction);
  const body = {
    model,
    messages,
    temperature: typeof config?.temperature === 'number' ? config.temperature : 0.4,
    max_tokens: Math.max(256, Number(config?.maxOutputTokens) || 1024),
  };

  if (config?.responseMimeType === 'application/json') {
    body.response_format = { type: 'json_object' };
  }

  return withAttemptTimeout(
    async (attemptSignal) => {
      const response = await fetchImpl(GROQ_CHAT_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: attemptSignal,
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const err = new Error(data?.error?.message || `Groq API error (${response.status})`);
        err.status = response.status;
        throw err;
      }

      const text = data?.choices?.[0]?.message?.content || '';
      if (!text.trim()) {
        const err = new Error('Groq returned empty content');
        err.status = 502;
        throw err;
      }

      return {
        text,
        candidates: [
          {
            content: { parts: [{ text }], role: 'model' },
            finishReason: 'STOP',
          },
        ],
        promptFeedback: null,
        usageMetadata: data?.usage || null,
      };
    },
    attemptTimeoutMs,
    signal
  );
}

function buildTextResponse(text, provider, model) {
  return {
    text,
    candidates: [
      {
        content: { parts: [{ text }], role: 'model' },
        finishReason: 'STOP',
      },
    ],
    promptFeedback: null,
    usageMetadata: null,
    provider,
    model,
  };
}

export async function generateWithFallback({
  model,
  contents,
  config = {},
  env = process.env,
  client = null,
  fetchImpl = fetch,
  signal,
  attemptTimeoutMs = DEFAULT_ATTEMPT_TIMEOUT_MS,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  sleep = defaultSleep,
  logger = console,
} = {}) {
  const geminiKey = String(env?.GEMINI_API_KEY || '').trim();
  const groqKey = String(env?.GROQ_API_KEY || '').trim();
  const geminiModel = normalizeModelName(model || env?.PRIMARY_MODEL, DEFAULT_GEMINI_MODEL);
  const groqModel = String(env?.GROQ_MODEL || DEFAULT_GROQ_MODEL).trim();
  const geminiClient = client || (geminiKey ? new GoogleGenAI({ apiKey: geminiKey }) : null);

  let lastError = null;

  // 1. Try Gemini with up to 2 retries (3 total attempts) on 503/429
  if (geminiClient) {
    const maxAttempts = 1 + retryDelaysMs.length;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (signal?.aborted) break;
      try {
        const result = await callGeminiOnce({
          client: geminiClient,
          model: geminiModel,
          contents,
          config,
          attemptTimeoutMs,
          signal,
        });
        logger.log(`[llm] provider=gemini model=${geminiModel} attempt=${attempt + 1}`);
        return { ...result, provider: 'gemini', model: geminiModel };
      } catch (err) {
        lastError = err;
        const canRetry = isRetryableGeminiError(err) && attempt < retryDelaysMs.length && !signal?.aborted;
        logger.warn(
          `[llm] Gemini attempt ${attempt + 1}/${maxAttempts} failed (status=${getErrorStatus(err) || 'ERR'}): ${err?.message || err}`
        );
        if (canRetry) {
          await sleep(retryDelaysMs[attempt]);
          continue;
        }
        break;
      }
    }
  } else {
    logger.warn('[llm] GEMINI_API_KEY not configured; skipping Gemini provider.');
  }

  // 2. Fallback to Groq
  if (!signal?.aborted && groqKey) {
    const groqCandidates = [...new Set([groqModel, DEFAULT_GROQ_MODEL].filter(Boolean))];
    for (let i = 0; i < groqCandidates.length; i++) {
      const candidateModel = groqCandidates[i];
      try {
        const result = await callGroq({
          apiKey: groqKey,
          model: candidateModel,
          contents,
          config,
          attemptTimeoutMs,
          fetchImpl,
          signal,
        });
        logger.log(`[llm] provider=groq model=${candidateModel}`);
        return { ...result, provider: 'groq', model: candidateModel };
      } catch (err) {
        lastError = err;
        const isNotFound = getErrorStatus(err) === 404 && i < groqCandidates.length - 1;
        logger.error(`[llm] Groq failed (model=${candidateModel} status=${getErrorStatus(err) || 'ERR'}): ${err?.message || err}`);
        if (!isNotFound) break;
      }
    }
  } else if (!groqKey) {
    logger.warn('[llm] GROQ_API_KEY not configured; skipping Groq provider.');
  }

  // 3. Final fallback
  logger.error(`[llm] All providers failed; returning busy message. lastError=${lastError?.message || 'unknown'}`);
  return buildTextResponse(SERVICE_BUSY_MESSAGE, 'fallback', 'none');
}

export async function generateStreamWithFallback({
  model,
  contents,
  config = {},
  env = process.env,
  client = null,
  fetchImpl = fetch,
  signal,
  attemptTimeoutMs = DEFAULT_ATTEMPT_TIMEOUT_MS,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  sleep = defaultSleep,
  logger = console,
} = {}) {
  const geminiKey = String(env?.GEMINI_API_KEY || '').trim();
  const groqKey = String(env?.GROQ_API_KEY || '').trim();
  const geminiModel = normalizeModelName(model || env?.PRIMARY_MODEL, DEFAULT_GEMINI_MODEL);
  const groqModel = String(env?.GROQ_MODEL || DEFAULT_GROQ_MODEL).trim();
  const geminiClient = client || (geminiKey ? new GoogleGenAI({ apiKey: geminiKey }) : null);

  let lastError = null;

  // 1. Try Gemini stream with up to 2 retries on 503/429
  if (geminiClient) {
    const maxAttempts = 1 + retryDelaysMs.length;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (signal?.aborted) break;
      try {
        const stream = await callGeminiStreamOnce({
          client: geminiClient,
          model: geminiModel,
          contents,
          config,
          attemptTimeoutMs,
          signal,
        });
        logger.log(`[llm] provider=gemini model=${geminiModel} stream=true attempt=${attempt + 1}`);
        return { stream, provider: 'gemini', model: geminiModel };
      } catch (err) {
        lastError = err;
        const canRetry = isRetryableGeminiError(err) && attempt < retryDelaysMs.length && !signal?.aborted;
        logger.warn(
          `[llm] Gemini stream attempt ${attempt + 1}/${maxAttempts} failed (status=${getErrorStatus(err) || 'ERR'}): ${err?.message || err}`
        );
        if (canRetry) {
          await sleep(retryDelaysMs[attempt]);
          continue;
        }
        break;
      }
    }
  }

  // 2. Fallback to Groq (emit as single-chunk stream)
  if (!signal?.aborted && groqKey) {
    const groqCandidates = [...new Set([groqModel, DEFAULT_GROQ_MODEL].filter(Boolean))];
    for (let i = 0; i < groqCandidates.length; i++) {
      const candidateModel = groqCandidates[i];
      try {
        const result = await callGroq({
          apiKey: groqKey,
          model: candidateModel,
          contents,
          config,
          attemptTimeoutMs,
          fetchImpl,
          signal,
        });
        logger.log(`[llm] provider=groq model=${candidateModel} stream=true`);
        return {
          provider: 'groq',
          model: candidateModel,
          stream: (async function* () {
            yield result;
          })(),
        };
      } catch (err) {
        lastError = err;
        const isNotFound = getErrorStatus(err) === 404 && i < groqCandidates.length - 1;
        logger.error(`[llm] Groq stream fallback failed (model=${candidateModel} status=${getErrorStatus(err) || 'ERR'}): ${err?.message || err}`);
        if (!isNotFound) break;
      }
    }
  }

  // 3. Final fallback
  logger.error(`[llm] All stream providers failed; returning busy message. lastError=${lastError?.message || 'unknown'}`);
  return {
    provider: 'fallback',
    model: 'none',
    stream: (async function* () {
      yield buildTextResponse(SERVICE_BUSY_MESSAGE, 'fallback', 'none');
    })(),
  };
}
