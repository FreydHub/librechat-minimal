const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const bash = process.env.BASH_BIN || (process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash');
function fixture() {
  fs.mkdirSync('tmp', { recursive: true });
  const dir = fs.mkdtempSync(path.resolve('tmp/setup-test-'));
  for (const file of ['setup.sh', '.env.example', 'librechat.yaml']) fs.copyFileSync(file, path.join(dir, file));
  fs.mkdirSync(path.join(dir, 'fake-bin'));
  fs.writeFileSync(path.join(dir, 'fake-bin/docker'), '#!/usr/bin/env bash\nif [[ "$1" == info && "${TEST_DOCKER_DOWN:-0}" == 1 ]]; then exit 1; fi\nexit 0\n', { mode: 0o755 });
  return dir;
}
function run(dir, env = {}) {
  return spawnSync(bash, ['-c', 'export PATH="$PWD/fake-bin:$PATH"; SETUP_NONINTERACTIVE=1 ./setup.sh'], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, ...env }, timeout: 30_000,
  });
}
test('setup creates four correctly sized secrets and never rotates them on rerun', () => {
  const dir = fixture();
  const first = run(dir);
  assert.equal(first.status, 0, first.stderr);
  const before = fs.readFileSync(path.join(dir, '.env'), 'utf8');
  for (const [name, size] of [['JWT_SECRET', 64], ['JWT_REFRESH_SECRET', 64], ['CREDS_KEY', 64], ['CREDS_IV', 32]]) {
    assert.match(before, new RegExp(`^${name}='[a-f0-9]{${size}}'$`, 'm'));
  }
  const second = run(dir);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(fs.readFileSync(path.join(dir, '.env'), 'utf8'), before);
});
test('model IDs render into YAML without changing unrelated settings', () => {
  const dir = fixture();
  const result = run(dir, { LLM_MODEL: 'provider/test-model:free' });
  assert.equal(result.status, 0, result.stderr);
  const yaml = fs.readFileSync(path.join(dir, 'librechat.yaml'), 'utf8');
  assert.match(yaml, /default: \["provider\/test-model:free"\]/);
  assert.match(yaml, /titleModel: "provider\/test-model:free"/);
  assert.ok(yaml.includes('webSearch: false'));
});
test('dotenv values remain data, including dollar signs, quotes and command substitution', () => {
  const dir = fixture();
  const key = 'key$HOME#with\'quote$(touch SHOULD_NOT_EXIST)';
  const result = run(dir, { LLM_API_KEY: key });
  assert.equal(result.status, 0, result.stderr);
  const env = fs.readFileSync(path.join(dir, '.env'), 'utf8');
  assert.ok(env.includes("LLM_API_KEY='" + key.replaceAll("'", "\\'") + "'"));
  assert.equal(fs.existsSync(path.join(dir, 'SHOULD_NOT_EXIST')), false);
  assert.equal(run(dir).status, 0);
  assert.equal(fs.readFileSync(path.join(dir, '.env'), 'utf8'), env);
});
test('setup stops with a clear error when the Docker engine is unavailable', () => {
  const dir = fixture();
  const result = run(dir, { TEST_DOCKER_DOWN: '1' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Docker Engine недоступен/);
  assert.equal(fs.existsSync(path.join(dir, '.env')), false);
});
