import React from 'react';
import { Bell, CheckCircle2, Clock } from 'lucide-react';

export const RoutineNudgeCard = ({ routine, onDone, onLater }) => {
  if (!routine) return null;

  return (
    <section
      aria-label="Routine reminder"
      className="bg-[var(--card)] rounded-[var(--radius)] p-[var(--space-3)] sm:p-[var(--space-4)] shadow-[var(--shadow)] space-y-[var(--space-3)] min-w-0"
    >
      <div className="flex items-start gap-[var(--space-2)] min-w-0">
        <div className="p-3 bg-[var(--meds-bg)] text-[var(--meds-text)] rounded-2xl flex-shrink-0">
          <Bell className="w-7 h-7 stroke-[2.5]" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[18px] font-bold uppercase tracking-wider text-[var(--meds-text)]">
            Daily Routine Reminder
          </p>
          <h3 className="text-[24px] sm:text-[28px] font-extrabold text-[var(--text)] break-words mt-0.5 leading-tight">
            {routine.title}
          </h3>
          {routine.scheduled_time && (
            <p className="text-[18px] font-semibold text-[var(--text-muted)] mt-1">
              Scheduled for {routine.scheduled_time}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-[var(--space-2)]">
        <button
          type="button"
          onClick={() => onDone && onDone(routine)}
          className="min-h-[56px] w-full px-5 py-3.5 rounded-2xl bg-[var(--meds-strong)] text-white font-extrabold text-[20px] flex items-center justify-center gap-2 shadow-[var(--shadow)] transition-transform duration-100 active:scale-[0.97]"
        >
          <CheckCircle2 className="w-6 h-6 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
          <span>Done</span>
        </button>

        <button
          type="button"
          onClick={() => onLater && onLater(routine)}
          className="min-h-[56px] w-full px-5 py-3.5 rounded-2xl bg-[var(--meds-bg)] border-2 border-[var(--meds-strong)] text-[var(--meds-text)] font-bold text-[20px] flex items-center justify-center gap-2 transition-transform duration-100 active:scale-[0.97]"
        >
          <Clock className="w-6 h-6 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
          <span>Later</span>
        </button>
      </div>
    </section>
  );
};

export default RoutineNudgeCard;
