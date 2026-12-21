'use strict';
const FALLBACK_TITLE = 'Новый диалог';
function isRussianTitle(title) {
  return typeof title === 'string' && /[А-Яа-яЁё]/.test(title) && /^[А-Яа-яЁё\d\s\p{P}]+$/u.test(title);
}
function wrapGenerateTitle(generate) {
  return async function generateRussianTitle(options) {
    let result;
    try { result = await generate.call(this, options); }
    catch { return { title: FALLBACK_TITLE, language: 'Русский' }; }
    if (isRussianTitle(result?.title)) return result;
    if (typeof result?.title === 'string' && result.title.trim()) {
      try {
        result = await generate.call(this, {
          ...options,
          skipLanguage: true,
          titleMethod: 'completion',
          titlePromptTemplate: options.titlePromptTemplate || 'Пользователь: {input}\nАссистент: {output}',
          titlePrompt: 'Составь короткий заголовок по исходному диалогу строго на русском языке. Сохрани основную тему и объект разговора. Используй только русские буквы, цифры и знаки препинания. Переведи все обычные английские слова на русский. Верни только заголовок без пояснений. /no_think\nДиалог: {convo}\nРусский заголовок:',
        });
      } catch { /* A title failure must not discard the generated chat response. */ }
    }
    return isRussianTitle(result?.title) ? result : { title: FALLBACK_TITLE, language: 'Русский' };
  };
}
module.exports = { isRussianTitle, wrapGenerateTitle, FALLBACK_TITLE };
if (process.env.ENFORCE_RUSSIAN_TITLES === 'true') {
  const { Run } = require('@librechat/agents');
  if (typeof Run?.prototype?.generateTitle !== 'function') {
    throw new Error('Unsupported LibreChat SDK: generateTitle is missing');
  }
  Run.prototype.generateTitle = wrapGenerateTitle(Run.prototype.generateTitle);
}
