import {
  addDaysToISTDate,
  diffISTDays,
  getISTParts,
  getWeekdayOfISTDate,
  istDateTimeToUTC,
  normalizeMedicine,
  predictMedicineRunOut,
} from './medicinePrediction.js';

export const ALLOWED_BRIEF_DAYS = new Set([7, 14, 30, 90]);
export const MIN_SUFFICIENT_DAYS = 7;
export const MIN_SUFFICIENT_PCT = 50;
export const SLOT_DROP_THRESHOLD_PTS = 20;
export const SLOT_MIN_SCHEDULED = 5;
export const RECENT_MISSED_WINDOW_DAYS = 7;
export const RECENT_MISSED_THRESHOLD = 3;

const TIME_SLOTS = ['morning', 'afternoon', 'evening', 'night'];
const DATE_YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function toMs(value) {
  if (!value) return NaN;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : NaN;
}

function toISTDateStr(value) {
  if (!value) return null;
  if (typeof value === 'string' && DATE_YMD_REGEX.test(value.trim())) {
    return value.trim();
  }
  const ms = toMs(value);
  if (!Number.isFinite(ms)) return null;
  return getISTParts(new Date(ms)).dateStr;
}

function calcPct(confirmed, scheduled) {
  if (!scheduled || scheduled <= 0) return null;
  return Math.round((confirmed / scheduled) * 100);
}

/**
 * Bucket a 24h HH:MM IST time string into morning/afternoon/evening/night.
 * morning 05:00-11:59, afternoon 12:00-16:59, evening 17:00-21:59, night 22:00-04:59.
 */
export function getTimeOfDayBucket(timeStr) {
  const [hhStr] = String(timeStr || '08:00').split(':');
  const hour = Number(hhStr);
  if (hour >= 5 && hour <= 11) return 'morning';
  if (hour >= 12 && hour <= 16) return 'afternoon';
  if (hour >= 17 && hour <= 21) return 'evening';
  return 'night';
}

function isMedScheduledOnDate(med, istDateStr, createdIST) {
  if (!med.active || med.schedule_type === 'as_needed') {
    return false;
  }
  if (createdIST && istDateStr < createdIST) {
    return false;
  }
  if (med.course_end_date && istDateStr > med.course_end_date) {
    return false;
  }
  if (med.schedule_type === 'daily') {
    return true;
  }
  if (med.schedule_type === 'weekdays') {
    const wd = getWeekdayOfISTDate(istDateStr);
    return Array.isArray(med.weekdays) && med.weekdays.includes(wd);
  }
  if (med.schedule_type === 'every_n_days') {
    const interval = Math.max(1, Number(med.interval_days) || 1);
    const anchorIST =
      toISTDateStr(med.stock_updated_at || med.created_at || med.createdAt) || istDateStr;
    const delta = diffISTDays(anchorIST, istDateStr);
    return delta >= 0 && delta % interval === 0;
  }
  return false;
}

function isTimestampInWindow(isoOrDate, startMs, endMs) {
  const ms = toMs(isoOrDate);
  return Number.isFinite(ms) && ms >= startMs && ms < endMs;
}

function addISTDayIfInWindow(set, isoOrDate, startDate, endDate) {
  const day = toISTDateStr(isoOrDate);
  if (day && day >= startDate && day <= endDate) {
    set.add(day);
  }
}

