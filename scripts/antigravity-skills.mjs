// Project-scoped discovery only. Keep the shared skill sources and client settings intact.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../.agents', import.meta.url));
const shared = join(homedir(), '.agents');
const args = process.argv.slice(2);
if (args.length > 1 || (args.length && args[0] !== '--write')) {
  throw new Error('Usage: node scripts/antigravity-skills.mjs [--write]');
}
if (realpathSync(project) !== project) throw new Error('Expected a local .agents directory');

const { hotset } = JSON.parse(readFileSync(join(shared, 'skill-clusters', 'alchemy-taxonomy.json'), 'utf8'));
const hot = new Set(hotset.map(skill => skill.name));
const installed = readdirSync(join(shared, 'skills')).filter(name =>
  !name.startsWith('.') && statSync(join(shared, 'skills', name, 'SKILL.md'), { throwIfNoEntry: false })?.isFile());
if (hot.size !== 14 || hotset.length !== hot.size || ![...hot].every(name => installed.includes(name))) {
  throw new Error('Missing or incomplete managed Alchemy skill selection');
}
const workspace = new Set(readdirSync(join(project, 'skills')));
const exclude = installed.filter(name => !hot.has(name) && !workspace.has(name)).sort();
const output = join(project, 'skills.json');
const manifest = JSON.stringify({ exclude }, null, 2) + '\n';
let status = 'preview';
if (existsSync(output)) {
  if (!statSync(output).isFile() || realpathSync(output) !== output || readFileSync(output, 'utf8') !== manifest) {
    throw new Error('Existing .agents/skills.json differs. Preserve it and review before replacing it.');
  }
  status = 'current';
} else if (args[0] === '--write') {
  writeFileSync(output, manifest, { flag: 'wx', mode: 0o600 });
  status = 'created';
}
console.log(`Antigravity · ${status} · ${hot.size} managed · ${exclude.length} shared entries deferred · project skills retained`);
