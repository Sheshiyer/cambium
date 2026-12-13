import test from 'node:test';
import assert from 'node:assert/strict';
import { options, progress, readBinding, renderBanner } from './codex-banner.mjs';

const now = Date.UTC(2026, 11, 12, 12);
const stamp = delta => new Date(now + delta).toISOString();
const rail = {
  schema: 'temperance.session-rail.v1', session_id: 'private-test', cwd: 'worktree',
  alchemy_receipt_digest: 'a'.repeat(64), alchemy_launch_pool: 'native',
  alchemy_task: { tier: 4, task_class: 'balanced' }, updated_at: stamp(0),
  extra: 'sensitive-test-value',
};

function fixture() {
  const reads = [], routes = [];
  const files = {
    'rail/private-test.json': { ...rail },
    '.temperance_engine/router/phase-ontology.generated.json': {
      schema: 'temperance.phase-ontology.v1',
      phases: [{ id: 'observe', ordinal: 1, total: 7, sigil: '♄', stage: 'NIGREDO',
        kosha: 'MANOMAYA', kosha_label: 'memory', lane: 'noesis-a' }],
    },
    '.temperance_engine/router/alchemy-stage-hub-map.v4.json': {
      schema: 'temperance.alchemy-stage-hub-map.v4',
      stages: [{ id: 'observe', phase_role: 'phase.observe' }],
    },
    '.temperance_engine/router/phase-combo-map.json': {
      schema: 'temperance.phase-combo-map.v2',
      compatibility_aliases: { 'noesis-observe': { target: 'noesis-a' } },
      babysit_by_complexity: { bands: [{ tiers: ['E4'], pool: 'noesis-s' }] },
    },
    '.agents/skill-clusters/skill-index.json': { cluster_agents: { agents: { Research: { cluster: 'research' } } } },
  };
  return {
    thread: rail.session_id, root: rail.cwd, now, files, reads, routes, freshSeconds: 900,
    read(path) { reads.push(path); return files[path]; },
    readState(kind, file) { const key = kind + '/' + file; reads.push(key); return files[key]; },
    route({ stage_context }) {
      routes.push(stage_context);
      const result = { ...stage_context, advisory: true, skill_execution: false };
      if (stage_context.stage === 'execute' && !stage_context.primary_capability) {
        return { ...result, unresolved: true, reason: 'task-specific-skill-required' };
      }
      return { ...result, cluster: 'research', dispatch: 'sample', unresolved: false,
        candidates: [{ skill_id: 'sample', status: 'active-hub' }] };
    },
  };
}

test('quiet continuation keeps the task, pool and mapped combo distinct without claiming use', () => {
  const host = fixture();
  const output = renderBanner(host);
  assert.match(output, /♄ NIGREDO · Observe 1\/7 · Manomaya \(memory\)/);
  assert.match(output, /pool native · model unknown · phase evidence Observe \(default\)/);
  assert.match(output, /balanced · E4 · band S \(noesis-s\)/);
  assert.match(output, /phase\.observe/);
  assert.match(output, /research → sample \(active-hub\) → Research/);
  assert.doesNotMatch(output, /Used|noesis-observe|✓/);
  assert.doesNotMatch(output, /private-test|worktree|sensitive-test-value|aaaaaaa/);
  assert.deepEqual(host.routes, [{ work_object: 'sapling:cambium', stage: 'observe' }]);
  assert.ok(host.reads.every(path => !/snapshot|transcript|workflows/.test(path)));
});

test('never infer a session from other threads, directories, broken receipts or traversal', () => {
  for (const changes of [{ session_id: 'different' }, { cwd: 'another-tree' }, { schema: 'other' },
    { alchemy_receipt_digest: null }]) {
    const host = fixture();
    Object.assign(host.files['rail/private-test.json'], changes);
    assert.deepEqual(readBinding(host), {});
    assert.match(renderBanner(host), /pool unknown · model unknown · phase evidence unavailable/);
    assert.deepEqual(host.routes, []);
  }
  const host = fixture();
  assert.deepEqual(readBinding({ ...host, thread: '../other' }), {});
  assert.deepEqual(host.reads, []);
});