function computeWindowAdherence(medications, doseLogs, startDate, endDate, days) {
  const windowStartMs = istDateTimeToUTC(startDate, '00:00').getTime();
  const windowEndMs = istDateTimeToUTC(addDaysToISTDate(endDate, 1), '00:00').getTime();

  const normalizedMeds = medications.map((raw) => ({
    ...normalizeMedicine(raw),
    id: raw.id || raw.name,
    createdIST: toISTDateStr(raw.created_at ?? raw.createdAt),
  }));

  const scheduledSlots = [];
  const medTotals = new Map();

  for (const med of normalizedMeds) {
    if (!med.active || med.schedule_type === 'as_needed') continue;
    medTotals.set(med.id, { name: med.name, scheduled: 0, confirmed: 0 });

    for (let offset = 0; offset < days; offset++) {
      const dayIST = addDaysToISTDate(startDate, offset);
      if (!isMedScheduledOnDate(med, dayIST, med.createdIST)) continue;

      for (const timeStr of med.times_of_day) {
        const scheduledAtMs = istDateTimeToUTC(dayIST, timeStr).getTime();
        scheduledSlots.push({
          medicine_id: med.id,
          name: med.name,
          dayIST,
          weekIndex: Math.floor(offset / 7),
          bucket: getTimeOfDayBucket(timeStr),
          scheduledAtMs,
          confirmed: false,
        });
      }
    }
  }

  // Match "taken" dose_logs whose scheduled_at falls in the [startDate..endDate] IST window.
  // Logs with status "skipped" are not confirmed and therefore remain missed.
  const takenLogsInWindow = doseLogs.filter(
    (log) => log && log.status === 'taken' && isTimestampInWindow(log.scheduled_at, windowStartMs, windowEndMs)
  );

  for (const log of takenLogsInWindow) {
    const logScheduledMs = toMs(log.scheduled_at);
    const logDayIST = getISTParts(new Date(logScheduledMs)).dateStr;

    // 1. Exact medicine_id + exact scheduled_at match
    let slot = scheduledSlots.find(
      (s) => !s.confirmed && s.medicine_id === log.medicine_id && s.scheduledAtMs === logScheduledMs
    );

    // 2. Fallback: same medicine_id on the same IST day
    if (!slot && log.medicine_id) {
      slot = scheduledSlots.find(
        (s) => !s.confirmed && s.medicine_id === log.medicine_id && s.dayIST === logDayIST
      );
    }

    // 3. Fallback: match by medicine_name on the same IST day when medicine_id is omitted
    if (!slot && log.medicine_name) {
      slot = scheduledSlots.find(
        (s) => !s.confirmed && s.name === log.medicine_name && s.dayIST === logDayIST
      );
    }

    if (slot) {
      slot.confirmed = true;
    }
  }

  const slotStats = {
    morning: { scheduled: 0, confirmed: 0 },
    afternoon: { scheduled: 0, confirmed: 0 },
    evening: { scheduled: 0, confirmed: 0 },
    night: { scheduled: 0, confirmed: 0 },
  };

  const numWeeks = Math.ceil(days / 7);
  const weekBuckets = Array.from({ length: numWeeks }, (_, i) => ({
    week_start: addDaysToISTDate(startDate, i * 7),
    scheduled: 0,
    confirmed: 0,
  }));

  let totalConfirmed = 0;
  for (const slot of scheduledSlots) {
    if (slot.confirmed) totalConfirmed++;

    const medStat = medTotals.get(slot.medicine_id);
    if (medStat) {
      medStat.scheduled++;
      if (slot.confirmed) medStat.confirmed++;
    }

    slotStats[slot.bucket].scheduled++;
    if (slot.confirmed) slotStats[slot.bucket].confirmed++;

    weekBuckets[slot.weekIndex].scheduled++;
    if (slot.confirmed) weekBuckets[slot.weekIndex].confirmed++;
  }

  const totalScheduled = scheduledSlots.length;
  const overallPct = calcPct(totalConfirmed, totalScheduled);

  const by_med = Array.from(medTotals.values()).map((m) => ({
    name: m.name,
    scheduled: m.scheduled,
    confirmed: m.confirmed,
    pct: calcPct(m.confirmed, m.scheduled),
  }));

  const by_time_of_day = {};
  for (const key of TIME_SLOTS) {
    by_time_of_day[key] = {
      scheduled: slotStats[key].scheduled,
      pct: calcPct(slotStats[key].confirmed, slotStats[key].scheduled),
    };
  }

  const by_week = weekBuckets.map((w) => ({
    week_start: w.week_start,
    scheduled: w.scheduled,
    confirmed: w.confirmed,
    pct: calcPct(w.confirmed, w.scheduled),
  }));

  const recentStart = addDaysToISTDate(endDate, -(RECENT_MISSED_WINDOW_DAYS - 1));
  const effectiveRecentStart = recentStart < startDate ? startDate : recentStart;
  const missedLast7Days = scheduledSlots.filter(
    (s) => s.dayIST >= effectiveRecentStart && s.dayIST <= endDate && !s.confirmed
  ).length;

  return {
    overall_pct: overallPct,
    scheduled: totalScheduled,
    confirmed: totalConfirmed,
    missed: totalScheduled - totalConfirmed,
    by_week,
    by_med,
    by_time_of_day,
    missedLast7Days,
  };
}

