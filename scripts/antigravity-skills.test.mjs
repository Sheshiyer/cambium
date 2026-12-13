import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('Antigravity discovery preserves managed and project skills without overwriting customizations', t => {
  const root = mkdtempSync(join(tmpdir(), 'cambium-discovery-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const shared = join(home, '.agents');
  const script = join(root, 'scripts', 'antigravity-skills.mjs');
  const output = join(root, '.agents', 'skills.json');
  const hotset = Array.from({ length: 14 }, (_, i) => ({ name: 'managed-' + i }));
  mkdirSync(join(root, 'scripts'));
  copyFileSync(new URL('./antigravity-skills.mjs', import.meta.url), script);
  mkdirSync(join(root, '.agents', 'skills', 'local'), { recursive: true });
  mkdirSync(join(shared, 'skill-clusters'), { recursive: true });
  writeFileSync(join(shared, 'skill-clusters', 'alchemy-taxonomy.json'), JSON.stringify({ hotset }));
  const install = name => {
    const path = join(shared, 'skills', name);
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, 'SKILL.md'), 'fixture');
  };
  const run = (...args) => spawnSync(process.execPath, [script, ...args], {
    cwd: root, env: { ...process.env, HOME: home }, encoding: 'utf8'
  });

  install('local');
  install('cold');
  assert.notEqual(run('--write').status, 0);
  assert.equal(existsSync(output), false);
  hotset.forEach(({ name }) => install(name));
  assert.equal(run().status, 0);
  assert.equal(existsSync(output), false);
  assert.equal(run('--write').status, 0);
  assert.deepEqual(JSON.parse(readFileSync(output, 'utf8')), { exclude: ['cold'] });
  assert.match(run('--write').stdout, /current/);
  writeFileSync(output, '{"entries":[]}');
  assert.notEqual(run('--write').status, 0);
  assert.equal(readFileSync(output, 'utf8'), '{"entries":[]}');
  assert.equal(readFileSync(join(shared, 'skills', 'cold', 'SKILL.md'), 'utf8'), 'fixture');
});
