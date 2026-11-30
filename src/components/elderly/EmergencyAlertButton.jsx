import React, { useState } from 'react';
import { AlertTriangle, PhoneCall, CheckCircle2 } from 'lucide-react';

export const EmergencyAlertButton = ({
  onTriggerAlert,
  emergencyContactName = 'Daughter (Sarah)',
  compact = false,
  variant = 'default',
}) => {
  const [isAlerting, setIsAlerting] = useState(false);
  const [alertSent, setAlertSent] = useState(false);

  const isHome = variant === 'home';
  const isFloating = variant === 'floating';
  const isCompactLabel = compact || isFloating;

  const handlePress = async () => {
    setIsAlerting(true);
    try {
      if (onTriggerAlert) {
        await onTriggerAlert();
      }
      setAlertSent(true);
      setTimeout(() => {
        setAlertSent(false);
        setIsAlerting(false);
      }, 5000);
    } catch (error) {
      console.error('Failed to trigger emergency alert:', error);
      setIsAlerting(false);
    }
  };

  const sizeClasses = isFloating
    ? 'min-h-[56px] px-4 py-2.5 text-lg gap-2 rounded-full shadow-xl'
    : isHome
    ? 'w-full min-h-[64px] px-4 sm:px-6 py-3 text-xl sm:text-2xl gap-3 rounded-2xl shadow-lg'
    : compact
    ? 'w-full min-h-[60px] px-3 sm:px-5 py-3 text-lg sm:text-xl gap-2 rounded-2xl shadow-lg'
    : 'w-full min-h-[60px] px-4 sm:px-8 py-4 sm:py-5 text-xl sm:text-2xl gap-3 sm:gap-4 rounded-2xl shadow-lg';

  const iconSizeClass = isCompactLabel ? 'w-6 h-6' : 'w-8 h-8 sm:w-9 sm:h-9';

  return (
    <div className={isFloating ? 'inline-flex' : 'w-full min-w-0'}>
      <button
        type="button"
        onClick={handlePress}
        disabled={isAlerting}
        aria-label="Emergency SOS: alert caretaker and family members"
        className={`min-w-0 ${sizeClasses} font-bold tracking-wide flex items-center justify-center transition-all duration-200 focus:outline-none focus:ring-4 ${
          alertSent
            ? 'bg-emeraldSuccess-700 text-white focus:ring-emeraldSuccess-300 ring-4 ring-emeraldSuccess-400'
            : 'bg-crimsonAlert-700 hover:bg-crimsonAlert-800 active:scale-[0.98] text-white focus:ring-crimsonAlert-300 shadow-alert-glow'
        }`}
      >
        {alertSent ? (
          <>
            <CheckCircle2 className={`${iconSizeClass} flex-shrink-0 stroke-[2.5]`} aria-hidden="true" />
            <span className="text-center leading-tight">
              {isCompactLabel ? 'Help Sent!' : `Help Alert Sent to ${emergencyContactName}`}
            </span>
          </>
        ) : isAlerting ? (
          <>
            <div className={`${isCompactLabel ? 'w-6 h-6' : 'w-8 h-8'} border-4 border-white border-t-transparent rounded-full animate-spin flex-shrink-0`} />
            <span className="text-center leading-tight">
              {isCompactLabel ? 'Sending...' : 'Contacting Family & Caretaker...'}
            </span>
          </>
        ) : (
          <>
            <AlertTriangle className={`${iconSizeClass} flex-shrink-0 stroke-[2.5]`} aria-hidden="true" />
            <span className="text-center leading-tight">
              {isFloating ? 'SOS' : isCompactLabel ? 'SOS HELP' : 'EMERGENCY SOS HELP'}
            </span>
            {!isCompactLabel && !isHome && (
              <PhoneCall className="w-7 h-7 sm:w-8 sm:h-8 flex-shrink-0 hidden sm:block" aria-hidden="true" />
            )}
          </>
        )}
      </button>
    </div>
  );
};

export default EmergencyAlertButton;

