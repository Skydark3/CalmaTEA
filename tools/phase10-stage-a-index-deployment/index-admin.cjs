'use strict';

// Stage A only: metadata GETs and one guarded index-create POST. No document API.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { GoogleAuth } = require('../../functions/node_modules/google-auth-library');
const root = path.resolve(__dirname, '../..');
const frozen = path.join(root, 'tools/phase10-preflight-2026-11-01');
const candidate = path.join(root, 'tools/phase10-release-candidate-2026-11-21');
const projectId = 'calmatea-4c781';
const databaseId = '(default)';
const databaseName = `projects/${projectId}/databases/${databaseId}`;
const firestoreRoot = `https://firestore.googleapis.com/v1/${databaseName}`;
const projectUrl = `https://firebase.googleapis.com/v1beta1/projects/${projectId}`;
const rulesRoot = `https://firebaserules.googleapis.com/v1/projects/${projectId}`;
const releaseUrl = `${rulesRoot}/releases/cloud.firestore`;
const createUrl = `${firestoreRoot}/collectionGroups/sessions/indexes`;
const expected = {
  collectionGroup: 'sessions', queryScope: 'COLLECTION', fields: [
    { fieldPath: 'psychologistId', order: 'ASCENDING' },
    { fieldPath: 'childId', order: 'ASCENDING' },
    { fieldPath: 'startedAt', order: 'DESCENDING' },
  ],
};
const load = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const save = (name, value, exclusive = false) => fs.writeFileSync(
  path.join(__dirname, name), JSON.stringify(value, null, 2) + '\n',
  { encoding: 'utf8', flag: exclusive ? 'wx' : 'w' },
);
let lastEndpoint;

function normalizedIndex(index) {
  const prefix = `${databaseName}/collectionGroups/`;
  assert.ok(index.name.startsWith(prefix), 'INDEX_PROJECT_OR_DATABASE_MISMATCH');
  const suffix = index.name.slice(prefix.length);
  assert.match(suffix, /^[^/]+\/indexes\/[^/]+$/, 'INVALID_INDEX_RESOURCE');
  const nameFields = index.fields.filter(field => field.fieldPath === '__name__');
  assert.ok(nameFields.length <= 1, 'DUPLICATE_NAME_FIELD');
  if (nameFields.length) {
    assert.deepEqual(index.fields[index.fields.length - 1],
      { fieldPath: '__name__', order: 'DESCENDING' }, 'UNEXPECTED_AUTOMATIC_NAME_FIELD');
  }
  return { collectionGroup: suffix.split('/')[0], queryScope: index.queryScope,
    fields: index.fields.filter(field => field.fieldPath !== '__name__') };
}

function validateIndexes(indexes) {
  assert.ok(indexes.length <= 1, 'UNEXPECTED_COMPOSITE_INDEXES');
  if (indexes.length) assert.deepEqual(normalizedIndex(indexes[0]), expected,
    'UNEXPECTED_INDEX_DEFINITION');
}

function assertEndpoint(url, method) {
  const parsed = new URL(url);
  const endpoint = parsed.origin + parsed.pathname;
  assert.equal(parsed.hash, '', 'UNEXPECTED_URL_FRAGMENT');
  if (method === 'POST') {
    assert.equal(endpoint, createUrl, 'ONLY_SPECIFIC_INDEX_CREATION_ALLOWED');
    assert.equal(parsed.search, '', 'NO_CREATE_QUERY_OPTIONS_ALLOWED');
  } else {
    assert.equal(method, 'GET', 'ONLY_GET_OR_SINGLE_POST_ALLOWED');
    const fixed = [projectUrl, firestoreRoot, releaseUrl,
      `${firestoreRoot}/collectionGroups/-/indexes`, `${firestoreRoot}/collectionGroups/-/fields`];
    const ruleset = endpoint.startsWith(`${rulesRoot}/rulesets/`) &&
      /^[a-zA-Z0-9-]+$/.test(endpoint.slice(`${rulesRoot}/rulesets/`.length));
    assert.ok(fixed.includes(endpoint) || ruleset, 'METADATA_ENDPOINT_NOT_ALLOWED');
    for (const key of parsed.searchParams.keys()) assert.ok(['pageToken', 'filter'].includes(key));
  }
  return endpoint;
}

