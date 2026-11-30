import React, { useState, useEffect } from 'react';
import { Pill, Check, Clock, AlertTriangle } from 'lucide-react';
import { predictMedicineRunOut } from '../../utils/medicinePrediction.js';

export const MedicationReminderCard = ({
  medication = {
    id: 'med-1',
    name: 'Blood Pressure Tablet (Lisinopril)',
    dosage: '10mg with breakfast',
    time: '8:00 AM',
    taken: false,
  },
  onToggleTaken,
}) => {
  const [isTaken, setIsTaken] = useState(medication.taken || false);

  useEffect(() => {
    setIsTaken(Boolean(medication.taken));
  }, [medication.taken]);

  const prediction = predictMedicineRunOut(medication);

  const handleToggle = () => {
    const nextState = !isTaken;
    setIsTaken(nextState);
    if (onToggleTaken) {
      onToggleTaken(medication.id, nextState);
    }
  };

  return (
    <div className="bg-[var(--card)] rounded-[var(--radius)] p-[var(--space-3)] sm:p-[var(--space-4)] shadow-[var(--shadow)] min-w-0">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-[var(--space-3)] min-w-0">
        <div className="flex items-start gap-[var(--space-2)] sm:gap-[var(--space-3)] min-w-0 w-full sm:flex-1">
          <div className="p-3 sm:p-3.5 rounded-2xl bg-[var(--meds-bg)] text-[var(--meds-text)] flex-shrink-0">
            <Pill className="w-7 h-7 sm:w-8 sm:h-8 stroke-[2.5]" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[var(--meds-text)] text-[18px] font-semibold">
              <Clock className="w-5 h-5 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
              <span>{medication.time}</span>
              {medication.schedule_type === 'as_needed' && (
                <span className="text-[18px] font-bold px-3 py-0.5 rounded-full bg-[var(--meds-bg)] text-[var(--meds-text)]">
                  As needed
                </span>
              )}
            </div>
            <h3 className="text-[22px] font-bold text-[var(--text)] mt-1 break-words leading-snug">
              {medication.name}
            </h3>
            <p className="text-[18px] text-[var(--text-muted)] font-medium mt-1 break-words">
              {medication.dosage}
            </p>
            {prediction.canPredict && prediction.shouldAlert && (
              <p className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[18px] font-bold bg-[var(--family-bg)] text-[var(--family-text)]">
                <AlertTriangle className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
                <span>Low stock: {prediction.message}</span>
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggle}
          aria-pressed={isTaken}
          className={`w-full sm:w-auto min-h-[60px] px-5 sm:px-6 py-3 rounded-2xl font-bold text-[20px] flex items-center justify-center gap-2.5 transition-transform duration-100 active:scale-[0.97] flex-shrink-0 ${
            isTaken
              ? 'bg-[var(--meds-strong)] text-white shadow-[var(--shadow)]'
              : 'bg-[var(--meds-bg)] text-[var(--meds-text)] border-2 border-[var(--meds-strong)]'
          }`}
        >
          <Check className="w-6 h-6 stroke-[3] flex-shrink-0" aria-hidden="true" />
          <span>{isTaken ? 'Taken' : 'Mark as Taken'}</span>
        </button>
      </div>
    </div>
  );
};

export default MedicationReminderCard;

