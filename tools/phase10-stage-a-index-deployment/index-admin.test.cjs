'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {expected, normalizedIndex, validateIndexes, assertEndpoint} = require('./index-admin.cjs');
const base = 'https://firestore.googleapis.com/v1/projects/calmatea-4c781/databases/(default)';
const valid = {name: 'projects/calmatea-4c781/databases/(default)/collectionGroups/sessions/indexes/local-fixture',
  queryScope: 'COLLECTION', fields: [...expected.fields, {fieldPath: '__name__', order: 'DESCENDING'}]};
test('accepts the exact candidate plus automatic __name__ field', () => {
  assert.deepEqual(normalizedIndex(valid), expected);
  validateIndexes([]);
  validateIndexes([valid]);
});
test('rejects extra indexes and changed definitions', () => {
  assert.throws(() => validateIndexes([valid, valid]));
  assert.throws(() => validateIndexes([{...valid, queryScope: 'COLLECTION_GROUP'}]));
  assert.throws(() => validateIndexes([{...valid, fields: [...valid.fields].reverse()}]));
  assert.throws(() => validateIndexes([{...valid, name: valid.name.replace('calmatea-4c781', 'other')} ]));
});
test('allows only the single authorized index-create POST', () => {
  assertEndpoint(base + '/collectionGroups/sessions/indexes', 'POST');
  for (const url of [base + '/documents', base + '/collectionGroups/other/indexes',
    base + '/collectionGroups/sessions/indexes?force=true']) assert.throws(() => assertEndpoint(url, 'POST'));
  for (const method of ['DELETE', 'PATCH', 'PUT']) assert.throws(() => assertEndpoint(base, method));
});
test('allows metadata GET but rejects application documents and token URLs', () => {
  assertEndpoint(base, 'GET');
  assertEndpoint(base + '/collectionGroups/-/indexes', 'GET');
  for (const url of [base + '/documents/activities/example', 'https://oauth2.googleapis.com/token',
    base + '/collectionGroups/-/indexes?force=true']) assert.throws(() => assertEndpoint(url, 'GET'));
});
