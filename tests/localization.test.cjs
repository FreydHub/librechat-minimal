const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const script = fs.readFileSync('scripts/ru-default.js', 'utf8');
function run({ cookie = '', stored = null, denied = false } = {}) {
  const document = { cookie, documentElement: { lang: 'en-US' } };
  let value = stored;
  vm.runInNewContext(script, {
    document,
    localStorage: {
      getItem() { if (denied) throw Error('denied'); return value; },
      setItem(_, v) { if (denied) throw Error('denied'); value = v; },
    },
  });
  return { document, value };
}
test('new English browser receives Russian before app initialization', () => {
  const { document, value } = run();
  assert.equal(value, '"ru"');
  assert.match(document.cookie, /^lang=ru;/);
  assert.equal(document.documentElement.lang, 'ru');
});
test('explicit cookie or localStorage language is preserved', () => {
  assert.equal(run({ cookie: 'lang=en', stored: '"en"' }).value, '"en"');
  assert.equal(run({ stored: '"auto"' }).value, '"auto"');
  assert.equal(run({ cookie: 'x=1; lang=de' }).document.cookie, 'x=1; lang=de');
});
test('cookie fallback works when Web Storage is denied', () => {
  assert.match(run({ denied: true }).document.cookie, /^lang=ru;/);
});