function computeDataQuality(data, startDate, endDate, days) {
  const activeDates = new Set();

  for (const log of data.dose_logs || []) {
    addISTDayIfInWindow(activeDates, log?.scheduled_at, startDate, endDate);
    addISTDayIfInWindow(activeDates, log?.logged_at, startDate, endDate);
  }
  for (const log of data.routine_logs || []) {
    addISTDayIfInWindow(activeDates, log?.scheduled_at, startDate, endDate);
    addISTDayIfInWindow(activeDates, log?.logged_at, startDate, endDate);
  }
  for (const ev of data.sos_events || []) {
    addISTDayIfInWindow(activeDates, ev?.triggered_at, startDate, endDate);
  }
  for (const ev of data.activity_events || []) {
    addISTDayIfInWindow(activeDates, ev?.at, startDate, endDate);
  }
  for (const flag of data.caregiver_flags || []) {
    addISTDayIfInWindow(activeDates, flag?.date || flag?.created_at, startDate, endDate);
  }

  const daysWithAnyData = activeDates.size;
  const pctDaysWithData = Math.round((daysWithAnyData / days) * 100);
  const sufficient = daysWithAnyData >= MIN_SUFFICIENT_DAYS && pctDaysWithData >= MIN_SUFFICIENT_PCT;

  return {
    days_with_any_data: daysWithAnyData,
    pct_days_with_data: pctDaysWithData,
    sufficient,
  };
}

function buildSosSummary(sosEvents, windowStartMs, windowEndMs) {
  const events = (sosEvents || [])
    .filter((ev) => ev && isTimestampInWindow(ev.triggered_at, windowStartMs, windowEndMs))
    .sort((a, b) => toMs(a.triggered_at) - toMs(b.triggered_at))
    .map((ev) => {
      const parts = getISTParts(new Date(toMs(ev.triggered_at)));
      return {
        date: parts.dateStr,
        time: parts.timeStr,
        resolved: Boolean(ev.resolved_at),
      };
    });

  return {
    count: events.length,
    unresolved_count: events.filter((e) => !e.resolved).length,
    events,
  };
}

function buildRoutinesSummary(routines, routineLogs, startDate, endDate, days, windowStartMs, windowEndMs) {
  const logsInWindow = (routineLogs || []).filter(
    (log) => log && isTimestampInWindow(log.scheduled_at || log.logged_at, windowStartMs, windowEndMs)
  );
  const done = logsInWindow.filter((l) => l.status === 'done').length;

  const activeRoutines = (routines || []).filter((r) => r && r.active !== false);
  if (activeRoutines.length > 0) {
    let scheduled = 0;
    for (const r of activeRoutines) {
      const createdIST = toISTDateStr(r.created_at ?? r.createdAt);
      for (let offset = 0; offset < days; offset++) {
        const dayIST = addDaysToISTDate(startDate, offset);
        if (!createdIST || dayIST >= createdIST) {
          scheduled++;
        }
      }
    }
    return {
      scheduled,
      done,
      missed: Math.max(0, scheduled - done),
    };
  }

  const missed = logsInWindow.filter((l) => l.status === 'missed').length;
  return {
    scheduled: logsInWindow.length,
    done,
    missed,
  };
}

function buildActivitySummary(activityEvents, windowStartMs, windowEndMs) {
  const eventsInWindow = (activityEvents || []).filter(
    (ev) => ev && isTimestampInWindow(ev.at, windowStartMs, windowEndMs)
  );
  const activeDates = new Set(
    eventsInWindow.map((ev) => getISTParts(new Date(toMs(ev.at))).dateStr)
  );
  const activeDays = activeDates.size;
  const avg =
    activeDays === 0 ? 0 : Math.round((eventsInWindow.length / activeDays) * 10) / 10;

  return {
    active_days: activeDays,
    avg_interactions_per_active_day: avg,
  };
}

function buildPatternsSummary(caregiverFlags, startDate, endDate) {
  const byLabel = new Map();

  for (const flag of caregiverFlags || []) {
    if (!flag) continue;
    const dayIST = toISTDateStr(flag.date || flag.created_at);
    if (!dayIST || dayIST < startDate || dayIST > endDate) continue;
    const label = String(flag.label || flag.key || 'repeated question').trim();
    if (!byLabel.has(label)) {
      byLabel.set(label, new Set());
    }
    byLabel.get(label).add(dayIST);
  }

  const repeat_flags = Array.from(byLabel.entries())
    .map(([label, dates]) => ({ label, days_flagged: dates.size }))
    .sort((a, b) => b.days_flagged - a.days_flagged || a.label.localeCompare(b.label));

  return { repeat_flags };
}

