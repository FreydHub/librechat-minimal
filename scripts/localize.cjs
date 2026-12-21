'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const root = process.env.CLIENT_DIST || '/app/client/dist';
const dictionary = JSON.parse(fs.readFileSync(process.env.RU_PATCH || '/tmp/ru.json', 'utf8'));
const indexPath = path.join(root, 'index.html');
let index = fs.readFileSync(indexPath, 'utf8');
if (!index.includes('<head>')) throw new Error('Unsupported upstream HTML shell');
index = index.replace(/<html lang="[^"]*"/, '<html lang="ru"');
index = index.replace('<head>', '<head>\n<script src="/ru-default.js"></script>\n<link rel="stylesheet" href="/minimal.css">');
fs.writeFileSync(indexPath, index);
// Vite exports the release's locale object as `t` (or `default` in unshared
// chunks). Merge into that object, preserving its name and existing strings.
const assets = path.join(root, 'assets');
let patched = 0;
let ariaPatched = 0;
const ariaLabels = {
  'Login form': 'Форма входа',
  'Registration form': 'Форма регистрации',
  'Submit registration': 'Отправить регистрацию',
  'Login': 'Войти',
  'Password reset form': 'Форма сброса пароля',
  'Continue with password reset': 'Продолжить сброс пароля',
  'Resize sidebar': 'Изменить ширину боковой панели',
};
for (const name of fs.readdirSync(assets)) {
  if (!name.endsWith('.js')) continue;
  const file = path.join(assets, name);
  let code = fs.readFileSync(file, 'utf8');
  const original = code;
  code = code.replace(/("aria-label"\s*:\s*)(["'`])([^"'`]+)\2/g, (match, prefix, quote, label) => {
    if (!ariaLabels[label]) return match;
    ariaPatched++;
    return `${prefix}(document.documentElement.lang.startsWith("ru")?${JSON.stringify(ariaLabels[label])}:${JSON.stringify(label)})`;
  });
  if (code.includes('Слева направо') && code.includes('com_auth_login')) {
    const exported = code.match(/export\{([\w$]+) as (?:default|t)\}/);
    if (!exported) throw new Error('Unsupported upstream Russian locale bundle');
    // Shared JSON chunks export a frozen module namespace with getter properties;
    // its `.default` is the mutable JSON dictionary actually consumed by i18next.
    code = code.replace(exported[0], `Object.assign(${exported[1]}.default??${exported[1]},${JSON.stringify(dictionary)});${exported[0]}`);
    patched++;
  }
  if (code === original) continue;
  fs.writeFileSync(file, code);
  // The release serves precompressed assets. Keep those representations in sync
  // or browsers accepting gzip/Brotli receive the unpatched dictionary.
  if (fs.existsSync(file + '.gz')) fs.writeFileSync(file + '.gz', zlib.gzipSync(code));
  if (fs.existsSync(file + '.br')) fs.writeFileSync(file + '.br', zlib.brotliCompressSync(code));
}
if (patched !== 1) throw new Error(`Expected one Russian locale bundle, found ${patched}`);
console.log(`Russian default installed; ${Object.keys(dictionary).length} translation overrides; ${ariaPatched} accessible labels`);
