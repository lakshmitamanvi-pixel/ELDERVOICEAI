import React from 'react';
import { getIstGreeting } from '../../utils/formatters.js';
import { EmergencyAlertButton } from './EmergencyAlertButton.jsx';

const HOME_TILES = [
  {
    screen: 'medicines',
    label: 'Medicines',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-9 h-9 sm:w-11 sm:h-11 text-elderBlue-800 flex-shrink-0" aria-hidden="true">
        <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
        <path d="m8.5 8.5 7 7" />
      </svg>
    ),
  },
  {
    screen: 'family',
    label: 'Family',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-9 h-9 sm:w-11 sm:h-11 text-elderBlue-800 flex-shrink-0" aria-hidden="true">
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
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-9 h-9 sm:w-11 sm:h-11 text-elderBlue-800 flex-shrink-0" aria-hidden="true">
        <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
        <circle cx="9" cy="9" r="2" />
        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
      </svg>
    ),
  },
  {
    screen: 'talk',
    label: 'Talk',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-9 h-9 sm:w-11 sm:h-11 text-elderBlue-800 flex-shrink-0" aria-hidden="true">
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <line x1="12" x2="12" y1="19" y2="22" />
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

  return (
    <div
      data-testid="senior-screen-home"
      className="h-[100dvh] w-full max-w-full overflow-hidden grid grid-rows-[auto_minmax(0,1fr)_auto] bg-warmWhite"
    >
      {emergencyStatus && (
        <div
          role="status"
          className="fixed top-2 inset-x-3 z-50 rounded-2xl bg-crimsonAlert-700 text-white font-bold text-base sm:text-lg py-2.5 px-4 text-center shadow-lg"
        >
          {emergencyStatus}
        </div>
      )}

      <header className="min-h-0 px-3 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 max-w-4xl w-full mx-auto flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="text-sm font-semibold text-elderBlue-700 tracking-wide truncate">
            ElderVoice
          </span>
          <button
            type="button"
            onClick={onSwitchToCaregiver}
            className="min-h-[40px] px-3 py-1 rounded-lg text-sm font-medium text-elderBlue-800 bg-warmWhite-paper border border-elderBlue-200/80 hover:bg-elderBlue-50 active:bg-elderBlue-100 transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-elderBlue-500 flex-shrink-0"
          >
            Caregiver View
          </button>
        </div>

        <h1 className="text-2xl sm:text-3xl font-extrabold text-elderBlue-950 truncate leading-tight">
          {greeting}
        </h1>
      </header>

      <main className="min-h-0 px-3 sm:px-6 py-2 max-w-4xl w-full mx-auto flex flex-col">
        <nav
          aria-label="Senior Home Navigation"
          className="grid grid-cols-2 gap-3 sm:gap-4 flex-1 min-h-0 auto-rows-[minmax(96px,1fr)]"
        >
          {HOME_TILES.map(({ screen, label, icon }) => (
            <button
              key={screen}
              type="button"
              onClick={() => onNavigate(screen)}
              className="min-h-[96px] h-full w-full min-w-0 rounded-3xl bg-white border-3 border-elderBlue-300 text-elderBlue-950 p-3 sm:p-5 flex flex-col items-center justify-center gap-2 sm:gap-3 shadow-sm transition-transform duration-100 active:scale-[0.97] active:bg-elderBlue-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-elderBlue-500 focus-visible:ring-offset-2"
            >
              {icon}
              <span className="text-[20px] sm:text-[24px] font-bold leading-tight text-center text-elderBlue-950">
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
        className="fixed bottom-0 inset-x-0 z-40 bg-warmWhite/95 backdrop-blur-sm border-t-2 border-elderBlue-200 px-3 sm:px-6 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <div className="max-w-4xl mx-auto">
          <EmergencyAlertButton variant="home" onTriggerAlert={onTriggerAlert} />
        </div>
      </div>
    </div>
  );
};

export default SeniorHomeScreen;
