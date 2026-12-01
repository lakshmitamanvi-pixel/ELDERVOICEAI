import React from 'react';
import { getIstGreeting } from '../../utils/formatters.js';
import { EmergencyAlertButton } from './EmergencyAlertButton.jsx';

const getIstPeriod = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    hour12: false,
  }).format(d);
  const hour = Number.parseInt(hourStr, 10) % 24;

  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  return 'evening';
};

const formatIstCalmDate = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(d);
};

const TimeOfDayIcon = ({ period }) => {
  if (period === 'morning') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-7 h-7 sm:w-8 sm:h-8 text-[var(--family-strong)] flex-shrink-0" aria-hidden="true">
        <path d="M12 2v3" />
        <path d="m4.93 7.93 2.12 2.12" />
        <path d="m19.07 7.93-2.12 2.12" />
        <path d="M3 16h18" />
        <path d="M7 16a5 5 0 0 1 10 0" />
        <path d="M6 20h12" />
      </svg>
    );
  }

  if (period === 'afternoon') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-7 h-7 sm:w-8 sm:h-8 text-[var(--family-strong)] flex-shrink-0" aria-hidden="true">
        <circle cx="12" cy="12" r="4.5" />
        <path d="M12 2v2.5" />
        <path d="M12 19.5V22" />
        <path d="m4.93 4.93 1.77 1.77" />
        <path d="m17.3 17.3 1.77 1.77" />
        <path d="M2 12h2.5" />
        <path d="M19.5 12H22" />
        <path d="m4.93 19.07 1.77-1.77" />
        <path d="m17.3 6.7 1.77-1.77" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-7 h-7 sm:w-8 sm:h-8 text-[var(--memories-strong)] flex-shrink-0" aria-hidden="true">
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      <path d="M19 3v4" />
      <path d="M21 5h-4" />
    </svg>
  );
};

const HOME_TILES = [
  {
    screen: 'medicines',
    label: 'Medicines',
    bgVar: 'var(--meds-bg)',
    strongVar: 'var(--meds-strong)',
    textVar: 'var(--meds-text)',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8 text-white flex-shrink-0" aria-hidden="true">
        <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
        <path d="m8.5 8.5 7 7" />
      </svg>
    ),
  },
  {
    screen: 'family',
    label: 'Family',
    bgVar: 'var(--family-bg)',
    strongVar: 'var(--family-strong)',
    textVar: 'var(--family-text)',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8 text-white flex-shrink-0" aria-hidden="true">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  {
    screen: 'memories',
    label: 'Memories',
    bgVar: 'var(--memories-bg)',
    strongVar: 'var(--memories-strong)',
    textVar: 'var(--memories-text)',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8 text-white flex-shrink-0" aria-hidden="true">
        <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
        <circle cx="9" cy="9" r="2" />
        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
      </svg>
    ),
  },
  {
    screen: 'talk',
    label: 'Talk',
    bgVar: 'var(--talk-bg)',
    strongVar: 'var(--talk-strong)',
    textVar: 'var(--talk-text)',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8 text-white flex-shrink-0" aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
];

