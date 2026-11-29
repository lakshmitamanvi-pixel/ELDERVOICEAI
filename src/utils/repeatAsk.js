export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const UNKNOWN_INTENT_KEY = 'chat:other';
export const REPEAT_FLAG_THRESHOLD = 4;

const INTENT_KEY_MAP = {
  time_date: 'ask_time',
  emergency: 'ask_emergency',
  medication: 'ask_meds',
  medication_factual: 'ask_meds',
  memory_vault: 'ask_person',
  appointment: 'ask_appointment',
  call_family: 'ask_call_family',
  symptom: 'ask_symptom',
};

/**
 * Format a UTC Date (or ISO string / epoch ms) into YYYY-MM-DD in the given IANA timezone.
 */
function getDateStrInTimeZone(nowUTC, tz = DEFAULT_TIMEZONE) {
  const date = nowUTC instanceof Date ? nowUTC : new Date(nowUTC ?? Date.now());
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date;

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(validDate);

  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

/**
 * Normalize a route result into a privacy-safe intent key.
 * Unknown or free-chat routes collapse to "chat:other" (never tracked for repeats).
 * Raw question text is never read or stored.
 *
 * @param {object|null|undefined} routeResult
 * @returns {string}
 */
export function normalizeIntentKey(routeResult) {
  if (!routeResult || typeof routeResult !== 'object') {
    return UNKNOWN_INTENT_KEY;
  }

  const rawIntent = typeof routeResult.intent === 'string' ? routeResult.intent.trim() : '';
  if (!rawIntent) {
    return UNKNOWN_INTENT_KEY;
  }

  // Already normalized (e.g. "ask_time", "ask_meds", "ask_person:fm-1")
  if (rawIntent.startsWith('ask_')) {
    return rawIntent;
  }

  const mappedBase = INTENT_KEY_MAP[rawIntent];
  if (!mappedBase) {
    return UNKNOWN_INTENT_KEY;
  }

  const entityId =
    routeResult.entityId ||
    routeResult.personId ||
    routeResult.actionTrigger?.targetId ||
    null;

  if (entityId && (mappedBase === 'ask_person' || mappedBase === 'ask_meds' || mappedBase === 'ask_call_family')) {
    return `${mappedBase}:${String(entityId).trim()}`;
  }

  return mappedBase;
}

/**
 * Pure state transition for recording a normalized intent ask in the user's local timezone.
 * Rolls over counts at midnight in `tz` (default Asia/Kolkata).
 * "chat:other" is never counted or flagged.
 *
 * @param {{ date?: string, counts?: Record<string, number> }|null|undefined} state
 * @param {string} key
 * @param {Date|string|number} [nowUTC]
 * @param {string} [tz='Asia/Kolkata']
 * @returns {{ state: { date: string, counts: Record<string, number> }, repeatCount: number, isRepeat: boolean, shouldFlag: boolean }}
 */
export function registerAsk(state, key, nowUTC = new Date(), tz = DEFAULT_TIMEZONE) {
  const dateStr = getDateStrInTimeZone(nowUTC, tz);
  const sameDay = state && state.date === dateStr;
  const nextCounts = sameDay && state.counts && typeof state.counts === 'object'
    ? { ...state.counts }
    : {};

  if (!key || typeof key !== 'string' || key === UNKNOWN_INTENT_KEY) {
    return {
      state: { date: dateStr, counts: nextCounts },
      repeatCount: 0,
      isRepeat: false,
      shouldFlag: false,
    };
  }

  const repeatCount = (Number(nextCounts[key]) || 0) + 1;
  nextCounts[key] = repeatCount;

  return {
    state: { date: dateStr, counts: nextCounts },
    repeatCount,
    isRepeat: repeatCount >= 2,
    shouldFlag: repeatCount === REPEAT_FLAG_THRESHOLD,
  };
}