test('explicit work phase never rewrites a fresh hook phase or the recorded pool', () => {
  const host = fixture();
  const key = '.temperance_engine/state/session-rail/private-test.json';
  host.files[key] = { phase: 'PLAN', cwd: 'worktree', phase_at: stamp(0) };
  const output = renderBanner(host, options(['--phase', 'execute']));
  assert.match(output, /Execute 5\/7/);
  assert.match(output, /pool native · model unknown · phase evidence Plan \(rail\)/);
  assert.match(output, /held · task-specific-skill-required/);
  assert.match(output, /work focus/);
  assert.equal(readBinding(host).phase, 'plan');
  for (const changes of [{ phase_at: stamp(-1800001) }, { phase_at: stamp(1000) }, { cwd: 'different' }]) {
    const saved = host.files[key];
    host.files[key] = { ...saved, ...changes };
    assert.equal(readBinding(host).fallback, true);
    host.files[key] = saved;
  }
});

test('only Execute receives a nomination and full output separates catalog data from activity', () => {
  const host = fixture();
  const read = host.read.bind(host);
  const registry = { workflows: [{ id: 'delivery', summary: 'x'.repeat(66_000) }] };
  host.read = (path, limit = 65536) => path.endsWith('workflows/registry.json')
    ? (limit >= JSON.stringify(registry).length ? registry : null) : read(path);
  host.files['.temperance_engine/router/gsd-rail-map.json'] = {
    schema: 'temperance.gsd-rail-map.v3', commands: { inspect: { stage: 'observe' },
      deliver: { stage: 'execute', route_sequence: ['phase:Build', 'phase:Execute'] } },
  };
  const report = renderBanner(host, options(['--full', '--capability', 'git.read', '--candidate', 'sample']));
  assert.deepEqual(host.routes.map(r => r.stage), ['observe', 'think', 'plan', 'build', 'execute', 'verify', 'learn']);
  assert.deepEqual(host.routes.filter(r => r.primary_capability || r.skill_id), [
    { work_object: 'sapling:cambium', stage: 'execute', primary_capability: 'git.read', skill_id: 'sample' },
  ]);
  assert.match(report, /Observe 1\/7.*inspect/);
  assert.match(report, /Cambium organs.*Genesis.*Cortex/);
  assert.match(report, /Build 4\/7.*deliver/);
  assert.match(report, /Expected lifecycle.*Vestibule.*Nutrix/);
  assert.doesNotMatch(report, /Circulator|Praeceptor|Adytum|Auspex/);
  assert.match(report, /Delivery workflows.*delivery/);
  assert.doesNotMatch(report, /Used.*(Nutrix|delivery|inspect|sample)/);
});

test('configured model lists respect freshness and cannot set the serving identity', () => {
  const host = fixture();
  const snapshot = {
    schema: 'temperance.hosted-combos.v1', router: 'phloem', fetched_at: stamp(-1000),
    combos: { 'noesis-s': { seats: [{ provider: 'example', model: 'demo', extra: 'private' }] } },
  };
  host.files['.temperance_engine/state/hosted-combos.snapshot.json'] = snapshot;
  const report = renderBanner(host, { full: true });
  assert.match(report, /pool native · model unknown/);
  assert.match(report, /noesis-s · example\/demo/);
  assert.doesNotMatch(report, /private/);
  snapshot.fetched_at = stamp(-901000);
  const stale = renderBanner(host, { full: true });
  assert.match(stale, /unavailable · stale/);
  assert.doesNotMatch(stale, /example\/demo/);
  snapshot.fetched_at = stamp(1000);
  assert.doesNotMatch(renderBanner(host, { full: true }), /example\/demo/);
  for (const flag of ['model', 'organs', 'workflows', 'skills', 'agents']) {
    assert.throws(() => options(['--' + flag, 'observed']));
  }
});

test('read current timestamps from the rail and tracker without reusing stale evidence', () => {
  const host = fixture();
  const key = '.temperance_engine/state/session-rail/private-test.json';
  host.files[key] = { phase: 'think', timestamp: stamp(-50) };
  host.files['algorithms/private-test.json'] = { currentPhase: 'build', phaseStartedAt: now - 100 };
  assert.equal(readBinding(host).phase, 'think');
  host.files[key].timestamp = stamp(-1_800_001);
  assert.equal(readBinding(host).phase, 'build');
  host.files['algorithms/private-test.json'].phaseStartedAt = now + 1;
  assert.equal(readBinding(host).fallback, true);
});

test('verified worktree identity does not clear the registered-run hold', () => {
  const host = fixture();
  host.registered = { status: 'held', reason: 'unenrolled-workspace' };
  host.admission = { status: 'admitted', project_id: 'cambium', repository_id: 'github:Sheshiyer/cambium',
    execution_root: host.root, reason_code: 'git_verified_worktree' };
  assert.match(renderBanner(host), /verified worktree · registered run held · primary checkout required/);
  for (const changes of [{ status: 'held' }, { execution_root: 'different' }, { project_id: 'other' }]) {
    assert.doesNotMatch(renderBanner({ ...host, admission: { ...host.admission, ...changes } }), /verified worktree|✓/);
  }
});

