import React from 'react';
import { Home } from 'lucide-react';

export const SeniorScreenLayout = ({
  title,
  onHome,
  emergencyStatus,
  testId,
  children,
}) => {
  return (
    <div
      data-testid={testId}
      className="min-h-dvh-screen w-full max-w-full overflow-x-hidden bg-warmWhite flex flex-col"
    >
      {emergencyStatus && (
        <div
          role="status"
          className="bg-crimsonAlert-700 text-white font-bold text-lg py-3 px-4 text-center shadow-lg"
        >
          {emergencyStatus}
        </div>
      )}

      <div className="max-w-2xl w-full mx-auto px-3 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-28 flex-1 min-w-0 space-y-5">
        <header className="flex flex-col items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={onHome}
            className="min-h-[56px] px-5 py-3 rounded-2xl bg-elderBlue-800 hover:bg-elderBlue-900 active:scale-[0.98] text-warmWhite font-bold text-xl flex items-center gap-3 shadow-md transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-elderBlue-400"
          >
            <Home className="w-6 h-6 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
            <span>Home</span>
          </button>

          <h1 className="text-[24px] sm:text-[28px] font-extrabold text-elderBlue-950 leading-tight break-words w-full">
            {title}
          </h1>
        </header>

        <main className="min-w-0 flex flex-col gap-4">
          {children}
        </main>
      </div>
    </div>
  );
};

export default SeniorScreenLayout;
