import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection } from 'firebase/firestore';

const PROJECT_ID = 'eldervoice-rules-test';
const SENIOR_UID = 'senior-1';
const OTHER_SENIOR_UID = 'senior-2';
const CAREGIVER_DOC_UID = 'caregiver-doc-1';
const CAREGIVER_CLAIM_UID = 'caregiver-claim-1';
const OTHER_CAREGIVER_UID = 'caregiver-other-1';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rules = fs.readFileSync(rulesPath, 'utf8');

function parseEmulatorHost() {
  const raw = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const [host, portStr] = raw.split(':');
  return { host: host || '127.0.0.1', port: Number(portStr || 8080) };
}

async function runTests() {
  const { host, port } = parseEmulatorHost();
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host, port, rules },
  });

  try {
    await testEnv.clearFirestore();

    // Seed baseline data using security-rules-disabled admin context
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'caregivers', CAREGIVER_DOC_UID), {
        role: 'caregiver',
        senior_uid: SENIOR_UID,
      });
      await setDoc(doc(db, 'caregivers', OTHER_CAREGIVER_UID), {
        role: 'caregiver',
        senior_uid: OTHER_SENIOR_UID,
      });
      await setDoc(doc(db, 'profiles', SENIOR_UID), {
        senior_uid: SENIOR_UID,
        fullName: 'Eleanor Vance',
      });
      await setDoc(doc(db, 'medications', 'med-1'), {
        senior_uid: SENIOR_UID,
        name: 'Lisinopril',
      });
      await setDoc(doc(db, 'appointments', 'apt-1'), {
        senior_uid: SENIOR_UID,
        doctorName: 'Dr. Chen',
      });
      await setDoc(doc(db, 'routines', 'rt-1'), {
        senior_uid: SENIOR_UID,
        title: 'Morning Walk',
      });
      await setDoc(doc(db, 'routine_logs', 'rl-1'), {
        senior_uid: SENIOR_UID,
        routine_id: 'rt-1',
        status: 'done',
      });
      await setDoc(doc(db, 'repeat_state', SENIOR_UID), {
        senior_uid: SENIOR_UID,
        counts: {},
      });
      await setDoc(doc(db, 'caregiver_flags', 'flag-1'), {
        senior_uid: SENIOR_UID,
        acknowledged: false,
      });
      await setDoc(doc(db, 'digests', '2026-12-22'), {
        senior_uid: SENIOR_UID,
        status: 'sent',
      });
      await setDoc(doc(db, 'dose_logs', 'dose-1'), {
        senior_uid: SENIOR_UID,
        medicine_id: 'med-1',
        status: 'taken',
      });
      await setDoc(doc(db, 'activity_events', 'act-1'), {
        senior_uid: SENIOR_UID,
        type: 'app_open',
      });
      await setDoc(doc(db, 'sos_events', 'sos-1'), {
        senior_uid: SENIOR_UID,
        resolved_at: null,
      });
      await setDoc(doc(db, 'memory_photos', 'photo-1'), {
        senior_uid: SENIOR_UID,
        owner: 'primary',
        created_by: 'caregiver',
        caption: 'Family dinner',
        data_url: 'data:image/jpeg;base64,/9j/4AAQ',
        width: 400,
        height: 300,
        bytes: 1024,
        created_at: '2026-12-22T00:00:00.000Z',
      });
    });

    const unauthDb = testEnv.unauthenticatedContext().firestore();
    const seniorDb = testEnv.authenticatedContext(SENIOR_UID).firestore();
    const otherSeniorDb = testEnv.authenticatedContext(OTHER_SENIOR_UID).firestore();
    const caregiverDocDb = testEnv.authenticatedContext(CAREGIVER_DOC_UID).firestore();
    const caregiverClaimDb = testEnv.authenticatedContext(CAREGIVER_CLAIM_UID, {
      role: 'caregiver',
      senior_uid: SENIOR_UID,
    }).firestore();
    const otherCaregiverDb = testEnv.authenticatedContext(OTHER_CAREGIVER_UID).firestore();

    // 1. caregivers/{uid}: read self only, no client writes
    await assertSucceeds(getDoc(doc(caregiverDocDb, 'caregivers', CAREGIVER_DOC_UID)));
    await assertFails(getDoc(doc(seniorDb, 'caregivers', CAREGIVER_DOC_UID)));
    await assertFails(setDoc(doc(seniorDb, 'caregivers', SENIOR_UID), { role: 'caregiver', senior_uid: SENIOR_UID }));

    // 2. profiles, medications, appointments, routines, repeat_state (linked senior & caregiver allow; unauth & other deny)
    for (const [col, id] of [
      ['profiles', SENIOR_UID],
      ['medications', 'med-1'],
      ['appointments', 'apt-1'],
      ['routines', 'rt-1'],
      ['repeat_state', SENIOR_UID],
    ]) {
      await assertFails(getDoc(doc(unauthDb, col, id)));
      await assertFails(getDoc(doc(otherSeniorDb, col, id)));
      await assertFails(getDoc(doc(otherCaregiverDb, col, id)));

      await assertSucceeds(getDoc(doc(seniorDb, col, id)));
      await assertSucceeds(getDoc(doc(caregiverDocDb, col, id)));
      await assertSucceeds(getDoc(doc(caregiverClaimDb, col, id)));

      await assertSucceeds(updateDoc(doc(seniorDb, col, id), { updated: true }));
      await assertSucceeds(updateDoc(doc(caregiverDocDb, col, id), { updatedByCaregiver: true }));
      await assertFails(updateDoc(doc(otherSeniorDb, col, id), { hacked: true }));
    }

    // 3. caregiver_flags: linked senior/caregiver can read & create; caregiver can update; nobody can delete
    await assertSucceeds(getDoc(doc(seniorDb, 'caregiver_flags', 'flag-1')));
    await assertSucceeds(getDoc(doc(caregiverDocDb, 'caregiver_flags', 'flag-1')));
    await assertFails(getDoc(doc(otherCaregiverDb, 'caregiver_flags', 'flag-1')));
    await assertSucceeds(addDoc(collection(seniorDb, 'caregiver_flags'), { senior_uid: SENIOR_UID, acknowledged: false }));
    await assertFails(updateDoc(doc(seniorDb, 'caregiver_flags', 'flag-1'), { acknowledged: true }));
    await assertSucceeds(updateDoc(doc(caregiverDocDb, 'caregiver_flags', 'flag-1'), { acknowledged: true }));
    await assertFails(deleteDoc(doc(caregiverDocDb, 'caregiver_flags', 'flag-1')));

    // 4. digests: linked caregivers read only; senior & client writes denied
    await assertSucceeds(getDoc(doc(caregiverDocDb, 'digests', '2026-12-22')));
    await assertSucceeds(getDoc(doc(caregiverClaimDb, 'digests', '2026-12-22')));
    await assertFails(getDoc(doc(seniorDb, 'digests', '2026-12-22')));
    await assertFails(getDoc(doc(otherCaregiverDb, 'digests', '2026-12-22')));
    await assertFails(setDoc(doc(caregiverDocDb, 'digests', '2026-12-23'), { senior_uid: SENIOR_UID }));

    // 5. sos_events: create by senior only, read by linked caregivers only, no client update/delete
    await assertSucceeds(addDoc(collection(seniorDb, 'sos_events'), { senior_uid: SENIOR_UID, resolved_at: null }));
    await assertFails(addDoc(collection(caregiverDocDb, 'sos_events'), { senior_uid: SENIOR_UID, resolved_at: null }));
    await assertFails(addDoc(collection(otherSeniorDb, 'sos_events'), { senior_uid: SENIOR_UID, resolved_at: null }));
    await assertSucceeds(getDoc(doc(caregiverDocDb, 'sos_events', 'sos-1')));
    await assertSucceeds(getDoc(doc(caregiverClaimDb, 'sos_events', 'sos-1')));
    await assertFails(getDoc(doc(seniorDb, 'sos_events', 'sos-1')));
    await assertFails(getDoc(doc(otherCaregiverDb, 'sos_events', 'sos-1')));
    await assertFails(updateDoc(doc(caregiverDocDb, 'sos_events', 'sos-1'), { resolved_at: '2026-12-23T00:00:00Z' }));
    await assertFails(deleteDoc(doc(caregiverDocDb, 'sos_events', 'sos-1')));

    // 6. dose_logs: append-only for seniors; readable by linked senior & caregiver; no update/delete
    await assertSucceeds(addDoc(collection(seniorDb, 'dose_logs'), { senior_uid: SENIOR_UID, medicine_id: 'med-1', status: 'taken' }));
    await assertFails(addDoc(collection(caregiverDocDb, 'dose_logs'), { senior_uid: SENIOR_UID, medicine_id: 'med-1', status: 'taken' }));
    await assertSucceeds(getDoc(doc(seniorDb, 'dose_logs', 'dose-1')));
    await assertSucceeds(getDoc(doc(caregiverDocDb, 'dose_logs', 'dose-1')));
    await assertFails(getDoc(doc(otherSeniorDb, 'dose_logs', 'dose-1')));
    await assertFails(updateDoc(doc(seniorDb, 'dose_logs', 'dose-1'), { status: 'skipped' }));
    await assertFails(deleteDoc(doc(caregiverDocDb, 'dose_logs', 'dose-1')));

    // 7. activity_events & routine_logs: append-only
    await assertSucceeds(addDoc(collection(seniorDb, 'activity_events'), { senior_uid: SENIOR_UID, type: 'voice' }));
    await assertFails(updateDoc(doc(seniorDb, 'activity_events', 'act-1'), { type: 'tampered' }));
    await assertFails(deleteDoc(doc(caregiverDocDb, 'activity_events', 'act-1')));
    await assertSucceeds(addDoc(collection(seniorDb, 'routine_logs'), { senior_uid: SENIOR_UID, routine_id: 'rt-1', status: 'done' }));
    await assertFails(updateDoc(doc(seniorDb, 'routine_logs', 'rl-1'), { status: 'snoozed' }));

    // 8. memory_photos: linked senior/caregiver read, linked caregiver create/delete, no update
    await assertSucceeds(getDoc(doc(seniorDb, 'memory_photos', 'photo-1')));
    await assertSucceeds(getDoc(doc(caregiverDocDb, 'memory_photos', 'photo-1')));
    await assertFails(getDoc(doc(otherSeniorDb, 'memory_photos', 'photo-1')));
    await assertFails(updateDoc(doc(caregiverDocDb, 'memory_photos', 'photo-1'), { caption: 'edited' }));
    await assertFails(deleteDoc(doc(seniorDb, 'memory_photos', 'photo-1')));
    await assertSucceeds(deleteDoc(doc(caregiverDocDb, 'memory_photos', 'photo-1')));

    // 9. Unknown collection: default deny
    await assertFails(getDoc(doc(caregiverDocDb, 'unknown_collection', 'doc-1')));
    await assertFails(setDoc(doc(seniorDb, 'unknown_collection', 'doc-1'), { senior_uid: SENIOR_UID }));

    assert.ok(true);
    console.log('ALL_FIRESTORE_RULES_TESTS_PASSED');
  } finally {
    await testEnv.cleanup();
  }
}

runTests().catch((err) => {
  console.error('Firestore rules test failed:', err);
  process.exit(1);
});
