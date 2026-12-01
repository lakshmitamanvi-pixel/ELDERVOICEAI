import assert from 'node:assert/strict';
import {
  NO_CONCERNS_FALLBACK,
  suggestQuestions,
} from '../src/utils/doctorBriefBuilder.js';
import {
  MAX_CONDITIONS_LENGTH,
  MAX_OBSERVATIONS_LENGTH,
  MAX_QUESTION_LENGTH,
  sanitizeBriefText,
  validateAndSanitizeBriefNotes,
} from '../src/utils/briefNotes.js';

const BANNED_DIAGNOSTIC_REGEX = /\b(decline|dementia|worsening|symptom|symptoms)\b/i;

// 1. suggestQuestions: each rule triggers exactly its question
{
  // Rule 1: evening/time-slot flag
  const qEvening = suggestQuestions({
    flags: ['Evening doses confirmed 60% vs 90% overall'],
  });
  assert.deepEqual(qEvening, [
    'Evening doses are confirmed less often (60%). Can the schedule be simplified?',
  ]);

  // Rule 2: >=3 missed in 7 days
  const qMissed = suggestQuestions({
    flags: ['4 doses missed in the last 7 days'],
  });
  assert.deepEqual(qMissed, [
    '4 doses were missed this week. Is there a reason to review the regimen?',
  ]);

  // Rule 3: low stock on multiple meds (1 med does NOT trigger, 2 meds DOES)
  const qSingleLow = suggestQuestions({
    stock: { low: [{ name: 'Lisinopril', days_left: 2 }] },
  });
  assert.deepEqual(qSingleLow, [NO_CONCERNS_FALLBACK]);

  const qMultiLow = suggestQuestions({
    stock: {
      low: [
        { name: 'Lisinopril', days_left: 2 },
        { name: 'Metformin', days_left: 1 },
      ],
    },
  });
  assert.deepEqual(qMultiLow, ['Can refills be aligned or a longer supply prescribed?']);

  // Rule 4: SOS count >= 1
  const qSos = suggestQuestions({
    sos: { count: 2, unresolved_count: 1, events: [] },
  });
  assert.deepEqual(qSos, [
    'SOS was triggered 2 time(s). Should anything change in the care plan?',
  ]);

  // Rule 5: repeat-ask patterns
  const qRepeat = suggestQuestions({
    patterns: { repeat_flags: [{ label: 'time of day', days_flagged: 4 }] },
  });
  assert.deepEqual(qRepeat, [
    'The same questions were repeated on 4 days. Is this worth discussing?',
  ]);
}

// 2. suggestQuestions: none triggers fallback
{
  const qNone = suggestQuestions({
    flags: [],
    sos: { count: 0, unresolved_count: 0, events: [] },
    stock: { low: [] },
    patterns: { repeat_flags: [] },
  });
  assert.deepEqual(qNone, ['No data-driven concerns. Add your own questions below.']);
}

// 3. suggestQuestions: max 5 cap & banned-word regex passes
{
  const qMany = suggestQuestions({
    flags: [
      'Morning doses confirmed 50% vs 90% overall',
      'Evening doses confirmed 60% vs 90% overall',
      '5 doses missed in the last 7 days',
    ],
    stock: {
      low: [
        { name: 'MedA', days_left: 1 },
        { name: 'MedB', days_left: 2 },
      ],
    },
    sos: { count: 1 },
    patterns: { repeat_flags: [{ label: 'date', days_flagged: 3 }] },
  });
  assert.equal(qMany.length, 5);
  assert.equal(BANNED_DIAGNOSTIC_REGEX.test(JSON.stringify(qMany)), false);
}

// 4. Sanitization: <script>, HTML tags, control chars, overlong text capped
{
  const dirty = '<script>alert("xss")</script><b>Good</b>\x00 morning\x07!';
  assert.equal(sanitizeBriefText(dirty, 100), 'Good morning!');

  const longObs = 'a'.repeat(950);
  const longCond = 'b'.repeat(260);
  const longQ = 'c'.repeat(200);

  const res = validateAndSanitizeBriefNotes(
    {
      caregiver_observations: `<script>bad()</script>${longObs}`,
      known_conditions_text: `<i>${longCond}</i>`,
      doctor_questions_custom: [longQ],
      senior_age: 78,
    },
    '2026-12-01T14:00:00Z'
  );

  assert.equal(res.valid, true);
  assert.equal(res.data.caregiver_observations.length, MAX_OBSERVATIONS_LENGTH);
  assert.equal(res.data.known_conditions_text.length, MAX_CONDITIONS_LENGTH);
  assert.equal(res.data.doctor_questions_custom[0].length, MAX_QUESTION_LENGTH);
  assert.equal(res.data.senior_age, 78);
  assert.equal(res.data.updated_at, '2026-12-01T14:00:00.000Z');
}

// 5. 6th custom question rejected
{
  const fiveOk = validateAndSanitizeBriefNotes({
    doctor_questions_custom: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'],
  });
  assert.equal(fiveOk.valid, true);
  assert.equal(fiveOk.data.doctor_questions_custom.length, 5);

  const sixRejected = validateAndSanitizeBriefNotes({
    doctor_questions_custom: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6'],
  });
  assert.equal(sixRejected.valid, false);
  assert.ok(sixRejected.errors.some((e) => e.includes('5')));
}

// 6. Age validation (1-120 valid, 0 / -1 / 121 / non-int / NaN rejected, null/omitted allowed)
{
  assert.equal(validateAndSanitizeBriefNotes({}).data.senior_age, null);
  assert.equal(validateAndSanitizeBriefNotes({ senior_age: null }).data.senior_age, null);
  assert.equal(validateAndSanitizeBriefNotes({ senior_age: 1 }).valid, true);
  assert.equal(validateAndSanitizeBriefNotes({ senior_age: 120 }).valid, true);

  for (const badAge of [0, -5, 121, 75.5, 'abc']) {
    const res = validateAndSanitizeBriefNotes({ senior_age: badAge });
    assert.equal(res.valid, false, `Expected age ${badAge} to be rejected`);
  }
}

console.log('All doctor_questions_notes.test.mjs assertions passed!');
