import assert from 'node:assert/strict';
import { buildBrief } from '../src/utils/doctorBriefBuilder.js';
import { addDaysToISTDate, istDateTimeToUTC } from '../src/utils/medicinePrediction.js';

const END_DATE = '2026-11-30';
const START_DATE = '2026-11-01';
const DAYS = 30;

function makeDailyTakenLogs(medicineId, timeStr, startDate, count) {
  const logs = [];
  for (let i = 0; i < count; i++) {
    const day = addDaysToISTDate(startDate, i);
    const scheduledAt = istDateTimeToUTC(day, timeStr).toISOString();
    logs.push({
      medicine_id: medicineId,
      scheduled_at: scheduledAt,
      logged_at: scheduledAt,
      status: 'taken',
    });
  }
  return logs;
}

// T1: 1 med daily 08:00, created before the window, 27 taken of 30 -> scheduled 30, confirmed 27, pct 90
{
  const med = {
    id: 'm1',
    name: 'Lisinopril',
    schedule_type: 'daily',
    times_of_day: ['08:00'],
    created_at: '2026-10-01T00:00:00Z',
    active: true,
  };
  const brief = buildBrief(
    {
      medications: [med],
      dose_logs: makeDailyTakenLogs('m1', '08:00', START_DATE, 27),
    },
    { endDateIST: END_DATE, days: DAYS }
  );

  assert.equal(brief.period.start, '2026-11-01');
  assert.equal(brief.period.end, '2026-11-30');
  assert.equal(brief.period.days, 30);
  assert.equal(brief.adherence.scheduled, 30);
  assert.equal(brief.adherence.confirmed, 27);
  assert.equal(brief.adherence.missed, 3);
  assert.equal(brief.adherence.overall_pct, 90);
}

// T2: med created 2026-11-21 -> scheduled counts only 10 days
{
  const med = {
    id: 'm2',
    name: 'Metformin',
    schedule_type: 'daily',
    times_of_day: ['08:00'],
    created_at: '2026-11-21T02:00:00Z', // 07:30 IST on 2026-11-21
    active: true,
  };
  const brief = buildBrief(
    {
      medications: [med],
      dose_logs: makeDailyTakenLogs('m2', '08:00', '2026-11-21', 8),
    },
    { endDateIST: END_DATE, days: DAYS }
  );

  assert.equal(brief.adherence.scheduled, 10);
  assert.equal(brief.adherence.confirmed, 8);
  assert.equal(brief.adherence.missed, 2);
  assert.equal(brief.adherence.overall_pct, 80);
}

// T3: as_needed med -> excluded; a "skipped" log counts as missed
{
  const dailyMed = {
    id: 'm1',
    name: 'Lisinopril',
    schedule_type: 'daily',
    times_of_day: ['08:00'],
    created_at: '2026-10-01T00:00:00Z',
    active: true,
  };
  const prnMed = {
    id: 'm_prn',
    name: 'Paracetamol',
    schedule_type: 'as_needed',
    times_of_day: [],
    created_at: '2026-10-01T00:00:00Z',
    active: true,
  };
  const logs = [
    ...makeDailyTakenLogs('m1', '08:00', START_DATE, 26),
    {
      medicine_id: 'm1',
      scheduled_at: istDateTimeToUTC('2026-11-27', '08:00').toISOString(),
      logged_at: istDateTimeToUTC('2026-11-27', '09:00').toISOString(),
      status: 'skipped',
    },
    {
      medicine_id: 'm_prn',
      scheduled_at: istDateTimeToUTC('2026-11-10', '14:00').toISOString(),
      logged_at: istDateTimeToUTC('2026-11-10', '14:00').toISOString(),
      status: 'taken',
    },
  ];
  const brief = buildBrief(
    { medications: [dailyMed, prnMed], dose_logs: logs },
    { endDateIST: END_DATE, days: DAYS }
  );

  assert.equal(brief.adherence.by_med.length, 1);
  assert.equal(brief.adherence.scheduled, 30);
  assert.equal(brief.adherence.confirmed, 26);
  assert.equal(brief.adherence.missed, 4);
}

