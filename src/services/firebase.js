import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, doc, getDoc } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env?.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env?.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env?.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env?.VITE_FIREBASE_MEASUREMENT_ID,
};

let app = null;
let auth = null;
let db = null;

if (firebaseConfig.apiKey) {
  app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
}

/**
 * Verify whether a signed-in Firebase Auth user has the caregiver role
 * via custom token claims (`role: 'caregiver'` or `caregiver: true`)
 * or a `caregivers/{uid}` Firestore document.
 */
export async function verifyCaregiverAccess(user) {
  if (!user) {
    return { authorized: false, seniorUid: null, role: null, source: null };
  }

  try {
    const tokenResult = await user.getIdTokenResult();
    const claims = tokenResult?.claims || {};
    if (claims.role === 'caregiver' || claims.caregiver === true) {
      return {
        authorized: true,
        seniorUid: claims.senior_uid || null,
        role: 'caregiver',
        source: 'claim',
      };
    }
  } catch (err) {
    console.warn('[firebase] Failed to inspect ID token claims:', err?.message || err);
  }

  if (db) {
    try {
      const caregiverSnap = await getDoc(doc(db, 'caregivers', user.uid));
      if (caregiverSnap.exists()) {
        const data = caregiverSnap.data() || {};
        if (data.role === 'caregiver') {
          return {
            authorized: true,
            seniorUid: data.senior_uid || null,
            role: 'caregiver',
            source: 'firestore',
          };
        }
      }
    } catch (err) {
      console.warn('[firebase] Failed to read caregivers/{uid} doc:', err?.message || err);
    }
  }

  return { authorized: false, seniorUid: null, role: null, source: null };
}

export { app, auth, db };
export default app;

