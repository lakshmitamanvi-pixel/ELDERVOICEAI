export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const UNKNOWN_INTENT_KEY = 'chat:other';
export const REPEAT_FLAG_THRESHOLD = 4;

export const WARM_PHRASES = [
  'Of course.',
  'Happy to help with that.',
  'Sure.',
];

const INTENT_KEY_MAP = {
  time_date: 'ask_time',
  date: 'ask_date',
  medication: 'ask_meds',
  medication_factual: 'ask_meds',
  memory_vault: 'ask_person',
  routine_today: 'ask_today_tasks',
};

const INTENT_LABELS = {
  ask_time: 'time of day',
  ask_date: 'date',
  ask_meds: 'medicines',
  ask_person: 'family member',
  ask_today_tasks: "today's tasks",
};

function isAllowedFastPathKey(key) {
  if (!key || typeof key !== 'string') return false;
  if (key === 'ask_time' || key === 'ask_date' || key === 'ask_today_tasks') {
    return true;
  }
  if (key === 'ask_meds' || key.startsWith('ask_meds:')) {
    return key.length > 'ask_meds:'.length || key === 'ask_meds';
  }
  if (key === 'ask_person' || key.startsWith('ask_person:')) {
    return key.length > 'ask_person:'.length || key === 'ask_person';
  }
  return false;
}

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

  if (typeof routeResult.intentKey === 'string') {
    const explicitKey = routeResult.intentKey.trim();
    if (isAllowedFastPathKey(explicitKey)) {
      return explicitKey;
    }
  }

  const rawIntent = typeof routeResult.intent === 'string' ? routeResult.intent.trim() : '';
  if (!rawIntent) {
    return UNKNOWN_INTENT_KEY;
  }

  // Already normalized fast-path key (e.g. "ask_time", "ask_date", "ask_meds", "ask_person:fm-1")
  if (rawIntent.startsWith('ask_')) {
    return isAllowedFastPathKey(rawIntent) ? rawIntent : UNKNOWN_INTENT_KEY;
  }

  const mappedBase = INTENT_KEY_MAP[rawIntent];
  if (!mappedBase) {
    return UNKNOWN_INTENT_KEY;
  }

  if (rawIntent === 'time_date' && routeResult.isDateOnly) {
    return 'ask_date';
  }

  const entityId =
    routeResult.entityId ||
    routeResult.personId ||
    routeResult.actionTrigger?.targetId ||
    null;

  if (entityId && (mappedBase === 'ask_person' || mappedBase === 'ask_meds')) {
    return `${mappedBase}:${String(entityId).trim()}`;
  }

  return mappedBase;
}

/**
 * Format a human-friendly label for caregiver pattern cards from a normalized key.
 *
 * @param {string} key
 * @param {{ entityName?: string }} [context]
 * @returns {string}
 */
export function formatIntentLabel(key, context = {}) {
  if (!key || typeof key !== 'string') return 'daily routine';
  if (context?.entityName && typeof context.entityName === 'string' && context.entityName.trim()) {
    return context.entityName.trim();
  }
  const [base] = key.split(':');
  return INTENT_LABELS[base] || 'daily routine';
}

/**
 * Prepend one short warm phrase when repeatCount >= 3, rotating among 3 variants.
 * Never points out repetition.
 *
 * @param {string} reply
 * @param {number} repeatCount
 * @returns {string}
 */
export function prependWarmPhrase(reply, repeatCount) {
  const baseReply = typeof reply === 'string' ? reply : '';
  if (!Number.isFinite(repeatCount) || repeatCount < 3) {
    return baseReply;
  }
  const phrase = WARM_PHRASES[(repeatCount - 3) % WARM_PHRASES.length];
  return baseReply ? `${phrase} ${baseReply}` : phrase;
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
