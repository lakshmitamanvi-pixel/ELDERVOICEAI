import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Printer, Eye, EyeOff, Plus, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import { buildBrief } from '../../utils/doctorBriefBuilder.js';
import { addDaysToISTDate, getISTParts } from '../../utils/medicinePrediction.js';
import {
  MAX_CONDITIONS_LENGTH,
  MAX_CUSTOM_QUESTIONS,
  MAX_OBSERVATIONS_LENGTH,
  MAX_QUESTION_LENGTH,
} from '../../utils/briefNotes.js';
import { getBriefNotes, saveBriefNotes } from '../../services/briefNotesService.js';
import { fetchBriefCollections } from '../../services/briefDataService.js';
import PrintableBrief from './PrintableBrief.jsx';

const RANGE_OPTIONS = [7, 14, 30, 90];

export const DoctorBriefPanel = ({ medications = [], profile = null }) => {
  const [days, setDays] = useState(30);
  const [collections, setCollections] = useState({
    dose_logs: [],
    routine_logs: [],
    routines: [],
    sos_events: [],
    activity_events: [],
    caregiver_flags: [],
  });
  const [isLoadingData, setIsLoadingData] = useState(true);

  // Caregiver brief_notes/primary state
  const [observations, setObservations] = useState('');
  const [customQuestions, setCustomQuestions] = useState([]);
  const [newQuestion, setNewQuestion] = useState('');
  const [seniorAge, setSeniorAge] = useState('');
  const [knownConditions, setKnownConditions] = useState('');
  const [saveState, setSaveState] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'
  const [saveError, setSaveError] = useState('');

  const [showPreview, setShowPreview] = useState(false);
  const hasLoadedNotesRef = useRef(false);
  const saveTimerRef = useRef(null);

  const todayIST = getISTParts(new Date()).dateStr;
  const endDateIST = addDaysToISTDate(todayIST, -1); // Ending yesterday IST

  useEffect(() => {
    let active = true;
    setIsLoadingData(true);
    Promise.all([fetchBriefCollections(), getBriefNotes()])
      .then(([cols, notes]) => {
        if (!active) return;
        setCollections(cols);
        setObservations(notes.caregiver_observations || '');
        setCustomQuestions(Array.isArray(notes.doctor_questions_custom) ? notes.doctor_questions_custom : []);
        setSeniorAge(notes.senior_age !== null && notes.senior_age !== undefined ? String(notes.senior_age) : '');
        setKnownConditions(notes.known_conditions_text || '');
        hasLoadedNotesRef.current = true;
        setSaveState('saved');
      })
      .finally(() => {
        if (active) setIsLoadingData(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Auto-save brief_notes/primary when edited
  useEffect(() => {
    if (!hasLoadedNotesRef.current) return;

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    setSaveState('saving');
    setSaveError('');

    saveTimerRef.current = setTimeout(async () => {
      try {
        await saveBriefNotes({
          caregiver_observations: observations,
          doctor_questions_custom: customQuestions,
          senior_age: seniorAge === '' ? null : Number(seniorAge),
          known_conditions_text: knownConditions,
        });
        setSaveState('saved');
      } catch (err) {
        setSaveState('error');
        setSaveError(err?.message || 'Could not save notes.');
      }
    }, 400);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [observations, customQuestions, seniorAge, knownConditions]);

  const brief = useMemo(() => {
    return buildBrief(
      {
        medications,
        ...collections,
      },
      { endDateIST, days }
    );
  }, [medications, collections, endDateIST, days]);

  const seniorName =
    profile?.preferredName || profile?.fullName || 'Senior';

  const handleAddCustomQuestion = () => {
    const trimmed = newQuestion.trim().slice(0, MAX_QUESTION_LENGTH);
    if (!trimmed || customQuestions.length >= MAX_CUSTOM_QUESTIONS) return;
    setCustomQuestions((prev) => [...prev, trimmed]);
    setNewQuestion('');
  };

  const handleRemoveCustomQuestion = (idx) => {
    setCustomQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handlePrint = () => {
    if (!showPreview) {
      setShowPreview(true);
      setTimeout(() => {
        window.print();
      }, 60);
    } else {
      window.print();
    }
  };

  const notesForPrint = {
    caregiver_observations: observations,
    doctor_questions_custom: customQuestions,
    senior_age: seniorAge === '' ? null : Number(seniorAge),
    known_conditions_text: knownConditions,
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Editor & Controls (hidden on print) */}
      <section
        aria-labelledby="doctor-brief-heading"
        className="no-print bg-white border-3 border-elderBlue-200 rounded-3xl p-4 sm:p-6 shadow-sm space-y-5 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="doctor-brief-heading"
              className="text-2xl font-extrabold text-elderBlue-950 flex items-center gap-2"
            >
              <FileText className="w-6 h-6 text-elderBlue-700 flex-shrink-0" aria-hidden="true" />
              <span>Doctor visit brief</span>
            </h2>
            <p className="text-base text-elderBlue-700 font-medium mt-1">
              Based on {brief.data_quality.days_with_any_data} days of logged data.
              {!isLoadingData && !brief.data_quality.sufficient && (
                <span className="ml-2 font-bold text-crimsonAlert-700">
                  Not enough data for trends
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 text-base font-bold flex-shrink-0">
            {saveState === 'saving' && (
              <span className="text-elderBlue-600">Saving...</span>
            )}
            {saveState === 'saved' && (
              <span className="text-emeraldSuccess-700 flex items-center gap-1">
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                Saved
              </span>
            )}
            {saveState === 'error' && (
              <span className="text-crimsonAlert-700 flex items-center gap-1">
                <AlertCircle className="w-5 h-5" aria-hidden="true" />
                {saveError}
              </span>
            )}
          </div>
        </div>

        {/* Range selector */}
        <div className="space-y-2">
          <span className="block text-base font-bold text-elderBlue-950">
            Summary period (ending {endDateIST} IST)
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setDays(opt)}
                className={`min-h-[48px] px-4 py-2 rounded-2xl font-bold text-base border-2 transition-all focus:outline-none focus:ring-4 ${
                  days === opt
                    ? 'bg-elderBlue-800 text-warmWhite border-elderBlue-800 focus:ring-elderBlue-300'
                    : 'bg-warmWhite-paper text-elderBlue-950 border-elderBlue-200 hover:bg-elderBlue-50 focus:ring-elderBlue-300'
                }`}
              >
                Last {opt} days
              </button>
            ))}
          </div>
        </div>

        {/* Single-column mobile-safe editor */}
        <div className="space-y-4">
          {/* Senior Age */}
          <div>
            <label
              htmlFor="brief-senior-age"
              className="block text-base font-bold text-elderBlue-950 mb-1"
            >
              Senior age (optional, 1–120)
            </label>
            <input
              id="brief-senior-age"
              type="number"
              min={1}
              max={120}
              value={seniorAge}
              onChange={(e) => setSeniorAge(e.target.value)}
              placeholder="e.g., 78"
              className="w-full min-h-[48px] px-4 py-2 rounded-2xl border-2 border-elderBlue-200 bg-warmWhite-paper text-base text-elderBlue-950"
            />
          </div>

          {/* Known conditions (verbatim) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="brief-known-conditions"
                className="text-base font-bold text-elderBlue-950"
              >
                Known conditions (shown verbatim)
              </label>
              <span className="text-sm text-elderBlue-700 font-semibold">
                {knownConditions.length}/{MAX_CONDITIONS_LENGTH}
              </span>
            </div>
            <input
              id="brief-known-conditions"
              type="text"
              maxLength={MAX_CONDITIONS_LENGTH}
              value={knownConditions}
              onChange={(e) => setKnownConditions(e.target.value.slice(0, MAX_CONDITIONS_LENGTH))}
              placeholder="e.g., Hypertension, Type 2 Diabetes"
              className="w-full min-h-[48px] px-4 py-2 rounded-2xl border-2 border-elderBlue-200 bg-warmWhite-paper text-base text-elderBlue-950"
            />
          </div>

          {/* Caregiver observations */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="brief-observations"
                className="text-base font-bold text-elderBlue-950"
              >
                Caregiver observations
              </label>
              <span className="text-sm text-elderBlue-700 font-semibold">
                {observations.length}/{MAX_OBSERVATIONS_LENGTH}
              </span>
            </div>
            <textarea
              id="brief-observations"
              rows={3}
              maxLength={MAX_OBSERVATIONS_LENGTH}
              value={observations}
              onChange={(e) => setObservations(e.target.value.slice(0, MAX_OBSERVATIONS_LENGTH))}
              placeholder="Notes you would like to share with the doctor..."
              className="w-full px-4 py-3 rounded-2xl border-2 border-elderBlue-200 bg-warmWhite-paper text-base text-elderBlue-950"
            />
          </div>

          {/* Custom questions (up to 5) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="brief-new-question"
                className="text-base font-bold text-elderBlue-950"
              >
                Your questions for the doctor ({customQuestions.length}/{MAX_CUSTOM_QUESTIONS})
              </label>
              <span className="text-sm text-elderBlue-700 font-semibold">
                {newQuestion.length}/{MAX_QUESTION_LENGTH}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="brief-new-question"
                type="text"
                maxLength={MAX_QUESTION_LENGTH}
                value={newQuestion}
                onChange={(e) => setNewQuestion(e.target.value.slice(0, MAX_QUESTION_LENGTH))}
                placeholder="Add a question for the doctor..."
                disabled={customQuestions.length >= MAX_CUSTOM_QUESTIONS}
                className="flex-1 min-w-0 min-h-[48px] px-4 py-2 rounded-2xl border-2 border-elderBlue-200 bg-warmWhite-paper text-base text-elderBlue-950 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={handleAddCustomQuestion}
                disabled={
                  !newQuestion.trim() || customQuestions.length >= MAX_CUSTOM_QUESTIONS
                }
                className="min-h-[48px] px-5 py-2 rounded-2xl bg-elderBlue-800 hover:bg-elderBlue-700 disabled:opacity-50 text-warmWhite font-bold text-base flex items-center justify-center gap-2 transition-all"
              >
                <Plus className="w-5 h-5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            {customQuestions.length > 0 && (
              <ul className="space-y-2 pt-1">
                {customQuestions.map((q, idx) => (
                  <li
                    key={idx}
                    className="flex items-center justify-between gap-2 bg-warmWhite-paper border-2 border-elderBlue-100 rounded-2xl px-4 py-2"
                  >
                    <span className="text-base text-elderBlue-950 break-words min-w-0 flex-1">
                      {q}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomQuestion(idx)}
                      aria-label={`Remove question ${idx + 1}`}
                      className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-crimsonAlert-700 hover:bg-crimsonAlert-50 flex-shrink-0"
                    >
                      <Trash2 className="w-5 h-5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={() => setShowPreview((p) => !p)}
            className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl border-2 border-elderBlue-800 bg-white hover:bg-elderBlue-50 text-elderBlue-950 font-bold text-base flex items-center justify-center gap-2 transition-all"
          >
            {showPreview ? (
              <>
                <EyeOff className="w-5 h-5" aria-hidden="true" />
                <span>Hide preview</span>
              </>
            ) : (
              <>
                <Eye className="w-5 h-5" aria-hidden="true" />
                <span>Preview brief</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-elderBlue-800 hover:bg-elderBlue-700 text-warmWhite font-bold text-base flex items-center justify-center gap-2 transition-all"
          >
            <Printer className="w-5 h-5" aria-hidden="true" />
            <span>Print / Save as PDF</span>
          </button>
        </div>
      </section>

      {/* Rendered only in preview / print */}
      {showPreview && (
        <PrintableBrief
          brief={brief}
          notes={notesForPrint}
          seniorName={seniorName}
          generatedDateIST={todayIST}
        />
      )}
    </div>
  );
};

export default DoctorBriefPanel;
