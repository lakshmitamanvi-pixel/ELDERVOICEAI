import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { buildBrief } from '../src/utils/doctorBriefBuilder.js';
import { addDaysToISTDate, istDateTimeToUTC } from '../src/utils/medicinePrediction.js';

const END_DATE = '2026-11-30';
const START_DATE = '2026-11-01';

const meds = [
  {
    id: 'm1',
    name: 'Lisinopril',
    schedule_type: 'daily',
    times_of_day: ['08:00'],
    created_at: '2026-10-01T00:00:00Z',
    stock_count: 2,
    dose_per_intake: 1,
    lead_days: 3,
    active: true,
  },
  {
    id: 'm2',
    name: 'Atorvastatin',
    schedule_type: 'daily',
    times_of_day: ['20:00'],
    created_at: '2026-11-21',
    stock_count: 1,
    dose_per_intake: 1,
    lead_days: 3,
    active: true,
  },
];

const dose_logs = [];
for (let i = 0; i < 30; i++) {
  const day = addDaysToISTDate(START_DATE, i);
  const ts = istDateTimeToUTC(day, '08:00').toISOString();
  dose_logs.push({ medicine_id: 'm1', scheduled_at: ts, logged_at: ts, status: 'taken' });
}
for (let i = 0; i < 6; i++) {
  const day = addDaysToISTDate('2026-11-21', i);
  const ts = istDateTimeToUTC(day, '20:00').toISOString();
  dose_logs.push({ medicine_id: 'm2', scheduled_at: ts, logged_at: ts, status: 'taken' });
}

const brief = buildBrief(
  {
    medications: meds,
    dose_logs,
    sos_events: [{ triggered_at: '2026-11-15T10:00:00Z', resolved_at: null }],
    routines: [{ id: 'r1', title: 'Morning walk', active: true, created_at: '2026-10-01' }],
    routine_logs: [
      { routine_id: 'r1', scheduled_at: '2026-11-15T02:00:00Z', status: 'done' },
    ],
    activity_events: [
      { at: '2026-11-15T05:00:00Z', type: 'app_open', text: 'secret chat text' },
    ],
    caregiver_flags: [{ type: 'repeat_ask', label: 'time of day', date: '2026-11-16' }],
  },
  { endDateIST: END_DATE, days: 30 }
);

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'silent',
});

try {
  const { PrintableBrief, BRIEF_DISCLAIMER } = await vite.ssrLoadModule(
    '/src/components/caretaker/PrintableBrief.jsx'
  );

  const html = renderToStaticMarkup(
    React.createElement(PrintableBrief, {
      brief,
      seniorName: 'Arthur Pendelton',
      generatedDateIST: '2026-12-01',
      notes: {
        senior_age: 78,
        caregiver_observations: 'Slept well most nights.',
        known_conditions_text: 'Hypertension',
        doctor_questions_custom: ['Should we check blood pressure at home?'],
      },
    })
  );

  // Check header, sections in order, and disclaimer
  const expectedInOrder = [
    'Care summary for Arthur Pendelton (Age 78)',
    'Contains health information. Share only with the treating doctor.',
    'Key flags',
    'Medicine adherence',
    'Safety events (SOS)',
    'Routines',
    'Activity',
    'Stock',
    'Questions for the doctor',
    'Caregiver observations',
    'Known conditions (as typed)',
    BRIEF_DISCLAIMER,
  ];

  const decodedHtml = html.replace(/&#x27;/g, "'");
  let lastIdx = -1;
  for (const snippet of expectedInOrder) {
    const idx = decodedHtml.indexOf(snippet);
    assert.ok(idx > lastIdx, `Missing or out-of-order snippet: ${snippet}`);
    lastIdx = idx;
  }

  // Banned-word & privacy check
  const bannedPattern = /\b(decline|dementia|worsening|symptom|symptoms|photo|photos|data_url)\b/i;
  assert.equal(bannedPattern.test(html), false, 'Banned word found in rendered HTML');
  assert.equal(html.includes('secret chat text'), false, 'Chat text leaked into HTML');

  console.log('PrintableBrief static HTML render test passed!');
} finally {
  await vite.close();
}
