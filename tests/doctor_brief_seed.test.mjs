import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { assertSeedAllowed, buildDemoSeedData } from '../scripts/seed_doctor_brief_demo.mjs';
import { buildBrief } from '../src/utils/doctorBriefBuilder.js';

// 1. Guard: refuses to run unless ALLOW_SEED=true
assert.throws(() => assertSeedAllowed({}), /ALLOW_SEED=true/);
assert.throws(() => assertSeedAllowed({ ALLOW_SEED: 'false' }), /ALLOW_SEED=true/);
assert.doesNotThrow(() => assertSeedAllowed({ ALLOW_SEED: 'true' }));

let cliFailedWithoutEnv = false;
try {
  execFileSync(process.execPath, ['scripts/seed_doctor_brief_demo.mjs'], {
    env: { ...process.env, ALLOW_SEED: '' },
    stdio: 'pipe',
  });
} catch {
  cliFailedWithoutEnv = true;
}
assert.equal(cliFailedWithoutEnv, true, 'CLI must exit non-zero without ALLOW_SEED=true');

// 2. Demo seed payload structure & buildBrief compatibility
const seed = buildDemoSeedData('2026-11-30');
assert.equal(seed.medications.length, 3);
assert.equal(seed.sos_events.length, 2);
assert.equal(seed.caregiver_flags.length, 2);

for (const col of Object.values(seed)) {
  for (const doc of col) {
    assert.equal(doc.demo, true, 'Every seeded doc must have demo: true');
  }
}

const brief = buildBrief(seed, { endDateIST: '2026-11-30', days: 30 });
assert.equal(brief.adherence.by_time_of_day.evening.pct, 60);
assert.equal(brief.sos.count, 2);
assert.equal(brief.sos.unresolved_count, 1);
assert.equal(brief.stock.low.length, 1);
assert.equal(brief.patterns.repeat_flags.length, 2);

console.log('All doctor_brief_seed.test.mjs assertions passed!');
