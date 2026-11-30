export const SENIOR_SCREENS = ['home', 'medicines', 'family', 'memories', 'talk'];

export const SENIOR_ROUTES = {
  home: '/',
  medicines: '/medicines',
  family: '/family',
  memories: '/memories',
  talk: '/talk',
};

const PATH_TO_SCREEN = {
  '/': 'home',
  '/medicines': 'medicines',
  '/family': 'family',
  '/memories': 'memories',
  '/talk': 'talk',
};

/**
 * Resolve a URL pathname to a valid senior screen name.
 * Unknown routes fall back to 'home'.
 */
export function getSeniorScreenFromPath(pathname = '/') {
  const normalized = (pathname || '/').replace(/\/+$/, '') || '/';
  return PATH_TO_SCREEN[normalized] || 'home';
}

/**
 * Check whether a URL pathname corresponds to a known senior route.
 */
export function isKnownSeniorPath(pathname = '/') {
  const normalized = (pathname || '/').replace(/\/+$/, '') || '/';
  return Object.prototype.hasOwnProperty.call(PATH_TO_SCREEN, normalized);
}

const NAVIGATION_PHRASE_MAP = new Map([
  // medicines
  ['open medicines', { screen: 'medicines', spokenConfirmation: 'Opening medicines' }],
  ['open my medicines', { screen: 'medicines', spokenConfirmation: 'Opening medicines' }],
  ['my medicines', { screen: 'medicines', spokenConfirmation: 'Opening medicines' }],
  ['medicines', { screen: 'medicines', spokenConfirmation: 'Opening medicines' }],
  ['go to medicines', { screen: 'medicines', spokenConfirmation: 'Opening medicines' }],
  ['show medicines', { screen: 'medicines', spokenConfirmation: 'Opening medicines' }],
  ['show my medicines', { screen: 'medicines', spokenConfirmation: 'Opening medicines' }],
  ['open medicine', { screen: 'medicines', spokenConfirmation: 'Opening medicines' }],
  ['my medicine', { screen: 'medicines', spokenConfirmation: 'Opening medicines' }],
  ['go to medicine', { screen: 'medicines', spokenConfirmation: 'Opening medicines' }],

  // family
  ['open family', { screen: 'family', spokenConfirmation: 'Opening family' }],
  ['open my family', { screen: 'family', spokenConfirmation: 'Opening family' }],
  ['my family', { screen: 'family', spokenConfirmation: 'Opening family' }],
  ['family', { screen: 'family', spokenConfirmation: 'Opening family' }],
  ['go to family', { screen: 'family', spokenConfirmation: 'Opening family' }],
  ['show family', { screen: 'family', spokenConfirmation: 'Opening family' }],
  ['show my family', { screen: 'family', spokenConfirmation: 'Opening family' }],
  ['loved ones', { screen: 'family', spokenConfirmation: 'Opening family' }],
  ['open loved ones', { screen: 'family', spokenConfirmation: 'Opening family' }],

  // memories
  ['open memories', { screen: 'memories', spokenConfirmation: 'Opening memories' }],
  ['open my memories', { screen: 'memories', spokenConfirmation: 'Opening memories' }],
  ['my memories', { screen: 'memories', spokenConfirmation: 'Opening memories' }],
  ['memories', { screen: 'memories', spokenConfirmation: 'Opening memories' }],
  ['go to memories', { screen: 'memories', spokenConfirmation: 'Opening memories' }],
  ['show memories', { screen: 'memories', spokenConfirmation: 'Opening memories' }],
  ['show my memories', { screen: 'memories', spokenConfirmation: 'Opening memories' }],

  // talk
  ['talk', { screen: 'talk', spokenConfirmation: 'Opening talk' }],
  ['chat', { screen: 'talk', spokenConfirmation: 'Opening talk' }],
  ['open talk', { screen: 'talk', spokenConfirmation: 'Opening talk' }],
  ['open chat', { screen: 'talk', spokenConfirmation: 'Opening talk' }],
  ['go to talk', { screen: 'talk', spokenConfirmation: 'Opening talk' }],
  ['go to chat', { screen: 'talk', spokenConfirmation: 'Opening talk' }],
  ['start chat', { screen: 'talk', spokenConfirmation: 'Opening talk' }],
  ['start talking', { screen: 'talk', spokenConfirmation: 'Opening talk' }],

  // home
  ['go home', { screen: 'home', spokenConfirmation: 'Going home' }],
  ['home', { screen: 'home', spokenConfirmation: 'Going home' }],
  ['back', { screen: 'home', spokenConfirmation: 'Going home' }],
  ['go back', { screen: 'home', spokenConfirmation: 'Going home' }],
  ['open home', { screen: 'home', spokenConfirmation: 'Going home' }],
  ['back home', { screen: 'home', spokenConfirmation: 'Going home' }],
  ['return home', { screen: 'home', spokenConfirmation: 'Going home' }],
]);

