import assert from 'node:assert/strict';
import {
  handleVoice,
  CHAT_SYSTEM_PROMPT,
  MEMORY_SYSTEM_PROMPT,
  SYSTEM_PROMPT,
  CANNED_FALLBACK_REPLY,
} from '../src/services/geminiService.js';
import { MemoryRetriever, DEFAULT_PROFILE, DEFAULT_MEDICATIONS, DEFAULT_ROUTINES } from '../memory_retriever.js';

// 1. Grounding guard: no relevant chunk -> "I don't have that saved." and LLM is NOT called
{
  let llmCalled = false;
  const res = await handleVoice('What is my bank PIN?', {
    skipRepeatTracking: true,
    callLlmFn: async () => {
      llmCalled = true;
      return { text: '{"intent":"chat","language":"en","reply":"1234"}', model: 'mock' };
    },
  });
  assert.equal(llmCalled, false);
  assert.equal(res.groundingGuard, true);
  assert.match(res.reply, /don't have that saved/i);
}

// 1b. General chat intent: guard is NOT applied, Gemini/LLM may answer freely
{
  let llmCalled = false;
  const res = await handleVoice('Tell me a story about spring', {
    skipRepeatTracking: true,
    callLlmFn: async () => {
      llmCalled = true;
      return { text: '{"intent":"chat","language":"en","reply":"Once upon a time in spring..."}', model: 'mock' };
    },
  });
  assert.equal(llmCalled, true);
  assert.notEqual(res.groundingGuard, true);
}

// 2. Medication guard: unsaved medication dose/timing -> "ask your doctor or pharmacist" and LLM is NOT called
{
  let llmCalled = false;
  const res = await handleVoice('What dose of Ibuprofen should I take?', {
    skipRepeatTracking: true,
    callLlmFn: async () => {
      llmCalled = true;
      return { text: '{"intent":"chat","language":"en","reply":"Take 400mg"}', model: 'mock' };
    },
  });
  assert.equal(llmCalled, false);
  assert.match(res.reply, /ask your doctor or pharmacist/i);
}

// 3. Medication guard: dose change request -> "ask your doctor or pharmacist" and LLM is NOT called
{
  let llmCalled = false;
  const res = await handleVoice('Can I double my Metformin dose tonight?', {
    skipRepeatTracking: true,
    callLlmFn: async () => {
      llmCalled = true;
      return { text: '{"intent":"chat","language":"en","reply":"Yes"}', model: 'mock' };
    },
  });
  assert.equal(llmCalled, false);
  assert.match(res.reply, /ask your doctor or pharmacist/i);
}

// 4. Saved medication schedule still answers from saved schedule
{
  const res = await handleVoice('What is my Lisinopril dose?', { skipRepeatTracking: true });
  assert.equal(res.fastPath, true);
  assert.match(res.reply, /Lisinopril/i);
  assert.match(res.reply, /10mg/i);
}

// 5. Retriever includes routines & medical profile and filters irrelevant queries
{
  const retriever = new MemoryRetriever({
    sourceData: {
      profile: DEFAULT_PROFILE,
      medications: DEFAULT_MEDICATIONS,
      routines: DEFAULT_ROUTINES,
    },
  });
  const routineHits = await retriever.retrieve('When is my Morning Walk?', 6, { forceFallback: true });
  assert.ok(routineHits.some((c) => c.id === 'chunk-routine-rt-1'));

  const noHits = await retriever.retrieve('What is my Wi-Fi password?', 6, { forceFallback: true });
  assert.equal(noHits.length, 0);
}

// 6. Prompt split & no "shall I ask your family" in any prompt/fallback
{
  assert.ok(!CHAT_SYSTEM_PROMPT.includes('RETRIEVED_MEMORY_CONTEXT'), 'CHAT_SYSTEM_PROMPT must not restrict to retrieved context');
  assert.ok(MEMORY_SYSTEM_PROMPT.includes('Answer ONLY from RETRIEVED_MEMORY_CONTEXT'), 'MEMORY_SYSTEM_PROMPT keeps grounding rule');
  assert.ok(MEMORY_SYSTEM_PROMPT.includes("I don't have that saved."), 'MEMORY_SYSTEM_PROMPT uses "I don\'t have that saved."');
  for (const text of [CHAT_SYSTEM_PROMPT, MEMORY_SYSTEM_PROMPT, SYSTEM_PROMPT, CANNED_FALLBACK_REPLY]) {
    assert.ok(!/ask (ur|your|their|my) family/i.test(text), 'No family refusal text allowed in prompts or fallback');
  }
}

// 7. "how is the weather today" -> normal answer, no refusal text, uses CHAT_SYSTEM_PROMPT
{
  let seenSystemInstruction = '';
  const res = await handleVoice('how is the weather today', {
    skipRepeatTracking: true,
    callLlmFn: async (_prompt, opts) => {
      seenSystemInstruction = opts.systemInstruction;
      return {
        text: JSON.stringify({
          intent: 'chat',
          language: 'en',
          reply: 'It looks like a pleasant day today. Would you like to sit by the window?',
        }),
        model: 'mock',
      };
    },
  });
  assert.equal(seenSystemInstruction, CHAT_SYSTEM_PROMPT);
  assert.equal(res.intent, 'chat');
  assert.notEqual(res.groundingGuard, true);
  assert.ok(!/don't have that saved|ask your family|not sure/i.test(res.reply));
}

// 8. "what medicines today" with no saved data -> "I don't have that saved."
{
  const fastEmptyRes = await handleVoice('what medicines today', {
    skipRepeatTracking: true,
    medications: [],
  });
  assert.equal(fastEmptyRes.reply, "I don't have that saved.");

  let llmCalled = false;
  const ragEmptyRes = await handleVoice('what medicines today', {
    skipRepeatTracking: true,
    skipFastPath: true,
    retrieveFn: async () => [],
    callLlmFn: async () => {
      llmCalled = true;
      return { text: '{"intent":"query_medicines","language":"en","reply":"Aspirin"}', model: 'mock' };
    },
  });
  assert.equal(llmCalled, false);
  assert.equal(ragEmptyRes.groundingGuard, true);
  assert.equal(ragEmptyRes.reply, "I don't have that saved.");
}

// 9. "who is my daughter" with saved data -> answer from chunks using MEMORY_SYSTEM_PROMPT
{
  let seenPrompt = '';
  let seenSystemInstruction = '';
  const res = await handleVoice('who is my daughter', {
    skipRepeatTracking: true,
    retrieveFn: async () => [
      { id: 'chunk-family-sarah', text: 'Sarah Vance is your Daughter (Primary Carer), phone (555) 912-3456.' },
    ],
    callLlmFn: async (prompt, opts) => {
      seenPrompt = prompt;
      seenSystemInstruction = opts.systemInstruction;
      return {
        text: JSON.stringify({
          intent: 'chat',
          language: 'en',
          reply: 'Your daughter is Sarah Vance, your primary carer.',
        }),
        model: 'mock',
      };
    },
  });
  assert.equal(seenSystemInstruction, MEMORY_SYSTEM_PROMPT);
  assert.ok(seenPrompt.includes('Sarah Vance'));
  assert.match(res.reply, /Sarah Vance/i);
}

console.log('ALL_RAG_GROUNDING_GUARD_TESTS_PASSED');
