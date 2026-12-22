'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const tokens = value => [...value.matchAll(/\{\{[^}]+\}\}|<\/?(?:\d+|[A-Za-z][^>]*)>/g)].map(x => x[0]).sort();
function mergeDictionary(english, russian, overrides, technicalTerms) {
  const merged = { ...russian, ...overrides };
  const missing = Object.keys(english).filter(key => typeof merged[key] !== 'string' || !merged[key].trim());
  const invalid = Object.keys(english).filter(key => typeof merged[key] === 'string' && JSON.stringify(tokens(english[key])) !== JSON.stringify(tokens(merged[key])));
  if (technicalTerms) {
    const untranslated = Object.keys(english).filter(key => typeof merged[key] === 'string' && /[A-Za-z]{3}/.test(merged[key]) && !/[А-Яа-яЁё]/.test(merged[key]) && technicalTerms[key] !== merged[key]);
    if (untranslated.length) throw Error(`Untranslated Russian UI values: ${untranslated.slice(0, 12)}`);
  }
  if (missing.length || invalid.length) throw Error(`Russian dictionary: ${missing.length} missing keys [${missing.slice(0, 8)}]; ${invalid.length} invalid placeholders [${invalid.slice(0, 8)}]`);
  return Object.fromEntries(Object.keys(english).map(key => [key, merged[key]]));
}
function replaceExactly(text, before, after, label, expected = 1) {
  const count = text.split(before).length - 1;
  if (count !== expected) throw Error(`Unsupported upstream ${label}: expected ${expected} matches, found ${count}`);
  return text.split(before).join(after);
}
function prepareFrontend(root, dictionaryFile, profileFile, lockFile) {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
  const write = (file, text) => fs.writeFileSync(path.join(root, file), text);
  const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
  if (JSON.parse(read('package.json')).version !== `v${lock.librechat.version}`) throw Error('Unsupported LibreChat source version');
  const profile = JSON.parse(fs.readFileSync(profileFile, 'utf8'));
  const requireSource = createRequire(path.join(root, 'package.json'));
  const ts = requireSource('typescript');
  const ast = (file, text) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const patch = (file, before, after, expected = 1) => write(file, replaceExactly(read(file), before, after, file, expected));
  const dictionary = mergeDictionary(JSON.parse(read('client/src/locales/en/translation.json')), JSON.parse(read('client/src/locales/ru/translation.json')), JSON.parse(fs.readFileSync(dictionaryFile, 'utf8')), JSON.parse(fs.readFileSync(process.env.TECHNICAL_TERMS || '/tmp/technical-terms.json', 'utf8')));
  write('client/src/locales/ru/translation.json', JSON.stringify(dictionary, null, 2) + '\n');

  // Compile Russian into the initial resource bundle, before the first React render.
  patch('client/src/locales/i18n.ts', "import translationEn from './en/translation.json';", "import translationEn from './en/translation.json';\nimport translationRu from './ru/translation.json';");
  patch('client/src/locales/i18n.ts', '  en: { translation: translationEn },', '  en: { translation: translationEn },\n  ru: { translation: translationRu },');
  patch('client/src/locales/i18n.ts', "new Set<SupportedLocale>(['en'])", "new Set<SupportedLocale>(['en', 'ru'])");
  patch('client/src/locales/i18n.ts', 'cookieLang || storedLang || getNavigatorLanguage()', "cookieLang || storedLang || 'ru'");
  patch('client/src/locales/i18n.ts', "  lng: 'en',", "  lng: 'ru',");
  const store = 'client/src/store/language.ts';
  const language = read(store).replace(/  const userLang =\n[\s\S]*?\n    'en';/, "  const userLang = 'ru';");
  if (language === read(store)) throw Error('Unsupported upstream language store');
  write(store, language);
  patch('client/index.html', '<html lang="en-US">', profile.forceRussian ? '<html lang="ru" data-force-language="ru">' : '<html lang="ru">');
  patch('client/index.html', '  <head>', '  <head>\n    <script src="/ru-default.js"></script>');
  if (profile.forceRussian) {
    patch('client/index.html', '  <head>', '  <head>\n    <meta name="librechat-language-policy" content="ru" />');
    patch('client/src/locales/i18n.ts', "return resolveLocale(locale === 'auto' ? getNavigatorLanguage() : locale);", "return 'ru';");
    patch(store, "return Cookies.get('lang') || readStoredLang() || userLang;", "return 'ru';");
  }

  function removeJsx(file, names, predicate = () => true) {
    const text = read(file);
    const tree = ast(file, text);
    const edits = [];
    const visit = node => {
      const tag = ts.isJsxSelfClosingElement(node) ? node.tagName : ts.isJsxElement(node) ? node.openingElement.tagName : undefined;
      if (tag && names.includes(tag.getText(tree)) && predicate(node.getText(tree))) { edits.push([node.getStart(tree), node.end]); return; }
      ts.forEachChild(node, visit);
    };
    visit(tree);
    if (!edits.length) throw Error(`Unsupported upstream JSX in ${file}: ${names}`);
    let updated = text;
    for (const [start, end] of edits.sort((a, b) => b[0] - a[0])) updated = updated.slice(0, start) + '<></>' + updated.slice(end);
    write(file, updated);
  }
  function filterRegistry(file, variable, keep) {
    const text = read(file);
    const tree = ast(file, text);
    let target;
    const visit = node => {
      if (ts.isVariableDeclaration(node) && node.name.getText(tree) === variable && node.initializer && ts.isArrayLiteralExpression(node.initializer)) target = node.initializer;
      ts.forEachChild(node, visit);
    };
    visit(tree);
    if (!target) throw Error(`Unsupported upstream registry ${variable}`);
    const entries = target.elements.filter(node => keep(node.getText(tree)));
    if (entries.length === target.elements.length) throw Error(`No profile entries filtered from ${variable}`);
    write(file, text.slice(0, target.getStart(tree)) + '[\n' + entries.map(node => node.getText(tree)).join(',\n') + '\n]' + text.slice(target.end));
  }
  if (!profile.projects) {
    const conversations = 'client/src/components/UnifiedSidebar/ConversationsSection.tsx';
    removeJsx(conversations, ['ProjectsSection']);
    patch(conversations, "const showProjectChats = useAtomValue(showProjectChatsAtom);", 'const showProjectChats = false;');
    patch(conversations, '{ enabled: isAuthenticated, staleTime: 30000, cacheTime: 300000 },', '{ enabled: false, staleTime: 30000, cacheTime: 300000 },');
    const source = read(conversations).replace(/  const scopeToUnassigned =\n[\s\S]*?\n    !\(projectsFailed && projectsData == null\);/, '  const scopeToUnassigned = false;');
    if (source === read(conversations)) throw Error('Unsupported upstream project chat scoping');
    write(conversations, source);
    patch(conversations, 'const hasProjects = !projectsLoaded || (projectsData?.pages[0]?.projects?.length ?? 0) > 0;', 'const hasProjects = false;');
    patch(conversations, 'isPending={!projectsLoaded && !projectsFailed}', 'isPending={false}');
    removeJsx('client/src/components/Conversations/ChatFilterMenu.tsx', ['Toggle'], text => text.includes('com_ui_show_project_chats'));
    removeJsx('client/src/components/Chat/Input/ChatForm.tsx', ['ProjectLandingChip']);
    removeJsx('client/src/components/Chat/ChatView.tsx', ['ProjectBadge']);
    patch('client/src/routes/index.tsx', 'lazy: loadProjectsView,', 'element: <Navigate to="/c/new" replace={true} />,');
    patch('client/src/routes/index.tsx', 'lazy: loadProjectWorkspace,', 'element: <Navigate to="/c/new" replace={true} />,');
  }
  if (!profile.composerPalette) patch('packages/chat/src/components/composer/Palette.tsx', 'const ComposerPalette: React.NamedExoticComponent<ComposerPaletteProps> = memo(Palette);', 'const ComposerPalette: React.NamedExoticComponent<ComposerPaletteProps> = memo(function MinimalComposerPalette(_props: ComposerPaletteProps) { return null; });');
  if (profile.hiddenSettings.length || profile.hiddenSettingsTabs.length) {
    filterRegistry('client/src/components/Nav/Settings/registry.tsx', 'registry', text => {
      const id = text.match(/\bid:\s*'([^']+)'/)?.[1];
      const tab = text.match(/\btab:\s*(?:SettingsTabValues\.)?([A-Z]+)/)?.[1];
      return !(profile.forceRussian && id === 'language') && !profile.hiddenSettings.includes(id) && !profile.hiddenSettingsTabs.includes(tab);
    });
    filterRegistry('client/src/components/Nav/Settings/types.ts', 'TABS', text => !profile.hiddenSettingsTabs.some(tab => text.includes(`id: SettingsTabValues.${tab},`)));
  }
  // Display the configured label without renaming endpoint IDs in saved chats.
  patch('client/src/hooks/Endpoint/useEndpoints.ts', 'label: alternateName[ep] || ep,', "label: getEndpointField(endpointsConfig, ep, 'modelDisplayLabel') || alternateName[ep] || ep,");
  patch('client/src/hooks/Input/useMentions.ts', '  getConfigDefaults,', '  getConfigDefaults,\n  getEndpointField,');
  patch('client/src/hooks/Input/useMentions.ts', "label: alternateName[endpoint as string] ?? endpoint ?? '',", "label: getEndpointField(endpointsConfig, endpoint, 'modelDisplayLabel') || alternateName[endpoint as string] || endpoint || '',");
  const avatar = 'packages/client/src/components/Avatar.tsx';
  patch(avatar, "import { useAvatar } from '~/hooks';", "import { useAvatar, useLocalize } from '~/hooks';");
  patch(avatar, '  const avatarSrc = useAvatar(user);', '  const avatarSrc = useAvatar(user);\n  const localize = useLocalize();');
  patch(avatar, "() => alt || `${user?.name || user?.username || user?.email || ''}'s avatar`,", "() => alt || `${localize('com_ui_avatar')}: ${user?.name || user?.username || user?.email || ''}`,");
  patch(avatar, '[alt, user?.name, user?.username, user?.email],', '[alt, localize, user?.name, user?.username, user?.email],');
  const toast = 'packages/client/src/components/Toast.tsx';
  patch(toast, '>(({ className, ...props }, ref) => (', '>(({ className, ...props }, ref) => {\n  const localize = useLocalize();\n  return (');
  patch(toast, '    ref={ref}', "    ref={ref}\n    label={`${localize('com_ui_settings_section_notifications')} ({hotkey})`}");
  patch(toast, "));\nToastViewport.displayName", ");\n});\nToastViewport.displayName");
  const link = 'client/src/components/Conversations/ConvoLink.tsx';
  patch(link, "const displayTitle = title || localize('com_ui_untitled');", "const displayTitle = !title || /^new chat$/i.test(title) ? localize('com_ui_new_chat') : title;");
  patch(link, "title: title || localize('com_ui_untitled'),", 'title: displayTitle,', 2);

  const aria = {
    'Login form': 'Форма входа', 'Registration form': 'Форма регистрации', 'Submit registration': 'Отправить регистрацию',
    'Login': 'Войти', 'Password reset form': 'Форма сброса пароля', 'Continue with password reset': 'Продолжить сброс пароля', 'Resize sidebar': 'Изменить ширину боковой панели',
  };
  let ariaCount = 0;
  function localizeAria(directory) {
    for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
      const file = path.posix.join(directory, entry.name);
      if (entry.isDirectory()) { localizeAria(file); continue; }
      if (!/\.[jt]sx?$/.test(file) || /\.(spec|test)\./.test(file)) continue;
      const text = read(file);
      const updated = text.replace(/aria-label="([^"]+)"/g, (match, label) => {
        if (!aria[label]) return match;
        ariaCount++;
        return `aria-label={document.documentElement.lang.startsWith('ru') ? ${JSON.stringify(aria[label])} : ${JSON.stringify(label)}}`;
      });
      if (updated !== text) write(file, updated);
    }
  }
  localizeAria('client/src');
  if (ariaCount !== 8) throw Error(`Unsupported upstream accessible labels: ${ariaCount}`);
  console.log(`Frontend profile applied: ${Object.keys(dictionary).length} Russian keys; no minified bundle patching`);
}
module.exports = { tokens, mergeDictionary, replaceExactly, prepareFrontend };
if (require.main === module) prepareFrontend(process.env.FRONTEND_SOURCE || '/src', process.env.RU_PATCH || '/tmp/ru.json', process.env.FRONTEND_PROFILE || '/tmp/frontend-profile.json', process.env.DEPLOYMENT_LOCK || '/tmp/deployment.lock.json');
