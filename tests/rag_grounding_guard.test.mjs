import assert from 'node:assert/strict';
import { handleVoice } from '../src/services/geminiService.js';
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

console.log('ALL_RAG_GROUNDING_GUARD_TESTS_PASSED');
