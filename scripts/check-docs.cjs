/* Local LLM checks documentation with no source files or network context. */
const fs = require('node:fs');
const crypto = require('node:crypto');
const files = ['AGENTS.md', 'docs/ARCHITECTURE.md', 'docs/SCALING.md'];
const input = files.map(file => ({ file, text: fs.readFileSync(file, 'utf8') }));
const question = 'Объясни, как устроен проект и как включить в нём вкладку агентов';
(async () => {
  const response = await fetch(process.env.DOCS_LLM_URL || 'http://127.0.0.1:11434/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.DOCS_LLM_MODEL || 'qwen3:4b-instruct',
      messages: [
        { role: 'system', content: 'Ты кодинг-агент. Используй только приложенные документы. Ответь по-русски кратко, не более 250 слов. Назови контейнеры, хранилища и внешний LLM. Перечисли точные YAML-поля, провайдер и переменную ENDPOINTS, которые нужно изменить для вкладки агентов; укажи команду применения. Не придумывай значения. /no_think' },
        { role: 'user', content: question + '\n\n' + input.map(x => `--- ${x.file} ---\n${x.text}`).join('\n\n') },
      ], temperature: 0, stream: false, think: false, max_tokens: 1200,
    }), signal: AbortSignal.timeout(600_000),
  });
  if (!response.ok) throw new Error(`Local LLM returned ${response.status}`);
  const result = await response.json();
  const answer = result.choices?.[0]?.message?.content;
  if (!answer) throw new Error('Empty documentation answer');
  const checks = {
    services: /api/i.test(answer) && /mongodb/i.test(answer),
    provider: /Corporate/.test(answer), agents: /agents/.test(answer),
    endpoint: /ENDPOINTS/.test(answer) && /custom,\s*agents/.test(answer),
    apply: /force-recreate/.test(answer),
  };
  fs.mkdirSync('tmp', { recursive: true });
  fs.writeFileSync('tmp/agent-check.json', JSON.stringify({
    question, model: result.model,
    sources: input.map(x => ({ file: x.file, sha256: crypto.createHash('sha256').update(x.text).digest('hex') })),
    answer, checks, usage: result.usage,
  }, null, 2));
  console.log(answer);
  console.log('Checks:', JSON.stringify(checks));
  if (Object.values(checks).some(x => !x)) process.exitCode = 1;
})().catch(error => { console.error(error.message); process.exitCode = 1; });