test('only current, ordered production receipts earn stage markers', () => {
  const stages = ['observe', 'think', 'plan', 'build', 'execute', 'verify', 'learn']
    .map((stage, i) => ({ stage, status: i < 2 ? 'passed' : 'not-started' }));
  const projection = { stages, status: 'ready', nextStage: 'plan', domain: 'production',
    admission: 'current-registered-run', authority: 'registered-seven-stage-artifacts',
    claimsSkillExecution: false, wholeLifecycleAccepted: false, runRef: 'private' };
  const registered = { status: 'bound', projection };
  const output = renderBanner({ ...fixture(), registered }, { phase: 'build' });
  assert.match(output, /✓ Observe → ✓ Think → Plan → \*\*Build\*\*/);
  assert.match(output, /registered run next Plan/);
  assert.doesNotMatch(output, /private/);
  for (const changes of [{ domain: 'fixture' }, { admission: 'historical-audit-only' },
    { nextStage: 'verify' }, { claimsSkillExecution: true }, { stages: stages.slice(1) }]) {
    assert.deepEqual(progress({ status: 'bound', projection: { ...projection, ...changes } }).marks, []);
  }
  projection.status = 'blocked';
  stages[2].status = 'indeterminate-no-replay';
  assert.equal(progress(registered).summary, 'Plan · indeterminate-no-replay');
  stages[3].status = 'passed';
  assert.deepEqual(progress(registered).marks, []);
  assert.equal(progress({ status: 'held', reason: 'unenrolled-workspace' }).summary, 'held · unenrolled-workspace');
  assert.equal(progress({ status: 'held', reason: 'secret' }).summary, 'unavailable');
});

test('editor previews never borrow a Codex task, pool, completion mark or registered run', () => {
  const host = fixture();
  host.registered = { status: 'held', reason: 'unenrolled-workspace' };
  host.readState = () => assert.fail('read another client’s session');
  for (const client of ['cursor', 'grok-build', 'antigravity']) {
    const flags = options(['--client', client, '--phase', 'build', '--full']);
    const report = renderBanner(host, flags);
    assert.match(report, client === 'antigravity' ? /\*\*Antigravity\*\*/ : /\*\*Cursor \/ Grok Build\*\*/);
    assert.match(report, /\*\*Build\*\*/);
    assert.match(report, /pool unknown · model unknown · phase evidence unavailable/);
    assert.match(report, /registered run unavailable/);
    assert.match(report, /Task\*\* · unavailable · effort unknown/);
    assert.doesNotMatch(report, /balanced|private-test|unenrolled-workspace|Expected lifecycle|✓/);
    const preview = renderBanner(host, options(['--client', client, '--tier', 'E4']));
    assert.match(preview, /tier preview · E4 · band S/);
    assert.match(preview, /phase evidence unavailable/);
    assert.doesNotMatch(preview, /balanced|private-test|pool native/);
  }
  assert.ok(host.reads.every(path => !path.includes('session-rail')));
});

test('the shared command preserves Codex defaults and separates previews from reconciliation', () => {
  assert.equal(options([]).client, 'codex');
  assert.equal(options(['--client', 'grok-build']).client, 'cursor');
  assert.equal(options(['--client', 'cursor', '--github']).check, true);
  const flags = options(['--client', 'antigravity', '--tier', 'E5']);
  assert.ok(!flags.github && !flags.check);
  for (const args of [['--tier', 'E5'], ['--client', 'cursor', '--tier', 'E6'],
    ['--client', 'constructor'], ['--client', 'grok'], ['--client', 'other']]) assert.throws(() => options(args));
});

test('bad metadata, unavailable routing and malformed display arguments fail visibly', () => {
  for (const args of [['--phase', 'unknown'], ['--model', 'noesis-a'], ['--skills', 'body\ntext'], ['--agents', '../path']]) {
    assert.throws(() => options(args));
  }
  const host = fixture();
  const route = host.route;
  for (const changes of [{ skill_execution: true }, { stage: 'other' }, { work_object: 'sapling:other' }]) {
    host.route = args => ({ ...route(args), ...changes });
    assert.doesNotMatch(renderBanner(host), /active-hub/);
  }
  host.route = () => { throw Error('private'); };
  assert.doesNotMatch(renderBanner(host), /private|active-hub/);
  assert.match(renderBanner({ ...host, read: () => null, readState: () => null }, { full: true }), /phase unavailable/);
});
