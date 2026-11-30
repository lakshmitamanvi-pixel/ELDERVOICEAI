import {
  addDaysToISTDate,
  getISTParts,
  getWeekdayOfISTDate,
  istDateTimeToUTC,
} from './medicinePrediction.js';

export const MAX_ROUTINES = 12;
export const MAX_ROUTINE_TITLE_LENGTH = 60;
export const MAX_VOICE_TEXT_WORDS = 15;
export const ROUTINE_WINDOW_MS = 60 * 60 * 1000;
export const SECOND_NUDGE_DELAY_MS = 10 * 60 * 1000;
export const ROUTINE_LOG_STATUSES = ['done', 'snoozed', 'missed'];

const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Default spoken prompt for a routine when voice_text is omitted.
 */
export function buildDefaultVoiceText(title) {
  return `It's time for ${String(title || '').trim()}.`;
}

/**
 * Validate and normalize a routine object before saving to Firestore.
 * Rules: title 1-60 chars, voice_text <= 15 words (optional), valid HH:MM, no duplicate times, max 12 routines.
 */
export function validateRoutine(raw = {}, existingRoutines = []) {
  const errors = [];
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';

  if (!title) {
    errors.push('Routine title is required.');
  } else if (title.length > MAX_ROUTINE_TITLE_LENGTH) {
    errors.push(`Routine title must be at most ${MAX_ROUTINE_TITLE_LENGTH} characters.`);
  }

  const rawVoice = typeof raw.voice_text === 'string' ? raw.voice_text.trim() : '';
  const voiceText = rawVoice || (title ? buildDefaultVoiceText(title) : '');
  if (rawVoice) {
    const wordCount = rawVoice.split(/\s+/).filter(Boolean).length;
    if (wordCount > MAX_VOICE_TEXT_WORDS) {
      errors.push(`Voice prompt must be at most ${MAX_VOICE_TEXT_WORDS} words.`);
    }
  }

  const rawTimes = Array.isArray(raw.times) ? raw.times : [];
  const trimmedTimes = rawTimes.map((t) => String(t ?? '').trim()).filter(Boolean);
  if (trimmedTimes.length === 0) {
    errors.push('At least one valid HH:MM time is required.');
  }

  const invalidTimes = trimmedTimes.filter((t) => !TIME_24H_REGEX.test(t));
  if (invalidTimes.length > 0) {
    errors.push(`Invalid time format: ${invalidTimes.join(', ')}. Use HH:MM (24-hour).`);
  }

  const uniqueTimes = new Set(trimmedTimes);
  if (uniqueTimes.size !== trimmedTimes.length) {
    errors.push('Duplicate times are not allowed.');
  }

  let normalizedDays = [];
  if (Array.isArray(raw.days) && raw.days.length > 0) {
    const parsedDays = raw.days.map(Number);
    const invalidDay = parsedDays.some((d) => !Number.isInteger(d) || d < 0 || d > 6);
    if (invalidDay) {
      errors.push('Days must be integers between 0 (Sun) and 6 (Sat).');
    } else {
      normalizedDays = Array.from(new Set(parsedDays)).sort((a, b) => a - b);
    }
  }

  const isUpdate = Boolean(
    raw.id && Array.isArray(existingRoutines) && existingRoutines.some((r) => r.id === raw.id)
  );
  if (!isUpdate && Array.isArray(existingRoutines) && existingRoutines.length >= MAX_ROUTINES) {
    errors.push(`Maximum of ${MAX_ROUTINES} routines allowed.`);
  }

  const routine = {
    ...(raw.id ? { id: String(raw.id) } : {}),
    title,
    voice_text: voiceText,
    times: [...trimmedTimes].sort(),
    days: normalizedDays,
    active: raw.active !== undefined ? Boolean(raw.active) : true,
    created_at: raw.created_at || new Date().toISOString(),
  };

  return {
    valid: errors.length === 0,
    errors,
    routine,
  };
}

