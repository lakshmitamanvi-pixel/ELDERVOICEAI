import assert from 'node:assert/strict';
import {
  getDueRoutines,
  getNudgeState,
  validateRoutine,
} from '../src/utils/routineSchedule.js';

// Helper: convert "YYYY-MM-DD HH:MM" IST to UTC Date
function ist(dateStr, timeStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm, 0, 0) - 330 * 60 * 1000);
}

const WALK_ROUTINE = {
  id: 'rt-walk',
  title: 'Walk',
  voice_text: "It's time for Walk.",
  times: ['08:00'],
  days: [], // every day
  active: true,
  created_at: '2026-11-01T00:00:00.000Z',
};

// Validation checks
{
  const ok = validateRoutine({ title: 'Morning walk', times: ['08:00'] });
  assert.equal(ok.valid, true);
  assert.equal(ok.routine.voice_text, "It's time for Morning walk.");

  assert.equal(validateRoutine({ title: '', times: ['08:00'] }).valid, false);
  assert.equal(validateRoutine({ title: 'a'.repeat(61), times: ['08:00'] }).valid, false);
  assert.equal(validateRoutine({ title: 'Walk', times: ['08:00', '08:00'] }).valid, false);
  assert.equal(validateRoutine({ title: 'Walk', times: ['25:00'] }).valid, false);
  assert.equal(
    validateRoutine({
      title: 'Walk',
      times: ['08:00'],
      voice_text: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen',
    }).valid,
    false
  );

  const twelveExisting = Array.from({ length: 12 }, (_, i) => ({ id: `r-${i}` }));
  assert.equal(validateRoutine({ title: '13th', times: ['08:00'] }, twelveExisting).valid, false);
}

// T1: 2026-11-27 (Friday) 08:00 IST -> "first"
{
  const now = ist('2026-11-27', '08:00');
  assert.equal(getNudgeState(WALK_ROUTINE, [], now), 'first');
  assert.equal(getDueRoutines([WALK_ROUTINE], [], now).length, 1);
}

// T2: 08:11, not done -> "second" (and snoozed counts as pending)
{
  const now = ist('2026-11-27', '08:11');
  assert.equal(getNudgeState(WALK_ROUTINE, [], now), 'second');
  const snoozedLogs = [
    {
      routine_id: 'rt-walk',
      scheduled_at: ist('2026-11-27', '08:00').toISOString(),
      status: 'snoozed',
      logged_at: ist('2026-11-27', '08:01').toISOString(),
    },
  ];
  assert.equal(getNudgeState(WALK_ROUTINE, snoozedLogs, now), 'second');

  // Nudge each stage ONCE only: if second already nudged, returns "none"
  const secondAlreadyNudged = [
    ...snoozedLogs,
    {
      routine_id: 'rt-walk',
      scheduled_at: ist('2026-11-27', '08:00').toISOString(),
      status: 'snoozed',
      nudge_stage: 'second',
      logged_at: ist('2026-11-27', '08:10').toISOString(),
    },
  ];
  assert.equal(getNudgeState(WALK_ROUTINE, secondAlreadyNudged, now), 'none');
}

// T3: 08:05, done logged -> "none" (and not due)
{
  const now = ist('2026-11-27', '08:05');
  const doneLogs = [
    {
      routine_id: 'rt-walk',
      scheduled_at: ist('2026-11-27', '08:00').toISOString(),
      status: 'done',
      logged_at: ist('2026-11-27', '08:03').toISOString(),
    },
  ];
  assert.equal(getNudgeState(WALK_ROUTINE, doneLogs, now), 'none');
  assert.equal(getDueRoutines([WALK_ROUTINE], doneLogs, now).length, 0);
}

// T4: 09:01, not done -> "missed" (and not due after 60m)
{
  const now = ist('2026-11-27', '09:01');
  assert.equal(getNudgeState(WALK_ROUTINE, [], now), 'missed');
  assert.equal(getDueRoutines([WALK_ROUTINE], [], now).length, 0);

  // Missed nudged/logged once only
  const missedLogs = [
    {
      routine_id: 'rt-walk',
      scheduled_at: ist('2026-11-27', '08:00').toISOString(),
      status: 'missed',
      logged_at: ist('2026-11-27', '09:00').toISOString(),
    },
  ];
  assert.equal(getNudgeState(WALK_ROUTINE, missedLogs, now), 'none');
}

// T5: routine on days [1,3] (Mon, Wed) -> not due on Friday (2026-11-27)
{
  const monWedRoutine = { ...WALK_ROUTINE, id: 'rt-mw', days: [1, 3] };
  const now = ist('2026-11-27', '08:00');
  assert.equal(getDueRoutines([monWedRoutine], [], now).length, 0);
  assert.equal(getNudgeState(monWedRoutine, [], now), 'none');
}

// T6: 2026-11-26T22:30:00Z (=04:00 IST on the 27th), routine at 04:00 -> "first" on the 27th
{
  const earlyRoutine = { ...WALK_ROUTINE, id: 'rt-early', times: ['04:00'] };
  const nowUtc = new Date('2026-11-26T22:30:00.000Z');
  assert.equal(getNudgeState(earlyRoutine, [], nowUtc), 'first');
  const due = getDueRoutines([earlyRoutine], [], nowUtc);
  assert.equal(due.length, 1);
  assert.equal(due[0].scheduled_at, '2026-11-26T22:30:00.000Z');
}

// T7: two routines 08:00 + 08:30 are tracked independently
{
  const r800 = { ...WALK_ROUTINE, id: 'rt-800', title: 'Walk', times: ['08:00'] };
  const r830 = { ...WALK_ROUTINE, id: 'rt-830', title: 'Tea', times: ['08:30'] };

  const at0805 = ist('2026-11-27', '08:05');
  assert.equal(getNudgeState(r800, [], at0805), 'first');
  assert.equal(getNudgeState(r830, [], at0805), 'none');
  assert.deepEqual(
    getDueRoutines([r800, r830], [], at0805).map((r) => r.id),
    ['rt-800']
  );

  const at0835 = ist('2026-11-27', '08:35');
  assert.equal(getNudgeState(r800, [], at0835), 'second');
  assert.equal(getNudgeState(r830, [], at0835), 'first');
  assert.deepEqual(
    getDueRoutines([r800, r830], [], at0835).map((r) => r.id),
    ['rt-800', 'rt-830']
  );
}

// T8: inactive routine -> never due
{
  const inactive = { ...WALK_ROUTINE, id: 'rt-inactive', active: false };
  const now = ist('2026-11-27', '08:00');
  assert.equal(getDueRoutines([inactive], [], now).length, 0);
  assert.equal(getNudgeState(inactive, [], now), 'none');
}

console.log('ALL_ROUTINE_SCHEDULE_TESTS_PASSED');