/**
 * Fast-path voice navigation matcher (no LLM).
 * Only exact navigation phrases (with light punctuation/polite-word normalization)
 * match; questions and general queries return null so they go to existing intents/RAG.
 */
export function matchVoiceNavigationIntent(text) {
  if (typeof text !== 'string') return null;
  const normalized = text
    .toLowerCase()
    .replace(/[.!?,;:'"]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^please\s+/, '')
    .replace(/\s+please$/, '')
    .replace(/\s+(?:screen|page)$/, '')
    .trim();

  if (!normalized) return null;
  return NAVIGATION_PHRASE_MAP.get(normalized) || null;
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function fuzzyMatchFamilyMembers(queryText, familyMembers = []) {
  const q = queryText.toLowerCase().trim();
  if (!q || !Array.isArray(familyMembers) || familyMembers.length === 0) return [];

  // 1. Exact full-name or first-name match
  const exact = familyMembers.filter((p) => {
    const full = String(p?.name || '').toLowerCase().trim();
    const first = full.split(/\s+/)[0];
    return full === q || first === q;
  });
  if (exact.length > 0) return exact;

  // 2. Prefix / substring match
  const prefix = familyMembers.filter((p) => {
    const full = String(p?.name || '').toLowerCase().trim();
    const first = full.split(/\s+/)[0];
    return (q.length >= 2 && (full.startsWith(q) || first.startsWith(q) || full.includes(q)));
  });
  if (prefix.length > 0) return prefix;

  // 3. Edit-distance fuzzy match
  const maxDist = q.length >= 4 ? 2 : q.length === 3 ? 1 : 0;
  if (maxDist === 0) return [];
  return familyMembers.filter((p) => {
    const full = String(p?.name || '').toLowerCase().trim();
    const first = full.split(/\s+/)[0];
    return levenshtein(q, first) <= maxDist || levenshtein(q, full) <= maxDist;
  });
}

const GENERAL_PHOTO_PHRASES = new Set([
  'show me my photos',
  'show my photos',
  'open my photos',
  'my photos',
  'show photos',
  'open photos',
  'show me photos',
]);

/**
 * Fast-path voice reminiscence photo matcher (no LLM).
 * Matches "show me my photos" and "show me photos of <person>".
 * Normal questions return null so existing RAG/chat flows are unaffected.
 */
export function matchPhotoVoiceIntent(text, familyMembers = []) {
  if (typeof text !== 'string') return null;
  const normalized = text
    .toLowerCase()
    .replace(/[.!?,;:'"]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^please\s+/, '')
    .replace(/\s+please$/, '')
    .trim();

  if (!normalized) return null;

  if (GENERAL_PHOTO_PHRASES.has(normalized)) {
    return {
      type: 'photos_general',
      screen: 'memories',
      spokenConfirmation: 'Opening your memories and photos',
    };
  }

  const match =
    normalized.match(/^(?:show me|show|open|see)\s+(?:the\s+)?(?:photos?|pictures?)\s+(?:of|with|for)\s+(.+)$/) ||
    normalized.match(/^(?:photos?|pictures?)\s+(?:of|with|for)\s+(.+)$/);

  if (!match) return null;

  const personQuery = match[1].trim();
  const matches = fuzzyMatchFamilyMembers(personQuery, familyMembers);

  if (matches.length === 1) {
    return {
      type: 'person_photos',
      screen: 'family',
      personId: matches[0].id,
      personName: matches[0].name,
      spokenConfirmation: `Showing photos of ${matches[0].name}`,
    };
  }

  if (matches.length > 1) {
    const names = matches.map((m) => m.name).join(' or ');
    return {
      type: 'ambiguous_person',
      matches,
      spokenConfirmation: `Did you mean ${names}?`,
    };
  }

  return {
    type: 'person_not_found',
    screen: 'family',
    query: personQuery,
    spokenConfirmation: `I couldn't find ${personQuery} in your family list. Opening family.`,
  };
}