function getScheduledOccurrencesForISTDate(routine, istDateStr) {
  if (!routine || routine.active === false) {
    return [];
  }

  if (Array.isArray(routine.days) && routine.days.length > 0) {
    const weekday = getWeekdayOfISTDate(istDateStr);
    if (!routine.days.includes(weekday)) {
      return [];
    }
  }

  const times = Array.isArray(routine.times) ? routine.times : [];
  return times
    .filter((t) => TIME_24H_REGEX.test(String(t).trim()))
    .map((timeStr) => {
      const scheduledDate = istDateTimeToUTC(istDateStr, timeStr);
      return {
        timeStr,
        scheduledAt: scheduledDate.toISOString(),
        scheduledMs: scheduledDate.getTime(),
      };
    });
}

function getLogsForOccurrence(logs, routineId, scheduledMs) {
  if (!Array.isArray(logs)) return [];
  return logs.filter((log) => {
    if (!log || log.routine_id !== routineId) return false;
    const logScheduledMs = new Date(log.scheduled_at).getTime();
    return Number.isFinite(logScheduledMs) && logScheduledMs === scheduledMs;
  });
}

/**
 * Return routines due right now (Asia/Kolkata):
 * scheduled time <= now < scheduled + 60 min, and no "done" log for that routine_id + scheduled_at.
 */
export function getDueRoutines(routines = [], logs = [], nowUTC = new Date()) {
  const nowMs = nowUTC instanceof Date ? nowUTC.getTime() : new Date(nowUTC).getTime();
  if (!Number.isFinite(nowMs) || !Array.isArray(routines)) {
    return [];
  }

  const todayIST = getISTParts(nowMs).dateStr;
  const candidateDates = [addDaysToISTDate(todayIST, -1), todayIST];
  const due = [];

  for (const routine of routines) {
    if (!routine || routine.active === false) continue;

    for (const dateStr of candidateDates) {
      const occurrences = getScheduledOccurrencesForISTDate(routine, dateStr);
      for (const occ of occurrences) {
        if (occ.scheduledMs <= nowMs && nowMs < occ.scheduledMs + ROUTINE_WINDOW_MS) {
          const matchingLogs = getLogsForOccurrence(logs, routine.id, occ.scheduledMs);
          const isDone = matchingLogs.some((l) => l.status === 'done');
          if (!isDone) {
            due.push({
              ...routine,
              scheduled_at: occ.scheduledAt,
              scheduled_time: occ.timeStr,
            });
          }
        }
      }
    }
  }

  return due;
}

/**
 * Compute nudge state for a single routine at `nowUTC` (Asia/Kolkata):
 * "none" | "first" | "second" | "missed"
 * - first: at scheduled time (0 <= elapsed < 10 min)
 * - second: 10 min after if not done ("snoozed" counts as pending)
 * - missed: 60 min after with no "done" log
 * Each stage is nudged at most once.
 */
export function getNudgeState(routine, logs = [], nowUTC = new Date()) {
  if (!routine || routine.active === false) {
    return 'none';
  }

  const nowMs = nowUTC instanceof Date ? nowUTC.getTime() : new Date(nowUTC).getTime();
  if (!Number.isFinite(nowMs)) {
    return 'none';
  }

  const todayIST = getISTParts(nowMs).dateStr;
  const yesterdayIST = addDaysToISTDate(todayIST, -1);

  let latestOcc = null;
  for (const occ of getScheduledOccurrencesForISTDate(routine, todayIST)) {
    if (occ.scheduledMs <= nowMs) {
      if (!latestOcc || occ.scheduledMs > latestOcc.scheduledMs) {
        latestOcc = occ;
      }
    }
  }

  // Only carry over yesterday's occurrence if it is within 2 hours (handles midnight-spanning routines)
  if (!latestOcc) {
    for (const occ of getScheduledOccurrencesForISTDate(routine, yesterdayIST)) {
      const elapsedFromYesterday = nowMs - occ.scheduledMs;
      if (elapsedFromYesterday >= 0 && elapsedFromYesterday < 2 * ROUTINE_WINDOW_MS) {
        if (!latestOcc || occ.scheduledMs > latestOcc.scheduledMs) {
          latestOcc = occ;
        }
      }
    }
  }

  if (!latestOcc) {
    return 'none';
  }

  const elapsedMs = nowMs - latestOcc.scheduledMs;
  if (elapsedMs < 0 || elapsedMs >= 24 * 60 * 60 * 1000) {
    return 'none';
  }

  const matchingLogs = getLogsForOccurrence(logs, routine.id, latestOcc.scheduledMs);
  if (matchingLogs.some((l) => l.status === 'done')) {
    return 'none';
  }

  if (elapsedMs >= ROUTINE_WINDOW_MS) {
    const alreadyMissed = matchingLogs.some(
      (l) => l.status === 'missed' || l.nudge_stage === 'missed'
    );
    return alreadyMissed ? 'none' : 'missed';
  }

  if (elapsedMs >= SECOND_NUDGE_DELAY_MS) {
    const alreadySecond = matchingLogs.some((l) => l.nudge_stage === 'second');
    return alreadySecond ? 'none' : 'second';
  }

  const alreadyFirstOrSnoozed = matchingLogs.some(
    (l) => l.status === 'snoozed' || l.nudge_stage === 'first'
  );
  return alreadyFirstOrSnoozed ? 'none' : 'first';
}