function verifyPackages() {
  const old = require(path.join(frozen, 'verify-local.cjs')).audit();
  const revised = require(path.join(candidate, 'verify-local.cjs')).audit();
  const definition = load(path.join(candidate, 'candidate/firestore.indexes.json'));
  assert.deepEqual(definition, { indexes: [expected], fieldOverrides: [] });
  return { originalPackageIntact: true, revisedPackageIntact: true,
    originalManifestSha256: sha(fs.readFileSync(path.join(frozen, 'manifest.json'))),
    revisedManifestSha256: sha(fs.readFileSync(path.join(candidate, 'manifest.json'))),
    originalTrackedFiles: Object.keys(old.files).length,
    backupFiles: old.verifiedBackupFiles, firebaseCliVersion: old.cli.version,
    nodeVersion: process.version, hashes: revised.hashes };
}

async function snapshot(client) {
  async function get(url) {
    lastEndpoint = assertEndpoint(url, 'GET');
    return (await client.request({url, method: 'GET', retry: false,
      retryConfig: {retry: 0}, timeout: 45000})).data;
  }
  async function list(url, key) {
    const items = [];
    let pageToken;
    do {
      const next = new URL(url);
      if (pageToken) next.searchParams.set('pageToken', pageToken);
      const response = await get(next.href);
      items.push(...(response[key] || []));
      pageToken = response.nextPageToken;
    } while (pageToken);
    return items;
  }
  const project = await get(projectUrl);
  assert.equal(project.projectId, projectId, 'PROJECT_MISMATCH');
  const database = await get(firestoreRoot);
  assert.equal(database.name, databaseName, 'DATABASE_MISMATCH');
  assert.equal(database.type, 'FIRESTORE_NATIVE', 'DATABASE_TYPE_MISMATCH');
  assert.equal(database.uid, load(path.join(frozen, 'backup/database.json')).uid,
    'DATABASE_IDENTITY_CHANGED');
  const release = await get(releaseUrl);
  assert.equal(release.name, `projects/${projectId}/releases/cloud.firestore`);
  assert.ok(release.rulesetName.startsWith(`projects/${projectId}/rulesets/`));
  const ruleset = await get(`https://firebaserules.googleapis.com/v1/${release.rulesetName}`);
  assert.deepEqual(release, load(path.join(frozen, 'backup/release.json')), 'PUBLISHED_RULES_RELEASE_CHANGED');
  assert.deepEqual(ruleset.source, load(path.join(frozen, 'backup/ruleset.json')).source,
    'PUBLISHED_RULES_CONTENT_CHANGED');
  const rulesSha256 = sha(Buffer.from(ruleset.source.files[0].content, 'utf8'));
  assert.equal(rulesSha256, sha(fs.readFileSync(path.join(frozen, 'backup/firestore.rules'))));
  const indexes = await list(`${firestoreRoot}/collectionGroups/-/indexes`, 'indexes');
  const fields = await list(`${firestoreRoot}/collectionGroups/-/fields?filter=indexConfig.usesAncestorConfig%3Dfalse`, 'fields');
  assert.deepEqual({fields}, load(path.join(frozen, 'backup/fields.published.json')),
    'FIELD_INDEX_POLICY_CHANGED');
  assert.deepEqual(await get(releaseUrl), release, 'RULES_RELEASE_CHANGED_DURING_READ');
  validateIndexes(indexes);
  return {checkedAtUtc: new Date().toISOString(), projectId, databaseId,
    databaseLocation: database.locationId, release, rulesSha256, indexes,
    fieldIndexPolicyUnchanged: true, applicationDocumentsRead: 0, documentWrites: 0};
}