// T4: evening med (20:00) 6/10 confirmed vs overall 90% -> the evening flag appears;
//     w/ only 4 scheduled in the slot -> no flag
{
  const morningMed = {
    id: 'm_am',
    name: 'Lisinopril',
    schedule_type: 'daily',
    times_of_day: ['08:00'],
    created_at: '2026-10-01T00:00:00Z',
    active: true,
  };
  const eveningMed10 = {
    id: 'm_pm',
    name: 'Atorvastatin',
    schedule_type: 'daily',
    times_of_day: ['20:00'],
    created_at: '2026-11-21',
    active: true,
  };
  const brief10 = buildBrief(
    {
      medications: [morningMed, eveningMed10],
      dose_logs: [
        ...makeDailyTakenLogs('m_am', '08:00', START_DATE, 30),
        ...makeDailyTakenLogs('m_pm', '20:00', '2026-11-21', 6),
      ],
    },
    { endDateIST: END_DATE, days: DAYS }
  );
  // 36 / 40 = 90% overall, 6 / 10 = 60% evening
  assert.equal(brief10.adherence.overall_pct, 90);
  assert.equal(brief10.adherence.by_time_of_day.evening.scheduled, 10);
  assert.equal(brief10.adherence.by_time_of_day.evening.pct, 60);
  assert.ok(
    brief10.flags.includes('Evening doses confirmed 60% vs 90% overall'),
    `Expected evening flag in ${JSON.stringify(brief10.flags)}`
  );

  const eveningMed4 = {
    ...eveningMed10,
    created_at: '2026-11-27', // 4 days: 27, 28, 29, 30
  };
  const brief4 = buildBrief(
    {
      medications: [morningMed, eveningMed4],
      dose_logs: [
        ...makeDailyTakenLogs('m_am', '08:00', START_DATE, 30),
        ...makeDailyTakenLogs('m_pm', '20:00', '2026-11-27', 2),
      ],
    },
    { endDateIST: END_DATE, days: DAYS }
  );
  assert.equal(brief4.adherence.by_time_of_day.evening.scheduled, 4);
  assert.ok(!brief4.flags.some((f) => f.startsWith('Evening doses confirmed')));
}

// T5: log at 2026-11-30T19:00:00Z (=00:30 IST on 12-01) is NOT in the window;
//     log at 2026-10-31T19:00:00Z (=00:30 IST on 11-01) IS
{
  const nightMed = {
    id: 'm_night',
    name: 'NightMed',
    schedule_type: 'daily',
    times_of_day: ['00:30'],
    created_at: '2026-10-01T00:00:00Z',
    active: true,
  };
  const brief = buildBrief(
    {
      medications: [nightMed],
      dose_logs: [
        {
          medicine_id: 'm_night',
          scheduled_at: '2026-11-30T19:00:00Z', // 2026-12-01 00:30 IST -> outside
          logged_at: '2026-11-30T19:00:00Z',
          status: 'taken',
        },
        {
          medicine_id: 'm_night',
          scheduled_at: '2026-10-31T19:00:00Z', // 2026-11-01 00:30 IST -> inside
          logged_at: '2026-10-31T19:00:00Z',
          status: 'taken',
        },
      ],
    },
    { endDateIST: END_DATE, days: DAYS }
  );

  assert.equal(brief.adherence.confirmed, 1);
  assert.equal(brief.data_quality.days_with_any_data, 1);
}

// T6: only 5 days of data -> sufficient=false, trends unavailable, "Not enough data" flag
{
  const med = {
    id: 'm1',
    name: 'Lisinopril',
    schedule_type: 'daily',
    times_of_day: ['08:00'],
    created_at: '2026-10-01T00:00:00Z',
    active: true,
  };
  const brief = buildBrief(
    {
      medications: [med],
      dose_logs: makeDailyTakenLogs('m1', '08:00', START_DATE, 5),
    },
    { endDateIST: END_DATE, days: DAYS }
  );

  assert.equal(brief.data_quality.days_with_any_data, 5);
  assert.equal(brief.data_quality.sufficient, false);
  assert.deepEqual(brief.adherence.by_week, []);
  assert.equal(brief.vs_previous.available, false);
  assert.equal(brief.vs_previous.overall_delta_pts, null);
  assert.ok(brief.flags.includes('Not enough data for trends.'));
}

