import React, { useState } from 'react';
import { Clock, Plus, Pencil, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import { WEEKDAY_LABELS } from '../../utils/medicinePrediction.js';
import { getRoutineTodayStatus, validateRoutine } from '../../utils/routineSchedule.js';

const STATUS_BADGE = {
  done: 'bg-emeraldSuccess-100 text-emeraldSuccess-900 border-emeraldSuccess-400',
  pending: 'bg-elderBlue-100 text-elderBlue-900 border-elderBlue-300',
  missed: 'bg-amber-100 text-amber-950 border-amber-400',
};

function formatDaysLabel(days) {
  if (!Array.isArray(days) || days.length === 0) return 'Every day';
  return days.map((d) => WEEKDAY_LABELS[d] ?? '').filter(Boolean).join(', ');
}

export const DailyRoutinesManager = ({
  routines = [],
  routineLogs = [],
  onSaveRoutine,
  onDeleteRoutine,
}) => {
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [voiceText, setVoiceText] = useState('');
  const [times, setTimes] = useState(['08:00']);
  const [days, setDays] = useState([]);
  const [active, setActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setShowForm(false);
    setTitle('');
    setVoiceText('');
    setTimes(['08:00']);
    setDays([]);
    setActive(true);
    setFormError('');
  };

  const openCreateForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (routine) => {
    setEditingId(routine.id);
    setTitle(routine.title || '');
    setVoiceText(routine.voice_text || '');
    setTimes(Array.isArray(routine.times) && routine.times.length > 0 ? [...routine.times] : ['08:00']);
    setDays(Array.isArray(routine.days) ? [...routine.days] : []);
    setActive(routine.active !== false);
    setFormError('');
    setShowForm(true);
  };

  const handleToggleDay = (dayIdx) => {
    setDays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx].sort((a, b) => a - b)
    );
  };

  const handleTimeChange = (idx, value) => {
    setTimes((prev) => prev.map((t, i) => (i === idx ? value : t)));
  };

  const handleAddTime = () => {
    if (times.length >= 3) return;
    setTimes((prev) => [...prev, '12:00']);
  };

  const handleRemoveTime = (idx) => {
    if (times.length <= 1) return;
    setTimes((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const payload = {
      ...(editingId ? { id: editingId } : {}),
      title,
      voice_text: voiceText,
      times,
      days,
      active,
    };

    const check = validateRoutine(payload, routines);
    if (!check.valid) {
      setFormError(check.errors.join(' '));
      return;
    }

    setIsSaving(true);
    try {
      await onSaveRoutine?.(payload);
      resetForm();
    } catch (err) {
      setFormError(err?.message || 'Could not save routine.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (routine) => {
    await onSaveRoutine?.({
      ...routine,
      active: routine.active === false,
    });
  };

  return (
    <section
      aria-labelledby="daily-routines-heading"
      className="bg-white border-3 border-elderBlue-100 rounded-3xl p-4 sm:p-6 shadow-sm space-y-4 min-w-0"
    >
      <div className="flex flex-col gap-3 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2.5 bg-elderBlue-100 text-elderBlue-900 rounded-2xl flex-shrink-0">
            <Clock className="w-6 h-6 stroke-[2.5]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3
              id="daily-routines-heading"
              className="text-xl sm:text-2xl font-extrabold text-elderBlue-950 break-words"
            >
              Daily routines
            </h3>
            <p className="text-sm sm:text-base font-medium text-elderBlue-700 break-words">
              Gentle spoken reminders during the day ({routines.length}/12).
            </p>
          </div>
        </div>

        {!showForm && (
          <button
            type="button"
            onClick={openCreateForm}
            disabled={routines.length >= 12}
            className="min-h-[48px] w-full px-4 py-2.5 rounded-2xl bg-elderBlue-800 hover:bg-elderBlue-900 text-warmWhite font-bold text-base flex items-center justify-center gap-2 transition-colors disabled:opacity-50 focus:outline-none focus:ring-4 focus:ring-elderBlue-300"
          >
            <Plus className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
            <span>Add routine</span>
          </button>
        )}
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-2xl bg-warmWhite-paper border-2 border-elderBlue-200 space-y-4 min-w-0"
        >
          <h4 className="text-lg font-extrabold text-elderBlue-950">
            {editingId ? 'Edit routine' : 'New routine'}
          </h4>

          {formError && (
            <div className="p-3 rounded-xl bg-crimsonAlert-50 border border-crimsonAlert-300 text-crimsonAlert-950 font-semibold text-base flex items-start gap-2 min-w-0">
              <AlertCircle className="w-5 h-5 text-crimsonAlert-700 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <span className="break-words">{formError}</span>
            </div>
          )}

          <div className="space-y-1.5 min-w-0">
            <label htmlFor="routine-title" className="block text-base font-bold text-elderBlue-950">
              Title (1-60 chars)
            </label>
            <input
              id="routine-title"
              type="text"
              maxLength={60}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Morning walk"
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border-2 border-elderBlue-200 bg-white text-base text-elderBlue-950 focus:outline-none focus:ring-4 focus:ring-elderBlue-300"
            />
          </div>

          <div className="space-y-2 min-w-0">
            <span className="block text-base font-bold text-elderBlue-950">
              Times (1-3 daily times)
            </span>
            <div className="flex flex-col gap-2 min-w-0">
              {times.map((t, idx) => (
                <div key={idx} className="flex flex-col gap-2 min-w-0">
                  <input
                    type="time"
                    value={t}
                    onChange={(e) => handleTimeChange(idx, e.target.value)}
                    aria-label={`Routine time ${idx + 1}`}
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border-2 border-elderBlue-200 bg-white text-base text-elderBlue-950 focus:outline-none focus:ring-4 focus:ring-elderBlue-300"
                  />
                  {times.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveTime(idx)}
                      className="min-h-[48px] w-full px-3 py-2 rounded-xl border-2 border-elderBlue-200 bg-white hover:bg-elderBlue-50 text-elderBlue-900 font-bold text-base"
                    >
                      Remove time {idx + 1}
                    </button>
                  )}
                </div>
              ))}
              {times.length < 3 && (
                <button
                  type="button"
                  onClick={handleAddTime}
                  className="min-h-[48px] w-full px-3 py-2 rounded-xl border-2 border-dashed border-elderBlue-300 bg-white hover:bg-elderBlue-50 text-elderBlue-900 font-bold text-base"
                >
                  + Add another time
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2 min-w-0">
            <span className="block text-base font-bold text-elderBlue-950">
              Days (leave unchecked for every day)
            </span>
            <div className="flex flex-wrap gap-2 min-w-0">
              {WEEKDAY_LABELS.map((label, idx) => {
                const checked = days.includes(idx);
                return (
                  <label
                    key={label}
                    className={`min-h-[48px] px-3.5 py-2 rounded-xl border-2 font-bold text-base flex items-center gap-2 cursor-pointer ${
                      checked
                        ? 'bg-elderBlue-800 text-white border-elderBlue-900'
                        : 'bg-white text-elderBlue-950 border-elderBlue-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleDay(idx)}
                      className="w-5 h-5"
                    />
                    <span>{label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5 min-w-0">
            <label htmlFor="routine-voice-text" className="block text-base font-bold text-elderBlue-950">
              Voice prompt (optional, max 15 words)
            </label>
            <input
              id="routine-voice-text"
              type="text"
              value={voiceText}
              onChange={(e) => setVoiceText(e.target.value)}
              placeholder="It's time for your morning walk."
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border-2 border-elderBlue-200 bg-white text-base text-elderBlue-950 focus:outline-none focus:ring-4 focus:ring-elderBlue-300"
            />
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[48px] w-full px-4 py-2.5 rounded-2xl bg-emeraldSuccess-700 hover:bg-emeraldSuccess-800 text-white font-bold text-base disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : editingId ? 'Save changes' : 'Save routine'}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[48px] w-full px-4 py-2.5 rounded-2xl border-2 border-elderBlue-200 bg-white hover:bg-elderBlue-50 text-elderBlue-950 font-bold text-base"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {routines.length === 0 ? (
        <p className="text-base font-medium text-elderBlue-700 bg-warmWhite-paper p-4 rounded-2xl border border-elderBlue-100 break-words">
          No daily routines added yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-3 min-w-0">
          {routines.map((routine) => {
            const status = getRoutineTodayStatus(routine, routineLogs);
            const isActive = routine.active !== false;

            return (
              <li
                key={routine.id}
                className="flex flex-col gap-3 p-4 rounded-2xl bg-warmWhite-paper border-2 border-elderBlue-200 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <h4 className="text-lg font-extrabold text-elderBlue-950 break-words">
                    {routine.title}
                  </h4>
                  <span
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-bold border capitalize ${
                      STATUS_BADGE[status] || STATUS_BADGE.pending
                    }`}
                  >
                    {status === 'done' && <CheckCircle2 className="w-4 h-4" aria-hidden="true" />}
                    <span>{status}</span>
                  </span>
                </div>

                <p className="text-base font-semibold text-elderBlue-800 break-words">
                  {(routine.times || []).join(', ')} · {formatDaysLabel(routine.days)}
                </p>

                <div className="flex flex-col gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(routine)}
                    className={`min-h-[48px] w-full px-4 py-2 rounded-xl border-2 font-bold text-base transition-colors ${
                      isActive
                        ? 'bg-emeraldSuccess-50 border-emeraldSuccess-400 text-emeraldSuccess-950'
                        : 'bg-white border-elderBlue-200 text-elderBlue-800'
                    }`}
                  >
                    {isActive ? 'Active: On' : 'Active: Paused'}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditForm(routine)}
                    className="min-h-[48px] w-full px-4 py-2 rounded-xl border-2 border-elderBlue-200 bg-white hover:bg-elderBlue-50 text-elderBlue-950 font-bold text-base flex items-center justify-center gap-2"
                  >
                    <Pencil className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteRoutine && onDeleteRoutine(routine.id)}
                    className="min-h-[48px] w-full px-4 py-2 rounded-xl border-2 border-crimsonAlert-200 bg-white hover:bg-crimsonAlert-50 text-crimsonAlert-900 font-bold text-base flex items-center justify-center gap-2"
                  >
                    <Trash2 className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default DailyRoutinesManager;
