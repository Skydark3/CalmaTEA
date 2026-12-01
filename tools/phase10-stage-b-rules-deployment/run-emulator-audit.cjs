'use strict';
const assert = require('node:assert/strict'), path = require('node:path');
const {spawnSync} = require('node:child_process');
assert.equal(process.env.GCLOUD_PROJECT, 'demo-calmatea-local');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
const root = path.resolve(__dirname, '../..');
const tests = path.join(root, 'firestore-rules-test');
require('../phase10-release-candidate-2026-11-21/verify-local.cjs').audit();
function run(command, args, cwd = root) {
  const result = spawnSync(command, args, {cwd, env: process.env, stdio: 'inherit',
    shell: process.platform === 'win32' && command === 'npm'});
  if (result.error || result.status !== 0) process.exit(result.status ?? 1);
}
const mocha = path.join(tests, 'node_modules/mocha/bin/mocha.js');
run(process.execPath, [mocha, '--timeout', '30000', path.join(__dirname, 'parent-integrity.test.cjs')]);
if (process.argv.includes('--parents-only')) {
  console.log('PARENT INTEGRITY DIAGNOSTIC COMPLETE; no production operations.');
  process.exit(0);
}
run(process.execPath, [mocha, '--timeout', '30000', path.resolve(__dirname, '../phase10-release-candidate-2026-11-21/rollback.test.cjs')]);
// Restores root rules, whose hash matches the authorized immutable candidate.
run('npm', ['test'], tests);
for (const suite of ['test:active-session-e2e', 'test:professional-history-e2e']) {
  run('npm', ['run', 'seed'], tests);
  run('npm', ['run', suite], tests);
}
console.log('STAGE B LOCAL DIAGNOSTIC COMPLETE; passing risk cases are deployment blockers.');
