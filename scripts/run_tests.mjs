import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const testsDir = path.resolve(process.cwd(), 'tests');
const files = fs
  .readdirSync(testsDir)
  .filter((f) => f.endsWith('.test.mjs') && f !== 'firestore_rules.test.mjs')
  .sort();

let passed = 0;
for (const file of files) {
  const fullPath = path.join(testsDir, file);
  console.log(`=== ${file} ===`);
  execFileSync(process.execPath, [fullPath], { stdio: 'inherit' });
  passed += 1;
}

console.log(`\nALL ${passed} UNIT TEST SUITES PASSED`);
