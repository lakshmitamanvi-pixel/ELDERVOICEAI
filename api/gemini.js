import { GoogleGenAI } from '@google/genai';
import { generateWithFallback, generateStreamWithFallback } from '../lib/llm.js';

const DEFAULT_RATE_LIMIT_MAX = 60;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_PROMPT_CHARS = 32_000;

/**
 * In-memory per-IP fixed-window rate limiter.
 * Resets automatically when window expires; prunes stale entries when map grows.
 */
export function createRateLimiter({
  maxRequests = DEFAULT_RATE_LIMIT_MAX,
  windowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
  now = () => Date.now(),
} = {}) {
  const buckets = new Map();

  const prune = (currentTime) => {
    if (buckets.size < 500) return;
    for (const [key, entry] of buckets.entries()) {
      if (currentTime >= entry.resetAt) {
        buckets.delete(key);
      }
    }
  };

  return {
    check(ip) {
      const currentTime = now();
      prune(currentTime);

      const key = String(ip || 'unknown');
      let entry = buckets.get(key);
      if (!entry || currentTime >= entry.resetAt) {
        entry = { count: 0, resetAt: currentTime + windowMs };
        buckets.set(key, entry);
      }

      entry.count += 1;
      const remaining = Math.max(0, maxRequests - entry.count);
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - currentTime) / 1000));

      return {
        allowed: entry.count <= maxRequests,
        limit: maxRequests,
        remaining,
        resetAt: entry.resetAt,
        retryAfterSec,
      };
    },
    reset() {
      buckets.clear();
    },
  };
}

const defaultRateLimiter = createRateLimiter({
  maxRequests: Number(process.env.GEMINI_RATE_LIMIT_MAX || DEFAULT_RATE_LIMIT_MAX),
  windowMs: Number(process.env.GEMINI_RATE_LIMIT_WINDOW_MS || DEFAULT_RATE_LIMIT_WINDOW_MS),
});

export function resetRateLimiter() {
  defaultRateLimiter.reset();
}

export function getClientIp(req) {
  const forwarded = req?.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = req?.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return req?.socket?.remoteAddress || req?.connection?.remoteAddress || 'unknown';
}

function getServerApiKey(env = process.env) {
  return String(env.GEMINI_API_KEY || '').trim();
}

function sanitizeConfig(rawConfig) {
  if (!rawConfig || typeof rawConfig !== 'object') return {};
  const allowedKeys = [
    'systemInstruction',
    'temperature',
    'maxOutputTokens',
    'responseMimeType',
    'responseSchema',
    'thinkingConfig',
  ];
  const clean = {};
  for (const key of allowedKeys) {
    if (rawConfig[key] !== undefined) {
      clean[key] = rawConfig[key];
    }
  }
  return clean;
}

function validateContentsSize(contents) {
  const serialized = typeof contents === 'string' ? contents : JSON.stringify(contents ?? '');
  return serialized.length <= MAX_PROMPT_CHARS;
}

async function parseJsonBody(req) {
  if (req?.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req?.body === 'string') {
    return JSON.parse(req.body);
  }
  if (typeof req?.on === 'function') {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    return raw ? JSON.parse(raw) : {};
  }
  return {};
}

