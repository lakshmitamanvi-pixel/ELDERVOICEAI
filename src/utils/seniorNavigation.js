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