/**
 * Return today's remaining (not "done") routine occurrences in IST, sorted by time.
 */
export function getRemainingRoutinesToday(routines = [], logs = [], nowUTC = new Date()) {
  const nowMs = nowUTC instanceof Date ? nowUTC.getTime() : new Date(nowUTC).getTime();
  if (!Number.isFinite(nowMs) || !Array.isArray(routines)) {
    return [];
  }

  const todayIST = getISTParts(nowMs).dateStr;
  const remaining = [];

  for (const routine of routines) {
    if (!routine || routine.active === false) continue;
    for (const occ of getScheduledOccurrencesForISTDate(routine, todayIST)) {
      const matchingLogs = getLogsForOccurrence(logs, routine.id, occ.scheduledMs);
      const isDone = matchingLogs.some((l) => l.status === 'done');
      const isMissed = matchingLogs.some((l) => l.status === 'missed');
      if (!isDone && !isMissed) {
        remaining.push({
          ...routine,
          scheduled_at: occ.scheduledAt,
          scheduled_time: occ.timeStr,
          scheduledMs: occ.scheduledMs,
        });
      }
    }
  }

  return remaining.sort((a, b) => a.scheduledMs - b.scheduledMs);
}

/**
 * Compute today's status ("done" | "pending" | "missed") for a routine in IST.
 */
export function getRoutineTodayStatus(routine, logs = [], nowUTC = new Date()) {
  if (!routine) return 'pending';
  const nowMs = nowUTC instanceof Date ? nowUTC.getTime() : new Date(nowUTC).getTime();
  const todayIST = getISTParts(nowMs).dateStr;
  const todaysOccs = getScheduledOccurrencesForISTDate(routine, todayIST);
  if (todaysOccs.length === 0) return 'pending';

  let anyDone = false;
  let anyMissed = false;

  for (const occ of todaysOccs) {
    const matching = getLogsForOccurrence(logs, routine.id, occ.scheduledMs);
    if (matching.some((l) => l.status === 'done')) {
      anyDone = true;
    } else if (
      matching.some((l) => l.status === 'missed') ||
      nowMs - occ.scheduledMs >= ROUTINE_WINDOW_MS
    ) {
      anyMissed = true;
    }
  }

  if (anyMissed) return 'missed';
  if (anyDone) return 'done';
  return 'pending';
}

/**
 * Return today's missed routines in IST for the caregiver "Today's patterns" card.
 */
export function getTodaysMissedRoutines(routines = [], logs = [], nowUTC = new Date()) {
  if (!Array.isArray(routines)) return [];
  const nowMs = nowUTC instanceof Date ? nowUTC.getTime() : new Date(nowUTC).getTime();
  const todayIST = getISTParts(nowMs).dateStr;
  const missed = [];

  for (const routine of routines) {
    if (!routine || routine.active === false) continue;
    const occs = getScheduledOccurrencesForISTDate(routine, todayIST);
    const hasMissed = occs.some((occ) => {
      const matching = getLogsForOccurrence(logs, routine.id, occ.scheduledMs);
      if (matching.some((l) => l.status === 'done')) return false;
      return (
        matching.some((l) => l.status === 'missed') ||
        nowMs - occ.scheduledMs >= ROUTINE_WINDOW_MS
      );
    });
    if (hasMissed) {
      missed.push({ id: routine.id, title: routine.title });
    }
  }

  return missed;
}
