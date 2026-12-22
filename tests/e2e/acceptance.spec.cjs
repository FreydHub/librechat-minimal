const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const artifact = path.resolve('test-results');
const stateFile = path.join(artifact, 'acceptance-state.json');
let credentials;
let conversationURL;
let conversationTitle;
async function login(page) {
  let authorization;
  page.on('request', r => {
    if (r.url().includes('/api/')) authorization = r.headers().authorization || authorization;
  });
  await page.goto('/login');
  await page.locator('#email').fill(credentials.email);
  await page.locator('#password').fill(credentials.password);
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByTestId('text-input')).toBeVisible();
  return (url) => page.request.get(url, { headers: { authorization } });
}

test.describe.serial('Приёмка минимального LibreChat', () => {
  test('English browser: Russian login, registration and authenticated chat', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Добро пожаловать' })).toBeVisible();
    expect(await page.evaluate(() => navigator.language)).toBe('en-US');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    expect(await page.evaluate(() => localStorage.getItem('lang'))).toBe('"ru"');
    await page.screenshot({ path: path.join(artifact, '01-login-en-browser.png'), fullPage: true });
    await page.getByRole('link', { name: 'Зарегистрироваться' }).click();
    await expect(page.locator('#email')).toHaveAttribute('aria-label', 'Электронная почта');
    credentials = {
      name: 'Тест приёмки', email: `acceptance-${Date.now()}@example.test`,
      password: crypto.randomBytes(18).toString('base64url') + 'aA!9',
    };
    await page.locator('#name').fill(credentials.name);
    await page.locator('#email').fill(credentials.email);
    await page.locator('#password').fill(credentials.password);
    await page.locator('#confirm_password').fill(credentials.password);
    await page.screenshot({ path: path.join(artifact, '02-registration.png'), fullPage: true });
    await page.getByRole('button', { name: 'Отправить регистрацию', exact: true }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 45_000 });
    await page.locator('#email').fill(credentials.email);
    await page.locator('#password').fill(credentials.password);
    await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
    await expect(page.getByTestId('text-input')).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Проекты|Все проекты|Новый проект|Projects|New project)$/ })).toHaveCount(0);
    await page.context().storageState({ path: stateFile });
    fs.writeFileSync(path.join(artifact, 'test-account.json'), JSON.stringify(credentials, null, 2), { mode: 0o600 });
    expect(errors).toEqual([]);
  });

  test('Minimal UI and Russian settings', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const api = await login(page);
    await page.goto('/c/new');
    await expect(page.getByTestId('text-input')).toBeVisible();
    await expect(page.getByTestId('nav-panel-conversations')).toBeVisible();
    await expect(page.locator('[data-testid^="nav-panel-"]')).toHaveCount(1);
    await expect(page.getByTestId('nav-user').getByRole('img')).toHaveAttribute('alt', /^Аватар:/);
    await expect(page.getByRole('region', { name: 'Уведомления (F8)', exact: true })).toHaveCount(1);
    await expect(page.getByTestId('composer-palette-button')).toBeHidden();
    await expect(page.locator('input[type=file]')).toBeHidden();
    const config = await (await api('/api/config')).json();
    expect(config.interface.modelSelect).toBe(true);
    for (const key of ['parameters', 'presets', 'webSearch', 'fileSearch', 'multiConvo', 'bookmarks']) expect(config.interface[key], key).toBe(false);
    await page.getByTestId('model-selector-button').click();
    const provider = page.locator('#endpoint-Corporate-menu');
    await expect(provider).toContainText('Ассистент');
    await expect(page.getByText('Corporate', { exact: true })).toHaveCount(0);
    await provider.hover();
    const model = page.getByRole('option', { name: /qwen3:4b-instruct/ });
    await expect(model).toBeVisible();
    await page.screenshot({ path: path.join(artifact, '09-model-selector-russian.png'), fullPage: true });
    await model.click();
    await expect(page.getByTestId('model-selector-button')).toContainText('qwen3:4b-instruct');
    await expect(page.getByRole('button', { name: /^(Проекты|Все проекты|Новый проект|Projects|New project)$/ })).toHaveCount(0);
    await expect(page.getByTestId('composer-palette-button')).toHaveCount(0);
    await page.goto('/projects');
    await expect(page).toHaveURL(/\/c\/new/);
    await expect(page.getByTestId('text-input')).toBeVisible();
    await page.screenshot({ path: path.join(artifact, '03-minimal-chat.png'), fullPage: true });
    await page.getByTestId('nav-user').click();
    await page.getByTestId('nav-settings').click();
    await expect(page.getByRole('tab').first()).toBeVisible();
    const tabs = await page.getByRole('tab').allTextContents();
    expect(tabs).not.toContain('Голос');
    expect(tabs).not.toContain('Speech');
    const audit = {};
    for (let i = 0; i < tabs.length; i++) {
      await page.getByRole('tab').nth(i).click();
      const panel = page.getByRole('tabpanel');
      await expect(panel).toBeVisible();
      audit[tabs[i]] = await panel.innerText();
      await page.screenshot({ path: path.join(artifact, `04-settings-${i}.png`), fullPage: true });
    }
    fs.writeFileSync(path.join(artifact, 'settings-audit.json'), JSON.stringify(audit, null, 2));
    for (const text of Object.values(audit)) expect(text).not.toMatch(/com_[a-z][a-z0-9_]+/);
    for (const text of Object.values(audit)) expect(text).not.toMatch(/Связываемые ссылки|Управление файлами|Slack|кэширование TTS|распознавание речи/i);
    for (const text of Object.values(audit)) expect(text).not.toMatch(/(?:^|\n)(?:Appearance|Settings|General|Chat|Speech|Data|Account|Steer|Your channel account links|Checking this connection…)(?:$|\n)/);
    await context.close();
  });

  test('Real local LLM: answers and Russian titles for Russian and English prompts', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'en-US' });
    const page = await context.newPage();
    const api = await login(page);
    await page.goto('/c/new');
    await expect(page.getByTestId('text-input')).toBeVisible();
    await expect(page.getByTestId('model-selector-button')).toContainText('qwen3:4b-instruct');
    await page.getByTestId('text-input').fill('Ответь по-русски одним коротким предложением: как ухаживать за комнатным кактусом?');
    await page.getByTestId('text-input').press('Enter');
    await expect(page).toHaveURL(/\/c\/(?!new)[a-f0-9-]+/, { timeout: 90_000 });
    await expect(page.getByRole('button', { name: /остановить|прервать/i })).toHaveCount(0, { timeout: 150_000 });
    // Poll the persisted title: it arrives asynchronously after the final response.
    const id = page.url().split('/c/')[1];
    await expect.poll(async () => {
      const r = await api(`/api/convos/${id}`);
      return r.ok() ? (await r.json()).title : '';
    }, { timeout: 150_000 }).toMatch(/[А-Яа-яЁё]/);
    const convo = await (await api(`/api/convos/${id}`)).json();
    expect(convo.title).not.toMatch(/New Chat|Новый чат/);
    expect(convo.title).toMatch(/[Кк]акту/);
    const messages = await (await api(`/api/messages/${id}`)).json();
    fs.writeFileSync(path.join(artifact, 'conversation-russian.json'), JSON.stringify({ convo, messages }, null, 2));
    const assistant = messages.find(m => !m.isCreatedByUser);
    expect(assistant).toBeTruthy();
    expect(assistant.error).not.toBe(true);
    const texts = JSON.stringify(assistant.content || assistant.text);
    expect(texts).toMatch(/[Кк]акту/);
    expect(texts).not.toMatch(/Error connecting|error occurred/i);
    conversationURL = page.url();
    conversationTitle = convo.title;
    await expect(page.getByText(conversationTitle, { exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(artifact, '05-real-llm-chat.png'), fullPage: true });
    await page.goto('/c/new');
    await page.getByTestId('text-input').fill('In one short sentence, explain how to cook rice.');
    await page.getByTestId('text-input').press('Enter');
    await expect(page).toHaveURL(/\/c\/(?!new)[a-f0-9-]+/, { timeout: 90_000 });
    const enId = page.url().split('/c/')[1];
    await expect.poll(async () => {
      const r = await api(`/api/convos/${enId}`);
      return r.ok() ? (await r.json()).title : '';
    }, { timeout: 150_000 }).toMatch(/[А-Яа-яЁё]/);
    const enConvo = await (await api(`/api/convos/${enId}`)).json();
    expect(enConvo.title).not.toMatch(/[A-Za-z]/);
    expect(enConvo.title).toMatch(/[Рр]ис/);
    await expect(page.getByText(enConvo.title, { exact: true })).toBeVisible();
    fs.writeFileSync(path.join(artifact, 'conversation-english-title.json'), JSON.stringify({ title: enConvo.title }, null, 2));
    await context.close();
  });

  test('Exactly two containers and preserved account/messages after restart', async ({ browser }) => {
    const names = execFileSync('docker', ['compose', 'ps', '--services', '--status', 'running'], { encoding: 'utf8' }).trim().split(/\r?\n/).sort();
    expect(names).toEqual(['api', 'mongodb']);
    execFileSync('docker', ['compose', 'restart'], { encoding: 'utf8', timeout: 120_000 });
    execFileSync('docker', ['compose', 'up', '-d', '--wait', '--wait-timeout', '180'], { encoding: 'utf8', timeout: 210_000 });
    const context = await browser.newContext({ locale: 'en-US' });
    const page = await context.newPage();
    const api = await login(page);
    await page.goto(conversationURL);
    await expect(page.getByText('Ответь по-русски одним коротким предложением: как ухаживать за комнатным кактусом?', { exact: true })).toBeVisible();
    const id = conversationURL.split('/c/')[1];
    const convo = await (await api(`/api/convos/${id}`)).json();
    expect(convo.title).toBe(conversationTitle);
    await page.screenshot({ path: path.join(artifact, '06-after-restart.png'), fullPage: true });
    await context.close();
  });

  test('English language settings from another deployment do not leak into the Russian profile', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ locale: 'en-US' });
    await context.addCookies([{ name: 'lang', value: 'en', url: baseURL }]);
    // Seed the document once; the same-origin audio iframe shares this storage.
    await context.addInitScript(() => { if (window === window.top) localStorage.setItem('lang', '"en"'); });
    const page = await context.newPage();
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Добро пожаловать' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    expect(await page.evaluate(() => localStorage.getItem('lang'))).toBe('"ru"');
    await context.close();
  });

  test('Mobile navigation and conversation actions remain Russian and contain no projects', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await login(page);
    await page.getByTestId('header-open-sidebar-button').click();
    await expect(page.getByRole('button', { name: /^(Проекты|Все проекты|Новый проект|Projects|New project)$/ })).toHaveCount(0);
    await page.locator('[data-conversation-link]').first().hover();
    await page.getByTestId('convo-options-trigger').first().click();
    const menu = page.getByRole('menu').last();
    await expect(menu).toBeVisible();
    await expect(menu).not.toContainText(/Rename|Delete|Archive|Mark as|Pin|Project|com_ui_/);
    await page.screenshot({ path: path.join(artifact, '08-mobile-russian.png'), fullPage: true });
    await context.close();
  });

  test('the minimal frontend applies to administrator accounts too', async ({ browser }) => {
    const changeRole = role => execFileSync('docker', ['compose', 'exec', '-T', 'mongodb', 'mongosh', '--quiet', 'LibreChat', '--eval', `const r=db.users.updateOne({email:${JSON.stringify(credentials.email)}},{$set:{role:${JSON.stringify(role)}}});if(r.matchedCount!==1)quit(1);print('ok');`], { encoding: 'utf8' });
    let context;
    try {
      changeRole('ADMIN');
      context = await browser.newContext({ locale: 'en-US' });
      const page = await context.newPage();
      const api = await login(page);
      expect((await (await api('/api/user')).json()).role).toBe('ADMIN');
      await expect(page.getByTestId('nav-panel-conversations')).toBeVisible();
      await expect(page.locator('[data-testid^="nav-panel-"]')).toHaveCount(1);
      await expect(page.getByRole('button', { name: /^(Проекты|Все проекты|Новый проект|Projects|New project)$/ })).toHaveCount(0);
      await expect(page.getByTestId('composer-palette-button')).toHaveCount(0);
      await page.goto('/projects');
      await expect(page).toHaveURL(/\/c\/new/);
      await page.getByTestId('nav-user').click();
      await page.getByTestId('nav-settings').click();
      const tabs = await page.getByRole('tab').allTextContents();
      expect(tabs).not.toContain('Голос');
      expect(tabs).not.toContain('Speech');
    } finally {
      await context?.close();
      changeRole('USER');
    }
  });
});