function buildStockSummary(medications, endDateIST) {
  const nowRef = istDateTimeToUTC(endDateIST, '00:00');
  const low = [];

  for (const rawMed of medications || []) {
    if (!rawMed || rawMed.stock_count === undefined || rawMed.stock_count === null) {
      continue;
    }
    const med = normalizeMedicine(rawMed);
    const prediction = predictMedicineRunOut(med, nowRef);
    if (prediction.canPredict && prediction.shouldAlert) {
      low.push({
        name: med.name,
        days_left: prediction.daysRemaining ?? 0,
      });
    }
  }

  return { low };
}

function buildFlags({ sufficient, adherence, sos, stock }) {
  const flags = [];

  if (!sufficient) {
    flags.push('Not enough data for trends.');
  }

  if (adherence.overall_pct !== null) {
    for (const slotKey of TIME_SLOTS) {
      const slot = adherence.by_time_of_day[slotKey];
      if (
        slot.scheduled >= SLOT_MIN_SCHEDULED &&
        slot.pct !== null &&
        adherence.overall_pct - slot.pct >= SLOT_DROP_THRESHOLD_PTS
      ) {
        const title = slotKey.charAt(0).toUpperCase() + slotKey.slice(1);
        flags.push(`${title} doses confirmed ${slot.pct}% vs ${adherence.overall_pct}% overall`);
      }
    }
  }

  if (adherence.missedLast7Days >= RECENT_MISSED_THRESHOLD) {
    flags.push(`${adherence.missedLast7Days} doses missed in the last 7 days`);
  }

  if (sos.count > 0) {
    flags.push(`SOS triggered ${sos.count} time(s)`);
  }

  for (const item of stock.low) {
    flags.push(`${item.name} stock low`);
  }

  return flags;
}

/**
 * Pure function that builds a privacy-safe Doctor Visit Brief from Firestore collections.
 * Performs no I/O and excludes chat text, photos, and diagnostic/interpretive language.
 *
 * @param {object} data
 * @param {{ endDateIST?: string, days?: number }} options
 */
export function buildBrief(data = {}, { endDateIST, days = 30 } = {}) {
  if (!ALLOWED_BRIEF_DAYS.has(days)) {
    throw new Error(`Invalid days "${days}". Must be one of 7, 14, 30, 90.`);
  }

  const resolvedEnd = toISTDateStr(endDateIST) || getISTParts(new Date()).dateStr;
  const start = addDaysToISTDate(resolvedEnd, -(days - 1));
  const windowStartMs = istDateTimeToUTC(start, '00:00').getTime();
  const windowEndMs = istDateTimeToUTC(addDaysToISTDate(resolvedEnd, 1), '00:00').getTime();

  const medications = Array.isArray(data.medications) ? data.medications : [];
  const doseLogs = Array.isArray(data.dose_logs) ? data.dose_logs : [];

  const data_quality = computeDataQuality(data, start, resolvedEnd, days);
  const adherenceCore = computeWindowAdherence(medications, doseLogs, start, resolvedEnd, days);

  let vs_previous = { available: false, overall_delta_pts: null };
  if (data_quality.sufficient && adherenceCore.overall_pct !== null) {
    const prevEnd = addDaysToISTDate(start, -1);
    const prevStart = addDaysToISTDate(prevEnd, -(days - 1));
    const prevQuality = computeDataQuality(data, prevStart, prevEnd, days);
    const prevAdherence = computeWindowAdherence(medications, doseLogs, prevStart, prevEnd, days);

    if (prevQuality.sufficient && prevAdherence.overall_pct !== null) {
      vs_previous = {
        available: true,
        overall_delta_pts: adherenceCore.overall_pct - prevAdherence.overall_pct,
      };
    }
  }

  const adherence = {
    overall_pct: adherenceCore.overall_pct,
    scheduled: adherenceCore.scheduled,
    confirmed: adherenceCore.confirmed,
    missed: adherenceCore.missed,
    by_week: data_quality.sufficient ? adherenceCore.by_week : [],
    by_med: adherenceCore.by_med,
    by_time_of_day: adherenceCore.by_time_of_day,
  };

  const sos = buildSosSummary(data.sos_events, windowStartMs, windowEndMs);
  const routines = buildRoutinesSummary(
    data.routines,
    data.routine_logs,
    start,
    resolvedEnd,
    days,
    windowStartMs,
    windowEndMs
  );
  const activity = buildActivitySummary(data.activity_events, windowStartMs, windowEndMs);
  const patterns = buildPatternsSummary(data.caregiver_flags, start, resolvedEnd);
  const stock = buildStockSummary(medications, resolvedEnd);

  const flags = buildFlags({
    sufficient: data_quality.sufficient,
    adherence: adherenceCore,
    sos,
    stock,
  });

  return {
    period: { start, end: resolvedEnd, days },
    data_quality,
    adherence,
    vs_previous,
    sos,
    routines,
    activity,
    patterns,
    stock,
    flags,
  };
}

