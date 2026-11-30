import assert from 'node:assert/strict';
import { normalizeIntentKey, registerAsk } from '../src/utils/repeatAsk.js';

// Base time: 2026-11-27 10:00 IST = 2026-11-27T04:30:00.000Z
const T_BASE = new Date('2026-11-27T04:30:00.000Z');

// normalizeIntentKey checks
{
  assert.equal(normalizeIntentKey({ intent: 'time_date' }), 'ask_time');
  assert.equal(normalizeIntentKey({ intent: 'time_date', isDateOnly: true }), 'ask_date');
  assert.equal(normalizeIntentKey({ intent: 'routine_today' }), 'ask_today_tasks');
  assert.equal(normalizeIntentKey({ intent: 'medication' }), 'ask_meds');
  assert.equal(
    normalizeIntentKey({ intent: 'medication_factual', actionTrigger: { type: 'NONE', targetId: 'med-1' } }),
    'ask_meds:med-1'
  );
  assert.equal(
    normalizeIntentKey({ intent: 'memory_vault', personId: 'fm-1' }),
    'ask_person:fm-1'
  );
  assert.equal(normalizeIntentKey({ intent: 'ask_person:fm-2' }), 'ask_person:fm-2');
  assert.equal(normalizeIntentKey({ intent: 'ask_fact:pf-1' }), 'chat:other');
  assert.equal(
    normalizeIntentKey({ intent: 'assistant_response', retrievedFactIds: ['chunk-person-fm-fm-1'] }),
    'chat:other'
  );
  assert.equal(normalizeIntentKey({ intent: 'assistant_response', reply: 'secret raw text' }), 'chat:other');
  assert.equal(normalizeIntentKey({ intent: 'unknown' }), 'chat:other');
  assert.equal(normalizeIntentKey({ intent: 'greeting' }), 'chat:other');
  assert.equal(normalizeIntentKey(null), 'chat:other');
}

// T1: first ask -> count 1, isRepeat false
{
  const r1 = registerAsk(null, 'ask_time', T_BASE);
  assert.equal(r1.repeatCount, 1);
  assert.equal(r1.isRepeat, false);
  assert.equal(r1.shouldFlag, false);
  assert.equal(r1.state.date, '2026-11-27');
  assert.deepEqual(r1.state.counts, { ask_time: 1 });
}

// T2: 2nd ask -> count 2, isRepeat true, shouldFlag false
{
  const r1 = registerAsk(null, 'ask_time', T_BASE);
  const r2 = registerAsk(r1.state, 'ask_time', T_BASE);
  assert.equal(r2.repeatCount, 2);
  assert.equal(r2.isRepeat, true);
  assert.equal(r2.shouldFlag, false);
  // Purity: r1.state must not be mutated
  assert.equal(r1.state.counts.ask_time, 1);
}

// T3: 4th ask -> shouldFlag true; 5th -> false
{
  let s = null;
  let res;
  for (let i = 1; i <= 3; i += 1) {
    res = registerAsk(s, 'ask_meds', T_BASE);
    s = res.state;
    assert.equal(res.shouldFlag, false);
  }
  const r4 = registerAsk(s, 'ask_meds', T_BASE);
  assert.equal(r4.repeatCount, 4);
  assert.equal(r4.isRepeat, true);
  assert.equal(r4.shouldFlag, true);

  const r5 = registerAsk(r4.state, 'ask_meds', T_BASE);
  assert.equal(r5.repeatCount, 5);
  assert.equal(r5.isRepeat, true);
  assert.equal(r5.shouldFlag, false);
}

// T4: different keys count separately
{
  const r1 = registerAsk(null, 'ask_time', T_BASE);
  const r2 = registerAsk(r1.state, 'ask_meds', T_BASE);
  const r3 = registerAsk(r2.state, 'ask_person:fm-1', T_BASE);
  assert.equal(r1.repeatCount, 1);
  assert.equal(r2.repeatCount, 1);
  assert.equal(r3.repeatCount, 1);
  assert.deepEqual(r3.state.counts, {
    ask_time: 1,
    ask_meds: 1,
    'ask_person:fm-1': 1,
  });
}

// T5: ask at 2026-11-27 23:59 IST then 2026-11-28 00:01 IST -> count resets to 1
// 2026-11-27 23:59 IST = 2026-11-27T18:29:00.000Z
// 2026-11-28 00:01 IST = 2026-11-27T18:31:00.000Z
{
  const tBeforeMidnight = new Date('2026-11-27T18:29:00.000Z');
  const tAfterMidnight = new Date('2026-11-27T18:31:00.000Z');

  const r1 = registerAsk(null, 'ask_time', tBeforeMidnight);
  const r2 = registerAsk(r1.state, 'ask_time', tBeforeMidnight);
  assert.equal(r2.state.date, '2026-11-27');
  assert.equal(r2.repeatCount, 2);

  const r3 = registerAsk(r2.state, 'ask_time', tAfterMidnight);
  assert.equal(r3.state.date, '2026-11-28');
  assert.equal(r3.repeatCount, 1);
  assert.equal(r3.isRepeat, false);
  assert.equal(r3.shouldFlag, false);
}

// T6: 2026-11-27T18:40:00Z (=00:10 IST on the 28th) counts as the 28th
{
  const tUtc = new Date('2026-11-27T18:40:00.000Z');
  const r = registerAsk(null, 'ask_time', tUtc);
  assert.equal(r.state.date, '2026-11-28');
  assert.equal(r.repeatCount, 1);
}

// T7: "chat:other" never counted/flagged
{
  let s = null;
  for (let i = 1; i <= 5; i += 1) {
    const r = registerAsk(s, 'chat:other', T_BASE);
    s = r.state;
    assert.equal(r.repeatCount, 0);
    assert.equal(r.isRepeat, false);
    assert.equal(r.shouldFlag, false);
    assert.equal(r.state.counts['chat:other'], undefined);
  }
}

console.log('ALL_REPEAT_ASK_TESTS_PASSED');
