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
