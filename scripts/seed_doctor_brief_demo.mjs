import { pathToFileURL } from 'node:url';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { addDaysToISTDate, getISTParts, istDateTimeToUTC } from '../src/utils/medicinePrediction.js';

export const DEMO_COLLECTIONS = [
  'medications',
  'dose_logs',
  'sos_events',
  'routines',
  'routine_logs',
  'activity_events',
  'caregiver_flags',
];

export function assertSeedAllowed(env = process.env) {
  if (env.ALLOW_SEED !== 'true') {
    throw new Error('Refusing to run seed script: ALLOW_SEED=true is required.');
  }
}

function getAdminFirestore(env = process.env) {
  if (getApps().length === 0) {
    const rawSa = env.FIREBASE_SERVICE_ACCOUNT;
    if (rawSa) {
      initializeApp({ credential: cert(JSON.parse(rawSa)) });
    } else if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
      initializeApp({
        credential: cert({
          projectId: env.FIREBASE_PROJECT_ID,
          clientEmail: env.FIREBASE_CLIENT_EMAIL,
          privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        }),
      });
    } else {
      initializeApp();
    }
  }
  return getFirestore();
}

/**
 * Build 30 days of realistic FAKE demo data ending on `endDateIST` (default: yesterday IST).
 * Every document includes `demo: true` so `--clear` can delete only demo records.
 */
