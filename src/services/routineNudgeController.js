import {
  buildDefaultVoiceText,
  getDueRoutines,
  getNudgeState,
} from '../utils/routineSchedule.js';

// Note: A web app can only trigger routine nudges while open/focused; it cannot nudge when closed.

export const NUDGE_POLL_INTERVAL_MS = 30 * 1000;
export const MAX_NUDGE_QUEUE_WAIT_MS = 5 * 60 * 1000;
const SESSION_SPOKEN_PREFIX = 'eldervoice_nudge_spoken__';

const inMemorySpokenStages = new Set();
const inMemoryMissedKeys = new Set();
const queuedNudges = new Map(); // stageKey -> queuedAtMs

function getSessionStorage(override) {
  if (override) return override;
  if (typeof sessionStorage !== 'undefined') return sessionStorage;
  return null;
}

export function getSpokenStageKey(routineId, scheduledAt, stage) {
  return `${routineId}__${scheduledAt}__${stage}`;
}

export function hasSpokenStage(stageKey, storageOverride) {
  if (inMemorySpokenStages.has(stageKey)) return true;
  const ss = getSessionStorage(storageOverride);
  if (!ss) return false;
  try {
    return ss.getItem(`${SESSION_SPOKEN_PREFIX}${stageKey}`) === '1';
  } catch {
    return false;
  }
}

export function markSpokenStage(stageKey, storageOverride) {
  inMemorySpokenStages.add(stageKey);
  queuedNudges.delete(stageKey);
  const ss = getSessionStorage(storageOverride);
  if (!ss) return;
  try {
    ss.setItem(`${SESSION_SPOKEN_PREFIX}${stageKey}`, '1');
  } catch {
    // Ignore sessionStorage quota errors
  }
}

export function resetNudgeControllerState(storageOverride) {
  inMemorySpokenStages.clear();
  inMemoryMissedKeys.clear();
  queuedNudges.clear();
  const ss = getSessionStorage(storageOverride);
  if (!ss) return;
  try {
    const keysToRemove = [];
    for (let i = 0; i < ss.length; i += 1) {
      const k = ss.key(i);
      if (k && k.startsWith(SESSION_SPOKEN_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => ss.removeItem(k));
  } catch {
    // Ignore
  }
}

export function buildNudgeSpeechText(routine, stage) {
  if (stage === 'second') {
    return `Just a reminder: ${routine.title}.`;
  }
  return routine.voice_text || buildDefaultVoiceText(routine.title);
}

/**
 * Evaluate all routines at `nowUTC` and perform at most one TTS/log action per stage.
 * - Med reminders take priority if `isMedReminderActive` is true.
 * - Queues speech if `isBusy` (active conversation/SOS) up to 5 min, then shows card silently.
 */
export async function evaluateRoutineNudges({
  routines = [],
  logs = [],
  nowUTC = new Date(),
  isBusy = false,
  isMedReminderActive = false,
  speakFn = null,
  logFn = null,
  sessionStorage: storageOverride = null,
} = {}) {
  const nowDate = nowUTC instanceof Date ? nowUTC : new Date(nowUTC);
  const nowMs = nowDate.getTime();
  const dueList = getDueRoutines(routines, logs, nowDate);
  const dueById = new Map(dueList.map((d) => [d.id, d]));

  const spokenEvents = [];
  const missedEvents = [];

  for (const routine of routines) {
    if (!routine || routine.active === false) continue;

    const stage = getNudgeState(routine, logs, nowDate);
    if (stage === 'none') continue;

    const dueItem = dueById.get(routine.id);

    if (stage === 'missed') {
      // Find the most recent scheduled_at from logs or compute via 60m+ check
      // Only log missed once per routine_id + scheduled_at
      const missedScheduledAt =
        dueItem?.scheduled_at || findMissedScheduledAt(routine, logs, nowDate);
      if (missedScheduledAt) {
        const dedupKey = `${routine.id}__${missedScheduledAt}`;
        const alreadyLogged =
          inMemoryMissedKeys.has(dedupKey) ||
          logs.some(
            (l) =>
              l.routine_id === routine.id &&
              new Date(l.scheduled_at).getTime() === new Date(missedScheduledAt).getTime() &&
              (l.status === 'missed' || l.status === 'done')
          );

        if (!alreadyLogged) {
          inMemoryMissedKeys.add(dedupKey);
          const payload = {
            routine_id: routine.id,
            scheduled_at: missedScheduledAt,
            status: 'missed',
            logged_at: nowDate.toISOString(),
            nudge_stage: 'missed',
          };
          if (typeof logFn === 'function') {
            await logFn(payload);
          }
          missedEvents.push(payload);
        }
      }
      continue;
    }

    if (!dueItem) continue;

    const stageKey = getSpokenStageKey(routine.id, dueItem.scheduled_at, stage);
    if (hasSpokenStage(stageKey, storageOverride)) {
      continue;
    }

    // If active conversation/SOS or a med reminder is firing, queue until idle (max 5 min)
    if (isBusy || isMedReminderActive) {
      if (!queuedNudges.has(stageKey)) {
        queuedNudges.set(stageKey, nowMs);
      } else if (nowMs - queuedNudges.get(stageKey) >= MAX_NUDGE_QUEUE_WAIT_MS) {
        // Exceeded 5 min wait -> suppress speech, card remains visible silently
        markSpokenStage(stageKey, storageOverride);
      }
      continue;
    }

    // Idle: check if it was queued > 5 min ago
    if (queuedNudges.has(stageKey) && nowMs - queuedNudges.get(stageKey) > MAX_NUDGE_QUEUE_WAIT_MS) {
      markSpokenStage(stageKey, storageOverride);
      continue;
    }

    const text = buildNudgeSpeechText(routine, stage);
    markSpokenStage(stageKey, storageOverride);
    if (typeof speakFn === 'function') {
      speakFn(text);
    }
    spokenEvents.push({
      routine_id: routine.id,
      scheduled_at: dueItem.scheduled_at,
      stage,
      text,
    });
  }

  return {
    activeCardRoutine: dueList[0] || null,
    dueRoutines: dueList,
    spokenEvents,
    missedEvents,
  };
}

function findMissedScheduledAt(routine, logs, nowDate) {
  // Check if any routine time on today/yesterday IST is >= 60 min ago
  const times = Array.isArray(routine.times) ? routine.times : [];
  if (times.length === 0) return null;

  const nowMs = nowDate.getTime();
  const istOffsetMs = 330 * 60 * 1000;
  const shifted = new Date(nowMs + istOffsetMs);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const d = shifted.getUTCDate();

  let bestMs = null;
  for (const dayDelta of [0, -1]) {
    for (const t of times) {
      const [hh, mm] = String(t).split(':').map(Number);
      if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
      const schedMs = Date.UTC(y, m, d + dayDelta, hh, mm, 0, 0) - istOffsetMs;
      const elapsed = nowMs - schedMs;
      if (elapsed >= 60 * 60 * 1000 && elapsed < 24 * 60 * 60 * 1000) {
        if (bestMs === null || schedMs > bestMs) {
          bestMs = schedMs;
        }
      }
    }
  }
  return bestMs !== null ? new Date(bestMs).toISOString() : null;
}
