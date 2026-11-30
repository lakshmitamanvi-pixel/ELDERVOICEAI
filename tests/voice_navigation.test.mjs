import assert from 'node:assert/strict';
import {
  matchVoiceNavigationIntent,
  getSeniorScreenFromPath,
  isKnownSeniorPath,
} from '../src/utils/seniorNavigation.js';

// Positive exact / fuzzy-phrasing navigation matches
const positiveCases = [
  ['open medicines', 'medicines', 'Opening medicines'],
  ['My Medicines!', 'medicines', 'Opening medicines'],
  ['Please open my medicines.', 'medicines', 'Opening medicines'],
  ['open family', 'family', 'Opening family'],
  ['My family?', 'family', 'Opening family'],
  ['open memories', 'memories', 'Opening memories'],
  ['my memories please', 'memories', 'Opening memories'],
  ['talk', 'talk', 'Opening talk'],
  ['Chat.', 'talk', 'Opening talk'],
  ['go home', 'home', 'Going home'],
  ['home', 'home', 'Going home'],
  ['back', 'home', 'Going home'],
  ['go back', 'home', 'Going home'],
];

for (const [phrase, expectedScreen, expectedSpeech] of positiveCases) {
  const match = matchVoiceNavigationIntent(phrase);
  assert.ok(match, `Expected "${phrase}" to match navigation`);
  assert.equal(match.screen, expectedScreen, `Screen mismatch for "${phrase}"`);
  assert.equal(match.spokenConfirmation, expectedSpeech, `Speech mismatch for "${phrase}"`);
}

// Negative cases: normal questions / RAG queries must NOT trigger navigation
const negativeCases = [
  'when is my medicine due?',
  'what medicines do I take with breakfast?',
  'did I take my medicines today?',
  'tell me about my family',
  'who is Sarah in my family?',
  'tell me one of my memories',
  'I want to talk about my childhood',
  'can we chat about the weather',
  'I am going home tomorrow',
  '',
  '   ',
  null,
  undefined,
];

for (const phrase of negativeCases) {
  const match = matchVoiceNavigationIntent(phrase);
  assert.equal(match, null, `Expected "${phrase}" NOT to trigger fast-path navigation`);
}

// Route resolution checks
assert.equal(getSeniorScreenFromPath('/'), 'home');
assert.equal(getSeniorScreenFromPath('/medicines'), 'medicines');
assert.equal(getSeniorScreenFromPath('/family/'), 'family');
assert.equal(getSeniorScreenFromPath('/memories'), 'memories');
assert.equal(getSeniorScreenFromPath('/talk'), 'talk');
assert.equal(getSeniorScreenFromPath('/unknown/route'), 'home');
assert.equal(isKnownSeniorPath('/unknown/route'), false);

console.log('ALL_VOICE_NAVIGATION_TESTS_PASSED');