async function main(mode) {
  assert.ok(['--inspect', '--create-once', '--status'].includes(mode), 'INVALID_MODE');
  for (const name of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
    assert.ok(!process.env[name], 'EMULATOR_ENVIRONMENT_MUST_BE_ABSENT');
  }
  const packages = verifyPackages();
  const client = await new GoogleAuth({scopes: ['https://www.googleapis.com/auth/cloud-platform']}).getClient();
  if (mode === '--inspect') {
    const before = await snapshot(client);
    save('preflight.json', {packages, before}, true);
    console.log(JSON.stringify({preflight: 'PASS', ...before, packages}, null, 2));
    return;
  }
  const baseline = load(path.join(__dirname, 'preflight.json')).before;
  const current = await snapshot(client);
  assert.deepEqual(current.release, baseline.release, 'RULES_CHANGED_SINCE_PREFLIGHT');
  if (baseline.indexes.length) assert.deepEqual(current.indexes, baseline.indexes,
    'EXISTING_INDEX_CHANGED_SINCE_PREFLIGHT');
  if (mode === '--create-once') {
    if (current.indexes.length) {
      save('creation-response.json', {checkedAtUtc: current.checkedAtUtc,
        postAttempted: false, reason: 'EXACT_INDEX_ALREADY_EXISTS', index: current.indexes[0]}, true);
      console.log(JSON.stringify({postAttempted: false, index: current.indexes[0]}, null, 2));
      return;
    }
    const data = {queryScope: expected.queryScope, fields: expected.fields};
    const request = {authorizedAtUserRequest: true, attemptedAtUtc: new Date().toISOString(),
      projectId, databaseId, method: 'POST', url: createUrl, body: data,
      automaticRetries: 0, documentWrites: 0};
    // Exclusive intent survives ambiguous responses: never replay this POST.
    save('creation-intent.json', request, true);
    lastEndpoint = assertEndpoint(createUrl, 'POST');
    try {
      const response = await client.request({url: createUrl, method: 'POST', data,
        retry: false, retryConfig: {retry: 0}, timeout: 45000});
      const operation = response.data;
      const result = {receivedAtUtc: new Date().toISOString(), postAttempted: true,
        httpStatus: response.status, operationName: operation.name,
        done: operation.done === true,
        indexName: operation.metadata?.index || operation.response?.name || null,
        operationErrorCode: operation.error?.code || null};
      save('creation-response.json', result, true);
      console.log(JSON.stringify(result, null, 2));
    } catch (error) {
      const result = {receivedAtUtc: new Date().toISOString(), postAttempted: true,
        ambiguous: true, httpStatus: error.response?.status || null,
        code: error.response?.data?.error?.status || 'CREATE_RESPONSE_NOT_CONFIRMED',
        nextAction: 'READ_METADATA_ONLY_DO_NOT_RETRY_POST'};
      if (!fs.existsSync(path.join(__dirname, 'creation-response.json'))) save('creation-response.json', result, true);
      console.error(JSON.stringify(result));
      process.exitCode = 2;
    }
    return;
  }
  assert.ok(current.indexes.length === 1, 'AUTHORIZED_INDEX_NOT_FOUND');
  const index = current.indexes[0];
  const beforeNames = baseline.indexes.map(value => value.name);
  const afterNames = current.indexes.map(value => value.name);
  const added = afterNames.filter(value => !beforeNames.includes(value));
  const removed = beforeNames.filter(value => !afterNames.includes(value));
  assert.equal(removed.length, 0, 'INDEX_REMOVED');
  assert.equal(added.length, baseline.indexes.length ? 0 : 1, 'UNEXPECTED_ADDED_INDEX_COUNT');
  const verdict = index.state === 'READY' ? 'ETAPA A APROBADA'
    : index.state === 'CREATING' ? 'ETAPA A PENDIENTE' : 'ETAPA A BLOQUEADA';
  const evidence = {...current, verdict, added, removed, rulesUnchanged: true,
    packages, sourceCodeModified: false, featureFlagsModified: false};
  save(`status-${Date.now()}.json`, evidence, true);
  save('after.json', evidence);
  console.log(JSON.stringify(evidence, null, 2));
  if (verdict === 'ETAPA A BLOQUEADA') process.exitCode = 3;
}

module.exports = {normalizedIndex, validateIndexes, assertEndpoint, expected};
if (require.main === module) main(process.argv[2]).catch(error => {
  console.error(JSON.stringify({stage: 'A', status: 'BLOCKED', endpoint: lastEndpoint,
    httpStatus: error.response?.status || null,
    code: error.code || error.response?.data?.error?.status || 'STAGE_A_FAILED',
    check: error.code === 'ERR_ASSERTION' ? error.message.split('\n')[0] : undefined,
    documentWrites: 0}));
  process.exitCode = 1;
});