export function buildDemoSeedData(endDateISTInput) {
  const todayIST = getISTParts(new Date()).dateStr;
  const endDateIST = endDateISTInput || addDaysToISTDate(todayIST, -1);
  const startDateIST = addDaysToISTDate(endDateIST, -29);
  const createdAtIso = istDateTimeToUTC(addDaysToISTDate(startDateIST, -5), '08:00').toISOString();

  const medications = [
    {
      id: 'demo-brief-med-1',
      name: 'Demo Lisinopril 10mg',
      strength: '10mg',
      dose_per_intake: 1,
      unit: 'tablet',
      schedule_type: 'daily',
      times_of_day: ['08:00'],
      stock_count: 25,
      lead_days: 3,
      active: true,
      created_at: createdAtIso,
      demo: true,
    },
    {
      id: 'demo-brief-med-2',
      name: 'Demo Metformin 500mg',
      strength: '500mg',
      dose_per_intake: 1,
      unit: 'tablet',
      schedule_type: 'daily',
      times_of_day: ['13:00'],
      stock_count: 2,
      lead_days: 3,
      stock_updated_at: istDateTimeToUTC(endDateIST, '08:00').toISOString(),
      active: true,
      created_at: createdAtIso,
      demo: true,
    },
    {
      id: 'demo-brief-med-3',
      name: 'Demo Atorvastatin 20mg',
      strength: '20mg',
      dose_per_intake: 1,
      unit: 'tablet',
      schedule_type: 'daily',
      times_of_day: ['20:00'],
      stock_count: 20,
      lead_days: 3,
      active: true,
      created_at: createdAtIso,
      demo: true,
    },
  ];

  const dose_logs = [];
  for (let i = 0; i < 30; i++) {
    const day = addDaysToISTDate(startDateIST, i);

    // Morning med: 28/30 taken (~93%)
    if (i !== 4 && i !== 19) {
      const ts = istDateTimeToUTC(day, '08:00').toISOString();
      dose_logs.push({
        id: `demo-brief-dose-m1-${day}`,
        medicine_id: 'demo-brief-med-1',
        medicine_name: 'Demo Lisinopril 10mg',
        scheduled_at: ts,
        logged_at: ts,
        status: 'taken',
        source: 'button',
        demo: true,
      });
    }

    // Afternoon med: 28/30 taken (~93%)
    if (i !== 7 && i !== 25) {
      const ts = istDateTimeToUTC(day, '13:00').toISOString();
      dose_logs.push({
        id: `demo-brief-dose-m2-${day}`,
        medicine_id: 'demo-brief-med-2',
        medicine_name: 'Demo Metformin 500mg',
        scheduled_at: ts,
        logged_at: ts,
        status: 'taken',
        source: 'button',
        demo: true,
      });
    }

    // Evening med: 18/30 taken (60%), 12 missed/skipped
    const evTs = istDateTimeToUTC(day, '20:00').toISOString();
    if (i < 18) {
      dose_logs.push({
        id: `demo-brief-dose-m3-${day}`,
        medicine_id: 'demo-brief-med-3',
        medicine_name: 'Demo Atorvastatin 20mg',
        scheduled_at: evTs,
        logged_at: evTs,
        status: 'taken',
        source: 'button',
        demo: true,
      });
    } else if (i % 2 === 0) {
      dose_logs.push({
        id: `demo-brief-dose-m3-skip-${day}`,
        medicine_id: 'demo-brief-med-3',
        medicine_name: 'Demo Atorvastatin 20mg',
        scheduled_at: evTs,
        logged_at: evTs,
        status: 'skipped',
        source: 'button',
        demo: true,
      });
    }
  }

  const sos_events = [
    {
      id: 'demo-brief-sos-1',
      triggered_at: istDateTimeToUTC(addDaysToISTDate(endDateIST, -12), '10:15').toISOString(),
      resolved_at: istDateTimeToUTC(addDaysToISTDate(endDateIST, -12), '10:30').toISOString(),
      source: 'button',
      demo: true,
    },
    {
      id: 'demo-brief-sos-2',
      triggered_at: istDateTimeToUTC(addDaysToISTDate(endDateIST, -3), '19:40').toISOString(),
      resolved_at: null,
      source: 'button',
      demo: true,
    },
  ];

  const routines = [
    {
      id: 'demo-brief-routine-1',
      title: 'Demo Morning Walk',
      time: '07:00',
      active: true,
      created_at: createdAtIso,
      demo: true,
    },
  ];

  const routine_logs = [];
  for (let i = 0; i < 30; i++) {
    const day = addDaysToISTDate(startDateIST, i);
    const ts = istDateTimeToUTC(day, '07:00').toISOString();
    routine_logs.push({
      id: `demo-brief-rtlog-${day}`,
      routine_id: 'demo-brief-routine-1',
      scheduled_at: ts,
      logged_at: ts,
      status: i % 6 === 0 ? 'missed' : 'done',
      demo: true,
    });
  }

  const activity_events = [];
  const types = ['app_open', 'voice_query', 'chat'];
  for (let i = 0; i < 24; i++) {
    const day = addDaysToISTDate(startDateIST, i);
    for (let j = 0; j < 2; j++) {
      activity_events.push({
        id: `demo-brief-act-${day}-${j}`,
        at: istDateTimeToUTC(day, j === 0 ? '09:00' : '16:00').toISOString(),
        type: types[(i + j) % types.length],
        demo: true,
      });
    }
  }

  const caregiver_flags = [
    {
      id: `demo-brief-flag-1`,
      type: 'repeat_ask',
      key: 'ask_time',
      label: 'time of day',
      count: 4,
      date: addDaysToISTDate(endDateIST, -5),
      created_at: istDateTimeToUTC(addDaysToISTDate(endDateIST, -5), '14:00').toISOString(),
      acknowledged: false,
      demo: true,
    },
    {
      id: `demo-brief-flag-2`,
      type: 'repeat_ask',
      key: 'ask_date',
      label: 'date',
      count: 4,
      date: addDaysToISTDate(endDateIST, -2),
      created_at: istDateTimeToUTC(addDaysToISTDate(endDateIST, -2), '11:00').toISOString(),
      acknowledged: false,
      demo: true,
    },
  ];

  return {
    medications,
    dose_logs,
    sos_events,
    routines,
    routine_logs,
    activity_events,
    caregiver_flags,
  };
}

async function clearDemoDocs(db) {
  let deleted = 0;
  for (const colName of DEMO_COLLECTIONS) {
    const snap = await db.collection(colName).where('demo', '==', true).get();
    for (const docSnap of snap.docs) {
      await docSnap.ref.delete();
      deleted++;
    }
  }
  return deleted;
}

async function seedDemoDocs(db) {
  const data = buildDemoSeedData();
  let written = 0;
  for (const colName of DEMO_COLLECTIONS) {
    for (const item of data[colName]) {
      const { id, ...fields } = item;
      await db.collection(colName).doc(id).set({ ...fields, demo: true });
      written++;
    }
  }
  return written;
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  assertSeedAllowed(env);
  const db = getAdminFirestore(env);
  if (argv.includes('--clear')) {
    const deleted = await clearDemoDocs(db);
    console.log(`Cleared ${deleted} demo documents.`);
  } else {
    const written = await seedDemoDocs(db);
    console.log(`Seeded ${written} demo documents (demo: true).`);
  }
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
