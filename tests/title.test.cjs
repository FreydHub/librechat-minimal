const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isRussianTitle, wrapGenerateTitle, FALLBACK_TITLE } = require('../scripts/title-ru.cjs');
test('title policy accepts Russian and rejects English, mixed scripts and empty output', () => {
  assert.equal(isRussianTitle('Уход за кактусом — 2026'), true);
  for (const value of ['Cactus care', 'Как поливать cactus', 'Как поливать кaктус', 'Кактус 花', '', '2026', undefined]) assert.equal(isRussianTitle(value), false);
});
test('valid title is returned without additional LLM calls', async () => {
  let calls = 0;
  const run = wrapGenerateTitle(async () => { calls++; return { title: 'Уход за кактусом' }; });
  assert.equal((await run({})).title, 'Уход за кактусом');
  assert.equal(calls, 1);
});
test('mixed title is regenerated once from the original conversation with provider and method context preserved', async () => {
  const context = { marker: true };
  const calls = [];
  const run = wrapGenerateTitle(async function (options) {
    assert.equal(this, context);
    calls.push(options);
    return { title: calls.length === 1 ? 'Полив cactus' : 'Полив комнатного кактуса' };
  });
  assert.equal((await run.call(context, { provider: 'openai', inputText: 'original' })).title, 'Полив комнатного кактуса');
  assert.equal(calls[1].inputText, 'original');
  assert.equal(calls[1].provider, 'openai');
  assert.match(calls[1].titlePrompt, /\{convo\}/);
  assert.equal(calls.length, 2);
});
test('invalid translation or title failure uses a Russian fallback', async () => {
  assert.equal((await wrapGenerateTitle(async () => ({ title: 'English' }))({})).title, FALLBACK_TITLE);
  assert.equal((await wrapGenerateTitle(async () => { throw Error('unavailable'); })({})).title, FALLBACK_TITLE);
});
