import assert from 'node:assert/strict';
import { handleVoice, SYSTEM_PROMPT, RESPONSE_SCHEMA } from '../src/services/geminiService.js';
import {
  VOICE_INTENTS,
  routeKeywordIntent,
  parseAndValidateLlmResponse,
} from '../src/utils/keywordRouter.js';
import { normalizeLocale } from '../src/services/speechService.js';

// 1. Verify prompt & schema configuration
assert.ok(SYSTEM_PROMPT.includes('ONLY valid JSON'), 'SYSTEM_PROMPT requires JSON-only output');
assert.ok(SYSTEM_PROMPT.includes('Examples:'), 'SYSTEM_PROMPT includes few-shot examples');
assert.deepEqual(RESPONSE_SCHEMA.required, ['intent', 'language', 'reply']);
assert.deepEqual(VOICE_INTENTS, ['open_medicines', 'open_memories', 'open_sos', 'query_medicines', 'chat']);

// 2. Required test: "what medicines today" (en) -> intent query_medicines, language en
{
  const res = await handleVoice('what medicines today', { lang: 'en-US' });
  assert.equal(res.intent, 'query_medicines');
  assert.equal(res.language, 'en');
  assert.equal(res.fastPath, true);
  assert.ok(res.reply.length > 0);
}

// 3. Required test: "aaj ki dawai kya hai" (hi) -> intent query_medicines, language hi
{
  let spokenLang = null;
  const res = await handleVoice('aaj ki dawai kya hai', {
    lang: 'en-US', // even if UI selector was English, router detects Hindi
    onSentence: (_sentence, lang) => {
      spokenLang = lang;
    },
  });
  assert.equal(res.intent, 'query_medicines');
  assert.equal(res.language, 'hi');
  assert.equal(spokenLang, 'hi');
  assert.equal(normalizeLocale(spokenLang), 'hi-IN');
  assert.equal(res.fastPath, true);
}

// 4. Required test: "open memories" (en) -> open_memories
{
  const res = await handleVoice('open memories', { lang: 'en-US' });
  assert.equal(res.intent, 'open_memories');
  assert.equal(res.language, 'en');
  assert.equal(res.fastPath, true);
}

// 5. Required test: "purani yaadein kholo" (hi) -> open_memories
{
  const res = await handleVoice('purani yaadein kholo', { lang: 'hi-IN' });
  assert.equal(res.intent, 'open_memories');
  assert.equal(res.language, 'hi');
  assert.equal(res.fastPath, true);
}

// 6. Required test: "I remember my medicines were good" -> chat (no false panel open)
{
  const fastRoute = routeKeywordIntent('I remember my medicines were good', 'en');
  assert.equal(fastRoute, null, 'Conversational sentence must not trigger fast-path panel open');

  const res = await handleVoice('I remember my medicines were good', {
    lang: 'en-US',
    callLlmFn: async () => ({
      text: JSON.stringify({
        intent: 'chat',
        language: 'en',
        reply: 'That is wonderful to hear. Let me know if you need anything.',
      }),
      model: 'mock-llm',
    }),
  });
  assert.equal(res.intent, 'chat');
  assert.equal(res.language, 'en');
  assert.equal(res.fastPath, false);
}

// 7. Required test: Invalid JSON from LLM -> fallback works, no crash
{
  const resInvalid = await handleVoice('tell me something nice', {
    lang: 'hi-IN',
    callLlmFn: async () => ({
      text: '{not valid json at all',
      model: 'mock-llm',
    }),
  });
  assert.equal(resInvalid.intent, 'chat');
  assert.equal(resInvalid.language, 'hi');
  assert.ok(typeof resInvalid.reply === 'string' && resInvalid.reply.length > 0);

  // Invalid JSON for a medicine-related query falls back to keyword router
  const parsedFallback = parseAndValidateLlmResponse('corrupted {json', 'aaj ki dawai kya hai', 'en');
  assert.equal(parsedFallback.intent, 'query_medicines');
  assert.equal(parsedFallback.language, 'hi');
  assert.equal(parsedFallback.validJson, false);
}

// 8. Whitelist: unknown intent from LLM falls back to "chat"
{
  const whitelisted = parseAndValidateLlmResponse(
    JSON.stringify({ intent: 'delete_everything', language: 'te', reply: 'నమస్కారం!' }),
    'నమస్కారం',
    'te'
  );
  assert.equal(whitelisted.intent, 'chat');
  assert.equal(whitelisted.language, 'te');
  assert.equal(whitelisted.reply, 'నమస్కారం!');
  assert.equal(normalizeLocale(whitelisted.language), 'te-IN');
}

console.log('ALL_MULTILINGUAL_VOICE_ROUTING_TESTS_PASSED');