export const SeniorHomeScreen = ({
  profile,
  currentTime,
  onNavigate,
  onSwitchToCaregiver,
  onTriggerAlert,
  emergencyStatus,
}) => {
  const seniorName = profile?.preferredName || profile?.fullName || '';
  const greeting = getIstGreeting(currentTime, seniorName);
  const period = getIstPeriod(currentTime);
  const calmDate = formatIstCalmDate(currentTime);

  return (
    <div
      data-testid="senior-screen-home"
      className="h-[100dvh] w-full max-w-full overflow-hidden grid grid-rows-[auto_minmax(0,1fr)_auto] bg-[var(--bg)] text-[var(--text)]"
    >
      {emergencyStatus && (
        <div
          role="status"
          className="fixed top-2 inset-x-3 z-50 rounded-[var(--radius)] bg-[var(--meds-text)] text-white font-bold text-base sm:text-lg py-2.5 px-4 text-center shadow-[var(--shadow)]"
        >
          {emergencyStatus}
        </div>
      )}

      <header
        style={{ background: 'linear-gradient(135deg, var(--header-start), var(--header-end))' }}
        className="min-h-0 w-full rounded-b-[var(--radius)] shadow-[var(--shadow)] pt-[max(12px,env(safe-area-inset-top))] pb-[var(--space-3)] px-[var(--space-3)] sm:px-[var(--space-4)]"
      >
        <div className="max-w-4xl w-full mx-auto flex items-center justify-between gap-[var(--space-2)] min-w-0">
          <div className="min-w-0 flex-1 flex flex-col gap-1">
            <div className="flex items-center gap-[var(--space-1)] min-w-0">
              <TimeOfDayIcon period={period} />
              <h1 className="text-[26px] sm:text-[30px] font-extrabold text-[var(--text)] truncate leading-tight">
                {greeting}
              </h1>
            </div>
            <p className="text-[18px] font-medium text-[var(--text-muted)] truncate leading-snug">
              {calmDate}
            </p>
          </div>

          <button
            type="button"
            onClick={onSwitchToCaregiver}
            aria-label="Switch to Caregiver View"
            className="min-h-[56px] min-w-[56px] px-3 py-2 rounded-[var(--space-2)] text-[18px] font-semibold text-[var(--text)] bg-[var(--card)]/90 border border-black/10 hover:bg-[var(--card)] active:scale-[0.97] transition-transform duration-100 flex-shrink-0"
          >
            Caregiver
          </button>
        </div>
      </header>

      <main className="min-h-0 px-[var(--space-2)] sm:px-[var(--space-4)] py-[var(--space-2)] sm:py-[var(--space-3)] max-w-4xl w-full mx-auto flex flex-col">
        <nav
          aria-label="Senior Home Navigation"
          className="grid grid-cols-2 gap-[var(--space-2)] sm:gap-[var(--space-3)] flex-1 min-h-0 auto-rows-[minmax(96px,1fr)]"
        >
          {HOME_TILES.map(({ screen, label, bgVar, strongVar, textVar, icon }, index) => (
            <button
              key={screen}
              type="button"
              onClick={() => onNavigate(screen)}
              style={{
                backgroundColor: bgVar,
                animationDelay: `${index * 40}ms`,
              }}
              className="senior-tile-enter min-h-[96px] h-full w-full min-w-0 rounded-[var(--radius)] p-[var(--space-2)] sm:p-[var(--space-4)] flex flex-col items-center justify-center gap-[var(--space-2)] shadow-[var(--shadow)] transition-transform duration-100 active:scale-[0.97]"
            >
              <span
                style={{ backgroundColor: strongVar }}
                className="w-16 h-16 rounded-full flex items-center justify-center flex-shrink-0 shadow-sm"
                aria-hidden="true"
              >
                {icon}
              </span>
              <span
                style={{ color: textVar }}
                className="text-[22px] font-bold leading-tight text-center"
              >
                {label}
              </span>
            </button>
          ))}
        </nav>
      </main>

      {/* Reserve exact height for the fixed bottom SOS bar so the 100dvh grid never overflows or overlaps */}
      <div
        aria-hidden="true"
        className="min-h-0 h-[calc(64px+max(0.75rem,env(safe-area-inset-bottom))+12px)]"
      />

      <div
        role="region"
        aria-label="Emergency SOS"
        className="fixed bottom-0 inset-x-0 z-40 bg-[var(--bg)]/95 backdrop-blur-sm border-t border-black/5 px-[var(--space-2)] sm:px-[var(--space-4)] pt-[var(--space-1)] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <div className="max-w-4xl mx-auto">
          <EmergencyAlertButton variant="home" onTriggerAlert={onTriggerAlert} />
        </div>
      </div>
    </div>
  );
};

export default SeniorHomeScreen;
