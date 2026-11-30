import assert from 'node:assert/strict';
import { handleVoice } from '../src/services/geminiService.js';
import { resetRepeatStateCache } from '../src/services/repeatAskService.js';

function createMockFirestoreAdapter({ failSaveCount = 0 } = {}) {
  let repeatState = null;
  const caregiverFlags = new Map();
  let remainingSaveFailures = failSaveCount;

  return {
    getRepeatStateDoc: () => repeatState,
    getFlags: () => Array.from(caregiverFlags.entries()).map(([id, data]) => ({ id, ...data })),
    adapter: {
      async getRepeatState() {
        return repeatState ? structuredClone(repeatState) : null;
      },
      async saveRepeatState(state) {
        if (remainingSaveFailures > 0) {
          remainingSaveFailures -= 1;
          throw new Error('Simulated Firestore write failure');
        }
        repeatState = structuredClone(state);
      },
      async writeCaregiverFlag(flagId, flagData) {
        if (caregiverFlags.has(flagId)) {
          return { id: flagId, deduplicated: true };
        }
        caregiverFlags.set(flagId, structuredClone(flagData));
        return { id: flagId, deduplicated: false };
      },
      async acknowledgeFlag(flagId) {
        const existing = caregiverFlags.get(flagId);
        if (existing) {
          existing.acknowledged = true;
        }
      },
    },
  };
}

// 1. 5+ asks of one key -> exactly 1 flag doc, warm phrases rotate from 3rd ask, no raw question stored
{
  resetRepeatStateCache();
  const mock = createMockFirestoreAdapter();
  const nowDay1 = new Date('2026-11-27T04:30:00.000Z'); // 2026-11-27 10:00 IST
  const rawQuestion = 'What time is it right now please?';

  const replies = [];
  for (let i = 1; i <= 6; i += 1) {
    const res = await handleVoice(rawQuestion, {
      nowUTC: nowDay1,
      repeatDeps: { adapter: mock.adapter },
    });
    assert.equal(res.intentKey, 'ask_time');
    assert.equal(res.repeatCount, i);
    assert.equal(res.isRepeat, i >= 2);
    assert.equal(res.shouldFlag, i === 4);
    assert.equal(/already told|as i said/i.test(res.reply), false);
    replies.push(res.reply);
  }

  // Warm phrases on 3rd, 4th, 5th, 6th
  assert.equal(replies[0].startsWith('It is currently'), true);
  assert.equal(replies[1].startsWith('It is currently'), true);
  assert.equal(replies[2].startsWith('Of course. It is currently'), true);
  assert.equal(replies[3].startsWith('Happy to help with that. It is currently'), true);
  assert.equal(replies[4].startsWith('Sure. It is currently'), true);
  assert.equal(replies[5].startsWith('Of course. It is currently'), true);

  // Exactly 1 flag doc
  const flags = mock.getFlags();
  assert.equal(flags.length, 1);
  assert.equal(flags[0].type, 'repeat_ask');
  assert.equal(flags[0].key, 'ask_time');
  assert.equal(flags[0].label, 'time of day');
  assert.equal(flags[0].count, 4);
  assert.equal(flags[0].date, '2026-11-27');
  assert.equal(flags[0].acknowledged, false);

  // Privacy: raw question text never stored
  const serializedState = JSON.stringify(mock.getRepeatStateDoc());
  const serializedFlags = JSON.stringify(flags);
  assert.equal(serializedState.includes(rawQuestion), false);
  assert.equal(serializedFlags.includes(rawQuestion), false);
}

// 2. LLM/RAG answer caching + reuse on repeat
{
  resetRepeatStateCache();
  const mock = createMockFirestoreAdapter();
  const nowDay1 = new Date('2026-11-27T05:00:00.000Z');
  let llmCalls = 0;

  const mockCallLlm = async () => {
    llmCalls += 1;
    return { text: 'You taught English Literature for 32 years.', model: 'mock-llm' };
  };

  const r1 = await handleVoice('Tell me about my teaching career', {
    intentKey: 'ask_fact:pf-1',
    nowUTC: nowDay1,
    repeatDeps: { adapter: mock.adapter },
    callLlmFn: mockCallLlm,
  });
  assert.equal(llmCalls, 1);
  assert.equal(r1.reply, 'You taught English Literature for 32 years.');

  const r2 = await handleVoice('Tell me about my teaching career', {
    intentKey: 'ask_fact:pf-1',
    nowUTC: nowDay1,
    repeatDeps: { adapter: mock.adapter },
    callLlmFn: mockCallLlm,
  });
  assert.equal(llmCalls, 1); // reused cache
  assert.equal(r2.model, 'repeat-cache');
  assert.equal(r2.reply, 'You taught English Literature for 32 years.');

  const r3 = await handleVoice('Tell me about my teaching career', {
    intentKey: 'ask_fact:pf-1',
    nowUTC: nowDay1,
    repeatDeps: { adapter: mock.adapter },
    callLlmFn: mockCallLlm,
  });
  assert.equal(llmCalls, 1);
  assert.equal(r3.reply, 'Of course. You taught English Literature for 32 years.');
}

// 3. Write failure resilience: chat doesn't break and retries on next ask
{
  resetRepeatStateCache();
  const mock = createMockFirestoreAdapter({ failSaveCount: 1 });
  const nowDay1 = new Date('2026-11-27T06:00:00.000Z');

  const r1 = await handleVoice('What time is it?', {
    nowUTC: nowDay1,
    repeatDeps: { adapter: mock.adapter },
  });
  assert.equal(r1.repeatCount, 1);
  assert.equal(mock.getRepeatStateDoc(), null); // first write failed

  const r2 = await handleVoice('What time is it?', {
    nowUTC: nowDay1,
    repeatDeps: { adapter: mock.adapter },
  });
  assert.equal(r2.repeatCount, 2);
  assert.equal(mock.getRepeatStateDoc().counts.ask_time, 2); // retried & persisted!
}

// 4. Midnight rollover resets counts and cached answers
{
  resetRepeatStateCache();
  const mock = createMockFirestoreAdapter();
  const beforeMidnight = new Date('2026-11-27T18:29:00.000Z'); // 23:59 IST
  const afterMidnight = new Date('2026-11-27T18:31:00.000Z'); // 00:01 IST next day

  await handleVoice('What time is it?', {
    nowUTC: beforeMidnight,
    repeatDeps: { adapter: mock.adapter },
  });
  const rAfter = await handleVoice('What time is it?', {
    nowUTC: afterMidnight,
    repeatDeps: { adapter: mock.adapter },
  });

  assert.equal(rAfter.repeatCount, 1);
  assert.equal(rAfter.isRepeat, false);
  assert.equal(mock.getRepeatStateDoc().date, '2026-11-28');
  assert.deepEqual(mock.getRepeatStateDoc().counts, { ask_time: 1 });
  assert.deepEqual(mock.getRepeatStateDoc().answers, {});
}

console.log('ALL_REPEAT_ASK_FLOW_TESTS_PASSED');
