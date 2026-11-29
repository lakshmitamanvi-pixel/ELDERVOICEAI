import React from 'react';
import { Bell, CheckCircle2, Clock } from 'lucide-react';

export const RoutineNudgeCard = ({ routine, onDone, onLater }) => {
  if (!routine) return null;

  return (
    <section
      aria-label="Routine reminder"
      className="bg-white border-4 border-elderBlue-300 rounded-3xl p-5 sm:p-6 shadow-md space-y-4 min-w-0"
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="p-3 bg-elderBlue-100 text-elderBlue-900 rounded-2xl flex-shrink-0">
          <Bell className="w-7 h-7 stroke-[2.5]" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm sm:text-base font-bold uppercase tracking-wider text-elderBlue-700">
            Daily Routine Reminder
          </p>
          <h3 className="text-2xl sm:text-3xl font-extrabold text-elderBlue-950 break-words mt-0.5">
            {routine.title}
          </h3>
          {routine.scheduled_time && (
            <p className="text-base sm:text-lg font-semibold text-elderBlue-700 mt-1">
              Scheduled for {routine.scheduled_time}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onDone && onDone(routine)}
          className="min-h-[56px] w-full px-5 py-3.5 rounded-2xl bg-emeraldSuccess-700 hover:bg-emeraldSuccess-800 text-white font-extrabold text-xl flex items-center justify-center gap-2 shadow-sm transition-colors focus:outline-none focus:ring-4 focus:ring-emeraldSuccess-300"
        >
          <CheckCircle2 className="w-6 h-6 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
          <span>Done</span>
        </button>

        <button
          type="button"
          onClick={() => onLater && onLater(routine)}
          className="min-h-[56px] w-full px-5 py-3.5 rounded-2xl bg-elderBlue-100 hover:bg-elderBlue-200 border-2 border-elderBlue-300 text-elderBlue-950 font-bold text-xl flex items-center justify-center gap-2 transition-colors focus:outline-none focus:ring-4 focus:ring-elderBlue-300"
        >
          <Clock className="w-6 h-6 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
          <span>Later</span>
        </button>
      </div>
    </section>
  );
};

export default RoutineNudgeCard;
