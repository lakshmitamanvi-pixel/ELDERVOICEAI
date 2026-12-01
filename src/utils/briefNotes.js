export const MAX_OBSERVATIONS_LENGTH = 800;
export const MAX_CUSTOM_QUESTIONS = 5;
export const MAX_QUESTION_LENGTH = 140;
export const MAX_CONDITIONS_LENGTH = 200;
export const MIN_SENIOR_AGE = 1;
export const MAX_SENIOR_AGE = 120;

const SCRIPT_STYLE_REGEX = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi;
const HTML_TAG_REGEX = /<[^>]*>/g;
// Strip ASCII control characters (0x00-0x1F, 0x7F), preserving \n when multiline is true.
const CONTROL_CHARS_SINGLE_REGEX = /[\x00-\x1F\x7F]/g;
const CONTROL_CHARS_MULTI_REGEX = /[\x00-\x09\x0B\x0C\x0E-\x1F\x7F]/g;

/**
 * Sanitize caregiver-entered text: strip HTML/script tags, strip control chars,
 * trim whitespace, and cap to maxLength.
 */
export function sanitizeBriefText(value, maxLength, { multiline = false } = {}) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  text = text.replace(/\r\n?/g, '\n');
  text = text.replace(SCRIPT_STYLE_REGEX, '');
  text = text.replace(HTML_TAG_REGEX, '');
  text = text.replace(multiline ? CONTROL_CHARS_MULTI_REGEX : CONTROL_CHARS_SINGLE_REGEX, '');
  text = text.trim();
  if (Number.isFinite(maxLength) && maxLength > 0 && text.length > maxLength) {
    text = text.slice(0, maxLength).trim();
  }
  return text;
}

/**
 * Validate and sanitize caregiver-typed `brief_notes/primary` payload.
 * Rejects >5 custom questions or out-of-range senior_age (1-120).
 * Caps overlong text fields to their schema limits.
 */
export function validateAndSanitizeBriefNotes(input = {}, now = new Date()) {
  const errors = [];
  const raw = input && typeof input === 'object' ? input : {};

  const caregiver_observations = sanitizeBriefText(
    raw.caregiver_observations,
    MAX_OBSERVATIONS_LENGTH,
    { multiline: true }
  );

  const known_conditions_text = sanitizeBriefText(
    raw.known_conditions_text,
    MAX_CONDITIONS_LENGTH,
    { multiline: false }
  );

  let doctor_questions_custom = [];
  if (raw.doctor_questions_custom !== undefined && raw.doctor_questions_custom !== null) {
    if (!Array.isArray(raw.doctor_questions_custom)) {
      errors.push('doctor_questions_custom must be an array.');
    } else {
      const cleaned = raw.doctor_questions_custom
        .map((q) => sanitizeBriefText(q, MAX_QUESTION_LENGTH, { multiline: false }))
        .filter((q) => q.length > 0);
      if (cleaned.length > MAX_CUSTOM_QUESTIONS) {
        errors.push(`At most ${MAX_CUSTOM_QUESTIONS} custom questions are allowed.`);
      } else {
        doctor_questions_custom = cleaned;
      }
    }
  }

  let senior_age = null;
  if (raw.senior_age !== undefined && raw.senior_age !== null && raw.senior_age !== '') {
    const num = Number(raw.senior_age);
    if (!Number.isFinite(num) || !Number.isInteger(num) || num < MIN_SENIOR_AGE || num > MAX_SENIOR_AGE) {
      errors.push(`senior_age must be an integer between ${MIN_SENIOR_AGE} and ${MAX_SENIOR_AGE}.`);
    } else {
      senior_age = num;
    }
  }

  const updatedAtDate = now instanceof Date ? now : new Date(now);
  const updated_at = Number.isNaN(updatedAtDate.getTime())
    ? new Date().toISOString()
    : updatedAtDate.toISOString();

  if (errors.length > 0) {
    return { valid: false, errors, data: null };
  }

  return {
    valid: true,
    errors: [],
    data: {
      caregiver_observations,
      doctor_questions_custom,
      senior_age,
      known_conditions_text,
      updated_at,
    },
  };
}
