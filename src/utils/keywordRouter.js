import keywordsConfig from '../config/keywords.json' with { type: 'json' };

export const VOICE_INTENTS = Object.freeze([
  'open_medicines',
  'open_memories',
  'open_sos',
  'query_medicines',
  'chat',
]);

const INTENT_SET = new Set(VOICE_INTENTS);

const STATIC_REPLIES = {
  open_medicines: {
    en: 'Opening your medicines.',
    hi: 'आपकी दवाइयों की सूची खोल रही हूँ।',
    te: 'మీ మందుల విభాగాన్ని తెరుస్తున్నాను.',
    es: 'Abriendo tus medicamentos.',
    fr: 'Ouverture de vos médicaments.',
    de: 'Ich öffne Ihre Medikamente.',
    zh: '正在打开您的药物页面。',
  },
  open_memories: {
    en: 'Opening your memories.',
    hi: 'आपकी यादें खोल रही हूँ।',
    te: 'మీ జ్ఞాపకాలను తెరుస్తున్నాను.',
    es: 'Abriendo tus recuerdos.',
    fr: 'Ouverture de vos souvenirs.',
    de: 'Ich öffne Ihre Erinnerungen.',
    zh: '正在打开您的回忆。',
  },
  chat_fallback: {
    en: 'I am listening. Please speak again whenever you are ready.',
    hi: 'मैं सुन रहा हूँ। जब भी आप तैयार हों, कृपया फिर से बोलें।',
    te: 'నేను వింటున్నాను. మీరు సిద్ధంగా ఉన్నప్పుడు దయచేసి మళ్ళీ మాట్లాడండి.',
    es: 'Estoy escuchando. Por favor hable de nuevo cuando esté listo.',
    fr: 'Je vous écoute. Veuillez reparler quand vous êtes prêt.',
    de: 'Ich höre zu. Bitte sprechen Sie weiter, wenn Sie bereit sind.',
    zh: '我在听。您准备好时请随时再说。',
  },
};

/**
 * Normalize a BCP-47 or ISO 639-1 language tag to a 2-letter ISO 639-1 code.
 */
