import React, { useState, useEffect } from 'react';
import { Lock, ShieldCheck, AlertCircle, Eye, EyeOff, LogOut, Mail } from 'lucide-react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth, verifyCaregiverAccess } from '../../services/firebase.js';

export const PinAuthWrapper = ({ children, onLockDashboard }) => {
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(!auth);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [seniorUid, setSeniorUid] = useState(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!auth) {
      setAuthChecked(true);
      setIsAuthorized(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setIsAuthorized(false);
        setSeniorUid(null);
        setAuthChecked(true);
        return;
      }

      const access = await verifyCaregiverAccess(firebaseUser);
      setIsAuthorized(access.authorized);
      setSeniorUid(access.seniorUid);
      if (!access.authorized) {
        setErrorMessage('This account is not authorized as a caregiver.');
      } else {
        setErrorMessage('');
      }
      setAuthChecked(true);
    });

    return () => unsubscribe();
  }, []);

  const handleSignIn = async (e) => {
    e.preventDefault();
    if (!auth) {
      setErrorMessage('Firebase Authentication is not configured.');
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Please enter both email and password.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');
    try {
      const credential = await signInWithEmailAndPassword(auth, trimmedEmail, password);
      const access = await verifyCaregiverAccess(credential.user);
      if (!access.authorized) {
        setIsAuthorized(false);
        setSeniorUid(null);
        setErrorMessage('This account is not authorized as a caregiver.');
      } else {
        setIsAuthorized(true);
        setSeniorUid(access.seniorUid);
        setPassword('');
      }
    } catch (err) {
      const code = err?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setErrorMessage('Invalid email or password. Please try again.');
      } else if (code === 'auth/too-many-requests') {
        setErrorMessage('Too many failed sign-in attempts. Please wait and try again.');
      } else {
        setErrorMessage('Sign-in failed. Please verify your credentials and try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setErrorMessage('');
    if (auth) {
      try {
        await signOut(auth);
      } catch (err) {
        console.warn('[PinAuthWrapper] Sign out failed:', err?.message || err);
      }
    }
    setIsAuthorized(false);
    setSeniorUid(null);
    setPassword('');
    if (onLockDashboard) {
      onLockDashboard();
    }
  };

  if (!authChecked) {
    return (
      <div className="max-w-md w-full mx-auto my-8 p-8 bg-warmWhite-paper border-3 border-elderBlue-300 rounded-3xl shadow-2xl text-center">
        <p className="text-xl font-bold text-elderBlue-900">Verifying caregiver session...</p>
      </div>
    );
  }

  if (user && isAuthorized) {
    return (
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3 bg-elderBlue-100 border-2 border-elderBlue-300 rounded-2xl px-4 sm:px-5 py-3 mb-6 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <ShieldCheck className="w-6 h-6 text-emeraldSuccess-700 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <span className="block text-base sm:text-lg font-bold text-elderBlue-950 break-words">
                Authenticated Caretaker Session Active
              </span>
              {user.email && (
                <span className="block text-sm font-medium text-elderBlue-800 truncate">
                  {user.email}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out and lock Caretaker Dashboard"
            className="w-full sm:w-auto min-h-[48px] px-4 py-2 bg-elderBlue-900 text-warmWhite hover:bg-elderBlue-950 font-bold text-base rounded-xl transition-colors focus:ring-4 focus:ring-elderBlue-400 inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
        {typeof children === 'function' ? children({ onSignOut: handleSignOut, user, seniorUid }) : children}
      </div>
    );
  }

  return (
    <div className="max-w-md w-full mx-auto my-4 sm:my-8 p-4 sm:p-8 bg-warmWhite-paper border-3 border-elderBlue-300 rounded-3xl shadow-2xl">
      <div className="text-center">
        <div className="inline-flex p-4 bg-elderBlue-100 border-2 border-elderBlue-300 rounded-2xl text-elderBlue-900 mb-3">
          <Lock className="w-10 h-10 stroke-[2.5]" aria-hidden="true" />
        </div>
        <h2 className="text-3xl font-extrabold text-elderBlue-950">
          Caregiver Sign In
        </h2>
        <p className="text-lg text-elderBlue-800 font-medium mt-1">
          Sign in with your authorized caregiver account to access medical records and controls.
        </p>
      </div>

      {!auth ? (
        <div className="mt-6 p-4 bg-amber-50 border-2 border-amber-300 rounded-2xl text-amber-950 text-base font-semibold">
          Firebase Authentication is not configured. Set <code>VITE_FIREBASE_*</code> environment variables to enable caregiver sign-in.
        </div>
      ) : user && !isAuthorized ? (
        <div className="mt-6 space-y-4">
          <div className="flex items-start gap-2 p-4 bg-crimsonAlert-50 border-2 border-crimsonAlert-300 rounded-2xl text-crimsonAlert-800 text-base font-bold">
            <AlertCircle className="w-5 h-5 stroke-[2.5] flex-shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMessage || 'This account is not authorized as a caregiver.'}</span>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full min-h-[56px] rounded-2xl bg-elderBlue-900 text-warmWhite text-lg font-bold hover:bg-elderBlue-950 transition-colors focus:outline-none focus:ring-4 focus:ring-elderBlue-400"
          >
            Sign Out
          </button>
        </div>
      ) : (
        <form onSubmit={handleSignIn} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="caregiver-email" className="block text-base font-bold text-elderBlue-950 mb-1.5">
              Caregiver Email
            </label>
            <div className="relative">
              <Mail className="w-5 h-5 text-elderBlue-500 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="caregiver-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="caregiver@example.com"
                className="w-full min-h-[52px] pl-11 pr-4 rounded-2xl bg-white border-2 border-elderBlue-200 text-lg text-elderBlue-950 focus:outline-none focus:border-elderBlue-700 focus:ring-4 focus:ring-elderBlue-200"
              />
            </div>
          </div>

          <div>
            <label htmlFor="caregiver-password" className="block text-base font-bold text-elderBlue-950 mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                id="caregiver-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full min-h-[52px] pl-4 pr-12 rounded-2xl bg-white border-2 border-elderBlue-200 text-lg text-elderBlue-950 focus:outline-none focus:border-elderBlue-700 focus:ring-4 focus:ring-elderBlue-200"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-elderBlue-700 hover:text-elderBlue-950"
              >
                {showPassword ? <EyeOff className="w-5 h-5" aria-hidden="true" /> : <Eye className="w-5 h-5" aria-hidden="true" />}
              </button>
            </div>
          </div>

          {errorMessage && (
            <div role="alert" className="flex items-start gap-2 text-crimsonAlert-700 text-base font-bold">
              <AlertCircle className="w-5 h-5 stroke-[2.5] flex-shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[56px] rounded-2xl bg-elderBlue-900 text-warmWhite text-xl font-bold hover:bg-elderBlue-950 disabled:opacity-60 transition-colors shadow-sm focus:outline-none focus:ring-4 focus:ring-elderBlue-400"
          >
            {isSubmitting ? 'Signing In...' : 'Sign In'}
          </button>
        </form>
      )}
    </div>
  );
};

export default PinAuthWrapper;
