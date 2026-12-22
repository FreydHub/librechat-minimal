const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const script = fs.readFileSync('scripts/ru-default.js', 'utf8');
function run({ cookie = '', stored = null, denied = false, forceRussian = false, forceViaMeta = false } = {}) {
  const document = { cookie, querySelector: () => forceViaMeta ? { getAttribute: () => 'ru' } : null, documentElement: { lang: 'en-US', getAttribute: name => name === 'data-force-language' && forceRussian ? 'ru' : null } };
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
test('a profile without forced Russian preserves explicit language choices', () => {
  assert.equal(run({ cookie: 'lang=en', stored: '"en"' }).value, '"en"');
  assert.equal(run({ stored: '"auto"' }).value, '"auto"');
  assert.equal(run({ cookie: 'x=1; lang=de' }).document.cookie, 'x=1; lang=de');
});

test('the Russian deployment profile also replaces English settings left by another installation', () => {
  const { document, value } = run({ cookie: 'lang=en', stored: '"en"', forceRussian: true });
  assert.equal(value, '"ru"');
  assert.match(document.cookie, /^lang=ru;/);
  assert.equal(document.documentElement.lang, 'ru');
  assert.match(run({ cookie: 'lang=en', denied: true, forceRussian: true }).document.cookie, /^lang=ru;/);
  assert.equal(run({ cookie: 'lang=en', stored: '"en"', forceViaMeta: true }).value, '"ru"');
});
test('cookie fallback works when Web Storage is denied', () => {
  assert.match(run({ denied: true }).document.cookie, /^lang=ru;/);
});
