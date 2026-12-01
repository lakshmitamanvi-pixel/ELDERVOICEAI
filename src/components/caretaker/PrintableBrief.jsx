import React from 'react';
import { suggestQuestions } from '../../utils/doctorBriefBuilder.js';

export const BRIEF_DISCLAIMER =
  "Generated from app logs. 'Confirmed' means the dose was confirmed in the app, not verified ingestion. Counts and trends only: not a medical assessment.";

const TIME_SLOT_LABELS = [
  { key: 'morning', label: 'Morning (05:00–11:59)' },
  { key: 'afternoon', label: 'Afternoon (12:00–16:59)' },
  { key: 'evening', label: 'Evening (17:00–21:59)' },
  { key: 'night', label: 'Night (22:00–04:59)' },
];

export const PrintableBrief = ({
  brief,
  notes = {},
  seniorName = 'Senior',
  generatedDateIST = '',
}) => {
  if (!brief) return null;

  const suggested = suggestQuestions(brief);
  const customQuestions = Array.isArray(notes.doctor_questions_custom)
    ? notes.doctor_questions_custom.filter(Boolean)
    : [];
  const observations = notes.caregiver_observations || '';
  const knownConditions = notes.known_conditions_text || '';
  const seniorAge = notes.senior_age;

  return (
    <article
      id="doctor-brief-printable"
      className="brief-printable bg-white text-black border-2 border-elderBlue-200 rounded-2xl p-5 sm:p-8 space-y-4 text-base leading-snug"
    >
      {/* Header */}
      <header className="brief-section border-b-2 border-black pb-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl sm:text-2xl font-extrabold text-black">
            Care summary for {seniorName}
            {seniorAge ? ` (Age ${seniorAge})` : ''}
          </h2>
          <span className="text-sm font-semibold text-black">
            Generated: {generatedDateIST || brief.period.end}
          </span>
        </div>
        <p className="text-sm font-semibold text-black mt-1">
          Period: {brief.period.start} to {brief.period.end} ({brief.period.days} days) &middot;{' '}
          Based on {brief.data_quality.days_with_any_data} days of logged data.
        </p>
        <p className="text-xs font-bold uppercase tracking-wide text-black mt-1">
          Contains health information. Share only with the treating doctor.
        </p>
      </header>

      {/* 1. Key flags */}
      <section className="brief-section border-b border-gray-300 pb-3">
        <h3 className="text-base font-extrabold uppercase tracking-wide mb-1.5">Key flags</h3>
        {brief.flags.length === 0 ? (
          <p className="text-sm">No automated flags for this period.</p>
        ) : (
          <ul className="list-disc pl-5 space-y-0.5 text-sm">
            {brief.flags.map((flag, idx) => (
              <li key={idx}>{flag}</li>
            ))}
          </ul>
        )}
      </section>

      {/* 2. Medicine adherence */}
      <section className="brief-section border-b border-gray-300 pb-3 space-y-2.5">
        <h3 className="text-base font-extrabold uppercase tracking-wide">Medicine adherence</h3>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm font-semibold">
          <span>
            Overall:{' '}
            {brief.adherence.overall_pct !== null ? `${brief.adherence.overall_pct}%` : 'N/A'}
          </span>
          <span>Scheduled: {brief.adherence.scheduled}</span>
          <span>Confirmed: {brief.adherence.confirmed}</span>
          <span>Missed: {brief.adherence.missed}</span>
          {brief.vs_previous.available && (
            <span>
              vs previous {brief.period.days}d:{' '}
              {brief.vs_previous.overall_delta_pts >= 0
                ? `+${brief.vs_previous.overall_delta_pts}`
                : brief.vs_previous.overall_delta_pts}{' '}
              pts
            </span>
          )}
        </div>

        {/* Per medicine table */}
        {brief.adherence.by_med.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-black">
                  <th className="py-1 pr-3 font-bold">Medicine</th>
                  <th className="py-1 px-2 font-bold">Scheduled</th>
                  <th className="py-1 px-2 font-bold">Confirmed</th>
                  <th className="py-1 pl-2 font-bold">Adherence</th>
                </tr>
              </thead>
              <tbody>
                {brief.adherence.by_med.map((m) => (
                  <tr key={m.name} className="border-b border-gray-200">
                    <td className="py-1 pr-3 font-medium">{m.name}</td>
                    <td className="py-1 px-2">{m.scheduled}</td>
                    <td className="py-1 px-2">{m.confirmed}</td>
                    <td className="py-1 pl-2 font-semibold">
                      {m.pct !== null ? `${m.pct}%` : 'N/A'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Weekly mini-bars (plain CSS + explicit numbers) */}
        <div>
          <p className="text-xs font-bold uppercase tracking-wide mb-1">Weekly trend</p>
          {!brief.data_quality.sufficient ? (
            <p className="text-sm">Not enough data for trends.</p>
          ) : (
            <div className="space-y-1">
              {brief.adherence.by_week.map((w) => {
                const pctVal = w.pct ?? 0;
                return (
                  <div key={w.week_start} className="flex items-center gap-2 text-xs">
                    <span className="w-24 flex-shrink-0 font-mono">{w.week_start}</span>
                    <div
                      className="flex-1 h-3 border border-black bg-white"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full bg-black"
                        style={{ width: `${Math.max(0, Math.min(100, pctVal))}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-semibold flex-shrink-0">
                      {w.pct !== null ? `${w.pct}%` : 'N/A'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Time-of-day breakdown */}
        <div>
          <p className="text-xs font-bold uppercase tracking-wide mb-1">By time of day</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {TIME_SLOT_LABELS.map(({ key, label }) => {
              const slot = brief.adherence.by_time_of_day[key] || { scheduled: 0, pct: null };
              return (
                <div key={key} className="border border-gray-400 p-1.5 rounded">
                  <div className="font-bold">{label}</div>
                  <div>
                    {slot.pct !== null ? `${slot.pct}%` : 'N/A'} ({slot.scheduled} sched.)
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Safety events (SOS) */}
      <section className="brief-section border-b border-gray-300 pb-3">
        <h3 className="text-base font-extrabold uppercase tracking-wide mb-1">
          Safety events (SOS)
        </h3>
        <p className="text-sm">
          Total SOS triggers: <strong>{brief.sos.count}</strong> &middot; Unresolved:{' '}
          <strong>{brief.sos.unresolved_count}</strong>
        </p>
        {brief.sos.events.length > 0 && (
          <ul className="list-disc pl-5 mt-1 text-xs space-y-0.5">
            {brief.sos.events.map((ev, idx) => (
              <li key={idx}>
                {ev.date} at {ev.time} IST — {ev.resolved ? 'Resolved' : 'Unresolved'}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 4. Routines */}
      <section className="brief-section border-b border-gray-300 pb-3">
        <h3 className="text-base font-extrabold uppercase tracking-wide mb-1">Routines</h3>
        <p className="text-sm">
          Scheduled: <strong>{brief.routines.scheduled}</strong> &middot; Done:{' '}
          <strong>{brief.routines.done}</strong> &middot; Missed:{' '}
          <strong>{brief.routines.missed}</strong>
        </p>
      </section>

      {/* 5. Activity */}
      <section className="brief-section border-b border-gray-300 pb-3">
        <h3 className="text-base font-extrabold uppercase tracking-wide mb-1">Activity</h3>
        <p className="text-sm">
          Active days: <strong>{brief.activity.active_days}</strong> &middot; Avg. interactions per
          active day: <strong>{brief.activity.avg_interactions_per_active_day}</strong>
        </p>
        {brief.patterns.repeat_flags.length > 0 && (
          <p className="text-xs mt-1">
            Repeated questions flagged:{' '}
            {brief.patterns.repeat_flags
              .map((r) => `${r.label} (${r.days_flagged}d)`)
              .join(', ')}
          </p>
        )}
      </section>

      {/* 6. Stock */}
      <section className="brief-section border-b border-gray-300 pb-3">
        <h3 className="text-base font-extrabold uppercase tracking-wide mb-1">Stock</h3>
        {brief.stock.low.length === 0 ? (
          <p className="text-sm">No low-stock medicines.</p>
        ) : (
          <ul className="list-disc pl-5 text-sm space-y-0.5">
            {brief.stock.low.map((item) => (
              <li key={item.name}>
                {item.name}: {item.days_left} day(s) remaining
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 7. Suggested questions + Caregiver's custom questions */}
      <section className="brief-section border-b border-gray-300 pb-3">
        <h3 className="text-base font-extrabold uppercase tracking-wide mb-1">
          Questions for the doctor
        </h3>
        <ul className="list-disc pl-5 text-sm space-y-0.5">
          {suggested.map((q, idx) => (
            <li key={`s-${idx}`}>{q}</li>
          ))}
          {customQuestions.map((q, idx) => (
            <li key={`c-${idx}`}>
              <span className="font-semibold">[Caregiver]</span> {q}
            </li>
          ))}
        </ul>
      </section>

      {/* 8. Caregiver observations */}
      <section className="brief-section border-b border-gray-300 pb-3">
        <h3 className="text-base font-extrabold uppercase tracking-wide mb-1">
          Caregiver observations
        </h3>
        <p className="text-sm whitespace-pre-wrap">
          {observations || 'None recorded.'}
        </p>
      </section>

      {/* 9. Known conditions (as typed) */}
      <section className="brief-section pb-3">
        <h3 className="text-base font-extrabold uppercase tracking-wide mb-1">
          Known conditions (as typed)
        </h3>
        <p className="text-sm">{knownConditions || 'None recorded.'}</p>
      </section>

      {/* Footer disclaimer */}
      <footer className="brief-print-footer border-t-2 border-black pt-2 text-xs text-black">
        {BRIEF_DISCLAIMER}
      </footer>
    </article>
  );
};

export default PrintableBrief;
