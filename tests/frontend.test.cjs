const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { mergeDictionary, replaceExactly } = require('../scripts/prepare-frontend.cjs');

test('Russian resources cannot fall back to English through a missing or empty key', () => {
  assert.throws(() => mergeDictionary({ one: 'One', two: 'Two' }, { one: 'Один' }, {}), /1 missing keys/);
  assert.throws(() => mergeDictionary({ one: 'One' }, {}, { one: ' ' }), /missing keys/);
  assert.deepEqual(mergeDictionary({ one: 'One' }, { one: 'Раз' }, { one: 'Один' }), { one: 'Один' });
});

test('the complete release dictionary has Russian strings and intact interpolation', () => {
  const en = JSON.parse(fs.readFileSync('localization/en.json', 'utf8'));
  const ru = JSON.parse(fs.readFileSync('localization/ru.json', 'utf8'));
  const technical = JSON.parse(fs.readFileSync('localization/technical-terms.json', 'utf8'));
  assert.deepEqual(Object.keys(ru).sort(), Object.keys(en).sort());
  assert.equal(Object.keys(mergeDictionary(en, {}, ru, technical)).length, 4070);
  for (const [key, value] of Object.entries(technical)) assert.equal(ru[key], value, key);
  assert.throws(() => mergeDictionary({ one: 'Settings' }, {}, { one: 'Settings' }, {}), /Untranslated Russian UI/);
});

test('interpolation and rich-text tags must survive translation exactly', () => {
  assert.throws(() => mergeDictionary({ one: 'Hi {{name}}' }, {}, { one: 'Привет {{user}}' }), /invalid placeholders/);
  assert.throws(() => mergeDictionary({ one: '<0>Open</0>' }, {}, { one: 'Открыть' }), /invalid placeholders/);
  assert.deepEqual(mergeDictionary({ one: '<0>Hi {{name}}</0>' }, {}, { one: '<0>Привет {{name}}</0>' }), { one: '<0>Привет {{name}}</0>' });
});

test('upstream source changes fail closed instead of silently losing a frontend patch', () => {
  assert.throws(() => replaceExactly('new component', 'old component', 'patched', 'test'), /Unsupported upstream/);
  assert.throws(() => replaceExactly('old old', 'old', 'patched', 'test'), /2/);
  assert.equal(replaceExactly('old component', 'old', 'new', 'test'), 'new component');
});

test('frontend, backend and database use the reviewed immutable version contract', () => {
  const lock = JSON.parse(fs.readFileSync('deployment.lock.json', 'utf8'));
  const dockerfile = fs.readFileSync('Dockerfile', 'utf8');
  const compose = fs.readFileSync('docker-compose.yml', 'utf8');
  for (const component of [lock.librechat, lock.mongodb, lock.frontendBuilder]) assert.match(component.image, /@sha256:[a-f0-9]{64}$/);
  assert.ok(dockerfile.includes(lock.librechat.image));
  assert.ok(dockerfile.includes(lock.librechat.commit));
  assert.ok(dockerfile.includes(lock.librechat.sourceSha256));
  assert.ok(dockerfile.includes(lock.frontendBuilder.image));
  assert.ok(compose.includes(lock.mongodb.image));
  assert.doesNotMatch(compose, /container_name:/);
  assert.match(compose, /\$\{COMPOSE_PROJECT_NAME/);
});