export const MAX_SUGGESTED_QUESTIONS = 5;
export const NO_CONCERNS_FALLBACK = 'No data-driven concerns. Add your own questions below.';

/**
 * Pure, rule-based generator of doctor visit questions from a brief object.
 * Returns at most 5 neutral questions (never advice or diagnostic language).
 *
 * @param {object} brief
 * @returns {string[]}
 */
export function suggestQuestions(brief = {}) {
  const questions = [];
  const flags = Array.isArray(brief.flags) ? brief.flags : [];

  // 1. Time-of-day slot drop flag (e.g., "Evening doses confirmed 60% vs 90% overall")
  const slotFlagRegex = /^(Morning|Afternoon|Evening|Night) doses confirmed (\d+)% vs \d+% overall$/;
  let matchedSlotFromFlags = false;
  for (const flag of flags) {
    const match = typeof flag === 'string' ? flag.match(slotFlagRegex) : null;
    if (match) {
      matchedSlotFromFlags = true;
      questions.push(
        `${match[1]} doses are confirmed less often (${match[2]}%). Can the schedule be simplified?`
      );
    }
  }
  if (!matchedSlotFromFlags && brief.adherence?.by_time_of_day && brief.adherence?.overall_pct != null) {
    for (const slotKey of TIME_SLOTS) {
      const slot = brief.adherence.by_time_of_day[slotKey];
      if (
        slot &&
        slot.scheduled >= SLOT_MIN_SCHEDULED &&
        slot.pct != null &&
        brief.adherence.overall_pct - slot.pct >= SLOT_DROP_THRESHOLD_PTS
      ) {
        const title = slotKey.charAt(0).toUpperCase() + slotKey.slice(1);
        questions.push(
          `${title} doses are confirmed less often (${slot.pct}%). Can the schedule be simplified?`
        );
      }
    }
  }

  // 2. >= 3 doses missed in the last 7 days
  const missedFlagRegex = /^(\d+) doses missed in the last 7 days$/;
  for (const flag of flags) {
    const match = typeof flag === 'string' ? flag.match(missedFlagRegex) : null;
    if (match && Number(match[1]) >= RECENT_MISSED_THRESHOLD) {
      questions.push(
        `${match[1]} doses were missed this week. Is there a reason to review the regimen?`
      );
      break;
    }
  }

  // 3. Low stock on multiple meds (>= 2)
  if (Array.isArray(brief.stock?.low) && brief.stock.low.length >= 2) {
    questions.push('Can refills be aligned or a longer supply prescribed?');
  }

  // 4. SOS count >= 1
  const sosCount = Number(brief.sos?.count) || 0;
  if (sosCount >= 1) {
    questions.push(
      `SOS was triggered ${sosCount} time(s). Should anything change in the care plan?`
    );
  }

  // 5. Repeat-ask patterns
  const repeatFlags = Array.isArray(brief.patterns?.repeat_flags) ? brief.patterns.repeat_flags : [];
  if (repeatFlags.length > 0) {
    const maxDays = Math.max(...repeatFlags.map((f) => Number(f?.days_flagged) || 0));
    if (maxDays > 0) {
      questions.push(
        `The same questions were repeated on ${maxDays} days. Is this worth discussing?`
      );
    }
  }

  if (questions.length === 0) {
    return [NO_CONCERNS_FALLBACK];
  }

  return questions.slice(0, MAX_SUGGESTED_QUESTIONS);
}
