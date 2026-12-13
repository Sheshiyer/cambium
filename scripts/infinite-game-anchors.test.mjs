import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  renderDocumentationInventoryMarkdown,
  validateDocumentationInventory,
} from './documentation-inventory.mjs';
import { buildDocumentationInventorySources } from './documentation-inventory-sources.mjs';

const root = new URL('..', import.meta.url);
const repositoryRoot = fs.realpathSync(path.resolve(new URL('.', root).pathname));
const approvedGoal = "Consolidate Cambium's doctrine into a provenance-preserving infinite-game architecture anchored by canonical VISION.md and renewable MISSION.md, with ISA and GSD as the only goal/planning authorities. Map vision → mission → finite goals → tasks → evidence → learning as a fractal graph, and expose Ralph next actions, skill-cluster and OmniRoute flows, gates, and stop conditions through Temperance.";
const labsConsolidationGoal = "Consolidate Cambium's production Cloudflare authority in the Thoughtseed Labs account, reconcile exact 9d9d source assets through provenance-bound gates, and retire the legacy source only after verified parity and a founder-approved rollback window.";

function run(command, args, { encoding = 'utf8', cwd = repositoryRoot, input, maxBuffer = 256 * 1024 * 1024 } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    encoding,
    input,
    maxBuffer,
    env: { ...process.env, TZ: 'UTC', LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0' },
  });
  assert.equal(result.status, 0, Buffer.isBuffer(result.stderr) ? result.stderr.toString('utf8') : result.stderr || result.stdout);
  return result.stdout;
}

function git(...args) {
  return String(run('/usr/bin/git', args)).trim();
}

const hasLiveCheckout = spawnSync('/usr/bin/git', ['rev-parse', '--verify', 'HEAD^{commit}'], {
  cwd: repositoryRoot,
  encoding: 'utf8',
}).status === 0;

function requireLiveCheckout(t) {
  if (!hasLiveCheckout) t.skip('requires a live git checkout (standalone smoke clean copy has no .git)');
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function nulList(value) {
  return String(value).split('\0').filter(Boolean);
}

function repositorySnapshot() {
  const files = nulList(run('/usr/bin/git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard']));
  const records = files.map((relativePath) => {
    const absolute = path.join(repositoryRoot, relativePath);
    const metadata = fs.lstatSync(absolute, { bigint: true });
    return {
      path: relativePath,
      mode: metadata.mode.toString(),
      mtimeNs: metadata.mtimeNs.toString(),
      bytes: metadata.isSymbolicLink() ? `link:${fs.readlinkSync(absolute)}` : digest(fs.readFileSync(absolute)),
    };
  });
  const indexPath = git('rev-parse', '--git-path', 'index');
  const absoluteIndex = path.isAbsolute(indexPath) ? indexPath : path.join(repositoryRoot, indexPath);
  const index = fs.readFileSync(absoluteIndex);
  return {
    records,
    index: digest(index),
    status: run('/usr/bin/git', ['status', '--porcelain=v1', '-z']),
    head: git('rev-parse', '--verify', 'HEAD^{commit}'),
    refs: run('/usr/bin/git', ['show-ref', '--head']),
  };
}

// These tests run sequentially and the file's repository operations are
// read-only. Retain one initial full-byte baseline; after EVERY command still
// hash every file and index and read back status, HEAD, and refs. This also
// rejects changes between commands, instead of accepting them as a new input.
let readOnlyCommandBaseline;
function commandBaseline() {
  if (readOnlyCommandBaseline === undefined) readOnlyCommandBaseline = repositorySnapshot();
  return readOnlyCommandBaseline;
}