export function normalizeIsoLanguage(lang = 'en') {
  if (!lang || typeof lang !== 'string') return 'en';
  const base = lang.trim().toLowerCase().split(/[-_]/)[0];
  return /^[a-z]{2}$/.test(base) ? base : 'en';
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsKeyword(text, keyword) {
  if (!keyword) return false;
  const kw = keyword.toLowerCase();
  const isAscii = /^[\x00-\x7F]+$/.test(kw);
  if (isAscii) {
    const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(kw)}(?:$|[^a-z0-9])`, 'i');
    return pattern.test(text);
  }
  return text.includes(kw);
}

function matchesAnyKeyword(text, list = []) {
  return list.some((kw) => containsKeyword(text, kw));
}

/**
 * Detect ISO 639-1 language from Unicode script or configured keywords.
 */
export function detectLanguageFromText(text = '', fallbackLang = 'en') {
  if (typeof text !== 'string' || !text.trim()) {
    return normalizeIsoLanguage(fallbackLang);
  }
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';
  if (/[\u4E00-\u9FFF]/.test(text)) return 'zh';

  const lower = text.toLowerCase();
  // Check non-English language keyword hits first (handles Romanized Hindi/Telugu like "aaj ki dawai kya hai")
  for (const [langCode, cfg] of Object.entries(keywordsConfig)) {
    if (langCode === 'en') continue;
    const allTerms = [
      ...(cfg.medicines || []),
      ...(cfg.memories || []),
      ...(cfg.openVerbs || []),
      ...(cfg.queryWords || []),
    ];
    if (matchesAnyKeyword(lower, allTerms)) {
      return langCode;
    }
  }

  return normalizeIsoLanguage(fallbackLang);
}

function formatMedicationQueryReply(medications = [], lang = 'en') {
  const meds = Array.isArray(medications) ? medications : [];
  if (meds.length === 0) {
    if (lang === 'hi') return 'आज के लिए कोई दवाई दर्ज नहीं है।';
    if (lang === 'te') return 'ఈరోజుకు ఎటువంటి మందులు నమోదు కాలేదు.';
    return "I don't have that saved.";
  }

  const pending = meds.filter((m) => m.status !== 'confirmed').map((m) => m.name);
  const taken = meds.filter((m) => m.status === 'confirmed').map((m) => m.name);

  if (lang === 'hi') {
    if (pending.length > 0 && taken.length > 0) {
      return `आज आपने ${taken.join(', ')} ले ली है। ${pending.join(', ')} अभी बाकी है।`;
    }
    if (pending.length > 0) {
      return `आज आपकी ${pending.join(', ')} दवाई बाकी है।`;
    }
    return `आपने आज की सभी दवाइयां (${taken.join(', ')}) ले ली हैं।`;
  }

  if (lang === 'te') {
    if (pending.length > 0 && taken.length > 0) {
      return `ఈరోజు మీరు ${taken.join(', ')} తీసుకున్నారు. ${pending.join(', ')} ఇంకా తీసుకోవాల్సి ఉంది.`;
    }
    if (pending.length > 0) {
      return `ఈరోజు మీరు తీసుకోవాల్సిన మందులు: ${pending.join(', ')}.`;
    }
    return `ఈరోజు మీ మందులన్నీ (${taken.join(', ')}) తీసుకున్నారు.`;
  }

  if (pending.length > 0 && taken.length > 0) {
    return `You have taken ${taken.join(', ')} today. Your ${pending.join(', ')} is still scheduled.`;
  }
  if (pending.length > 0) {
    return `Your scheduled medications for today are ${pending.join(', ')}.`;
  }
  return `You have already taken all your medications today: ${taken.join(', ')}.`;
}

/**
 * Multilingual fast-path keyword router (runs before LLM).
 * Returns { intent, language, reply } for explicit panel open or medicine query commands,
 * or null so conversational/complex inputs pass through to the LLM.
 */
export function routeKeywordIntent(transcript, langHint = 'en', medications = []) {
  if (typeof transcript !== 'string' || !transcript.trim()) return null;

  const clean = transcript.trim();
  const lower = clean.toLowerCase();
  const detectedLang = detectLanguageFromText(clean, langHint);
  const langCfg = keywordsConfig[detectedLang] || keywordsConfig.en;

  // Merge detected language terms with English terms for mixed-language utterances
  const medTerms = [...new Set([...(langCfg.medicines || []), ...(keywordsConfig.en.medicines || [])])];
  const memTerms = [...new Set([...(langCfg.memories || []), ...(keywordsConfig.en.memories || [])])];
  const openTerms = [...new Set([...(langCfg.openVerbs || []), ...(keywordsConfig.en.openVerbs || [])])];
  const queryTerms = [...new Set([...(langCfg.queryWords || []), ...(keywordsConfig.en.queryWords || [])])];

  const hasMedicine = matchesAnyKeyword(lower, medTerms);
  const hasMemory = matchesAnyKeyword(lower, memTerms);
  const hasOpenVerb = matchesAnyKeyword(lower, openTerms);
  const hasQueryWord = matchesAnyKeyword(lower, queryTerms);

  // Explicit panel-open commands (must have open verb, or be a very short 1-2 word direct panel name)
  const wordCount = lower.split(/\s+/).filter(Boolean).length;
  const isDirectShortCommand = wordCount <= 2;

  if (hasMemory && (hasOpenVerb || isDirectShortCommand)) {
    return {
      intent: 'open_memories',
      language: detectedLang,
      reply: STATIC_REPLIES.open_memories[detectedLang] || STATIC_REPLIES.open_memories.en,
    };
  }

  if (hasMedicine && hasOpenVerb && !hasQueryWord) {
    return {
      intent: 'open_medicines',
      language: detectedLang,
      reply: STATIC_REPLIES.open_medicines[detectedLang] || STATIC_REPLIES.open_medicines.en,
    };
  }

  if (hasMedicine && hasQueryWord) {
    return {
      intent: 'query_medicines',
      language: detectedLang,
      reply: formatMedicationQueryReply(medications, detectedLang),
    };
  }

  return null;
}

/**
 * Validate and parse LLM JSON output.
 * - Whitelists intent against VOICE_INTENTS; unknown intents fall back to "chat".
 * - On JSON parse failure, falls back to keyword router, then "chat".
 */
export function parseAndValidateLlmResponse(rawText, userTranscript = '', langHint = 'en', medications = []) {
  const detectedLang = detectLanguageFromText(userTranscript, langHint);

  if (typeof rawText === 'string' && rawText.trim().length > 0) {
    const stripped = rawText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    try {
      const parsed = JSON.parse(stripped);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const intent = INTENT_SET.has(parsed.intent) ? parsed.intent : 'chat';
        const language = parsed.language
          ? normalizeIsoLanguage(parsed.language)
          : detectedLang;
        const reply =
          typeof parsed.reply === 'string' && parsed.reply.trim().length > 0
            ? parsed.reply.trim()
            : STATIC_REPLIES.chat_fallback[language] || STATIC_REPLIES.chat_fallback.en;

        return {
          intent,
          language,
          reply,
          validJson: true,
        };
      }
    } catch (_) {
      // Fall through to keyword router fallback
    }
  }

  // Fallback 1: keyword router
  const keywordFallback = routeKeywordIntent(userTranscript, detectedLang, medications);
  if (keywordFallback) {
    return {
      ...keywordFallback,
      validJson: false,
    };
  }

  // Fallback 2: safe "chat"
  const trimmedRaw = typeof rawText === 'string' ? rawText.trim() : '';
  const looksLikeBrokenJson = trimmedRaw.startsWith('{') || trimmedRaw.startsWith('[');
  const reply =
    trimmedRaw && !looksLikeBrokenJson
      ? trimmedRaw
      : STATIC_REPLIES.chat_fallback[detectedLang] || STATIC_REPLIES.chat_fallback.en;

  return {
    intent: 'chat',
    language: detectedLang,
    reply,
    validJson: false,
  };
}
