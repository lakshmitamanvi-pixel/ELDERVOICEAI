import React from 'react';
import { Repeat, CheckCircle2 } from 'lucide-react';
import { getISTParts } from '../../utils/medicinePrediction.js';

export const TodaysPatternsCard = ({ flags = [], missedRoutines = [], onAcknowledge }) => {
  const todayIST = getISTParts(new Date()).dateStr;
  const todaysFlags = flags.filter(
    (f) => f && f.type === 'repeat_ask' && f.date === todayIST
  );
  const activeFlags = todaysFlags.filter((f) => !f.acknowledged);
  const hasAnythingToday = todaysFlags.length > 0 || missedRoutines.length > 0;

  return (
    <section
      aria-labelledby="todays-patterns-heading"
      className="bg-white border-3 border-elderBlue-100 rounded-3xl p-4 sm:p-6 shadow-sm space-y-3 min-w-0"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="p-2.5 bg-elderBlue-100 text-elderBlue-900 rounded-2xl flex-shrink-0">
          <Repeat className="w-6 h-6 stroke-[2.5]" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3
            id="todays-patterns-heading"
            className="text-xl sm:text-2xl font-extrabold text-elderBlue-950 break-words"
          >
            Today&apos;s patterns
          </h3>
          <p className="text-sm sm:text-base font-medium text-elderBlue-700 break-words">
            Helpful context on repeated questions today.
          </p>
        </div>
      </div>

      {!hasAnythingToday ? (
        <p className="text-base font-medium text-elderBlue-700 bg-warmWhite-paper p-4 rounded-2xl border border-elderBlue-100 break-words">
          No repeated-question patterns noted today.
        </p>
      ) : (
        <div className="space-y-3 min-w-0">
          {missedRoutines.length > 0 && (
            <ul className="flex flex-col gap-2 min-w-0">
              {missedRoutines.map((rt) => (
                <li
                  key={`missed-${rt.id}`}
                  className="p-3.5 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 font-bold text-base break-words"
                >
                  Missed: {rt.title}
                </li>
              ))}
            </ul>
          )}

          {todaysFlags.length > 0 && activeFlags.length === 0 ? (
            <div className="flex items-center gap-2 p-4 rounded-2xl bg-emeraldSuccess-50 border border-emeraldSuccess-200 text-emeraldSuccess-950 font-bold text-base min-w-0">
              <CheckCircle2 className="w-5 h-5 text-emeraldSuccess-700 flex-shrink-0" aria-hidden="true" />
              <span className="break-words">All today&apos;s patterns acknowledged.</span>
            </div>
          ) : (
            activeFlags.length > 0 && (
              <ul className="flex flex-col gap-3 min-w-0">
                {activeFlags.map((flag) => (
                  <li
                    key={flag.id}
                    className="flex flex-col gap-3 p-4 rounded-2xl bg-warmWhite-paper border-2 border-elderBlue-200 min-w-0"
                  >
                    <p className="text-base sm:text-lg font-bold text-elderBlue-950 break-words">
                      Asked about {flag.label || 'daily routine'} {flag.count || 4} times today
                    </p>
                    <button
                      type="button"
                      onClick={() => onAcknowledge && onAcknowledge(flag.id)}
                      className="min-h-[48px] w-full px-4 py-2.5 rounded-2xl bg-elderBlue-800 hover:bg-elderBlue-900 text-warmWhite font-bold text-base transition-colors focus:outline-none focus:ring-4 focus:ring-elderBlue-300"
                    >
                      Acknowledge
                    </button>
                  </li>
                ))}
              </ul>
            )
          )}
        </div>
      )}
    </section>
  );
};

export default TodaysPatternsCard;
