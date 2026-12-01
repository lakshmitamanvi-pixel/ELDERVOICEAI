import assert from 'node:assert/strict';
import {
  evaluateRoutineNudges,
  resetNudgeControllerState,
} from '../src/services/routineNudgeController.js';
import { checkFastPath } from '../src/services/geminiService.js';

function ist(dateStr, timeStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm, 0, 0) - 330 * 60 * 1000);
}

function createMemorySessionStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

const WALK = {
  id: 'rt-walk',
  title: 'Morning walk',
  voice_text: 'Time for your morning walk.',
  times: ['08:00'],
  days: [],
  active: true,
};

// 1. Fake-clock sequence: first -> second -> missed fires exactly once each, logs deduped
{
  const ss = createMemorySessionStorage();
  resetNudgeControllerState(ss);
  const logs = [];
  const spoken = [];
  const speakFn = (txt) => spoken.push(txt);
  const logFn = async (payload) => { logs.push(payload); };

  // 08:00 IST -> first fires once
  let res = await evaluateRoutineNudges({
    routines: [WALK],
    logs,
    nowUTC: ist('2026-11-27', '08:00'),
    speakFn,
    logFn,
    sessionStorage: ss,
  });
  assert.equal(res.spokenEvents.length, 1);
  assert.equal(res.spokenEvents[0].stage, 'first');
  assert.equal(spoken[0], 'Time for your morning walk.');
  assert.equal(res.activeCardRoutine?.id, 'rt-walk');

  // 08:01 IST (another 30s tick) -> does NOT speak first again
  res = await evaluateRoutineNudges({
    routines: [WALK],
    logs,
    nowUTC: ist('2026-11-27', '08:01'),
    speakFn,
    logFn,
    sessionStorage: ss,
  });
  assert.equal(res.spokenEvents.length, 0);

  // User taps Later ("snoozed") at 08:02
  logs.push({
    routine_id: 'rt-walk',
    scheduled_at: ist('2026-11-27', '08:00').toISOString(),
    status: 'snoozed',
    logged_at: ist('2026-11-27', '08:02').toISOString(),
  });

  // 08:10 IST -> second fires once with gentler phrasing
  res = await evaluateRoutineNudges({
    routines: [WALK],
    logs,
    nowUTC: ist('2026-11-27', '08:10'),
    speakFn,
    logFn,
    sessionStorage: ss,
  });
  assert.equal(res.spokenEvents.length, 1);
  assert.equal(res.spokenEvents[0].stage, 'second');
  assert.equal(spoken[1], 'Just a reminder: Morning walk.');

  // 08:11 IST -> does NOT speak second again
  res = await evaluateRoutineNudges({
    routines: [WALK],
    logs,
    nowUTC: ist('2026-11-27', '08:11'),
    speakFn,
    logFn,
    sessionStorage: ss,
  });
  assert.equal(res.spokenEvents.length, 0);

  // 09:00 IST -> missed logged once, nothing spoken aloud
  res = await evaluateRoutineNudges({
    routines: [WALK],
    logs,
    nowUTC: ist('2026-11-27', '09:00'),
    speakFn,
    logFn,
    sessionStorage: ss,
  });
  assert.equal(res.missedEvents.length, 1);
  assert.equal(res.missedEvents[0].status, 'missed');
  assert.equal(spoken.length, 2); // never spoke on missed

  // 09:05 IST -> missed NOT logged a second time
  res = await evaluateRoutineNudges({
    routines: [WALK],
    logs,
    nowUTC: ist('2026-11-27', '09:05'),
    speakFn,
    logFn,
    sessionStorage: ss,
  });
  assert.equal(res.missedEvents.length, 0);
  assert.equal(logs.filter((l) => l.status === 'missed').length, 1);
}

// 2. "Done" stops second and missed nudges
{
  const ss = createMemorySessionStorage();
  resetNudgeControllerState(ss);
  const logs = [];
  const spoken = [];

  await evaluateRoutineNudges({
    routines: [WALK],
    logs,
    nowUTC: ist('2026-11-27', '08:00'),
    speakFn: (t) => spoken.push(t),
    logFn: async (p) => logs.push(p),
    sessionStorage: ss,
  });

  logs.push({
    routine_id: 'rt-walk',
    scheduled_at: ist('2026-11-27', '08:00').toISOString(),
    status: 'done',
    logged_at: ist('2026-11-27', '08:03').toISOString(),
  });

  const resAt10 = await evaluateRoutineNudges({
    routines: [WALK],
    logs,
    nowUTC: ist('2026-11-27', '08:10'),
    speakFn: (t) => spoken.push(t),
    logFn: async (p) => logs.push(p),
    sessionStorage: ss,
  });
  assert.equal(resAt10.spokenEvents.length, 0);
  assert.equal(resAt10.activeCardRoutine, null);

  const resAt60 = await evaluateRoutineNudges({
    routines: [WALK],
    logs,
    nowUTC: ist('2026-11-27', '09:00'),
    speakFn: (t) => spoken.push(t),
    logFn: async (p) => logs.push(p),
    sessionStorage: ss,
  });
  assert.equal(resAt60.missedEvents.length, 0);
}

// 3. Busy / med-reminder queueing: queues until idle, max 5 min then silent
{
  const ss = createMemorySessionStorage();
  resetNudgeControllerState(ss);
  const spoken = [];

  // Busy at 08:00 -> does not speak yet, card still active
  let res = await evaluateRoutineNudges({
    routines: [WALK],
    logs: [],
    nowUTC: ist('2026-11-27', '08:00'),
    isBusy: true,
    speakFn: (t) => spoken.push(t),
    sessionStorage: ss,
  });
  assert.equal(spoken.length, 0);
  assert.equal(res.activeCardRoutine?.id, 'rt-walk');

  // Med reminder active at 08:01 -> still queues
  res = await evaluateRoutineNudges({
    routines: [WALK],
    logs: [],
    nowUTC: ist('2026-11-27', '08:01'),
    isBusy: false,
    isMedReminderActive: true,
    speakFn: (t) => spoken.push(t),
    sessionStorage: ss,
  });
  assert.equal(spoken.length, 0);

  // Idle at 08:02 (< 5 min) -> speaks!
  res = await evaluateRoutineNudges({
    routines: [WALK],
    logs: [],
    nowUTC: ist('2026-11-27', '08:02'),
    isBusy: false,
    isMedReminderActive: false,
    speakFn: (t) => spoken.push(t),
    sessionStorage: ss,
  });
  assert.equal(spoken.length, 1);
}

// 4. Fast-path voice intent: "what do I have to do today?" -> <= 4 items, plain words, no LLM
{
  const res = checkFastPath('What do I have to do today?', 'en-US', {
    routines: [
      WALK,
      { id: 'rt-2', title: 'Tea', times: ['16:00'], days: [], active: true },
    ],
    routineLogs: [],
    nowUTC: ist('2026-11-27', '07:30'),
  });
  assert.equal(res.handled, true);
  assert.equal(res.intent, 'routine_today');
  assert.equal(res.reply.includes('Morning walk at 08:00'), true);
  assert.equal(res.reply.includes('Tea at 16:00'), true);
  // <= 4 items check (comma-separated items)
  assert.equal(res.reply.split(',').length <= 4, true);
}

console.log('ALL_ROUTINE_NUDGE_FLOW_TESTS_PASSED');
