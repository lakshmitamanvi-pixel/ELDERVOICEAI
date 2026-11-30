import React from 'react';
import { Home } from 'lucide-react';

const SECTION_THEMES = {
  medicines: {
    bg: 'var(--meds-bg)',
    strong: 'var(--meds-strong)',
    text: 'var(--meds-text)',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-7 h-7 text-white flex-shrink-0" aria-hidden="true">
        <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
        <path d="m8.5 8.5 7 7" />
      </svg>
    ),
  },
  family: {
    bg: 'var(--family-bg)',
    strong: 'var(--family-strong)',
    text: 'var(--family-text)',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-7 h-7 text-white flex-shrink-0" aria-hidden="true">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  memories: {
    bg: 'var(--memories-bg)',
    strong: 'var(--memories-strong)',
    text: 'var(--memories-text)',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-7 h-7 text-white flex-shrink-0" aria-hidden="true">
        <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
        <circle cx="9" cy="9" r="2" />
        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
      </svg>
    ),
  },
  talk: {
    bg: 'var(--talk-bg)',
    strong: 'var(--talk-strong)',
    text: 'var(--talk-text)',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-7 h-7 text-white flex-shrink-0" aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
};

export const SeniorScreenLayout = ({
  title,
  section = 'talk',
  onHome,
  emergencyStatus,
  testId,
  children,
}) => {
  const theme = SECTION_THEMES[section] || SECTION_THEMES.talk;

  return (
    <div
      data-testid={testId}
      className="min-h-dvh-screen w-full max-w-full overflow-x-hidden bg-[var(--bg)] text-[var(--text)] flex flex-col"
    >
      {emergencyStatus && (
        <div
          role="status"
          className="bg-[var(--meds-text)] text-white font-bold text-lg py-3 px-4 text-center shadow-[var(--shadow)]"
        >
          {emergencyStatus}
        </div>
      )}

      <header
        style={{ backgroundColor: theme.bg }}
        className="w-full rounded-b-[var(--radius)] shadow-[var(--shadow)] pt-[max(12px,env(safe-area-inset-top))] pb-[var(--space-3)] px-[var(--space-3)] sm:px-[var(--space-4)]"
      >
        <div className="max-w-2xl w-full mx-auto flex flex-col items-start gap-[var(--space-2)] min-w-0">
          <button
            type="button"
            onClick={onHome}
            className="min-h-[56px] px-5 py-2.5 rounded-full bg-[var(--card)] hover:bg-[var(--card)]/90 active:scale-[0.97] text-[var(--text)] font-bold text-[18px] flex items-center gap-2.5 shadow-[var(--shadow)] transition-transform duration-100"
          >
            <Home className="w-6 h-6 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
            <span>Home</span>
          </button>

          <div className="flex items-center gap-[var(--space-2)] min-w-0 w-full">
            <span
              style={{ backgroundColor: theme.strong }}
              className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 shadow-sm"
              aria-hidden="true"
            >
              {theme.icon}
            </span>
            <h1
              style={{ color: theme.text }}
              className="text-[26px] sm:text-[30px] font-extrabold leading-tight break-words min-w-0 flex-1"
            >
              {title}
            </h1>
          </div>
        </div>
      </header>

      <div className="max-w-2xl w-full mx-auto px-[var(--space-3)] sm:px-[var(--space-4)] pt-[var(--space-3)] pb-28 flex-1 min-w-0">
        <main className="min-w-0 flex flex-col gap-[var(--space-2)]">
          {children}
        </main>
      </div>
    </div>
  );
};

export default SeniorScreenLayout;
