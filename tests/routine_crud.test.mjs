import assert from 'node:assert/strict';
import { saveRoutine, deleteRoutine, logRoutineEvent } from '../src/services/routineService.js';
import { getRoutineTodayStatus, getTodaysMissedRoutines } from '../src/utils/routineSchedule.js';

function createMockRoutineStore() {
  const routines = new Map();
  const logs = [];

  return {
    routines,
    logs,
    adapter: {
      async listRoutines() {
        return Array.from(routines.values()).map((r) => structuredClone(r));
      },
      async saveRoutine(id, data) {
        routines.set(id, structuredClone(data));
        return { id, ...data };
      },
      async removeRoutine(id) {
        routines.delete(id);
      },
      async addRoutineLog(data) {
        const rec = { id: `rl-${logs.length + 1}`, ...structuredClone(data) };
        logs.push(rec);
        return rec;
      },
    },
  };
}

const store = createMockRoutineStore();

// 1. Create routine + read back
const created = await saveRoutine(
  { title: 'Morning walk', times: ['08:00'], days: [] },
  { adapter: store.adapter }
);
assert.ok(created.id);
assert.equal(created.title, 'Morning walk');
assert.equal(created.voice_text, "It's time for Morning walk.");
let list = await store.adapter.listRoutines();
assert.equal(list.length, 1);
assert.equal(list[0].title, 'Morning walk');

// 2. Edit routine + read back
const edited = await saveRoutine(
  {
    ...created,
    title: 'Evening stretch',
    times: ['18:00', '20:00'],
    voice_text: 'Time for a gentle stretch.',
  },
  { adapter: store.adapter }
);
assert.equal(edited.id, created.id);
list = await store.adapter.listRoutines();
assert.equal(list.length, 1);
assert.equal(list[0].title, 'Evening stretch');
assert.deepEqual(list[0].times, ['18:00', '20:00']);

// 3. Log event + verify status & missed helper
const schedAt = '2026-11-27T12:30:00.000Z'; // 18:00 IST on 2026-11-27
await logRoutineEvent(
  { routine_id: created.id, scheduled_at: schedAt, status: 'missed', logged_at: '2026-11-27T13:31:00.000Z' },
  { adapter: store.adapter }
);
assert.equal(
  getRoutineTodayStatus(edited, store.logs, new Date('2026-11-27T13:35:00.000Z')),
  'missed'
);
const missedList = getTodaysMissedRoutines([edited], store.logs, new Date('2026-11-27T13:35:00.000Z'));
assert.deepEqual(missedList, [{ id: created.id, title: 'Evening stretch' }]);

// 4. Delete routine -> routine removed, old logs preserved
await deleteRoutine(created.id, { adapter: store.adapter });
list = await store.adapter.listRoutines();
assert.equal(list.length, 0);
assert.equal(store.logs.length, 1);

console.log('ALL_ROUTINE_CRUD_TESTS_PASSED');