function runInventoryCommand(script, revision) {
  const before = commandBaseline();
  const result = spawnSync('npm', ['run', '--silent', script, '--', '--source-revision', revision], {
    cwd: repositoryRoot,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' },
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.deepEqual(repositorySnapshot(), before, `${script} must not write repository or Git-index state`);
  return result.stdout;
}

function runSafetyCheck(revision) {
  const before = commandBaseline();
  const result = spawnSync('npm', ['run', '--silent', 'safety:check', '--', '--source-revision', revision], {
    cwd: repositoryRoot,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' },
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.deepEqual(repositorySnapshot(), before, 'safety:check must not write repository or Git-index state');
  assert.match(result.stdout, new RegExp(`^deterministic safety check passed: ${revision} sha256:[0-9a-f]{64} entries=\\d+\\n$`));
  assert.doesNotMatch(`${result.stdout}${result.stderr || ''}`, /MEMORY\/private|dirty-body/);
  return result;
}

function runFocusedNodeTests(relativeFile, pattern) {
  const result = spawnSync(process.execPath, ['--test', `--test-name-pattern=${pattern}`, relativeFile], {
    cwd: repositoryRoot,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' },
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result;
}

function corpusPathsAt(revision) {
  return nulList(run('/usr/bin/git', ['ls-tree', '-r', '-z', '--name-only', revision]))
    .filter((relativePath) => (
      (!relativePath.includes('/') && relativePath.endsWith('.md'))
      || relativePath.startsWith('docs/')
      || relativePath.startsWith('.planning/')
    ))
    .sort((left, right) => Buffer.compare(Buffer.from(left), Buffer.from(right)));
}

// This reader is independent of the production inventory adapter. Every
// selected SHA:path is resolved by native Git; every returned object retains
// the exact byte-count and digest assertions below, without one process per
// documentation asset.
function committedBlobRecords(revision, paths) {
  assert.match(revision, /^[0-9a-f]{40}$/);
  for (const relativePath of paths) assert.doesNotMatch(relativePath, /[\r\n\0]/);
  if (paths.length === 0) return [];
  const headers = run('/usr/bin/git', ['--no-replace-objects', 'cat-file', '--batch-check'], {
    input: `${paths.map((relativePath) => `${revision}:${relativePath}`).join('\n')}\n`,
  }).split('\n');
  assert.equal(headers.pop(), '', 'independent object metadata must end with a newline');
  assert.equal(headers.length, paths.length, 'every selected committed path must have metadata');
  return headers.map((header, index) => {
    const match = /^((?:[0-9a-f]{40}|[0-9a-f]{64})) blob (0|[1-9][0-9]*)$/.exec(header);
    assert.ok(match, `${paths[index]} must remain a recoverable committed blob`);
    const bytes = Number(match[2]);
    assert.ok(Number.isSafeInteger(bytes) && bytes <= 256 * 1024 * 1024, 'committed blob read must remain bounded');
    return { path: paths[index], objectId: match[1], bytes };
  });
}

function forEachCommittedBlob(revision, paths, visit) {
  const records = committedBlobRecords(revision, paths);
  for (let start = 0; start < records.length;) {
    let end = start;
    let packetBytes = 0;
    do {
      const size = records[end].bytes + records[end].objectId.length + 32;
      if (end > start && packetBytes + size > 32 * 1024 * 1024) break;
      packetBytes += size;
      end += 1;
    } while (end < records.length);
    const batch = records.slice(start, end);
    const output = run('/usr/bin/git', ['--no-replace-objects', 'cat-file', '--batch'], {
      encoding: null,
      input: `${batch.map((record) => record.objectId).join('\n')}\n`,
      maxBuffer: Math.max(256 * 1024 * 1024, packetBytes),
    });
    let cursor = 0;
    for (const [offset, record] of batch.entries()) {
      const endOfHeader = output.indexOf(10, cursor);
      assert.ok(endOfHeader >= cursor, `${record.path} object header must be complete`);
      assert.equal(output.subarray(cursor, endOfHeader).toString('utf8'), `${record.objectId} blob ${record.bytes}`);
      cursor = endOfHeader + 1;
      assert.ok(cursor + record.bytes < output.length, `${record.path} object bytes must be complete`);
      assert.equal(output[cursor + record.bytes], 10, `${record.path} object framing must be complete`);
      const body = output.subarray(cursor, cursor + record.bytes);
      assert.equal(createHash(record.objectId.length === 40 ? 'sha1' : 'sha256')
        .update(`blob ${body.length}\0`).update(body).digest('hex'), record.objectId);
      visit(body, start + offset);
      cursor += record.bytes + 1;
    }
    assert.equal(cursor, output.length, 'independent byte read must not contain surplus objects or bytes');
    start = end;
  }
}

function markdownLinks(source) {
  return [...source.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)].map((match) => match[1]);
}

function assertRepositoryLinksResolve(relativePath, source) {
  for (const target of markdownLinks(source)) {
    if (/^(?:https?:|mailto:|#)/.test(target)) continue;
    const withoutFragment = target.split('#', 1)[0];
    if (withoutFragment.length === 0 || /[<{]/.test(withoutFragment)) continue;
    const resolved = path.resolve(repositoryRoot, path.dirname(relativePath), decodeURIComponent(withoutFragment));
    assert.equal(resolved === repositoryRoot || resolved.startsWith(`${repositoryRoot}${path.sep}`), true, `${relativePath} link escapes repository: ${target}`);
    assert.equal(fs.existsSync(resolved), true, `${relativePath} contains unresolved link ${target}`);
  }
}

function assertNonAuthoritativeProjection(inventory) {
  assert.equal(inventory.projectionAuthority, 'read_only');
  for (const entry of inventory.entries) {
    assert.match(entry.recommendedDisposition, /^retain-/);
    assert.doesNotMatch(entry.recommendedDisposition, /delete|move|relocate|externalize|archive/i);
  }
}

function resolvePhaseBaseSha(summaryLabel, declaredSha) {
  const ancestry = spawnSync('/usr/bin/git', ['merge-base', '--is-ancestor', declaredSha, 'HEAD'], { cwd: repositoryRoot }).status;
  if (ancestry === 0) return declaredSha;
  // Squash merges orphan declared phase_base_sha commits: they stay on the
  // server but drop out of advertised refs once their feature branches are
  // pruned, so fresh CI clones never receive them. Try an explicit by-SHA
  // fetch first — GitHub serves such objects even when unreachable.
  const fetched = spawnSync('/usr/bin/git', ['fetch', '--quiet', 'origin', declaredSha], { cwd: repositoryRoot });
  if (fetched.status === 0) {
    const retry = spawnSync('/usr/bin/git', ['merge-base', declaredSha, 'HEAD'], { cwd: repositoryRoot, encoding: 'utf8' });
    if (retry.status === 0 && /^[0-9a-f]{40}$/.test((retry.stdout || '').trim())) {
      return retry.stdout.trim();
    }
  }
  // Offline or remote-less environments: widen to the merge base with HEAD if
  // one exists locally (an earlier base — the audit set grows, never shrinks).
  const merged = spawnSync('/usr/bin/git', ['merge-base', declaredSha, 'HEAD'], { cwd: repositoryRoot, encoding: 'utf8' });
  if (merged.status === 0 && /^[0-9a-f]{40}$/.test((merged.stdout || '').trim())) {
    return merged.stdout.trim();
  }
  throw new Error(`${summaryLabel} declared phase_base_sha is unreachable from HEAD and no merge base exists`);
}

function phaseBaseSha() {
  const summary = read('.planning/phases/06-documentation-stewardship/06-01-SUMMARY.md');
  const matches = [...summary.matchAll(/^phase_base_sha: ([0-9a-f]{40})$/gm)];
  assert.equal(matches.length, 1, '06-01 summary must declare one unique full phase_base_sha');
  return resolvePhaseBaseSha('06-01', matches[0][1]);
}

function phase7BaseSha() {
  const summary = read('.planning/phases/07-deterministic-safety-and-handoff/07-01-SUMMARY.md');
  const matches = [...summary.matchAll(/^phase_base_sha: ([0-9a-f]{40})$/gm)];
  assert.equal(matches.length, 1, '07-01 summary must declare one unique full phase_base_sha');
  return resolvePhaseBaseSha('07-01', matches[0][1]);
}

function nameStatus(rangeArgs, cwd = repositoryRoot) {
  return nulList(run('/usr/bin/git', ['diff', '--name-status', '-z', '--no-renames', ...rangeArgs], { cwd }));
}

function isApprovedV04RequirementsArchiveDeletion(status, relativePath, cwd) {
  if (status !== 'D' || relativePath !== '.planning/REQUIREMENTS.md') return false;
  const archivePath = path.join(cwd, '.planning/milestones/v0.4-REQUIREMENTS.md');
  if (!fs.existsSync(archivePath)) return false;
  const archive = fs.readFileSync(archivePath, 'utf8');
  return /^# Requirements Archive: v0\.4 Cambium Infinite-Game Doctrine and Intent Graph$/m.test(archive)
    && /^\*\*Status:\*\* SHIPPED$/m.test(archive);
}

function isApprovedVisualProjectionRetirement(status, relativePath, cwd) {
  if (status !== 'D') return false;
  const approved = new Set([
    'docs/visual/cambium-infra-spine-flow.html',
    'docs/visual/cambium-operating-fabric-flow.html',
    'docs/visual/cambium-operating-fabric-flow.png',
  ]);
  if (!approved.has(relativePath)) return false;
  const receiptPath = path.join(cwd, 'docs/visual/retirement-2026-09-27.json');
  if (!fs.existsSync(receiptPath)) return false;
  const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
  if (receipt.schema !== 'cambium.visual-projection-retirement.v1'
    || receipt.sourceRevision !== 'e7058ef5d1c120df6dad80e09feb76edc9d4cd39'
    || receipt.disposition !== 'retired-generated-projection'
    || receipt.replacement !== 'docs/assets/visual-flow/README.md'
    || !fs.existsSync(path.join(cwd, receipt.replacement))
    || fs.existsSync(path.join(cwd, relativePath))) return false;
  const record = receipt.records.find((entry) => entry.path === relativePath);
  const original = run('/usr/bin/git', ['show', `${receipt.sourceRevision}:${relativePath}`], { cwd, encoding: null });
  return record?.sha256 === digest(original);
}

const ACTIONS_RETIREMENT_SHA = '026ebf6a0c87c0eb245ae1bcb05d4120e3f944e1';
const RETIRED_ACTIONS_PATHS = Object.freeze([
  '.github/workflows/ci.yml',
  '.github/workflows/desktop.yml',
  '.github/workflows/release.yml',
]);

function isApprovedActionsRetirement(status, relativePath, cwd) {
  if (status !== 'D' || !RETIRED_ACTIONS_PATHS.includes(relativePath)) return false;
  if (spawnSync('/usr/bin/git', ['--no-replace-objects', 'merge-base', '--is-ancestor', ACTIONS_RETIREMENT_SHA, 'HEAD'], { cwd }).status !== 0) return false;
  const accepted = spawnSync('/usr/bin/git', ['--no-replace-objects', 'show', '--format=', '--name-status', ACTIONS_RETIREMENT_SHA, '--', ...RETIRED_ACTIONS_PATHS], {
    cwd, encoding: 'utf8',
  });
  if (accepted.status !== 0 || accepted.stdout.trim() !== RETIRED_ACTIONS_PATHS.map((entry) => `D\t${entry}`).join('\n')) return false;
  const workflows = path.join(cwd, '.github/workflows');
  if (fs.existsSync(workflows) && fs.readdirSync(workflows, { recursive: true, withFileTypes: true })
    .some((entry) => entry.isSymbolicLink() || (!entry.isDirectory() && /\.ya?ml$/i.test(entry.name)))) return false;
  try {
    const readme = fs.readFileSync(path.join(cwd, 'README.md'), 'utf8');
    if (!/GitHub Actions is retired\./.test(readme) || !readme.includes('.local-jobs/jobs.json')) return false;
    const registry = JSON.parse(fs.readFileSync(path.join(cwd, '.local-jobs/jobs.json'), 'utf8'));
    if (registry.schema !== 'thoughtseed.local-jobs.v1' || !Array.isArray(registry.jobs) || registry.jobs.length !== 2) return false;
    const commands = new Map([
      ['verify', ['npm', 'run', 'verify:release']],
      ['live-readiness', ['npm', 'run', 'proof:tg-live-readiness']],
    ]);
    if (new Set(registry.jobs.map((job) => job.id)).size !== 2) return false;
    return registry.jobs.every((job) => commands.has(job.id) && JSON.stringify(job.argv) === JSON.stringify(commands.get(job.id))
      && job.enabled === false && job.daily === false && job.on_change === false);
  } catch { return false; }
}

function changedPathsAndKinds(baseSha, cwd = repositoryRoot, phaseLabel = 'Phase 6') {
  const collections = [
    // Two-dot (not three-dot): the fallback base can be the empty tree, which
    // three-dot symmetric difference rejects. For an ancestor base the two
    // forms are identical; for a fallback base two-dot is strictly wider
    // (includes both-side changes), so the audit set stays conservative.
    nameStatus([`${baseSha}..HEAD`], cwd),
    nameStatus(['--cached'], cwd),
    nameStatus([], cwd),
  ];
  const paths = new Set(nulList(run('/usr/bin/git', ['ls-files', '-z', '--others', '--exclude-standard'], { cwd })));
  for (const records of collections) {
    for (let index = 0; index < records.length;) {
      const status = records[index++];
      const relativePath = records[index++];
      if (!isApprovedV04RequirementsArchiveDeletion(status, relativePath, cwd)
        && !isApprovedVisualProjectionRetirement(status, relativePath, cwd)
        && !isApprovedActionsRetirement(status, relativePath, cwd)) {
        assert.doesNotMatch(status, /^[DR]/, `${phaseLabel} must not delete or rename paths (${status})`);
      }
      if (relativePath) paths.add(relativePath);
    }
  }
  return [...paths].sort();
}

test('DOCS-RETIREMENT: only accepted Actions deletions with disabled local verification are exempt', (t) => {
  requireLiveCheckout(t);
  if (!hasLiveCheckout) return;
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'cambium-actions-retirement-'));
  const checkout = path.join(temporary, 'checkout');
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  run('/usr/bin/git', ['clone', '--quiet', '--shared', '--no-checkout', repositoryRoot, checkout]);
  fs.mkdirSync(path.join(checkout, '.local-jobs'), { recursive: true });
  fs.copyFileSync(path.join(repositoryRoot, 'README.md'), path.join(checkout, 'README.md'));
  const jobsPath = path.join(checkout, '.local-jobs/jobs.json');
  const registry = JSON.parse(read('.local-jobs/jobs.json'));
  const writeRegistry = (value) => fs.writeFileSync(jobsPath, `${JSON.stringify(value)}\n`);
  writeRegistry(registry);
  for (const relativePath of RETIRED_ACTIONS_PATHS) assert.equal(isApprovedActionsRetirement('D', relativePath, checkout), true);
  assert.equal(isApprovedActionsRetirement('D', '.github/workflows/unreviewed.yml', checkout), false);
  assert.equal(isApprovedActionsRetirement('D', 'docs/unreviewed.md', checkout), false);
  assert.equal(isApprovedActionsRetirement('R', RETIRED_ACTIONS_PATHS[0], checkout), false);
  fs.mkdirSync(path.join(checkout, '.github/workflows'), { recursive: true });
  fs.writeFileSync(path.join(checkout, '.github/workflows/unexpected.yml'), 'name: unexpected fixture\n');
  assert.equal(isApprovedActionsRetirement('D', RETIRED_ACTIONS_PATHS[0], checkout), false);
  fs.rmSync(path.join(checkout, '.github/workflows/unexpected.yml'));
  for (const jobIndex of [0, 1]) {
    for (const flag of ['enabled', 'daily', 'on_change']) {
      const changed = structuredClone(registry);
      changed.jobs[jobIndex][flag] = true;
      writeRegistry(changed);
      assert.equal(isApprovedActionsRetirement('D', RETIRED_ACTIONS_PATHS[0], checkout), false);
    }
  }
  for (const changed of [
    { ...registry, schema: 'unknown' },
    { ...registry, jobs: [...registry.jobs, registry.jobs[0]] },
    { ...registry, jobs: [registry.jobs[0], registry.jobs[0]] },
    { ...registry, jobs: registry.jobs.map((job) => ({ ...job, argv: ['npm', 'run', 'unreviewed'] })) },
  ]) {
    writeRegistry(changed);
    assert.equal(isApprovedActionsRetirement('D', RETIRED_ACTIONS_PATHS[0], checkout), false);
  }
  writeRegistry(registry);
  fs.writeFileSync(path.join(checkout, 'README.md'), '# Unreviewed fixture\n');
  assert.equal(isApprovedActionsRetirement('D', RETIRED_ACTIONS_PATHS[0], checkout), false);
  fs.copyFileSync(path.join(repositoryRoot, 'README.md'), path.join(checkout, 'README.md'));
  const beforeRetirement = run('/usr/bin/git', ['rev-parse', `${ACTIONS_RETIREMENT_SHA}^`], { cwd: checkout }).trim();
  run('/usr/bin/git', ['update-ref', 'HEAD', beforeRetirement], { cwd: checkout });
  assert.equal(isApprovedActionsRetirement('D', RETIRED_ACTIONS_PATHS[0], checkout), false);
});

const syntheticPrivacyFixtures = new Map([
  ['workers/quests/src/index.ts', [
    ...['OLLAMA_API_KEY', 'NVIDIA_API_KEY', 'NEBIUS_API_KEY', 'COMMAND_CODE_API_KEY', 'KIMI_CODING_API_KEY', 'NVIDIA_MARKETING_CREATE_API_KEY'].map((key) => ['api', 'Key: env.', key].join('')),
    ['api', 'Key: opencodeApiKey'].join(''),
    ['api', 'Key: iverifApiKey'].join(''),
  ]],
  ['workers/quests/src/plexus-work-reference.test.ts', [
    ['secret', ": 'PRIVATE_METADATA'"].join(''),
  ]],
  ['workers/quests/src/hermes-execution-foldback.test.ts', [
    ['credential', ": 'credential-must-never-project'"].join(''),
  ]],
  ['README.md', [
    ['/tmp/', 'demo-org.tapestry.json'].join(''),
  ]],
  ['scripts/documentation-inventory.test.mjs', [
    ["presentPurpose = 'Bearer ", "abcdefghijklmnop'"].join(''),
    ["prompt", "Body = 'private prompt'"].join(''),
    ['secret=', 'do-not-read'].join(''),
  ]],
  ['scripts/generate-documentation-inventory.test.mjs', [
    ['Bearer fixture-', 'private-value'].join(''),
    ['prompt', 'Body=never-emit'].join(''),
    ['/', 'Users/example/private'].join(''),
  ]],
  ['scripts/generate-temperance-flow.test.mjs', [
    ["credential: 'secret", "=value'"].join(''),
    ["prompt", "Body: 'private prompt'"].join(''),
    ["response", "Body: 'private response'"].join(''),
    ["native", "SessionId: 'session-1'"].join(''),
    ["receiptPath: '", "/", "Users/example/private.json'"].join(''),
    ["provider: 'Bearer ", "top-secret-token'"].join(''),
  ]],
  ['scripts/prove-marketing-create-prepare.sh', [
    ['request_', 'body="$proof_tmp/request.json"'].join(''),
  ]],
  ['scripts/prove-marketing-create-prepare.test.mjs', [
    ['/tmp/', 'cambium-curl-argv-'].join(''),
    ['file://', '/dev/null'].join(''),
    ['/tmp/', 'cambium-curl-home-'].join(''),
  ]],
  ['scripts/infinite-game-anchors.test.mjs', [
    ["presentPurpose = 'Bearer ", "abcdefghijklmnop'"].join(''),
    ["prompt", "Body = 'private prompt'"].join(''),
    ['Bearer otherwise-', 'long-enough-but-'].join(''),
  ]],
  ['.planning/phases/07-deterministic-safety-and-handoff/07-PATTERNS.md', [
    ['/', 'Users/', 'sheshnarayaniyer'].join(''),
    ['/', 'Volumes/', 'madara'].join(''),
  ]],
  ['.planning/phases/06-documentation-stewardship/06-04-PLAN.md', [
    ['.', 'claude', '/', 'MEMORY'].join(''),
    ['MEMORY', '/', 'LEARNING'].join(''),
  ]],
  ['scripts/ralph-iteration.test.mjs', [
    ['Bearer ', 'attacker-secret'].join(''),
    ['Bearer ', 'injected-secret'].join(''),
  ]],
  ['scripts/portfolio-miniapp-linkage.test.mjs', [
    ['/', 'Volumes/private/vault/00-meta/work-object-registry.v1.json'].join(''),
    ['/', 'Users/private/live.json'].join(''),
  ]],
  ['scripts/temperance-flow.test.mjs', [
    ['Bearer ', 'abcdefghijklmnop'].join(''),
    ['/', 'Users', '/operator/private-model'].join(''),
  ]],
  ['.planning/phases/07-deterministic-safety-and-handoff/07-RESEARCH.md', [
    ['/', 'Users/', 'sheshnarayaniyer'].join(''),
    ['/', 'Volumes/', 'madara'].join(''),
  ]],
  ['.planning/phases/07-deterministic-safety-and-handoff/07-01-SUMMARY.md', [
    ['/', 'Users/', 'sheshnarayaniyer'].join(''),
    ['/', 'Volumes/', 'madara'].join(''),
  ]],
  ['scripts/deterministic-safety.test.mjs', [
    ['/', 'Users/'].join(''),
    ['/', 'Volumes/'].join(''),
    ['prompt', 'Body='].join(''),
  ]],
  ['scripts/check-deterministic-safety.test.mjs', [
    ['/', 'Users/'].join(''),
    ['/', 'Volumes/'].join(''),
    ['prompt', 'Body='].join(''),
  ]],
  ['bin/invoke.test.mjs', [
    ['/tmp/', 'meristem-sidecar-proof'].join(''),
  ]],
  ['bin/quine/hyphae/quests.test.ts', [
    ['Bearer super-', 'secret-token'].join(''),
  ]],
  ['.planning/FITCHECK-RELEASE-HANDOFF-2026-08-11.md', [
    ['/tmp/', 'cambium-fitcheck-release.aTYxcV'].join(''),
  ]],
  ['MEMORY/WORK/d1-fitcheck-anchor/ISA.md', [
    ['/tmp/', 'fitcheck_proposal_validate.mjs'].join(''),
  ]],
  ['MEMORY/WORK/d1-iverif-anchor/ISA.md', [
    ['/tmp/', 'iverif_proposal_validate.mjs'].join(''),
  ]],
  ['workers/quests/src/operating-fabric-page.test.ts', [
    ['Bearer ', 'eyJhbGciOiJIUzI1NiJ9'].join(''),
    ['Bearer ', 'secret-token'].join(''),
  ]],
  ['workers/quests/src/handler.ts', [
    ['secret', ': deps.inviteSecret'].join(''),
    ['apiKey', ': deps.marketingRenderer'].join(''),
  ]],
  ['workers/quests/src/handler.test.ts', [
    ['Bearer ', 'context-token'].join(''),
    ['secret-', 'nebius-key'].join(''),
    ['Bearer secret-', 'nebius-'].join(''),
    ['secret-', 'kimi-key'].join(''),
    ['secret-', 'cc-key'].join(''),
    ['Bearer secret-', 'cc-key'].join(''),
    ['request', 'Body'].join(''),
    ['Bearer raw-', 'secret-must-not-render'].join(''),
    ['Bearer ', 'secret-token'].join(''),
    ['Bearer should-', 'never-render'].join(''),
    ['/tmp/', 'cambium-test-'].join(''),
    ['Bearer raw-', 'secret-must-not-persist'].join(''),
    ['Bearer not-the-', 'bridge-token'].join(''),
    ['Bearer ', 'candidate-secret'].join(''),
    ['Bearer ', 'task-secret'].join(''),
    ['/tmp/', 'claimed-proof'].join(''),
    ['Bearer otherwise-long-enough-but-', 'unnamespaced-read-token'].join(''),
    ['exclusive-worker-', 'secret-value'].join(''),
  ]],
  ['workers/quests/src/portfolio-catalog-route.test.ts', [
    ['Bearer bridge-', 'secret'].join(''),
    ['Bearer assignment-', 'secret'].join(''),
  ]],
]);

// Exact synthetic protocol fixtures added after the original phase corpus.
// Per-file identities and token/path boundaries prevent prefix/suffix smuggling.
const protocolPrivacyFixtures = new Map([
  ["apps/cambium-mac/Sources/CambiumNative/Resources/Fixtures/native-launch-wire.v1.json", [["Bearer ", "synthetic-founder"].join('')]],
  ["apps/cambium-mac/Sources/CambiumNative/State/DemoOwner.swift", [["Bearer ", "synthetic-founder"].join('')]],
  ["apps/cambium-mac/Tests/CambiumCoreTests/AdmissionDiscoveryTests.swift", [["Bearer ", "synthetic-founder"].join('')]],
  ["apps/cambium-mac/Tests/CambiumCoreTests/KnowledgeClientTests.swift", [['file:', "///etc/passwd"].join('')]],
  ["apps/cambium-mac/Tests/CambiumCoreTests/LaunchHTTPContractTests.swift", [["Bearer ", "synthetic-founder"].join('')]],
  ["apps/cambium-mac/Tests/CambiumCoreTests/ReadClientTests.swift", [["Bearer ", "owner-issued-test-token"].join('')]],
  ["workers/quests/src/fixtures/native-launch-wire.v1.json", [["Bearer ", "synthetic-founder"].join('')]],
  ["workers/quests/src/native-launch-d1.test.ts", [["Bearer ", "founder-token"].join('')]],
  ["workers/quests/src/native-launch-route.test.ts", [["Bearer ", "synthetic-founder"].join('')]],
  ["workers/quests/src/native-launch.test.ts", [["Bearer ", "founder-token"].join('')]],
  ["workers/quests/src/native-session-routes.test.ts", [["Bearer ", "cns1_0123456789abcdef0123456789abcdef0123456789ab"].join(''), ["Bearer ", "cns1_notarealtoken"].join('')]],
  ["workers/quests/src/native-session.test.ts", [["Bearer ", "cns1_not-a-session"].join('')]],
  ["workers/quests/src/handler.test.ts", [["Bearer ", "cns1_synthetic-native-session"].join('')]],
  ["workers/quests/src/plexus-native-identity.test.ts", [["Bearer ", "dedicated-token"].join('')]],
  ["workers/cortex-mcp/src/gate-action.test.ts", ["not-a-secret", ['/', "Users/example/private.txt"].join('')]],
  ["workers/cortex-mcp/src/provenance-read.test.ts", ["not-a-real-secret", ['/', "Users/example/private.txt"].join(''), ['/', "Volumes/example/project-owner/source-manifest.json"].join(''), ['/', "home/example/private.txt"].join(''), ['file:', "///private/var/db/private.txt"].join('')]],
  ["workers/cortex-mcp/src/openai-auth.test.ts", [["Bearer ", "oauth-access-token"].join(''), ["Bearer ", "legacy-route-token"].join(''), ["bEaReR   ", "oauth-access-token  "].join('')]],
  ["workers/cortex-mcp/src/streamable-http.test.ts", [["Bearer ", "oauth-access-token"].join(''), ["Bearer ", "test-mcp-gate-binding-token-00000001"].join('')]],
  ["tests/openai-ecosystem/compatibility.test.mjs", [["Bearer ", "actual-token"].join('')]],
  ["tests/openai-ecosystem/dot-runtime.test.mjs", [['/', "Users/x/secret"].join(''), "sk-live-XYZ"]],
 ]);
for (const [file, values] of protocolPrivacyFixtures) {
  syntheticPrivacyFixtures.set(file, [...(syntheticPrivacyFixtures.get(file) ?? []), ...values]);
}

// Complete public type/protocol statements contain no captured user data. An
// extension or adjacent field does not match and is scanned normally.
const reviewedSourceStatements = new Map([
  ["apps/cambium-mac/Sources/CambiumCore/Platform.swift", new Set([["public enum ", "NativeSession", ": Sendable, Equatable {"].join('')])],
  ["apps/cambium-mac/Tests/CambiumCoreTests/SignalsTests.swift", new Set([["var session: ", "NativeSession", " = .verified(founderId: \"founder\", tenantId: \"cambium\", expiresAt: .distantFuture)"].join('')])],
  ["workers/quests/src/native-session-composition.ts", new Set([["const ", "authorization", " = request.headers.get('", "authorization", "') ?? '';"].join('')])],
  ["workers/cortex-mcp/src/gate-action.ts", new Set([["const ", "requestBody", " = {"].join('')])],
  ["workers/cortex-mcp/src/openai-auth.ts", new Set([["return `", "Bearer ", "resource_metadata=\"${protectedResourceMetadataUrl(requestUrl)}\", scope=\"${scopes.join(\" \")}\"`;"].join('')])],
  ["workers/cortex-mcp/src/openai-auth.test.ts", new Set([["assert.match(denied.challenge || \"\", /^", "Bearer ", "resource_metadata=/);"].join('')])],
  ["workers/cortex-mcp/src/streamable-http.test.ts", new Set([["assert.match(response.headers.get(\"www-authenticate\") || \"\", /^", "Bearer ", "resource_metadata=/);"].join('')])],
]);


for (const [file, statements] of [
  ["scripts/documentation-inventory.test.mjs", [["secret.entries[0].presentPurpose = '", "Bearer ", "abcdefghijklmnop';"].join(''), ["open.entries[0].", "promptBody", " = 'private prompt';"].join('')]],
  ["scripts/generate-documentation-inventory.test.mjs", [["'docs/private-shaped-body.md': '", "Bearer ", "fixture-private-value\\n", "promptBody", "=never-emit\\n", "/Users/", "example/private\\n',"].join('')]],
  ["workers/cortex-mcp/src/streamable-http.test.ts", [["authorization", ": options.oauth ? \"", "Bearer ", "oauth-access-token\" : `", "Bearer ", "${ROUTE_TOKEN}`,"].join('')]],
  ["workers/quests/src/handler.test.ts", [["assert.doesNotMatch(reviewJson, /", "Bearer ", "candidate-secret|raw-candidate-token|token/i);"].join('')]],
 ]) {
  reviewedSourceStatements.set(file, new Set([...(reviewedSourceStatements.get(file) ?? []), ...statements]));
}


for (const [file, statements] of [
  ["workers/quests/src/index.ts", [["apiKey", ": env.OLLAMA_API_KEY,"].join(''), ["apiKey", ": env.NVIDIA_API_KEY,"].join(''), ["apiKey", ": env.NEBIUS_API_KEY,"].join(''), ["apiKey", ": env.COMMAND_CODE_API_KEY,"].join(''), ["apiKey", ": env.KIMI_CODING_API_KEY,"].join(''), ["apiKey", ": opencodeApiKey,"].join(''), ["apiKey", ": iverifApiKey,"].join(''), ["apiKey", ": env.NVIDIA_MARKETING_CREATE_API_KEY,"].join('')]],
  ["workers/quests/src/handler.ts", [["secret", ": deps.inviteSecret,"].join(''), ["apiKey", ": deps.marketingRenderer?.", "apiKey", ","].join('')]],
  ["scripts/generate-temperance-flow.test.mjs", [["assert.throws(() => api.normalizeVerifiedManifestResult({ ...base, attribution: { provider: '", "Bearer ", "top-", "secret", "-token', model: 'm' } }, expected), /redact|", "secret", "|provider/i);"].join('')]],
  ["workers/quests/src/handler.test.ts", [["assert.doesNotMatch(taskJson, /", "Bearer ", "task-", "secret", "|raw-task-token|", "Bearer ", "candidate-", "secret", "|raw-candidate-token|payload|verified_evidence/i);"].join('')]],
 ]) {
  reviewedSourceStatements.set(file, new Set([...(reviewedSourceStatements.get(file) ?? []), ...statements]));
}
syntheticPrivacyFixtures.get('workers/cortex-mcp/src/provenance-read.test.ts').push(['[/', 'Users/example/private.txt]'].join(''));

// These are exact public documentation/dependency expressions and reviewed
// negative-test canaries, not path prefixes or general credential exceptions.
const reviewedPrivacyExpressions = new Map([
  ['VERSIONS.md', [['--input ', '/tmp/', 'meristem-sidecar-proof', '` spawned the Meristem shim with exit 0'].join('')]],
  ['apps/cambium-r3f/package-lock.json', [['"resolved": "https://registry.npmjs.org/', 'tmp/-/tmp-0.2.7.tgz"'].join('')]],
]);

reviewedPrivacyExpressions.set('.planning/phases/06-documentation-stewardship/06-04-PLAN.md', [['MEMORY', '/LEARNING|SIGNALS|STATE'].join('')]);

const readinessRejectCanary = ['Bearer should-not-', 'be-stored'].join('');
const readinessHeaderCanary = ['Bearer ', 'secret-token'].join('');
const reviewedReadinessCanaryLines = new Set([
  `assert.doesNotMatch(text, /query_id=|auth_date=|tgWebAppData|${readinessRejectCanary}|QUESTS_PUSH_TOKEN=|initDataHash/);`,
  `authorization: '${readinessRejectCanary}',`,
  `assert.equal((calls[0].init.headers as Record<string, string>).authorization, '${readinessHeaderCanary}');`,
  `assert.doesNotMatch(text, /${readinessRejectCanary}|QUESTS_PUSH_TOKEN=/);`,
]);

const D16_WORKER_VERSION = '089181f6-ed60-4710-aab6-cd10855360e0';
const D16_GRAPH_DIGEST = '846400e1fa23704849d48a3ae0d3bf26b7e96d47e353abc0e26075f1cf89b05e';
const PHASE7_CHECKPOINT_HEADING = /^### \d{4}-\d{2}-\d{2} Phase 7 deterministic safety and handoff implementation checkpoint$/m;
const D05_SURFACES = [
  'docs/architecture/intent-graph.v1.json',
  'docs/architecture/intent-graph.md',
  'docs/architecture/temperance-flow.v1.json',
  'docs/architecture/temperance-flow.md',
  '.temperance/project.json',
  'PROJECT.md',
  'README.md',
  'docs/README.md',
  'docs/doctrine/README.md',
  'docs/LIFECYCLE.md',
  '.planning/README.md',
  'INFINITE-GAME.md',
];

function t07Allowlisted(source) {
  return String(source)
    .replaceAll(D16_WORKER_VERSION, '<d16-worker-version>')
    .replaceAll(D16_GRAPH_DIGEST, '<d16-graph-digest>')
    .replace(/sha256:[0-9a-f]{64}/gi, 'sha256:<digest>');
}

// Exact reviewed public syntax and synthetic negative-test lines. A changed
// context, suffix, or adjacent secret is scanned normally; no path is exempt.
const reviewedSourceCanaryLines = new Map([
  ["apps/cambium-mac/Sources/CambiumCore/Platform.swift", new Set([
    ["public enum ", "NativeSession:", " Sendable, Equatable {"].join(''),
  ])],
  ["apps/cambium-mac/Sources/CambiumNative/Resources/Fixtures/native-launch-wire.v1.json", new Set([
    ["\"authorization\": \"", "Bearer ", "synthetic-founder\""].join(''),
  ])],
  ["apps/cambium-mac/Sources/CambiumNative/State/DemoOwner.swift", new Set([
    ["func headers() async throws -> [String: String] { [\"authorization\": \"", "Bearer ", "synthetic-founder\"] }"].join(''),
    ["guard request.headers[\"authorization\"] == \"", "Bearer ", "synthetic-founder\" else {"].join(''),
  ])],
  ["apps/cambium-mac/Tests/CambiumCoreTests/AdmissionDiscoveryTests.swift", new Set([
    ["private let auth = HeaderAuthorizer(values: [\"authorization\": \"", "Bearer ", "synthetic-founder\"])"].join(''),
    ["XCTAssertEqual(request.headers[\"authorization\"], \"", "Bearer ", "synthetic-founder\")"].join(''),
  ])],
  ["apps/cambium-mac/Tests/CambiumCoreTests/Fixtures/fabric-generate.mts", new Set([
    ["// CAMBIUM_FABRIC_FIXTURE_DIR=", "/tmp/", "cambium-fabric-current node .../fabric-generate.mts"].join(''),
  ])],
  ["apps/cambium-mac/Tests/CambiumCoreTests/KnowledgeClientTests.swift", new Set([
    ["\"javascript:alert(1)\", \"", "file://", "/", "etc/passwd\", \"data:text/html,x\", \"ftp://example.invalid/x\", \"ssh://host/x\","].join(''),
  ])],
  ["apps/cambium-mac/Tests/CambiumCoreTests/LaunchHTTPContractTests.swift", new Set([
    ["authorizer: HeaderAuthorizer(values: [\"authorization\": \"", "Bearer ", "synthetic-founder\"]))"].join(''),
    ["XCTAssertEqual(request.headers[\"authorization\"], \"", "Bearer ", "synthetic-founder\")"].join(''),
  ])],
  ["apps/cambium-mac/Tests/CambiumCoreTests/ReadClientTests.swift", new Set([
    ["var values: [String: String] = [\"authorization\": \"", "Bearer ", "owner-issued-test-token\"]"].join(''),
    ["XCTAssertEqual(sent.headers[\"authorization\"], \"", "Bearer ", "owner-issued-test-token\")"].join(''),
  ])],
  ["apps/cambium-mac/Tests/CambiumCoreTests/SignalsTests.swift", new Set([
    ["var session: ", "NativeSession", " = .verified(founderId: \"founder\", tenantId: \"cambium\", expiresAt: .distantFuture)"].join(''),
  ])],
  ["apps/cambium-mac/docs/SHARED-SIGNALS.md", new Set([
    ["./apps/cambium-mac/tools/snap.sh ", "/tmp/", "cambium-inbox-review inbox"].join(''),
  ])],
  ["apps/cambium-mac/tools/snap.sh", new Set([
    ["shots_dir=\"${1:-", "/tmp/", "cambium-native-shots}\""].join(''),
  ])],
  ["tests/openai-ecosystem/compatibility.test.mjs", new Set([
    ["['ownerPrincipalRefDigest', '", "Bearer ", "actual-token'],"].join(''),
    ["(r) => { r.subject.auth = '", "Bearer ", "actual-token'; return r },"].join(''),
  ])],
  ["tests/openai-ecosystem/dot-runtime.test.mjs", new Set([
    ["() => compileMemoryCheckpoint(baseMemoryInput({ references: { isa_digest: '", "/Users/", "x/secret' } })),"].join(''),
    ["baseMemoryInput({ references: { ", "api_key", ": 'sk-live-XYZ' } }),"].join(''),
  ])],
  ["workers/cortex-mcp/src/gate-action.test.ts", new Set([
    ["[\"secret field\", { ...input, arguments: { ", "api_key", ": \"not-a-secret\" } }, \"sensitive_content\"],"].join(''),
    ["[\"machine path\", { ...input, arguments: { evidence: \"", "/Users/", "example/private.txt\" } }, \"sensitive_content\"],"].join(''),
  ])],
  ["workers/cortex-mcp/src/gate-action.ts", new Set([
    ["const ", "requestBody", " = {"].join(''),
  ])],
  ["workers/cortex-mcp/src/openai-auth.test.ts", new Set([
    ["assert.equal(new Headers(init?.headers).get(\"authorization\"), \"", "Bearer ", "oauth-access-token\");"].join(''),
    ["new Request(RESOURCE, { headers: { ", "authorization:", " \"", "Bearer ", "oauth-access-token\" } }),"].join(''),
    ["new Request(RESOURCE, { headers: { ", "authorization:", " \"", "Bearer ", "legacy-route-token\" } }),"].join(''),
    ["assert.match(denied.challenge || \"\", /^", "Bearer ", "resource_metadata=/);"].join(''),
    ["new Request(RESOURCE, { headers: { ", "authorization:", " \"", "bEaReR   ", "oauth-access-token  \" } }),"].join(''),
    ["authorization:", " \"", "Bearer ", "oauth-access-token\","].join(''),
  ])],
  ["workers/cortex-mcp/src/openai-auth.ts", new Set([
    ["return `", "Bearer ", "resource_metadata=\"${protectedResourceMetadataUrl(requestUrl)}\", scope=\"${scopes.join(\" \")}\"`;"].join(''),
  ])],
  ["workers/cortex-mcp/src/provenance-read.test.ts", new Set([
    ["const secretBody = { ", "api_key", ": \"not-a-real-secret\" };"].join(''),
    ["const pathBody = { evidence: \"", "/Users/", "example/private.txt\" };"].join(''),
    ["\"path:", "/Volumes/", "example/private.txt\","].join(''),
    ["\"see,", "/Volumes/", "example/private.txt\","].join(''),
    ["\"[", "/Users/", "example/private.txt]\","].join(''),
    ["\"evidence;", "/home/", "example/private.txt\","].join(''),
    ["\"evidence{", "/Users/", "example/private.txt\","].join(''),
    ["\"evidence]", "/Volumes/", "example/private.txt\","].join(''),
    ["\"evidence|", "/home/", "example/private.txt\","].join(''),
    ["\"", "file://", "/", "private/var/db/private.txt\","].join(''),
  ])],
  ["workers/cortex-mcp/src/streamable-http.test.ts", new Set([
    ["authorization:", " options.oauth ? \"", "Bearer ", "oauth-access-token\" : `", "Bearer ", "${ROUTE_TOKEN}`,"].join(''),
    ["assert.match(response.headers.get(\"www-authenticate\") || \"\", /^", "Bearer ", "resource_metadata=/);"].join(''),
    ["authorization:", " \"", "Bearer ", "oauth-access-token\","].join(''),
    ["assert.equal(new Headers(init?.headers).get(\"authorization\"), \"", "Bearer ", "test-mcp-gate-binding-token-00000001\");"].join(''),
  ])],
  ["workers/quests/src/fixtures/native-launch-wire.v1.json", new Set([
    ["\"authorization\": \"", "Bearer ", "synthetic-founder\""].join(''),
  ])],
  ["workers/quests/src/native-launch-d1.test.ts", new Set([
    ["verify: async req => req.headers.get('authorization') === '", "Bearer ", "founder-token' ? scope : null,"].join(''),
    ["const post = (path: string, body: unknown, token = '", "Bearer ", "founder-token') => new Request(`http://worker.test${path}`, {"].join(''),
  ])],
  ["workers/quests/src/native-launch-route.test.ts", new Set([
    ["verify: request => Promise.resolve(request.headers.get('authorization') === '", "Bearer ", "synthetic-founder' ? scope : null),"].join(''),
    ["return { method, path, headers: { 'content-type': 'application/json', ", "authorization:", " '", "Bearer ", "synthetic-founder', ...headers },"].join(''),
    ["assert.equal(seen[0].headers.get('authorization'), '", "Bearer ", "synthetic-founder');"].join(''),
    ["const WIRE_HEADERS = { 'content-type': 'application/json', ", "authorization:", " '", "Bearer ", "synthetic-founder' };"].join(''),
  ])],
  ["workers/quests/src/native-launch.test.ts", new Set([
    ["req.headers.get('authorization') === '", "Bearer ", "founder-token' ? scope : null;"].join(''),
    ["headers: { 'content-type': 'application/json', ", "authorization:", " '", "Bearer ", "founder-token', ...headers },"].join(''),
    ["assert.equal((await nativeLaunchHttp(new Request(`http://worker.test${NATIVE_LAUNCH_PATHS.launch}`, { method: 'GET', headers: { ", "authorization:", " '", "Bearer ", "founder-token' } }), host)).status, 405);"].join(''),
    ["method: 'GET', headers: { ", "authorization:", " '", "Bearer ", "founder-token' },"].join(''),
  ])],
  ["workers/quests/src/native-session-composition.ts", new Set([
    ["const ", "authorization =", " request.headers.get('authorization') ?? '';"].join(''),
  ])],
  ["workers/quests/src/native-session-routes.test.ts", new Set([
    ["authorization:", " '", "Bearer ", "cns1_0123456789abcdef0123456789abcdef0123456789ab',"].join(''),
    ["for (const authorization of ['", "Bearer ", "cns1_notarealtoken', '", "Bearer ", "ordinary', 'Basic Zm9vOmJhcg==']) {"].join(''),
  ])],
  ["workers/quests/src/native-session.test.ts", new Set([
    ["const response = await nativeSessionHttp(new Request(authorizeUrl(), { headers: { ", "authorization:", " '", "Bearer ", "cns1_not-a-session' } }), h.host);"].join(''),
  ])],
  ["workers/quests/src/plexus-native-identity.test.ts", new Set([
    ["assert.equal((requests[0].init?.headers as Record<string, string>).authorization, '", "Bearer ", "dedicated-token');"].join(''),
  ])],
]);

function privacyViolations(relativePath, source) {
  const fixtureLiterals = syntheticPrivacyFixtures.get(relativePath) ?? [];
  const patterns = [
    new RegExp(`(?:file:\\/\\/(?:\\/|[A-Za-z]:)|\\/(?:${'Us' + 'ers'}|${'Vol' + 'umes'}|home)\\/[A-Za-z0-9._~-][^\\s'\"]*|[A-Za-z]:\\\\${'Us' + 'ers'}\\\\)`),
    new RegExp(`\\/(?:${'pri' + 'vate'}\\/(?:tmp|var\\/folders)|tmp)\\/[A-Za-z0-9._~-][^\\s'\"]*`),
    /-----BEGIN(?: [A-Z0-9]+)? PRIVATE KEY-----/i,
    /\b(?:authorization\s*[:=]\s*|bearer\s+)[A-Za-z0-9._~-]{12,}/i,
    /["'](?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|credential|password|secret|native[_-]?session(?:[_-]?(?:id|token))?)["']\s*:\s*["'][A-Za-z0-9._~+\/-]{8,}/i,
    /\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|native[_-]?session(?:[_-]?(?:id|token))?)\s*[:=]\s*["']?[A-Za-z0-9._~+\/-]{8,}/i,
    /\b(?:credential|password|secret)\s*:\s*["']?[A-Za-z0-9._~+\/-]{8,}/i,
    /["']?(?:prompt|request|response|message)[_-]?(?:body|content|payload)["']?\s*[:=]\s*['"{\[]/i,
    new RegExp(`(?:\\.${'claude'}\\/${'MEMORY'}|${'MEMORY'}\\/(?:LEARNING|SIGNALS|STATE))`, 'i'),
    /["']?(?:rawMemory|raw_memory|serializedMemory)["']?\s*[:=]/i,
  ];
  const violations = [];
  for (const [index, line] of source.split(/\r?\n/).entries()) {
    let candidate = reviewedSourceStatements.get(relativePath)?.has(line.trim()) ? '<reviewed-public-source-statement>' : line;
    if (reviewedSourceCanaryLines.get(relativePath)?.has(line.trim())) {
      candidate = '<reviewed-source-canary>';
    }
    // Mask only these complete reviewed negative-test statements. A token
    // extension, changed delimiter, prefix, or adjacent secret makes the line
    // ineligible; the bearer/privacy scanners then see its original bytes.
    if (relativePath === 'workers/quests/src/live-proof-readiness.test.ts' && reviewedReadinessCanaryLines.has(line.trim())) {
      candidate = '<reviewed-readiness-rejection-fixture>';
    }
    for (const literal of reviewedPrivacyExpressions.get(relativePath) ?? []) {
      const escaped = literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      candidate = candidate.replace(new RegExp(`(?<![A-Za-z0-9._~+\\/-])${escaped}(?![A-Za-z0-9._~+\\/-])`, 'g'), '<reviewed-public-expression>');
    }
    for (const literal of fixtureLiterals) {
      const escaped = literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      candidate = candidate.replace(new RegExp(`(?<![A-Za-z0-9._~+\\/-])${escaped}(?=$|[\\s'"\x60])`, 'g'), '<synthetic-sensitive-fixture>');
    }
    for (const pattern of patterns) {
      if (pattern.test(candidate)) violations.push(`${relativePath}:${index + 1}`);
    }
  }
  return [...new Set(violations)];
}

const appendedPrivacyCanary = ['api_', 'key=unreviewed-secret-value'].join('');

test('DOCS-PRIVACY: protocol fixtures require exact file and token/path boundaries', () => {
  for (const [file, literal] of [
    ['workers/cortex-mcp/src/openai-auth.test.ts', ['Bearer ', 'oauth-access-token'].join('')],
    ['workers/cortex-mcp/src/provenance-read.test.ts', ['/', 'Users/example/private.txt'].join('')],
  ]) {
    const line = `const rejected = ${JSON.stringify(literal)};`;
    assert.deepEqual(privacyViolations(file, line), []);
    assert.ok(privacyViolations('unreviewed.test.ts', line).length);
    for (const suffix of ['-appended', '=unreviewed-sensitive-value', ':actual-private-source.json', '%2fprivate']) {
      assert.ok(privacyViolations(file, `const rejected = ${JSON.stringify(literal + suffix)};`).length);
    }
    assert.ok(privacyViolations(file, `${line} ${appendedPrivacyCanary}`).length);
  }
});

test('DOCS-PRIVACY: complete public declarations never exempt native secrets or captured bodies', () => {
  for (const [file, statements] of reviewedSourceStatements) for (const statement of statements) {
    assert.deepEqual(privacyViolations(file, statement), []);
    assert.ok(privacyViolations(file, statement + ' ' + appendedPrivacyCanary).length);
    assert.ok(privacyViolations(file, ['native', 'Session'].join('') + ': "unreviewed-session-value"').length);
    assert.ok(privacyViolations(file, ['request', 'Body'].join('') + ': {"text":"unreviewed"}').length);
  }
});

test('DOCS-PRIVACY: reviewed source contexts reject extensions, copies and adjacent secrets', () => {
  const extraSecret = ['"access_', 'token": "unreviewed-private-value"'].join('');
  for (const [relativePath, lines] of reviewedSourceCanaryLines) {
    for (const line of lines) {
      assert.deepEqual(privacyViolations(relativePath, line), []);
      assert.deepEqual([...new Set(privacyViolations('unrelated.md', line))], ['unrelated.md:1']);
      // Files with token-level reviewed expressions accept a benign suffix; an appended secret is still rejected below.
      if (!reviewedPrivacyExpressions.has(relativePath) && !syntheticPrivacyFixtures.has(relativePath)) assert.deepEqual([...new Set(privacyViolations(relativePath, `${line} extra`))], [`${relativePath}:1`]);
      assert.deepEqual([...new Set(privacyViolations(relativePath, `${line}; ${extraSecret}`))], [`${relativePath}:1`]);
    }
  }
});

test('DOCS-PRIVACY: exact environment expressions and synthetic canaries never mask appended secrets', () => {
  const cases = [
    ['workers/quests/src/index.ts', ['api', 'Key: env.OLLAMA_API_KEY'].join('')],
    ['workers/quests/src/plexus-work-reference.test.ts', ['secret', ": 'PRIVATE_METADATA'"].join('')],
  ];
  const injected = ['"access_', 'token": "not-an-environment-expression"'].join('');
  for (const [relativePath, expression] of cases) {
    assert.deepEqual(privacyViolations(relativePath, expression), []);
    assert.deepEqual(privacyViolations(relativePath, `${expression}; ${injected}`), [`${relativePath}:1`]);
  }
});

test('DOCS-PRIVACY: scanner rejects key material, quoted tokens, temporary paths, and fixture-line smuggling', () => {
  const privateKeyMarker = ['-----BEGIN ', 'PRIVATE KEY-----'].join('');
  const quotedToken = ['"access_', 'token": "abcdefghijklmnop"'].join('');
  const privateCheckout = ['/', 'pri', 'vate/', 'tm', 'p/cambium-phase6/private.md'].join('');
  const fixtureAndSecret = [
    "presentPurpose = 'Bearer ",
    "abcdefghijklmnop' ",
    '"access_',
    'token": "another-private-value"',
  ].join('');

  for (const [relativePath, source] of [
    ['key.md', privateKeyMarker],
    ['config.json', quotedToken],
    ['path.md', privateCheckout],
    ['scripts/documentation-inventory.test.mjs', fixtureAndSecret],
  ]) {
    assert.deepEqual(privacyViolations(relativePath, source), [`${relativePath}:1`]);
  }
});

test('DOCS-PRIVACY: linkage fixtures allow only exact synthetic labels', () => {
  const relativePath = 'scripts/portfolio-miniapp-linkage.test.mjs';
  const fixtures = syntheticPrivacyFixtures.get(relativePath);
  assert.equal(fixtures.length, 2);
  for (const fixture of fixtures) {
    assert.deepEqual(privacyViolations(relativePath, fixture), []);
    assert.deepEqual(privacyViolations('unrelated.md', fixture), ['unrelated.md:1']);
    const extraPath = ['/', 'Users/actual-operator/extra.json'].join('');
    assert.deepEqual(privacyViolations(relativePath, `${fixture} ${extraPath}`), [`${relativePath}:1`]);
  }
});

test('DOCS-PRIVACY: public CLI and npm expressions reject suffixes and extra secrets', () => {
  const extraSecret = ['"access_', 'token": "unreviewed-private-value"'].join('');
  for (const [relativePath, expressions] of reviewedPrivacyExpressions) {
    for (const expression of expressions) {
      assert.deepEqual(privacyViolations(relativePath, expression), []);
      assert.deepEqual(privacyViolations('unrelated.md', expression), ['unrelated.md:1']);
      assert.deepEqual(privacyViolations(relativePath, `${expression}; ${extraSecret}`), [`${relativePath}:1`]);
      const extended = expression.includes('.tgz"') ? expression.replace('.tgz"', '.tgz/extra"')
        : expression.includes('meristem-sidecar-proof`') ? expression.replace('meristem-sidecar-proof`', 'meristem-sidecar-proof/extra`')
          : `${expression}-extra-private-value`;
      assert.deepEqual(privacyViolations(relativePath, extended), [`${relativePath}:1`]);
    }
  }
});

test('DOCS-PRIVACY: readiness canaries require exact reviewed statement contexts and preserve extensions', () => {
  const relativePath = 'workers/quests/src/live-proof-readiness.test.ts';
  const expectLeak = (input, target = relativePath) => assert.deepEqual([...new Set(privacyViolations(target, input))], [`${target}:1`]);
  const extraSecret = ['"access_', 'token": "unreviewed-private-value"'].join('');
  const source = read(relativePath);
  assert.deepEqual(privacyViolations(relativePath, source), [], 'the actual readiness source must have no unreviewed privacy hits');
  for (const statement of reviewedReadinessCanaryLines) {
    assert.equal(source.split(/\r?\n/).filter((line) => line.trim() === statement).length, 1, 'each reviewed statement must exist exactly once');
    assert.deepEqual(privacyViolations(relativePath, statement), []);
    expectLeak(statement, 'unrelated.md');
    expectLeak(`${statement}; ${extraSecret}`);
    const canary = statement.includes(readinessRejectCanary) ? readinessRejectCanary : readinessHeaderCanary;
    for (const suffix of ['=unreviewed-private-value', '==unreviewed-private-value', '-extra-private-value', 'ABC123', 'é別']) {
      expectLeak(statement.replace(canary, `${canary}${suffix}`));
    }
    expectLeak(statement.replace(canary, `/${canary}`));
    expectLeak(statement.replace(canary, `${canary}', ${extraSecret}, '`));
  }
  for (const canary of [readinessRejectCanary, readinessHeaderCanary]) {
    expectLeak(canary);
    for (const suffix of ['=unreviewed-private-value', '==unreviewed-private-value', 'ABC123', 'é別']) {
      expectLeak(`authorization: '${canary}${suffix}'`);
    }
    expectLeak(`authorization: '/${canary}'`);
  }
});

test('DOCS-PRIVACY: exact copies remain visible when repository copy detection is enabled', (t) => {
  const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cambium-privacy-copy-'));
  t.after(() => fs.rmSync(fixtureRoot, { recursive: true, force: true }));
  run('/usr/bin/git', ['init', '--quiet'], { cwd: fixtureRoot });
  run('/usr/bin/git', ['config', 'user.name', 'Cambium Test'], { cwd: fixtureRoot });
  run('/usr/bin/git', ['config', 'user.email', 'cambium@example.invalid'], { cwd: fixtureRoot });
  const sensitive = ['"access_', 'token": "abcdefghijklmnop"\n'].join('');
  fs.writeFileSync(path.join(fixtureRoot, 'source.json'), sensitive);
  run('/usr/bin/git', ['add', '--', 'source.json'], { cwd: fixtureRoot });
  run('/usr/bin/git', ['commit', '--quiet', '-m', 'base'], { cwd: fixtureRoot });
  const baseSha = String(run('/usr/bin/git', ['rev-parse', 'HEAD'], { cwd: fixtureRoot })).trim();
  run('/usr/bin/git', ['config', 'diff.renames', 'copies'], { cwd: fixtureRoot });
  fs.copyFileSync(path.join(fixtureRoot, 'source.json'), path.join(fixtureRoot, 'copied.json'));
  run('/usr/bin/git', ['add', '--', 'copied.json'], { cwd: fixtureRoot });
  run('/usr/bin/git', ['commit', '--quiet', '-m', 'copy'], { cwd: fixtureRoot });

  const changed = changedPathsAndKinds(baseSha, fixtureRoot);
  assert.deepEqual(changed, ['copied.json']);
  assert.deepEqual(privacyViolations('copied.json', fs.readFileSync(path.join(fixtureRoot, 'copied.json'), 'utf8')),
    ['copied.json:1']);
});

function read(path) {
  const file = new URL(path, root);
  assert.equal(fs.existsSync(file), true, `${path} must exist`);
  assert.equal(fs.statSync(file).isFile(), true, `${path} must be a regular file`);
  return fs.readFileSync(file, 'utf8');
}

function assertIsaGoalHistoryBinding(isa, graph) {
  const frontmatter = (isa.match(/^---\n([\s\S]*?)\n---/) || [])[1] || '';
  const taskLines = frontmatter.split('\n').filter((line) => line.startsWith('task:'));
  assert.equal(taskLines.length, 1, 'ISA must select exactly one current task');
  const taskMatch = /^task: ("(?:[^"\\]|\\.)*")$/.exec(taskLines[0]);
  assert.ok(taskMatch, 'ISA current task must be a quoted scalar');
  const task = JSON.parse(taskMatch[1]);
  assert.ok(task.trim().length > 0, 'ISA current task must be nonempty');
  assert.equal([...isa.matchAll(/^## Goal$/gm)].length, 1, 'ISA must have exactly one Goal section');
  const goalSection = (isa.split('\n## Goal\n')[1] || '').split('\n## ', 1)[0].trim();
  const paragraphs = goalSection.split(/\n\s*\n/).map((paragraph) => paragraph.trim());
  assert.ok(paragraphs[0]?.length > 0 && !paragraphs[0].startsWith('#'), 'ISA Goal must lead with a nonempty current goal');
  assert.ok(paragraphs.includes(labsConsolidationGoal), 'ISA Goal must retain the exact reviewed Labs milestone goal');
  assert.equal(graph.schema, 'cambium.intent-graph-projection.v1');
  assert.equal(graph.projectionAuthority, 'read_only');
  const projected = graph.nodes.filter((node) => node.source?.path === 'ISA.md' && node.source.selector === 'frontmatter.task');
  assert.equal(projected.length, 1, 'current ISA task must have one exact intent-graph binding');
  assert.equal(projected[0].kind, 'goal');
  assert.equal(projected[0].source.authority, 'isa_acceptance');
  assert.equal(projected[0].source.digest, `sha256:${digest(`${taskLines[0]}\n`)}`, 'current task projection must match the exact ISA task');
  return { frontmatter, task };
}

test('ISA goal binding rejects missing goals, changed history and stale current task projections', () => {
  const taskLine = 'task: "Reviewed next goal."';
  const isa = `---\n${taskLine}\n---\n\n## Goal\n\nReviewed next goal with its bounded acceptance.\n\n${labsConsolidationGoal}\n\n## Constraints\n\nRetain approved boundaries.\n`;
  const graph = { schema: 'cambium.intent-graph-projection.v1', projectionAuthority: 'read_only', nodes: [
    { kind: 'goal', source: { path: 'ISA.md', selector: 'frontmatter.task', authority: 'isa_acceptance', digest: `sha256:${digest(`${taskLine}\n`)}` } },
  ] };
  assert.equal(assertIsaGoalHistoryBinding(isa, graph).task, 'Reviewed next goal.');
  assert.throws(() => assertIsaGoalHistoryBinding(isa.replace('## Goal', '## Missing goal'), graph), /Goal section/);
  assert.throws(() => assertIsaGoalHistoryBinding(isa.replace(labsConsolidationGoal, 'Renamed historical goal.'), graph), /exact reviewed Labs/);
  assert.throws(() => assertIsaGoalHistoryBinding(isa.replace('Reviewed next goal."', 'Changed current goal."'), graph), /projection must match/);
  assert.throws(() => assertIsaGoalHistoryBinding(isa.replace(taskLine, 'task: ""'), graph), /nonempty/);
  assert.throws(() => assertIsaGoalHistoryBinding(isa.replace(taskLine, 'task: unquoted'), graph), /quoted scalar/);
  assert.throws(() => assertIsaGoalHistoryBinding(isa.replace(taskLine, `${taskLine}\n${taskLine}`), graph), /exactly one current task/);
  assert.throws(() => assertIsaGoalHistoryBinding(isa, { ...graph, nodes: [...graph.nodes, ...graph.nodes] }), /one exact intent-graph binding/);
});

function assertHeadings(source, headings, path) {
  for (const heading of headings) {
    assert.match(source, new RegExp(`^${heading}$`, 'm'), `${path} must contain ${heading}`);
  }
}

function checkbox(source, id) {
  const match = source.match(new RegExp(`^- \\[(x| )\\] ${id}:`, 'm'));
  assert.ok(match, `${id} must have one active checkbox`);
  assert.equal(source.match(new RegExp(`^- \\[(?:x| )\\] ${id}:`, 'gm')).length, 1, `${id} must be stable and unique`);
  return match[1] === 'x';
}

const PHASE5_CRITERIA = ['ISC-1282', 'ISC-1283', 'ISC-1284', 'ISC-1285'];
const PHASE6_CRITERIA = ['ISC-1286', 'ISC-1287', 'ISC-1288', 'ISC-1289'];
const PHASE7_CRITERIA = ['ISC-1290', 'ISC-1291', 'ISC-1292', 'ISC-1293'];
const PHASE8_CRITERIA = ['ISC-2470', 'ISC-2471', 'ISC-2472', 'ISC-2473'];

function isCoherentIsaPhaseState(
  frontmatter,
  phase3Checks,
  phase4Checks,
  phase5Checks = {},
  phase6Checks = {},
  phase6AcceptanceHeading = null,
  phase7Checks = {},
  phase7AcceptanceHeading = null,
  phase8Checks = {},
  phase8AcceptanceHeading = null,
) {
  const phase3Complete = Object.values(phase3Checks).every(Boolean);
  const phase4Pending = Object.values(phase4Checks).every((value) => !value);
  const phase4GapExecution = ['ISC-1277', 'ISC-1278', 'ISC-1279', 'ISC-1281'].every((id) => phase4Checks[id] === true)
    && phase4Checks['ISC-1280'] === false;
  const phase4Complete = Object.values(phase4Checks).every(Boolean);
  const phase5Pending = PHASE5_CRITERIA.every((id) => phase5Checks[id] === false);
  const phase5Complete = PHASE5_CRITERIA.every((id) => phase5Checks[id] === true);
  const phase5AnyChecked = PHASE5_CRITERIA.some((id) => phase5Checks[id] === true);
  const phase5Prefix = PHASE5_CRITERIA.findIndex((id) => phase5Checks[id] !== true);
  const checkedPrefix = phase5Prefix === -1 ? PHASE5_CRITERIA.length : phase5Prefix;
  const progress = frontmatter.match(/^progress: (\d+)\/4$/m);
  const phase5Progress = progress ? Number(progress[1]) : null;
  const phase5PlanStart = /^phase: plan$/m.test(frontmatter) && phase5Progress === 0 && phase5Pending;
  const phase5ExecuteStart = /^phase: execute$/m.test(frontmatter) && phase5Progress === 0 && phase5Pending;
  const phase5ExecutePrefix = /^phase: execute$/m.test(frontmatter)
    && phase5Progress === checkedPrefix
    && checkedPrefix > 0
    && checkedPrefix === PHASE5_CRITERIA.filter((id) => phase5Checks[id] === true).length;
  const phase5Verified = /^phase: verify$/m.test(frontmatter) && phase5Progress === 4 && phase5Complete;
  const priorLifecycleState = (
    (!phase5AnyChecked && phase3Complete && phase4Pending && /^phase: verify$/m.test(frontmatter) && /^progress: 4\/4$/m.test(frontmatter))
    || (!phase5AnyChecked && phase3Complete && phase4Pending && /^(?:phase: plan|phase: execute)$/m.test(frontmatter) && /^progress: 0\/5$/m.test(frontmatter))
    || (!phase5AnyChecked && phase3Complete && phase4GapExecution && /^phase: execute$/m.test(frontmatter) && /^progress: 4\/5$/m.test(frontmatter))
    || (!phase5AnyChecked && phase3Complete && phase4Complete && /^phase: verify$/m.test(frontmatter) && /^progress: 5\/5$/m.test(frontmatter) && phase5Pending)
    || (phase3Complete && phase4Complete && (phase5PlanStart || phase5ExecuteStart || phase5ExecutePrefix || phase5Verified))
  );
  const phase6Known = PHASE6_CRITERIA.every((id) => typeof phase6Checks[id] === 'boolean');
  if (!phase6Known) return priorLifecycleState;

  const phase6Pending = PHASE6_CRITERIA.every((id) => phase6Checks[id] === false);
  const phase6Complete = PHASE6_CRITERIA.every((id) => phase6Checks[id] === true);
  const phase6Prefix = PHASE6_CRITERIA.findIndex((id) => phase6Checks[id] !== true);
  const checkedPhase6Prefix = phase6Prefix === -1 ? PHASE6_CRITERIA.length : phase6Prefix;
  const phase6Progress = progress ? Number(progress[1]) : null;
  const phase6PlanStart = /^phase: plan$/m.test(frontmatter) && phase6Progress === 0 && phase6Pending;
  const phase6ExecuteStart = /^phase: execute$/m.test(frontmatter) && phase6Progress === 0 && phase6Pending;
  const phase6ExecutePrefix = /^phase: execute$/m.test(frontmatter)
    && phase6Progress === checkedPhase6Prefix
    && checkedPhase6Prefix > 0
    && checkedPhase6Prefix < PHASE6_CRITERIA.length
    && checkedPhase6Prefix === PHASE6_CRITERIA.filter((id) => phase6Checks[id] === true).length;
  const phase6Verified = /^phase: verify$/m.test(frontmatter) && phase6Progress === 4 && phase6Complete;
  const phase6Active = phase6AcceptanceHeading === 'Active Phase 6 acceptance';
  const phase6Completed = phase6AcceptanceHeading === 'Completed Phase 6 acceptance';
  const phase6Result = phase3Complete
    && phase4Complete
    && phase5Complete
    && ((phase6Active && (phase6PlanStart || phase6ExecuteStart || phase6ExecutePrefix))
      || (phase6Completed && phase6Verified));
  const phase7Known = PHASE7_CRITERIA.every((id) => typeof phase7Checks[id] === 'boolean');
  if (!phase7Known) return phase6Result;

  const phase7Pending = PHASE7_CRITERIA.every((id) => phase7Checks[id] === false);
  const phase7Complete = PHASE7_CRITERIA.every((id) => phase7Checks[id] === true);
  const phase7Prefix = PHASE7_CRITERIA.findIndex((id) => phase7Checks[id] !== true);
  const checkedPhase7Prefix = phase7Prefix === -1 ? PHASE7_CRITERIA.length : phase7Prefix;
  const phase7Progress = progress ? Number(progress[1]) : null;
  const phase7PlanStart = /^phase: plan$/m.test(frontmatter) && phase7Progress === 0 && phase7Pending;
  const phase7ExecuteStart = /^phase: execute$/m.test(frontmatter) && phase7Progress === 0 && phase7Pending;
  const phase7ExecutePrefix = /^phase: execute$/m.test(frontmatter)
    && phase7Progress === checkedPhase7Prefix
    && checkedPhase7Prefix > 0
    && checkedPhase7Prefix < PHASE7_CRITERIA.length
    && checkedPhase7Prefix === PHASE7_CRITERIA.filter((id) => phase7Checks[id] === true).length;
  const phase7Verified = /^phase: verify$/m.test(frontmatter) && phase7Progress === 4 && phase7Complete;
  const phase7Active = phase7AcceptanceHeading === 'Active Phase 7 acceptance';
  const phase7Completed = phase7AcceptanceHeading === 'Completed Phase 7 acceptance';
  const phase7Result = phase3Complete
    && phase4Complete
    && phase5Complete
    && phase6Complete
    && ((phase7Active && (phase7PlanStart || phase7ExecuteStart || phase7ExecutePrefix))
      || (phase7Completed && phase7Verified));
  const phase8Known = PHASE8_CRITERIA.every((id) => typeof phase8Checks[id] === 'boolean');
  if (!phase8Known) return phase7Result;

  const phase8Pending = PHASE8_CRITERIA.every((id) => phase8Checks[id] === false);
  const phase8Complete = PHASE8_CRITERIA.every((id) => phase8Checks[id] === true);
  const phase8Prefix = PHASE8_CRITERIA.findIndex((id) => phase8Checks[id] !== true);
  const checkedPhase8Prefix = phase8Prefix === -1 ? PHASE8_CRITERIA.length : phase8Prefix;
  const phase8Progress = progress ? Number(progress[1]) : null;
  const phase8PlanStart = /^phase: plan$/m.test(frontmatter) && phase8Progress === 0 && phase8Pending;
  const phase8ExecuteStart = /^phase: execute$/m.test(frontmatter) && phase8Progress === 0 && phase8Pending;
  const phase8ExecutePrefix = /^phase: execute$/m.test(frontmatter)
    && phase8Progress === checkedPhase8Prefix
    && checkedPhase8Prefix > 0
    && checkedPhase8Prefix < PHASE8_CRITERIA.length
    && checkedPhase8Prefix === PHASE8_CRITERIA.filter((id) => phase8Checks[id] === true).length;
  const phase8Verified = /^phase: verify$/m.test(frontmatter) && phase8Progress === 4 && phase8Complete;
  const phase8Active = phase8AcceptanceHeading === 'Active Phase 8 acceptance';
  const phase8Completed = phase8AcceptanceHeading === 'Completed Phase 8 acceptance';
  return phase3Complete
    && phase4Complete
    && phase5Complete
    && phase6Complete
    && phase7Complete
    && ((phase8Active && (phase8PlanStart || phase8ExecuteStart || phase8ExecutePrefix))
      || (phase8Completed && phase8Verified));
}

test('ISA lifecycle accepts only coherent completed Phase 3 through active or completed Phase 8 states', () => {
  const phase3Complete = Object.fromEntries(['ISC-1273', 'ISC-1274', 'ISC-1275', 'ISC-1276'].map((id) => [id, true]));
  const phase4Pending = Object.fromEntries(['ISC-1277', 'ISC-1278', 'ISC-1279', 'ISC-1280', 'ISC-1281'].map((id) => [id, false]));
  const phase4GapExecution = { ...Object.fromEntries(Object.keys(phase4Pending).map((id) => [id, true])), 'ISC-1280': false };
  const phase4Complete = Object.fromEntries(Object.keys(phase4Pending).map((id) => [id, true]));
  const phase5Pending = Object.fromEntries(PHASE5_CRITERIA.map((id) => [id, false]));
  const phase5Prefix2 = { ...Object.fromEntries(PHASE5_CRITERIA.map((id) => [id, false])), 'ISC-1282': true, 'ISC-1283': true };
  const phase5Complete = Object.fromEntries(PHASE5_CRITERIA.map((id) => [id, true]));
  const phase6Pending = Object.fromEntries(PHASE6_CRITERIA.map((id) => [id, false]));
  const phase6Prefix2 = { ...phase6Pending, 'ISC-1286': true, 'ISC-1287': true };
  const phase6NonPrefix = { ...phase6Pending, 'ISC-1286': true, 'ISC-1288': true };
  const phase6Complete = Object.fromEntries(PHASE6_CRITERIA.map((id) => [id, true]));

  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 4/4', phase3Complete, phase4Pending), true);
  assert.equal(isCoherentIsaPhaseState('phase: plan\nprogress: 0/5', phase3Complete, phase4Pending), true);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 0/5', phase3Complete, phase4Pending), true);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 4/5', phase3Complete, phase4GapExecution), true);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 5/5', phase3Complete, phase4Complete, phase5Pending), true);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 4/4', phase3Complete, phase4Complete), false);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 1/5', phase3Complete, phase4Pending), false);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 4/5', phase3Complete, phase4Pending), false);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 4/5', phase3Complete, phase4Complete), false);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 5/5', phase3Complete, phase4Pending), false);
  assert.equal(isCoherentIsaPhaseState('phase: plan\nprogress: 0/4', phase3Complete, phase4Complete, phase5Pending), true);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 0/4', phase3Complete, phase4Complete, phase5Pending), true);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 2/4', phase3Complete, phase4Complete, phase5Prefix2), true);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 4/4', phase3Complete, phase4Complete, phase5Complete), true);
  assert.equal(isCoherentIsaPhaseState('phase: plan\nprogress: 1/4', phase3Complete, phase4Complete, phase5Pending), false);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 2/4', phase3Complete, phase4Complete, phase5Pending), false);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 4/4', phase3Complete, phase4Complete, phase5Pending), false);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 4/4', phase3Complete, phase4Pending, phase5Complete), false);
  assert.equal(isCoherentIsaPhaseState('phase: plan\nprogress: 0/4', phase3Complete, phase4Complete, phase5Complete, phase6Pending,
    'Active Phase 6 acceptance'), true);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 0/4', phase3Complete, phase4Complete, phase5Complete, phase6Pending,
    'Active Phase 6 acceptance'), true);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 2/4', phase3Complete, phase4Complete, phase5Complete, phase6Prefix2,
    'Active Phase 6 acceptance'), true);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 4/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance'), true);
  assert.equal(isCoherentIsaPhaseState('phase: plan\nprogress: 1/4', phase3Complete, phase4Complete, phase5Complete, phase6Pending,
    'Active Phase 6 acceptance'), false);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 2/4', phase3Complete, phase4Complete, phase5Complete, phase6NonPrefix,
    'Active Phase 6 acceptance'), false);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 4/4', phase3Complete, phase4Complete, phase5Complete, phase6Pending,
    'Completed Phase 6 acceptance'), false);
  assert.equal(isCoherentIsaPhaseState('phase: plan\nprogress: 0/4', phase3Complete, phase4Complete, phase5Complete, phase6Pending,
    'Completed Phase 6 acceptance'), false);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 4/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Active Phase 6 acceptance'), false);

  const phase7Pending = Object.fromEntries(PHASE7_CRITERIA.map((id) => [id, false]));
  const phase7Prefix2 = { ...phase7Pending, 'ISC-1290': true, 'ISC-1291': true };
  const phase7NonPrefix = { ...phase7Pending, 'ISC-1290': true, 'ISC-1292': true };
  const phase7Complete = Object.fromEntries(PHASE7_CRITERIA.map((id) => [id, true]));
  assert.equal(isCoherentIsaPhaseState('phase: plan\nprogress: 0/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Pending, 'Active Phase 7 acceptance'), true);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 0/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Pending, 'Active Phase 7 acceptance'), true);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 2/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Prefix2, 'Active Phase 7 acceptance'), true);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 4/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Complete, 'Completed Phase 7 acceptance'), true);
  assert.equal(isCoherentIsaPhaseState('phase: plan\nprogress: 1/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Pending, 'Active Phase 7 acceptance'), false);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 2/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7NonPrefix, 'Active Phase 7 acceptance'), false);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 4/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Pending, 'Completed Phase 7 acceptance'), false);
  assert.equal(isCoherentIsaPhaseState('phase: plan\nprogress: 0/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Pending, 'Completed Phase 7 acceptance'), false);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 4/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Complete, 'Active Phase 7 acceptance'), false);
  assert.equal(isCoherentIsaPhaseState('phase: plan\nprogress: 0/4', phase3Complete, phase4Complete, phase5Complete, phase6Pending,
    'Active Phase 6 acceptance', phase7Pending, 'Active Phase 7 acceptance'), false);

  const phase8Pending = Object.fromEntries(PHASE8_CRITERIA.map((id) => [id, false]));
  const phase8Prefix2 = { ...phase8Pending, 'ISC-2470': true, 'ISC-2471': true };
  const phase8NonPrefix = { ...phase8Pending, 'ISC-2470': true, 'ISC-2472': true };
  const phase8Complete = Object.fromEntries(PHASE8_CRITERIA.map((id) => [id, true]));
  assert.equal(isCoherentIsaPhaseState('phase: plan\nprogress: 0/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Complete, 'Completed Phase 7 acceptance', phase8Pending, 'Active Phase 8 acceptance'), true);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 0/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Complete, 'Completed Phase 7 acceptance', phase8Pending, 'Active Phase 8 acceptance'), true);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 2/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Complete, 'Completed Phase 7 acceptance', phase8Prefix2, 'Active Phase 8 acceptance'), true);
  assert.equal(isCoherentIsaPhaseState('phase: verify\nprogress: 4/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Complete, 'Completed Phase 7 acceptance', phase8Complete, 'Completed Phase 8 acceptance'), true);
  assert.equal(isCoherentIsaPhaseState('phase: execute\nprogress: 2/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Complete, 'Completed Phase 7 acceptance', phase8NonPrefix, 'Active Phase 8 acceptance'), false);
  assert.equal(isCoherentIsaPhaseState('phase: plan\nprogress: 0/4', phase3Complete, phase4Complete, phase5Complete, phase6Complete,
    'Completed Phase 6 acceptance', phase7Pending, 'Active Phase 7 acceptance', phase8Pending, 'Active Phase 8 acceptance'), false);
});

// ANCHOR-01 and ANCHOR-02: one enduring Vision and one renewable Mission.
test('canonical root anchors declare singular doctrine and authority', () => {
  const vision = read('VISION.md');
  const mission = read('MISSION.md');

  assertHeadings(vision, [
    '# Cambium Vision',
    '## Just Cause',
    '## Infinite-game commitments',
    '## Non-goals',
    '## Authority and change',
    '## Supporting references',
  ], 'VISION.md');
  assert.match(vision, /singular[\s\S]{0,100}near-invariant/i);
  assert.match(vision, /continued meaningful play[\s\S]{0,120}coordinated finite games/i);
  assert.match(vision, /revenue[\s\S]*growth[\s\S]*feature completion[\s\S]*(?:single|one) product endpoint[\s\S]*(?:not|never) the finish line/i);
  assert.match(vision, /only[\s\S]{0,80}doctrine review[\s\S]{0,80}changes? (?:the )?Vision/i);

  assertHeadings(mission, [
    '# Cambium Mission',
    '## Authority and lifecycle',
    '## Current pursuit',
    '## Horizon',
    '## Evidence of progress',
    '## Renewal triggers',
    '## Retirement or replacement',
    '## Inherited boundaries',
    '## Supporting references',
  ], 'MISSION.md');
  assert.match(mission, /singular[\s\S]{0,100}Repository Mission/i);
  assert.match(mission, /renewable/i);
  assert.match(mission, /reviewed verification[\s\S]{0,120}release completion[\s\S]{0,80}v0\.4/i);
  assert.match(mission, /checked requirements[\s\S]*summaries[\s\S]*verification[\s\S]*reviewed handoff/i);
  assert.match(mission, /renew/i);
  assert.match(mission, /replace(?:ment|d)?[\s\S]{0,120}retire(?:ment|d)?|retire(?:ment|d)?[\s\S]{0,120}replace(?:ment|d)?/i);

  for (const [path, source] of [['VISION.md', vision], ['MISSION.md', mission]]) {
    assert.match(source, /ISA[\s\S]{0,100}approved goals[\s\S]{0,100}acceptance/i, `${path} must preserve ISA authority`);
    assert.match(source, /GSD[\s\S]{0,100}(?:finite )?planning/i, `${path} must preserve GSD authority`);
    assert.doesNotMatch(source, /^\s*[-*]\s+\[ \]/m, `${path} must not become a task planner`);
  }
});

// ANCHOR-04: the anchors remain subordinate to ISA/GSD goal and planning authority.
test('ISA binds its current goal projection while retaining approved v0.5 and v0.4 history', () => {
  const isa = read('ISA.md');
  const { frontmatter, task } = assertIsaGoalHistoryBinding(isa, JSON.parse(read('docs/architecture/intent-graph.v1.json')));

  assert.ok(isa.includes(`Historical v0.4 goal: ${approvedGoal}`), 'ISA must retain the approved v0.4 goal as history');
  assert.match(isa, /historical acceptance evidence/i);
  assert.match(isa, /historical[\s\S]{0,160}issue #331|issue #331[\s\S]{0,160}historical/i);
  assert.match(isa, /ISC-1273\.\.1276[\s\S]*scripts\/infinite-game-anchors\.test\.mjs/i);
  assert.match(isa, /CanonicalInfiniteGameAnchors[\s\S]*ISC-1273\.\.1276/);

  const phase3Checks = Object.fromEntries(['ISC-1273', 'ISC-1274', 'ISC-1275', 'ISC-1276'].map((id) => [id, checkbox(isa, id)]));
  const phase4Checks = Object.fromEntries(['ISC-1277', 'ISC-1278', 'ISC-1279', 'ISC-1280', 'ISC-1281'].map((id) => [id, checkbox(isa, id)]));
  const phase5Checks = Object.fromEntries(PHASE5_CRITERIA.map((id) => [id, checkbox(isa, id)]));
  const phase6Checks = Object.fromEntries(PHASE6_CRITERIA.map((id) => [id, checkbox(isa, id)]));
  const phase7Checks = Object.fromEntries(PHASE7_CRITERIA.map((id) => [id, checkbox(isa, id)]));
  const phase8Checks = Object.fromEntries(PHASE8_CRITERIA.map((id) => [id, checkbox(isa, id)]));
  const phase6AcceptanceHeadings = [...isa.matchAll(/^### ((?:Active|Completed) Phase 6 acceptance)$/gm)].map((match) => match[1]);
  const phase7AcceptanceHeadings = [...isa.matchAll(/^### ((?:Active|Completed) Phase 7 acceptance)$/gm)].map((match) => match[1]);
  const phase8AcceptanceHeadings = [...isa.matchAll(/^### ((?:Active|Completed) Phase 8 acceptance)$/gm)].map((match) => match[1]);
  assert.equal(phase6AcceptanceHeadings.length, 1, 'ISA must declare exactly one Phase 6 acceptance heading');
  assert.equal(phase7AcceptanceHeadings.length, 1, 'ISA must declare exactly one Phase 7 acceptance heading');
  assert.equal(phase8AcceptanceHeadings.length, 1, 'ISA must declare exactly one Phase 8 acceptance heading');
  if (task === labsConsolidationGoal) assert.ok(
    isCoherentIsaPhaseState(
      frontmatter,
      phase3Checks,
      phase4Checks,
      phase5Checks,
      phase6Checks,
      phase6AcceptanceHeadings[0],
      phase7Checks,
      phase7AcceptanceHeadings[0],
      phase8Checks,
      phase8AcceptanceHeadings[0],
    ),
    'ISA must be coherent at completed Phase 3–7 and active or verified Phase 8',
  );
  else {
    // A later active task cannot be forced back into the historical phase's
    // 4/4 frontmatter. Its accepted criteria and completion evidence remain
    // exact, independently of the current Algorithm phase and master count.
    for (const checks of [phase3Checks, phase4Checks, phase5Checks, phase6Checks, phase7Checks, phase8Checks]) {
      for (const [id, checked] of Object.entries(checks)) assert.equal(checked, true, `${id} historical acceptance must remain complete`);
    }
    assert.equal(phase6AcceptanceHeadings[0], 'Completed Phase 6 acceptance');
    assert.equal(phase7AcceptanceHeadings[0], 'Completed Phase 7 acceptance');
    assert.equal(phase8AcceptanceHeadings[0], 'Completed Phase 8 acceptance');
    const summary = read('.planning/phases/08-labs-authority-and-profile-safety/08-01-SUMMARY.md');
    assert.match(summary, /^requirements-completed: \[AUTH-01, MAP-01, RUN-01\]$/m);
    assert.match(summary, /^completed: 2026-08-31$/m);
  }
});

test('Phase 6 acceptance binds documentation stewardship without creating authority', () => {
  const isa = read('ISA.md');

  assert.match(isa, /^### Completed Phase 6 acceptance$/m);
  assert.match(isa, /ISC-1286:[^\n]*five-class lifecycle map[^\n]*(?:doctrine|Vision|Mission)[^\n]*(?:ISA|GSD)/i);
  assert.match(isa, /ISC-1287:[^\n]*explicit[^\n]*commit[^\n]*on-demand inventory[^\n]*machine[^\n]*human/i);
  assert.match(isa, /ISC-1288:[^\n]*additive[^\n]*(?:owner|authority)[^\n]*links[^\n]*STATE/i);
  assert.match(isa, /ISC-1289:[^\n]*recoverable[^\n]*evidence[^\n]*exception[^\n]*non-destructive/i);
  assert.match(isa, /RalphAndTemperanceFlowProjection[^\n]*satisfies ISC-1282\.\.1285/);
  assert.match(isa, /DocumentationStewardship[^\n]*satisfies ISC-1286\.\.1289[^\n]*depends_on RalphAndTemperanceFlowProjection/);
});

test('Phase 7 acceptance binds deterministic safety without creating authority', () => {
  const isa = read('ISA.md');
  const frontmatter = (isa.match(/^---\n([\s\S]*?)\n---/) || [])[1] || '';
  const headings = [...isa.matchAll(/^### ((?:Active|Completed) Phase 7 acceptance)$/gm)].map((match) => match[1]);
  assert.equal(headings.length, 1, 'ISA must declare exactly one Phase 7 acceptance heading');
  assert.equal(checkbox(isa, 'ISC-1289'), true);
  assert.match(isa, /ISC-1290:[^\n]*SAFE-01[^\n]*(?:doctrine|vision|mission)/i);
  assert.match(isa, /ISC-1291:[^\n]*SAFE-02[^\n]*(?:authority|manifest|overlay)/i);
  assert.match(isa, /ISC-1292:[^\n]*SAFE-03[^\n]*(?:freshness|privacy|digest)/i);
  assert.match(isa, /ISC-1293:[^\n]*SAFE-04[^\n]*handoff/i);
  assert.match(isa, /ISC-1290\.\.1293[^\n]*deterministic safety and handoff/);
  assert.match(isa, /DeterministicSafetyAndHandoff[^\n]*satisfies ISC-1290\.\.1293[^\n]*depends_on DocumentationStewardship/);
  if (headings[0] === 'Active Phase 7 acceptance') {
    assert.match(frontmatter, /^phase: plan$/m);
    assert.match(frontmatter, /^progress: 0\/4$/m);
    assert.equal(checkbox(isa, 'ISC-1290'), false);
    assert.equal(checkbox(isa, 'ISC-1291'), false);
    assert.equal(checkbox(isa, 'ISC-1292'), false);
    assert.equal(checkbox(isa, 'ISC-1293'), false);
  } else {
    assert.equal(headings[0], 'Completed Phase 7 acceptance');
    if (!/^### (?:Active|Completed) Phase 8 acceptance$/m.test(isa)) {
      assert.match(frontmatter, /^phase: verify$/m);
      assert.match(frontmatter, /^progress: 4\/4$/m);
    }
    assert.equal(checkbox(isa, 'ISC-1290'), true);
    assert.equal(checkbox(isa, 'ISC-1291'), true);
    assert.equal(checkbox(isa, 'ISC-1292'), true);
    assert.equal(checkbox(isa, 'ISC-1293'), true);
  }
});

// ANCHOR-04: discovery surfaces reference canonical anchors without copying them.
test('reference-only discovery surfaces point to canonical anchors', () => {
  const references = [
    ['INFINITE-GAME.md', /\]\(\.\/VISION\.md\)/, /\]\(\.\/MISSION\.md\)/],
    ['PROJECT.md', /\]\(\.\/VISION\.md\)/, /\]\(\.\/MISSION\.md\)/],
    ['docs/doctrine/README.md', /\]\(\.\.\/\.\.\/VISION\.md\)/, /\]\(\.\.\/\.\.\/MISSION\.md\)/],
    ['docs/README.md', /\]\(\.\.\/VISION\.md\)/, /\]\(\.\.\/MISSION\.md\)/],
  ];

  for (const [path, visionLink, missionLink] of references) {
    const source = read(path);
    assert.match(source, visionLink, `${path} must point directly to VISION.md`);
    assert.match(source, missionLink, `${path} must point directly to MISSION.md`);
  }

  const lifecycle = read('docs/LIFECYCLE.md');
  assert.match(lifecycle, /VISION\.md[\s\S]{0,160}near-invariant/i);
  assert.match(lifecycle, /MISSION\.md[\s\S]{0,160}renewable/i);
  assert.match(lifecycle, /VISION\.md[\s\S]*MISSION\.md[\s\S]*(?:do not|never|no)[\s\S]{0,100}(?:task|plan)/i);
});

// ANCHOR-03: Repository Mission and bounded FabricMission keep separate authority.
test('Repository Mission and FabricMission remain distinct', () => {
  const repositoryMission = read('MISSION.md');
  const runtime = read('workers/quests/src/mission-fabric.ts');

  assert.match(repositoryMission, /Repository Mission/);
  assert.match(repositoryMission, /no `FabricMission`[\s\S]{0,100}(?:inherits|inherit)[\s\S]{0,100}(?:rewrites|rewrite)/i);
  assert.match(runtime, /export interface FabricMission\s*{/);
  assert.match(runtime, /sourceOfTruth: 'd1-goal-graph'/);
  assert.match(runtime, /readOnly: true/);

  for (const path of [
    'docs/architecture/cambium-operating-fabric.md',
    'docs/architecture/contracts/mission-fabric-v1.md',
  ]) {
    const source = read(path);
    assert.match(source, /Repository Mission/, `${path} must name Repository Mission`);
    assert.match(source, /FabricMission/, `${path} must preserve FabricMission terminology`);
    assert.match(source, /D1 Goal Graph/, `${path} must preserve D1 authority`);
    assert.match(source, /read-only/i, `${path} must preserve projection authority`);
    assert.match(source, /(?:does not|never)[\s\S]{0,120}(?:inherit|rewrite|replace)[\s\S]{0,120}Repository Mission/i);
  }
});

test('DOCS-01 / D-01: documentation stewardship preserves the closed lifecycle and owner precedence', (t) => {
  requireLiveCheckout(t);
  const lifecycle = read('docs/LIFECYCLE.md');
  const classes = ['canonical', 'derived', 'historical', 'evidentiary', 'local-only'];
  assert.match(lifecycle, /lifecycle vocabulary is closed/i);
  for (const lifecycleClass of classes) {
    assert.equal(lifecycle.split(/\r?\n/).filter((line) => line.startsWith(`| \`${lifecycleClass}\` |`)).length, 1,
      `${lifecycleClass} must have exactly one lifecycle definition`);
  }
  const orderedOwners = [
    ['VISION.md', /Near-invariant enduring repository doctrine/i],
    ['MISSION.md', /Renewable repository doctrine horizon/i],
    ['ISA.md', /Approved goals, acceptance, and verification/i],
    ['.planning/STATE.md', /Current finite planning transition/i],
    ['docs/architecture/contracts/', /Runtime and data contracts/i],
    ['docs/runbooks/', /Operator procedures/i],
  ];
  let prior = -1;
  for (const [owner, truth] of orderedOwners) {
    const index = lifecycle.indexOf(owner);
    assert.ok(index > prior, `${owner} must appear once in owner precedence after the prior owner`);
    assert.match(lifecycle.slice(index, index + 240), truth, `${owner} must retain its bounded authority`);
    prior = index;
  }
  assert.match(lifecycle, /Classification is descriptive and non-destructive/i);
  assert.match(lifecycle, /never treat the view as authority/i);

  const revision = git('rev-parse', '--verify', 'HEAD^{commit}');
  const inventory = validateDocumentationInventory(JSON.parse(runInventoryCommand('docs:inventory:json', revision)));
  assert.deepEqual(inventory.lifecycleClasses, classes);
  assertNonAuthoritativeProjection(inventory);

  const elevated = structuredClone(inventory);
  elevated.projectionAuthority = 'planning';
  assert.throws(() => validateDocumentationInventory(elevated), /read_only|authority/i);
  const destructive = structuredClone(inventory);
  destructive.entries[0].recommendedDisposition = 'delete';
  assert.throws(() => validateDocumentationInventory(destructive), /disposition|retain/i);
  const copiedStatus = structuredClone(inventory);
  copiedStatus.entries[0].command = '/gsd:execute-phase 7';
  assert.throws(() => validateDocumentationInventory(copiedStatus), /forbidden field command/i);
});

test('DOCS-02 / D-02: explicit-revision inventory is exhaustive, deterministic, matching, and zero-write', (t) => {
  requireLiveCheckout(t);
  const revision = git('rev-parse', '--verify', 'HEAD^{commit}');
  assert.match(revision, /^[0-9a-f]{40}$/);
  const jsonOne = runInventoryCommand('docs:inventory:json', revision);
  const jsonTwo = runInventoryCommand('docs:inventory:json', revision);
  const markdownOne = runInventoryCommand('docs:inventory:markdown', revision);
  const markdownTwo = runInventoryCommand('docs:inventory:markdown', revision);
  const check = runInventoryCommand('docs:inventory:check', revision);
  assert.equal(jsonTwo, jsonOne);
  assert.equal(markdownTwo, markdownOne);
  assert.match(check, new RegExp(`^documentation inventory check passed: ${revision} sha256:[0-9a-f]{64} entries=\\d+\\n$`));

  const inventory = validateDocumentationInventory(JSON.parse(jsonOne));
  assert.equal(inventory.sourceRevision, revision);
  assert.equal(markdownOne, renderDocumentationInventoryMarkdown(inventory));
  assert.match(inventory.schema, /^cambium\.documentation-inventory\.v1$/);
  assert.match(inventory.sourceSetDigest, /^sha256:[0-9a-f]{64}$/);
  assert.match(inventory.inventoryDigest, /^sha256:[0-9a-f]{64}$/);
  assert.equal(typeof inventory.rootMemory.tracked, 'boolean');

  const expectedPaths = corpusPathsAt(revision);
  const actualPaths = inventory.entries.map((entry) => entry.path);
  assert.deepEqual(actualPaths, expectedPaths);
  assert.equal(new Set(actualPaths).size, actualPaths.length);
  forEachCommittedBlob(revision, inventory.entries.map((entry) => entry.path), (committedBytes, index) => {
    const entry = inventory.entries[index];
    assert.equal(entry.provenance.sourceRevision, revision);
    assert.equal(entry.provenance.contentDigest, `sha256:${digest(committedBytes)}`);
    assert.equal(entry.provenance.bytes, committedBytes.length);
  });
  assert.doesNotMatch(jsonOne, /(?:sourceBody|promptBody|requestBody|responseBody|messageBody)/i);
  assert.doesNotMatch(markdownOne, /(?:sourceBody|promptBody|requestBody|responseBody|messageBody)/i);
});

test('DOCS-03 / D-03: additive navigation resolves direct owners without copied live state', () => {
  const indexes = [
    'PROJECT.md',
    'README.md',
    'docs/README.md',
    'docs/doctrine/README.md',
    '.planning/README.md',
    'docs/plans/README.md',
    'docs/plans/product-branches/index.md',
  ];
  const sources = new Map(indexes.map((relativePath) => [relativePath, read(relativePath)]));
  for (const [relativePath, source] of sources) {
    assertRepositoryLinksResolve(relativePath, source);
    assert.doesNotMatch(source, /documentation-inventory(?:\.v1)?\.(?:json|md)/i, `${relativePath} must not link a generated inventory readback`);
    assert.doesNotMatch(source, /^progress:\s*\d+\/\d+|^status:\s*(?:active|blocked|complete)|next (?:command|step) (?:is|:)\s*`/gim,
      `${relativePath} must not freeze mutable STATE values`);
  }
  assert.match(sources.get('PROJECT.md'), /docs\/LIFECYCLE\.md/);
  assert.match(sources.get('PROJECT.md'), /documentation-inventory-v1\.md/);
  assert.match(sources.get('docs/README.md'), /\.planning\/STATE\.md/);
  assert.match(sources.get('.planning/README.md'), /\[.*STATE\.md.*\]\(STATE\.md\)/);
  assert.match(sources.get('docs/doctrine/README.md'), /VISION\.md[\s\S]*MISSION\.md/);
  assert.match(read('.planning/STATE.md'), /^# Project State$/m);

  const rejectCopiedLiveStatus = (source) => {
    if (/^progress:\s*\d+\/\d+|^status:\s*(?:active|blocked|complete)|next command is/mi.test(source)) {
      throw new TypeError('navigation must delegate mutable status to STATE');
    }
  };
  assert.throws(() => rejectCopiedLiveStatus('status: active\nnext command is `/gsd:execute-phase 7`'), /delegate mutable status/i);
});

test('DOCS-03 / D-03: live STATE preserves archived v0.4 and one coherent gated v0.5 transition', () => {
  const state = read('.planning/STATE.md');
  const roadmap = read('.planning/ROADMAP.md');
  const roadmapArchive = read('.planning/milestones/v0.4-ROADMAP.md');
  const requirements = read('.planning/milestones/v0.4-REQUIREMENTS.md');
  const phase9PlanPath = '.planning/phases/09-source-inventory-and-classification/09-01-PLAN.md';
  assert.equal(fs.existsSync(path.join(repositoryRoot, phase9PlanPath)), true, 'Phase 9 must retain its executable plan');
  const phase9Plan = read(phase9PlanPath);
  const frontmatter = state.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';

  assert.match(frontmatter, /^milestone: v0\.5$/m);
  assert.match(frontmatter, /^status: Active$/m);
  assert.match(frontmatter, /^stopped_at: Phase 9 plan ready; collector implementation and authenticated inventory remain$/m);
  assert.match(frontmatter, /^\s+total_phases: 3$/m);
  assert.match(frontmatter, /^\s+completed_phases: 1$/m);
  assert.match(frontmatter, /^\s+total_plans: 5$/m);
  assert.match(frontmatter, /^\s+completed_plans: 1$/m);
  assert.match(frontmatter, /^\s+percent: 20$/m);

  assert.match(state, /^\*\*Current focus:\*\* Review the reconciled source and implement the planned exact read-only `9d9d` inventory tooling while\npreserving verified Thoughtseed Labs production authority\.$/m);
  assert.match(state, /^Phase: 9 of 10 \(Source Inventory and Classification\)$/m);
  assert.match(state, /^Plan: 09-01 executable plan present; Task 1 implementation and authenticated read checkpoint not executed$/m);
  assert.doesNotMatch(state, /^Plan: Not planned$/m);
  assert.match(state, /^Status: Active$/m);
  assert.match(state, /^Stopped at: Phase 9 plan ready; collector implementation and authenticated inventory remain$/m);
  assert.match(state, /^Resume file: \.planning\/STATE\.md$/m);
  assert.match(state, /^- Implement and synthetically verify Phase 9 Task 1, then obtain the exact authenticated source\/target inventory authorization before live reads\.$/m);
  assert.match(state, /then execute Task 1 in `09-01-PLAN\.md` before the exact authenticated-read checkpoint\./);
  assert.match(state, /The plan now exists; do not restart phase planning or mark INV-01\/CLASS-01 complete from synthetic tests\./);
  assert.match(state, /The collector\/classifier has not been implemented by this reconciliation\./);
  assert.doesNotMatch(state, /\/gsd:plan-phase 7/);
  assert.doesNotMatch(state, /\/gsd:secure-phase 6/);

  const task1Start = phase9Plan.indexOf('<name>Task 1: Build and test the bounded inventory collector</name>');
  const task2Start = phase9Plan.indexOf('<name>Task 2: Obtain owner approval for one authenticated read-only inventory</name>');
  assert.ok(task1Start >= 0 && task2Start > task1Start, 'Task 1 must precede the authenticated-read approval gate');
  const task1 = phase9Plan.slice(phase9Plan.lastIndexOf('<task ', task1Start), task2Start);
  assert.match(task1, /^<task type="auto" tdd="true">$/m);
  assert.match(task1, /node --test scripts\/cloudflare-r2-source-inventory\.test\.mjs/);
  assert.match(phase9Plan.slice(task2Start), /stop before any authenticated source or target inventory read/i);

  assert.match(roadmap, /^- ✅ \*\*v0\.4 Cambium Infinite-Game Doctrine and Intent Graph\*\* — Phases 3–7 shipped 2026-08-29 \(\[archive\]\(\.\/milestones\/v0\.4-ROADMAP\.md\)\)$/m);
  assert.match(roadmap, /^- \[x\] \*\*Phase 6: Documentation Stewardship\*\* — Added source-backed lifecycle classification and direct-owner navigation\.$/m);
  assert.match(roadmap, /^\| 6\. Documentation Stewardship \| v0\.4 \| 4\/4 \| Complete\s+\| 2026-08-20 \|$/m);
  assert.match(roadmap, /^- \[x\] \*\*Phase 7: Deterministic Safety and Handoff\*\* — Enforced authority, freshness, privacy, and reviewed-continuation checks\.$/m);
  assert.match(roadmapArchive, /^- \[x\] 07-03-PLAN.md /m);
  assert.match(roadmap, /^\| 7\. Deterministic Safety and Handoff \| v0\.4 \| 3\/3 \| Verified\s+\| 2026-08-22 \|$/m);
  for (const requirement of ['DOCS-01', 'DOCS-02', 'DOCS-03', 'DOCS-04']) {
    assert.match(requirements, new RegExp(`^\\| ${requirement} \\| Phase 6 \\| Complete \\|$`, 'm'));
  }
  for (const requirement of ['SAFE-01', 'SAFE-02', 'SAFE-03', 'SAFE-04']) {
    assert.match(requirements, new RegExp(`^\\| ${requirement} \\| Phase 7 \\| Complete \\|$`, 'm'));
    assert.match(requirements, new RegExp(`^- \\[x\\] \\*\\*${requirement}\\*\\*`, 'm'));
  }
});

test('RETIRE-01 records the window before the independent retirement decision', () => {
  const plan = read('.planning/phases/10-allowlisted-reconciliation-and-retirement/10-03-PLAN.md');
  const tasks = plan.match(/<task [^>]+>[\s\S]*?<\/task>/g) ?? [];
  const windowGate = tasks.findIndex(task => task.includes('id="approve-rollback-window"'));
  const retirementGate = tasks.findIndex(task => task.includes('id="approve-destructive-retirement"'));
  assert.ok(windowGate >= 0);
  assert.match(tasks[windowGate], /^<task type="checkpoint:decision" gate="blocking">/);
  assert.equal(retirementGate, windowGate + 2, 'persist the window between the two decisions');

  const record = tasks[windowGate + 1];
  const receipt = 'docs/evidence/cambium-cloudflare-rollback-window-phase-10.v1.json';
  assert.match(record, /^<task type="auto">/);
  assert.ok(record.includes(`<files>${receipt}</files>`));
  assert.ok(record.includes(`--verify-receipt ${receipt}`));
  assert.match(tasks[retirementGate], /^<task type="checkpoint:decision" gate="blocking">/);
  assert.ok(tasks[retirementGate].includes('id="decline-destructive-retirement"'));
  assert.ok(!tasks[retirementGate].includes('<files>'), 'the decision itself must not write a receipt');
  const execution = tasks[retirementGate + 1];
  assert.match(execution, /<action>[^<]*approve-destructive-retirement/);
  assert.match(execution, /<files>[^<]*10-03-OWNER-AUTHORIZATION\.json/);
  assert.doesNotMatch(execution, /<files>[^<]*rollback-window/, 'retirement must not rewrite the window');
});

test('Labs consolidation planning keeps production and legacy authority separate', () => {
  const isa = read('ISA.md');
  const state = read('.planning/STATE.md');
  const roadmap = read('.planning/ROADMAP.md');
  const project = read('.planning/PROJECT.md');
  const requirements = read('.planning/REQUIREMENTS.md');
  const milestoneContext = read('.planning/v0.5-MILESTONE-CONTEXT.md');
  const phaseContext = read('.planning/phases/08-labs-authority-and-profile-safety/08-CONTEXT.md');
  const phasePlan = read('.planning/phases/08-labs-authority-and-profile-safety/08-01-PLAN.md');
  const goal = JSON.parse(read('.temperance/goal.json'));
  const config = JSON.parse(read('.planning/config.json'));

  assertIsaGoalHistoryBinding(isa, JSON.parse(read('docs/architecture/intent-graph.v1.json')));
  assert.match(isa, /^### Completed Phase 8 acceptance$/m);
  for (const id of ['ISC-2470', 'ISC-2471', 'ISC-2472', 'ISC-2473']) {
    assert.equal(checkbox(isa, id), true, `${id} must be complete after Phase 8 verification`);
  }

  assert.match(state, /^milestone: v0\.5$/m);
  assert.match(state, /^status: Active$/m);
  assert.match(state, /^Phase: 9 of 10 \(Source Inventory and Classification\)$/m);
  assert.match(state, /^Plan: 09-01 executable plan present; Task 1 implementation and authenticated read checkpoint not executed$/m);
  assert.match(roadmap, /^- 🚧 \*\*v0\.5 Thoughtseed Labs Consolidation and Governed 9d9d Retirement\*\* — Phases 8–10 active$/m);
  assert.match(roadmap, /^- \[x\] \*\*Phase 8: Labs Authority and Profile Safety\*\*/m);

  for (const source of [project, requirements, milestoneContext, phaseContext, phasePlan]) {
    assert.match(source, /thoughtseed-labs/i);
    assert.match(source, /9d9d/i);
    assert.match(source, /read-only/i);
  }
  for (const requirement of ['AUTH-01', 'MAP-01', 'RUN-01']) {
    assert.ok(requirements.includes(`- [x] **${requirement}**`));
    assert.ok(requirements.includes(`| ${requirement} | Phase 8 | Complete |`));
  }
  assert.equal(goal.text, labsConsolidationGoal);
  assert.equal(goal.gsd_command, 'plan-phase');
  assert.equal(config.temperance.fleet_combo, 'noesis-execute');
});

test('DOCS-04 / D-04: evidence stays recoverable and exceptions remain source-backed and non-destructive', (t) => {
  requireLiveCheckout(t);
  const revision = git('rev-parse', '--verify', 'HEAD^{commit}');
  const inventory = validateDocumentationInventory(JSON.parse(runInventoryCommand('docs:inventory:json', revision)));
  assertNonAuthoritativeProjection(inventory);
  const indexed = read('docs/plans/product-branches/index.md');
  const exceptionEntries = inventory.entries.filter((entry) => entry.exception !== null);
  assert.ok(exceptionEntries.length > 0, 'product-branch evidence index must yield explicit item exceptions');
  for (const entry of exceptionEntries) {
    assert.equal(entry.lifecycle, 'evidentiary');
    assert.equal(entry.exception.kind, 'indexed-product-branch-packet');
    assert.equal(entry.exception.evidencePath, 'docs/plans/product-branches/index.md');
    assert.equal(entry.exception.directoryDefault, 'historical');
    assert.equal(indexed.includes(path.posix.basename(entry.path)), true, `${entry.path} exception must be named by its evidence index`);
  }
  const unindexedHistorical = inventory.entries.filter((entry) => entry.path.startsWith('docs/plans/product-branches/') && entry.exception === null);
  for (const entry of unindexedHistorical) assert.equal(entry.lifecycle, entry.path.endsWith('/index.md') ? 'historical' : 'historical');

  const recoverable = inventory.entries.filter((entry) => ['historical', 'evidentiary'].includes(entry.lifecycle));
  assert.ok(recoverable.length > 0);
  assert.deepEqual(committedBlobRecords(revision, recoverable.map((entry) => entry.path)).map((record) => record.path),
    recoverable.map((entry) => entry.path), 'every historical or evidentiary blob must remain recoverable at the selected revision');
  changedPathsAndKinds(phaseBaseSha());

  const rejectUnindexedPromotion = (entry) => {
    if (entry.path.startsWith('docs/plans/product-branches/') && entry.lifecycle === 'evidentiary' && entry.exception === null) {
      throw new TypeError('unindexed exception promotion is forbidden');
    }
  };
  assert.throws(() => rejectUnindexedPromotion({ path: 'docs/plans/product-branches/lookalike.md', lifecycle: 'evidentiary', exception: null }),
    /unindexed exception promotion/i);
});

test('DOCS-PRIVACY / T-06-22: Phase 6 bytes and inventory stdout expose no sensitive local state', (t) => {
  requireLiveCheckout(t);
  const baseSha = phaseBaseSha();
  const revision = git('rev-parse', '--verify', 'HEAD^{commit}');
  const auditedPaths = changedPathsAndKinds(baseSha);
  const violations = [];
  for (const relativePath of auditedPaths) {
    const absolute = path.join(repositoryRoot, relativePath);
    if (!fs.existsSync(absolute)) continue;
    const bytes = fs.readFileSync(absolute);
    // The fallback base can widen the audit set to every tracked file,
    // including binaries. Decode lossily so ASCII literals stay scannable
    // without a fatal throw on non-UTF-8 bytes.
    const body = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    violations.push(...privacyViolations(relativePath, body));
  }

  for (const args of [[baseSha], ['--cached'], []]) {
    const diff = run('/usr/bin/git', ['diff', '--unified=0', '--no-ext-diff', '--no-renames', ...args]);
    let currentPath = '<diff>';
    for (const line of diff.split(/\r?\n/)) {
      if (line.startsWith('+++ b/')) currentPath = line.slice(6);
      if (!line.startsWith('+') || line.startsWith('+++')) continue;
      violations.push(...privacyViolations(currentPath, line.slice(1)));
    }
  }

  const json = runInventoryCommand('docs:inventory:json', revision);
  const markdown = runInventoryCommand('docs:inventory:markdown', revision);
  violations.push(...privacyViolations('<inventory-json-stdout>', json));
  violations.push(...privacyViolations('<inventory-markdown-stdout>', markdown));
  assert.deepEqual([...new Set(violations)], [], `T-06-22 privacy violations: ${[...new Set(violations)].join(', ')}`);
});

test('SAFE-01 / D-01: SHA-bound safety:check fails copied doctrine and passes unmodified HEAD', (t) => {
  requireLiveCheckout(t);
  const revision = git('rev-parse', '--verify', 'HEAD^{commit}');
  assert.match(revision, /^[0-9a-f]{40}$/);
  const checked = runSafetyCheck(revision);
  assert.match(checked.stdout, new RegExp(`^deterministic safety check passed: ${revision} `));
  const sources = buildDocumentationInventorySources({
    repositoryRoot,
    sourceRevision: revision,
  });
  assert.deepEqual(sources.corpusPaths, corpusPathsAt(revision));
  runFocusedNodeTests('scripts/deterministic-safety.test.mjs', 'SAFE-01');
});

test('SAFE-02 / D-02: SHA-bound safety:check fails D-05 self-claims and keeps ISA/STATE/LIFECYCLE allowlists', (t) => {
  requireLiveCheckout(t);
  const revision = git('rev-parse', '--verify', 'HEAD^{commit}');
  runSafetyCheck(revision);
  const contract = read('docs/architecture/contracts/deterministic-safety-v1.md');
  for (const surface of D05_SURFACES) {
    assert.match(contract, new RegExp(surface.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.match(contract, /Do not substring-scan historical `docs\/plans\/`/);
  assert.match(contract, /Allowed claimants are `ISA\.md` and `\.planning\/STATE\.md`/);
  runFocusedNodeTests('scripts/deterministic-safety.test.mjs', 'SAFE-02');
});

test('SAFE-03 / D-03: SHA-bound safety:check fails stale selectors and privacy tokens without D-11 false hits', (t) => {
  requireLiveCheckout(t);
  const revision = git('rev-parse', '--verify', 'HEAD^{commit}');
  runSafetyCheck(revision);
  const contract = read('docs/architecture/contracts/deterministic-safety-v1.md');
  assert.match(contract, /Do not freshness-check ephemeral\s+documentation-inventory stdout/);
  assert.match(contract, /Cloudflare\s+account-id-shaped 32-hex values/);
  assert.match(contract, /Worker Version UUIDs/);
  runFocusedNodeTests('scripts/deterministic-safety.test.mjs', 'SAFE-03');
});

test('SAFE-04 / D-16: reviewed handoff records write set, fixtures, D-15 holds, D-16 identities, and verify-work 7', () => {
  const isa = read('ISA.md');
  const handoff = read('.project/HANDOFF.md');
  const frontmatter = (isa.match(/^---\n([\s\S]*?)\n---/) || [])[1] || '';
  const headings = [...isa.matchAll(/^### ((?:Active|Completed) Phase 7 acceptance)$/gm)].map((match) => match[1]);
  assert.equal(headings.length, 1, 'ISA must declare exactly one Phase 7 acceptance heading');
  if (headings[0] === 'Active Phase 7 acceptance') {
    assert.match(frontmatter, /^phase: plan$/m);
    assert.match(frontmatter, /^progress: 0\/4$/m);
    for (const id of PHASE7_CRITERIA) assert.equal(checkbox(isa, id), false, `${id} remains unchecked until Task 2`);
    assert.doesNotMatch(handoff, PHASE7_CHECKPOINT_HEADING);
    assert.doesNotMatch(handoff, /\/gsd:verify-work 7/);
    return;
  }

  assert.equal(headings[0], 'Completed Phase 7 acceptance');
  if (!/^### (?:Active|Completed) Phase 8 acceptance$/m.test(isa)) {
    assert.match(frontmatter, /^phase: verify$/m);
    assert.match(frontmatter, /^progress: 4\/4$/m);
  }
  for (const id of PHASE7_CRITERIA) assert.equal(checkbox(isa, id), true, `${id} must be checked at implementation close`);
  assert.match(handoff, PHASE7_CHECKPOINT_HEADING);
  const checkpointHeading = (handoff.match(PHASE7_CHECKPOINT_HEADING) ?? []).at(-1) ?? '';
  assert.match(checkpointHeading, /Phase 7 deterministic safety and handoff implementation checkpoint/);
  const checkpointStart = handoff.lastIndexOf(checkpointHeading);
  const nextHeading = handoff.indexOf('\n### ', checkpointStart + checkpointHeading.length);
  const checkpoint = handoff.slice(checkpointStart, nextHeading < 0 ? undefined : nextHeading);
  assert.match(checkpoint, /npm run --silent safety:check -- --source-revision /);
  assert.match(checkpoint, new RegExp(D16_WORKER_VERSION));
  assert.match(checkpoint, /100 percent/);
  assert.match(checkpoint, /git-21d4908/);
  assert.match(checkpoint, new RegExp(D16_GRAPH_DIGEST));
  assert.match(checkpoint, /8360c04/);
  assert.match(checkpoint, /\/gsd:verify-work 7/);
  assert.doesNotMatch(checkpoint, /\/gsd:plan-phase 7/);
  assert.match(checkpoint, /copied paragraph/);
  assert.match(checkpoint, /active_planner/);
  assert.match(checkpoint, /self-claim/);
  assert.match(checkpoint, /path#selector/);
  assert.match(checkpoint, /D1 CAS/);
  assert.match(checkpoint, /Vectorize ingest/);
  assert.match(checkpoint, /getfitcheck/);
  assert.match(checkpoint, /TeamForge/);
});

test('SAFE-PRIVACY / T-07: Phase 7 bytes and safety:check stdout expose no sensitive local state', (t) => {
  requireLiveCheckout(t);
  const baseSha = phase7BaseSha();
  const revision = git('rev-parse', '--verify', 'HEAD^{commit}');
  const auditedPaths = changedPathsAndKinds(baseSha, repositoryRoot, 'Phase 7');
  const violations = [];
  for (const relativePath of auditedPaths) {
    const absolute = path.join(repositoryRoot, relativePath);
    if (!fs.existsSync(absolute)) continue;
    const bytes = fs.readFileSync(absolute);
    // Lossy decode: the widened audit set may include binaries.
    const body = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    violations.push(...privacyViolations(relativePath, t07Allowlisted(body)));
  }

  for (const args of [[baseSha], ['--cached'], []]) {
    const diff = run('/usr/bin/git', ['diff', '--unified=0', '--no-ext-diff', '--no-renames', ...args]);
    let currentPath = '<diff>';
    for (const line of diff.split(/\r?\n/)) {
      if (line.startsWith('+++ b/')) currentPath = line.slice(6);
      if (!line.startsWith('+') || line.startsWith('+++')) continue;
      violations.push(...privacyViolations(currentPath, t07Allowlisted(line.slice(1))));
    }
  }

  const checked = runSafetyCheck(revision);
  violations.push(...privacyViolations('<safety-check-stdout>', t07Allowlisted(checked.stdout)));
  if (checked.stderr) {
    violations.push(...privacyViolations('<safety-check-stderr>', t07Allowlisted(checked.stderr)));
  }
  assert.deepEqual([...new Set(violations)], [], `T-07 privacy violations: ${[...new Set(violations)].join(', ')}`);
});