export default async function handler(req, res, deps = {}) {
  const env = deps.env || process.env;
  const rateLimiter = deps.rateLimiter || defaultRateLimiter;

  // Per-IP rate limiting
  const clientIp = getClientIp(req);
  const rateResult = rateLimiter.check(clientIp);
  res.setHeader('X-RateLimit-Limit', String(rateResult.limit));
  res.setHeader('X-RateLimit-Remaining', String(rateResult.remaining));

  if (!rateResult.allowed) {
    res.setHeader('Retry-After', String(rateResult.retryAfterSec));
    return res.status(429).json({
      error: 'Too many requests. Please try again later.',
      retryAfterSec: rateResult.retryAfterSec,
    });
  }

  const method = String(req?.method || 'POST').toUpperCase();
  if (method !== 'POST' && method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = getServerApiKey(env);
  const groqKey = String(env.GROQ_API_KEY || '').trim();
  const client = deps.client || (apiKey ? new GoogleGenAI({ apiKey }) : null);
  const actionGuess = String(req?.body?.action || req?.query?.action || 'generateContent');
  const needsGeminiClient = actionGuess === 'listModels' || actionGuess === 'embedContent';
  if (!client && (needsGeminiClient || !groqKey)) {
    console.error('[api/gemini] 503: Gemini service is not configured on the server (missing GEMINI_API_KEY).');
    return res.status(503).json({
      error: 'Gemini service is not configured on the server.',
    });
  }

  let body = {};
  if (method === 'POST') {
    try {
      body = await parseJsonBody(req);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
  } else {
    body = { action: req?.query?.action || 'listModels' };
  }

  const action = body?.action || 'generateContent';

  try {
    if (action === 'listModels') {
      const pager = await client.models.list();
      const models = [];
      for await (const m of pager) {
        models.push({
          name: m?.name || '',
          supportedActions: m?.supportedActions || m?.supportedGenerationMethods || [],
        });
      }
      return res.status(200).json({ models });
    }

    if (action === 'embedContent') {
      const { model, contents, config } = body;
      if (!model || contents === undefined) {
        return res.status(400).json({ error: 'Missing required fields: model and contents.' });
      }
      if (!validateContentsSize(contents)) {
        return res.status(413).json({ error: 'Request payload exceeds maximum allowed size.' });
      }
      const resp = await client.models.embedContent({
        model: String(model),
        contents,
        ...(config && typeof config === 'object' ? { config } : {}),
      });
      return res.status(200).json({ embeddings: resp?.embeddings || [] });
    }

    if (action === 'generateContent') {
      const { model, contents, config } = body;
      if (!model || contents === undefined) {
        return res.status(400).json({ error: 'Missing required fields: model and contents.' });
      }
      if (!validateContentsSize(contents)) {
        return res.status(413).json({ error: 'Request payload exceeds maximum allowed size.' });
      }
      const abortController = new AbortController();
      if (typeof req?.on === 'function') {
        req.on('close', () => abortController.abort());
      }

      const resp = await generateWithFallback({
        model: String(model),
        contents,
        config: sanitizeConfig(config),
        env,
        client,
        fetchImpl: deps.fetchImpl,
        signal: abortController.signal,
      });
      return res.status(200).json({
        text: resp?.text || '',
        candidates: resp?.candidates || [],
        promptFeedback: resp?.promptFeedback || null,
        usageMetadata: resp?.usageMetadata || null,
        provider: resp?.provider || 'gemini',
      });
    }

    if (action === 'generateContentStream') {
      const { model, contents, config } = body;
      if (!model || contents === undefined) {
        return res.status(400).json({ error: 'Missing required fields: model and contents.' });
      }
      if (!validateContentsSize(contents)) {
        return res.status(413).json({ error: 'Request payload exceeds maximum allowed size.' });
      }

      const abortController = new AbortController();
      if (typeof req?.on === 'function') {
        req.on('close', () => abortController.abort());
      }

      const { stream } = await generateStreamWithFallback({
        model: String(model),
        contents,
        config: sanitizeConfig(config),
        env,
        client,
        fetchImpl: deps.fetchImpl,
        signal: abortController.signal,
      });

      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');

      try {
        for await (const chunk of stream) {
          if (abortController.signal.aborted) break;
          const payload = {
            text: chunk?.text || '',
            candidates: chunk?.candidates || undefined,
            promptFeedback: chunk?.promptFeedback || undefined,
            usageMetadata: chunk?.usageMetadata || undefined,
          };
          res.write(`${JSON.stringify(payload)}\n`);
        }
      } catch (streamErr) {
        const status = streamErr?.status || streamErr?.statusCode || 500;
        const message = streamErr?.message || 'Upstream stream error';
        console.error(`[api/gemini] Stream error status=${status} model=${model}: ${message}`);
        res.write(`${JSON.stringify({ error: { status, message } })}\n`);
      } finally {
        res.end();
      }
      return;
    }

    return res.status(400).json({ error: `Unsupported action: ${String(action)}` });
  } catch (err) {
    const status = Number(err?.status || err?.statusCode) || 500;
    const safeStatus = status >= 400 && status < 600 ? status : 500;
    const message = err?.message || 'Gemini proxy request failed.';
    console.error(`[api/gemini] Error status=${safeStatus} action=${action} model=${body?.model || 'N/A'}: ${message}`);
    return res.status(safeStatus).json({
      error: message,
    });
  }
}
