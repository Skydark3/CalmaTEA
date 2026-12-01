'use strict';
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
assert.equal(process.env.GCLOUD_PROJECT, 'demo-calmatea-local');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
const cwd = path.resolve(__dirname, '../..');
let result = spawnSync(process.execPath, [path.join(__dirname,'seed.cjs')], {cwd,stdio:'inherit'});
if (result.status !== 0) process.exit(result.status ?? 1);
result = spawnSync('flutter', [
  'test','integration_test/motor_configuration_emulator_test.dart','-d','emulator-5554','--reporter','expanded',
  '--dart-define=USE_FIREBASE_EMULATORS=true',
  '--dart-define=ENABLE_ACTIVITY_EXECUTION=false',
  '--dart-define=ENABLE_ACTIVITY_PREVIEW=false',
  '--dart-define=ENABLE_EXECUTION_HISTORY=false',
  '--dart-define=ENABLE_EXECUTION_METRICS=false',
], {cwd,stdio:'inherit',shell:process.platform==='win32'});
if (result.status !== 0) process.exit(result.status ?? 1);
result = spawnSync(process.execPath, [path.join(__dirname,'verify.cjs')], {cwd,stdio:'inherit'});
process.exitCode = result.status ?? 1;