// T7: previous period sufficient w/ 80% vs current 90% -> delta +10; previous insufficient -> available=false
{
  const med = {
    id: 'm1',
    name: 'Lisinopril',
    schedule_type: 'daily',
    times_of_day: ['08:00'],
    created_at: '2026-09-01T00:00:00Z',
    active: true,
  };
  // Previous 30 days: 2026-10-02 .. 2026-10-31 (24/30 = 80%)
  const prevLogs = makeDailyTakenLogs('m1', '08:00', '2026-10-02', 24);
  const currLogs = makeDailyTakenLogs('m1', '08:00', START_DATE, 27); // 27/30 = 90%

  const briefWithPrev = buildBrief(
    { medications: [med], dose_logs: [...prevLogs, ...currLogs] },
    { endDateIST: END_DATE, days: DAYS }
  );
  assert.equal(briefWithPrev.data_quality.sufficient, true);
  assert.equal(briefWithPrev.vs_previous.available, true);
  assert.equal(briefWithPrev.vs_previous.overall_delta_pts, 10);

  // Previous period insufficient (only 5 days)
  const briefPrevInsufficient = buildBrief(
    {
      medications: [med],
      dose_logs: [...makeDailyTakenLogs('m1', '08:00', '2026-10-02', 5), ...currLogs],
    },
    { endDateIST: END_DATE, days: DAYS }
  );
  assert.equal(briefPrevInsufficient.data_quality.sufficient, true);
  assert.equal(briefPrevInsufficient.vs_previous.available, false);
  assert.equal(briefPrevInsufficient.vs_previous.overall_delta_pts, null);
}

// T8: 2 SOS (1 unresolved) -> count 2, unresolved 1, flag
{
  const brief = buildBrief(
    {
      sos_events: [
        {
          triggered_at: '2026-11-10T04:00:00Z', // 09:30 IST
          resolved_at: '2026-11-10T04:15:00Z',
        },
        {
          triggered_at: '2026-11-25T15:00:00Z', // 20:30 IST
          resolved_at: null,
        },
      ],
    },
    { endDateIST: END_DATE, days: DAYS }
  );

  assert.equal(brief.sos.count, 2);
  assert.equal(brief.sos.unresolved_count, 1);
  assert.equal(brief.sos.events.length, 2);
  assert.deepEqual(brief.sos.events[0], { date: '2026-11-10', time: '09:30', resolved: true });
  assert.deepEqual(brief.sos.events[1], { date: '2026-11-25', time: '20:30', resolved: false });
  assert.ok(brief.flags.includes('SOS triggered 2 time(s)'));
}

// T9: by_week buckets sum to the overall scheduled count
{
  const med = {
    id: 'm1',
    name: 'Lisinopril',
    schedule_type: 'daily',
    times_of_day: ['08:00', '20:00'],
    created_at: '2026-10-01T00:00:00Z',
    active: true,
  };
  const brief = buildBrief(
    {
      medications: [med],
      dose_logs: makeDailyTakenLogs('m1', '08:00', START_DATE, 20),
    },
    { endDateIST: END_DATE, days: DAYS }
  );

  assert.equal(brief.data_quality.sufficient, true);
  const weekSum = brief.adherence.by_week.reduce((acc, w) => acc + w.scheduled, 0);
  assert.equal(weekSum, brief.adherence.scheduled);
  assert.equal(brief.adherence.scheduled, 60);
}

// T10: output JSON contains none of the banned words/fields (test by stringify + regex)
{
  const med = {
    id: 'm1',
    name: 'Lisinopril',
    schedule_type: 'daily',
    times_of_day: ['08:00'],
    created_at: '2026-10-01T00:00:00Z',
    stock_count: 1,
    dose_per_intake: 1,
    lead_days: 3,
    active: true,
  };
  const brief = buildBrief(
    {
      medications: [med],
      dose_logs: makeDailyTakenLogs('m1', '08:00', START_DATE, 20),
      sos_events: [{ triggered_at: '2026-11-15T10:00:00Z', resolved_at: null }],
      activity_events: [
        { at: '2026-11-15T10:05:00Z', type: 'chat', text: 'secret chat text that must never appear' },
      ],
      caregiver_flags: [
        { type: 'repeat_ask', key: 'ask_time', label: 'time of day', date: '2026-11-16' },
      ],
      memory_photos: [{ data_url: 'data:image/jpeg;base64,ABC', caption: 'Family' }],
    },
    { endDateIST: END_DATE, days: DAYS }
  );

  const json = JSON.stringify(brief);
  const bannedPattern = /\b(decline|dementia|worsening|symptom|symptoms|photo|photos|data_url)\b/i;
  assert.equal(bannedPattern.test(json), false, `Banned word found in output: ${json}`);
  assert.equal(json.includes('secret chat text'), false);
}

console.log('All doctor_brief.test.mjs assertions passed (T1-T10)!');
