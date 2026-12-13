import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSpine, concurrencyLimits, cursorGitEnv, hookStatus, nesting, planningState, portfolioStatus, projectFlow, readGitHub, reconcile, reconcileHandoff, reviewPins, roadmapDependencies, waveWidth } from './codex-flow.mjs';
import { QUEST_ARC_TEMPLATES as arcs, QUEST_ARC_SPINE as spine } from '../shared/quest-graph-templates.ts';
import { QUEST_LINE } from '../bin/operator/quests/quests.ts';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const repo = 'Sheshiyer/cambium';
const origin = 'https://github.com/' + repo + '.git';
const project = { owner: 'Sheshiyer', repo: 'cambium', number: 14, url: 'https://github.com/users/Sheshiyer/projects/14' };
const packet = { github: repo, repository_id: 'github:' + repo, planning: { github_project: project } };
const issue = (number, state = 'OPEN') => ({ number, state, url: `https://github.com/${repo}/issues/${number}` });
const issues = [issue(1), issue(2), issue(3, 'CLOSED'), issue(4)];
const columns = ['In Progress', 'Done', 'Todo'];
const board = { status: 'verified-exact', complete: true, itemCount: 3,
  issues: columns.map((status, i) => ({ ...issues[i], status })) };

test('parallel capacity, independent review and continuation budget are distinct', () => {
  const settings = { enabled: true, task_level: true, max_concurrent_agents: 4 };
  const contract = { maxConcurrency: 1, maxContinuations: 3, verification: { independent: true } };
  assert.deepEqual(nesting(contract, settings, 12), { cap: 1, parallel: 0, review: 1, isolated: false });
  const fleet = { ...contract, maxConcurrency: 4, worktreeRequired: true };
  assert.deepEqual(nesting(fleet, settings, 10), { cap: 4, parallel: 4, review: 1, isolated: true });
  assert.equal(nesting(fleet, settings, 3).parallel, 3);
  assert.equal(nesting(fleet, { ...settings, max_concurrent_agents: 2 }, 4).parallel, 2);
  for (const restricted of [{}, { enabled: false }, { task_level: false }, { max_concurrent_agents: -1 }]) {
    assert.equal(nesting(fleet, restricted, 3).parallel, 0);
  }
  assert.equal(nesting(fleet, settings, 1).parallel, 0);
  assert.equal(nesting({ maxConcurrency: 1, verification: { independent: false } }, settings, 3).review, 0);
  assert.equal(nesting(null, settings, 3), null);
});

test('the Codex parent keeps a thread and disabled or missing agent settings suppress fan-out', () => {
  const config = { parallelization: { enabled: true, task_level: true, max_concurrent_agents: 4 } };
  const codex = { agents: { max_threads: 3, max_depth: 1 }, features: { multi_agent: true } };
  assert.equal(concurrencyLimits(config, codex).max_concurrent_agents, 2);
  codex.agents.max_threads = 8;
  assert.equal(concurrencyLimits(config, codex).max_concurrent_agents, 4);
  codex.agents.max_depth = 0;
  assert.equal(concurrencyLimits(config, codex), null);
  assert.equal(concurrencyLimits(config, {}), null);
});

test('only a verified and head-bound wave can supply a parallel proposal', () => {
  const source = '.planning/phases/09-build/09-01-PLAN.md';
  const plan = { phase: 9, path: source, aligned: true };
  const head = 'a'.repeat(40);
  const tasks = ['a', 'b', 'c'].map(id => ({ id, source, parallel: true }));
  const wave = { availability: 'available', source_refs_verified: true, phase: 'Build', action: 'dispatch_parallel', mode: 'parallel', tasks };
  const snapshot = { project_path: 'project', projections: { planning: { wave, observed_at: '2026-12-12' } } };
  const data = { cwd: 'project', github: repo, generated_at: '2026-12-12', wave, orchestration: {
    cockpit_handoff: { git_head: head, status: 'ready', gsd_phase: '9 of 10', gsd_phase_label: 'Build' },
    source_fingerprints: [{ path: source }, { path: '.planning/STATE.md' }],
  } };
  assert.equal(waveWidth(snapshot, data, head, plan), 3);
  for (const patch of [{ availability: 'unavailable' }, { source_refs_verified: false }, { action: 'complete' },
    { mode: 'single' }, { tasks: [tasks[0], tasks[0]] }, { tasks: [{ ...tasks[0], parallel: false }] }]) {
    const altered = { ...wave, ...patch };
    const planning = { ...snapshot.projections.planning, wave: altered };
    assert.equal(waveWidth({ ...snapshot, projections: { planning } }, { ...data, wave: altered }, head, plan), 0);
  }
  for (const patch of [{ github: 'other/repo' }, { cwd: 'other' }, { generated_at: 'older' },
    { orchestration: { cockpit_handoff: { git_head: head }, source_fingerprints: [] } }]) {
    assert.equal(waveWidth(snapshot, { ...data, ...patch }, head, plan), 0);
  }
  assert.equal(waveWidth(snapshot, data, 'b'.repeat(40), plan), 0);
  for (const patch of [{ aligned: false }, { phase: 8 }, { path: 'another' }]) {
    assert.equal(waveWidth(snapshot, data, head, { ...plan, ...patch }), 0);
  }
  data.orchestration.cockpit_handoff.status = 'incomplete';
  assert.equal(waveWidth(snapshot, data, head, plan), 0);
});

test('GSD position needs an open roadmap phase and the matching local plan', () => {
  const state = '---\nstatus: Active\n---\n## Current Position\nPhase: 2 of 4\nPlan: 02-01\nStatus: Active';
  const map = '- [ ] **Phase 2: Work**\nphases/02-build/02-01-PLAN.md';
  const plan = () => '---\nphase: 02-build\nplan: 01\n---';
  assert.equal(planningState(state, map, plan).aligned, true);
  assert.equal(planningState(state.replace('Status: Active', 'Status: Held'), map, plan).aligned, false);
  assert.equal(planningState(state, map, () => '').aligned, false);
  assert.equal(planningState(state, map.replace('[ ]', '[x]'), plan).aligned, false);
  assert.equal(planningState(state, map.replace('02-build', '../another'), plan).aligned, false);
  assert.equal(planningState(state, map, () => '---\nphase: 02-other\nplan: 01\n---').aligned, false);
});

test('issue readback compares both directions and does not infer absence from partial reads', () => {
  const actual = reconcile(issues, board, `## GitHub roadmap\n#1 #1 ${issue(4).url} other/repo#5 #6\n## History\n#33`);
  assert.deepEqual(actual, { status: 'read', open: 3, tracked: 2, board: 3, unlisted: [4],
    mismatched: [2, 3], unknown: [], active: [1], linked: [1, 4, 6], missing: [4, 6] });
  for (const [items, data] of [[null, board], [[], board], [issues, { ...board, complete: false }],
    [issues, { ...board, status: 'board-not-private' }], [[...issues, issue(1)], board],
    [[{ ...issue(1), url: 'https://example.org/' }], board], [Array.from({ length: 501 }, (_, i) => issue(i + 1)), board]]) {
    assert.equal(reconcile(items, data, '').unlisted, undefined);
  }
});

test('a changed child list invalidates the saved dependencies and closure alone cannot approve work', () => {
  const family = { parent: 1, status: 'read', total: 2, childIds: [2, 3], openIds: [3] };
  const review = { parent_issue: 1, children: [{ issue: 2 }, { issue: 3, after: [2] }] };
  assert.deepEqual(roadmapDependencies(review, [family]), [{ issue: 3, after: [2] }]);
  assert.deepEqual(roadmapDependencies(review, [{ ...family, openIds: [] }]), []);
  assert.equal(roadmapDependencies(review, [{ ...family, childIds: [2, 4] }]), null);
  assert.equal(roadmapDependencies(review, [{ ...family, status: 'unavailable' }]), null);
  review.children[1].after = [9];
  assert.equal(roadmapDependencies(review, [family]), null);
});

test('PR readback detects retargeted stacks, new heads, missing PRs and incomplete review threads', async () => {
  const review = { main: 'a'.repeat(40), changes: [
    { pr: 9, head: 'first', base: 'main', base_oid: 'old', files: 7 },
    { pr: 10, head: 'second', base: '#9', base_oid: 'first', files: 2 },
  ] };
  const rows = review.changes.map(p => ({ number: p.pr, headRefOid: p.head, headRefName: p.head,
    baseRefOid: p.base_oid, baseRefName: p.pr === 9 ? 'main' : 'first', changedFiles: p.files,
    mergeable: p.pr === 9 ? 'CONFLICTING' : 'MERGEABLE',
    reviewThreads: { nodes: [{ isResolved: p.pr === 9 }], pageInfo: { hasNextPage: false } } }));
  const source = { defaultBranchRef: { name: 'main', target: { oid: review.main } }, pullRequests: { nodes: rows, totalCount: 2 } };
  const read = () => reviewPins(review, async (tool, args) => {
    if (tool === 'git') {
      assert.deepEqual(args, ['merge-base', review.main, 'HEAD']);
      return review.main;
    }
    assert.equal(tool, 'gh');
    assert.match(args[3], /^query=query /);
    assert.doesNotMatch(args[3], /mutation|comments|body/);
    return JSON.stringify({ data: { repository: source } });
  });
  assert.deepEqual(await read(), { status: 'read', count: 2, mainState: 'unchanged', mainOid: review.main, changed: [], added: [],
    unknown: [], conflicts: [9], unresolved: [10] });
  rows[1].baseRefName = 'main';
  rows[0].headRefOid = 'changed';
  assert.deepEqual((await read()).changed, [9, 10]);
  rows[1].number = 11;
  assert.deepEqual((await read()).added, [11]);
  assert.deepEqual((await read()).changed, [9, 10]);
  rows[0].reviewThreads.pageInfo.hasNextPage = true;
  assert.deepEqual(await read(), { status: 'unavailable' });
});

const request = { repository: repo, project: 14, owner: 'Hermes', status: 'proposed', target_status: 'Todo',
  parent_issue: 1, return_issue: 2, issue_numbers: [4], board_writes: false, dispatch: false };

test('Hermes proposals shrink on readback and never expand to new gaps or mutate board state', () => {
  const rows = [...issues, issue(5)];
  const snapshot = { ...reconcile(rows, board, '## GitHub roadmap\n#1'), number: 14,
    families: [{ status: 'read', parent: 1, openIds: [2], missing: [], parentClosed: false }] };
  assert.deepEqual(reconcileHandoff({ ...request, issue_numbers: [1, 3, 4, 6] }, rows, snapshot), {
    status: 'read', returnIssue: 2, candidates: [4], listed: [1], closed: [3], unavailable: [6], outside: [5],
  });
  for (const patch of [{ issue_numbers: [4, 4] }, { issue_numbers: ['4'] }, { repository: 'another/cambium' },
    { project: 15 }, { owner: 'other' }, { target_status: 'Done' }, { parent_issue: 9 }, { return_issue: 3 },
    { dispatch: true }, { board_writes: true }]) {
    assert.deepEqual(reconcileHandoff({ ...request, ...patch }, rows, snapshot), { status: 'held' });
  }
  for (const patch of [{ status: 'partial coverage' }, { families: [] },
    { families: [{ ...snapshot.families[0], missing: [2] }] }]) {
    assert.deepEqual(reconcileHandoff(request, rows, { ...snapshot, ...patch }), { status: 'held' });
  }
});

test('read only the bound project and children, tolerate missing and inconsistent readback', async () => {
  const calls = [];
  let children = [issue(2)], observed = project.url;
  const run = async (tool, args) => {
    calls.push([tool, ...args]);
    if (args[0] === 'issue') return JSON.stringify(issues);
    if (args[0] === 'api') return JSON.stringify(children);
    if (args[1] === 'view') return JSON.stringify({ ...project, url: observed, id: 'test', items: { totalCount: 3 }, public: false, closed: false });
    if (args[1] === 'field-list') return JSON.stringify({ fields: [] });
    if (args[1] === 'item-list') return JSON.stringify({ totalCount: 3, items:
      board.issues.map(i => ({ content: { ...i, type: 'Issue', repository: repo }, status: i.status })) });
    throw Error('unexpected operation');
  };
  for (const [manifest, remote] of [[packet, 'invalid'], [{ ...packet, planning: {} }, origin], [{}, origin]]) {
    assert.equal((await readGitHub(manifest, remote, '#1', run)).status, 'binding mismatch');
  }
  assert.equal(calls.length, 0);
  const roadmap = '## GitHub roadmap\n#1';
  const result = await readGitHub(packet, origin, roadmap, run, request);
  assert.equal(result.status, 'read');
  assert.equal(result.boardGaps, true);
  assert.equal(result.gaps, true);
  assert.equal(result.families[0].open, 1);
  assert.deepEqual(result.handoff.candidates, [4]);
  assert.deepEqual(calls.filter(c => c[1] === 'api').map(c => c.slice(2, 5)), [['--method', 'GET', 'repos/' + repo + '/issues/1/sub_issues']]);
  children = [issue(2, 'CLOSED')];
  assert.equal((await readGitHub(packet, origin, roadmap, run)).families[0].status, 'unavailable');
  observed = project.url.replace('/users/', '/orgs/');
  assert.equal((await readGitHub(packet, origin, '#1', run)).status, 'board unavailable');
});

test('a handoff survives successive main squashes but holds stale checkouts, changed history and new PRs', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'cambium-review-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  const commit = subject => {
    git('commit', '-q', '--allow-empty', '-m', subject);
    return git('rev-parse', 'HEAD');
  };
  const parent = commit('earlier main');
  const baseline = commit('reviewed main');
  const branch = { name: 'main', target: { oid: commit('squash handoff') } };
  const open = issues.filter(item => item.state === 'OPEN');
  const pin = { pr: 9, head: 'first', base: 'main', base_oid: 'base', files: 7 };
  const review = { issue: 4, return_issue: 2, main: baseline, changes: [pin] };
  const nodes = [9, 10].map(number => ({
    number, headRefOid: number === 9 ? 'first' : 'new', baseRefOid: 'base', baseRefName: 'main', changedFiles: 7,
    mergeable: 'MERGEABLE', reviewThreads: { nodes: [], pageInfo: { hasNextPage: false } },
  }));
  const run = async (tool, args) => {
    if (tool === 'git' && args[0] === 'merge-base') return git(...args);
    if (args[0] === 'issue') return JSON.stringify(issues);
    if (args[1] === 'view') return JSON.stringify({ ...project, id: 'test', items: { totalCount: 3 }, public: false, closed: false });
    if (args[1] === 'item-list') return JSON.stringify({ totalCount: 3, items:
      open.map(item => ({ content: { ...item, type: 'Issue', repository: repo }, status: 'Todo' })) });
    if (args[1] === 'graphql') return JSON.stringify({ data: { repository: {
      defaultBranchRef: branch, pullRequests: { nodes, totalCount: nodes.length },
    } } });
    if (args[1] === '--method' && args[2] === 'GET') return JSON.stringify(open.slice(1));
    throw Error('unexpected operation');
  };
  const read = () => readGitHub(packet, origin, '## GitHub roadmap\n#1', run, request, review);
  const result = await read();
  assert.equal(result.boardGaps, false);
  assert.deepEqual(result.handoff.candidates, []);
  assert.deepEqual(result.handoff.listed, [4]);
  assert.deepEqual(result.prs.added, [10]);
  assert.equal(result.gaps, true);
  nodes.pop();
  assert.equal((await read()).gaps, false);
  branch.target.oid = commit('next squash');
  commit('local review branch');
  const current = await read();
  assert.equal(current.gaps, false);
  assert.equal(current.prs.mainState, 'advanced');
  assert.equal(current.prs.mainOid, branch.target.oid);
  nodes[0].baseRefOid = 'changed';
  assert.equal((await read()).gaps, true);
  nodes[0].baseRefOid = 'base';
  branch.name = 'replacement';
  assert.equal((await read()).gaps, true);
  branch.name = 'main';
  git('switch', '-q', '--detach', baseline);
  const behind = await read();
  assert.equal(behind.gaps, true);
  assert.equal(behind.prs.mainState, 'missing from checkout');
  git('switch', '-q', '--detach', parent);
  branch.target.oid = commit('different history');
  const diverged = await read();
  assert.equal(diverged.gaps, true);
  assert.equal(diverged.prs.mainState, 'history diverged');
  branch.target.oid = '--help';
  assert.equal((await read()).prs.status, 'unavailable');
  branch.target.oid = baseline;
  review.main = null;
  assert.equal((await read()).prs.status, 'unavailable');
});

test('a redacted item makes coverage partial and a known foreign issue never counts locally', async () => {
  let extra = { type: 'REDACTED' };
  const run = async (_, args) => {
    if (args[0] === 'issue') return JSON.stringify([issue(1), issue(2)]);
    if (args[1] === 'view') return JSON.stringify({ ...project, id: 'test', items: { totalCount: 2 }, public: false, closed: false });
    if (args[1] === 'item-list') return JSON.stringify({ totalCount: 2, items: [
      { status: 'Todo', content: { ...issue(1), type: 'Issue', repository: repo } }, { status: 'Done', content: extra },
    ] });
    throw Error('unexpected operation');
  };
  assert.equal((await readGitHub(packet, origin, '', run)).status, 'partial coverage');
  extra = { type: 'Issue', repository: 'example/other', url: 'https://github.com/example/other/issues/2', number: 2 };
  assert.deepEqual((await readGitHub(packet, origin, '', run)).unlisted, [2]);
});

test('the default is a local dry read even without a host or when the cache belongs to another worktree', async () => {
  const calls = [];
  const flow = await projectFlow({ root, home: 'test-home', read: () => null }, {}, async (tool, args) => {
    calls.push([tool, ...args]);
    if (tool === 'git') return origin;
    return JSON.stringify({ schema: 'temperance.project-snapshot.v2', project_path: 'wrong',
      projections: { github: { repo, availability: 'available', issues } } });
  });
  assert.equal(flow.cache, null);
  assert.equal(flow.width, 0);
  assert.equal(flow.hooks, 'unavailable');
  assert.deepEqual(calls, [['git', 'remote', 'get-url', 'origin'], ['test-home/.temperance_engine/bin/temperance-project-snapshot', '.', '--dry-run']]);
});

test('Cursor restores only a missing Git helper reset followed by the same configured helper', () => {
  const key = 'credential.https://example.invalid/team.helper';
  const source = Object.freeze({
    PATH: process.env.PATH, GIT_CONFIG_COUNT: '3',
    GIT_CONFIG_KEY_0: key, GIT_CONFIG_KEY_1: key, GIT_CONFIG_VALUE_1: 'fixture',
    GIT_CONFIG_KEY_2: 'cambium.probe', GIT_CONFIG_VALUE_2: 'retained',
  });
  const probe = env => spawnSync('git', ['config', '--get', 'cambium.probe'], { env, encoding: 'utf8' });
  assert.notEqual(probe(source).status, 0);
  const repaired = cursorGitEnv(source);
  assert.deepEqual(repaired, { ...source, GIT_CONFIG_VALUE_0: '' });
  assert.equal(probe(repaired).stdout.trim(), 'retained');
  for (const change of [
    { GIT_CONFIG_VALUE_0: 'existing' },
    { GIT_CONFIG_KEY_1: 'credential.https://other.invalid.helper' },
    { GIT_CONFIG_VALUE_1: '' },
    { GIT_CONFIG_KEY_0: 'cambium.other', GIT_CONFIG_KEY_1: 'cambium.other' },
  ]) {
    const input = { ...source, ...change };
    assert.deepEqual(cursorGitEnv(input), input);
  }
});

test('Cursor selects its own profile and Antigravity checks the project without any hook registry', async () => {
  const profile = { schema: 'temperance.hook-profile.v1', status: 'active', registries: [
    { path: '.codex/hooks.json', hooks: { SessionStart: [] } },
    { path: '.cursor/hooks.json', hooks: { sessionStart: [{ command: '$HOME/bin/start' }] } },
  ] };
  const reads = [];
  let installed = { hooks: { sessionStart: [{ command: 'home/bin/start' }] } };
  const host = { root, home: 'home', read(path) {
    reads.push(path);
    return path.endsWith('hooks-profile.v1.json') ? profile : installed;
  } };
  const run = async (tool, args) => {
    assert.notEqual(tool, 'gh');
    return tool === 'git' ? origin : '';
  };
  const cursor = () => projectFlow(host, { client: 'cursor', check: true }, run);
  const result = await cursor();
  assert.equal(result.hooks, 'matched');
  assert.equal(result.parallel, null);
  assert.equal(result.checks['Hook profile'], true);
  assert.ok(!('Route configuration' in result.checks));
  assert.deepEqual(reads, ['.temperance_engine/router/hooks-profile.v1.json', '.cursor/hooks.json']);
  installed = { hooks: profile.registries[0].hooks };
  assert.equal((await cursor()).checks['Hook profile'], false);
  installed = null;
  assert.equal((await cursor()).hooks, 'unavailable');
  installed = { hooks: profile.registries[1].hooks };
  profile.registries.push(profile.registries[1]);
  assert.equal((await cursor()).hooks, 'unavailable');
  reads.length = 0;
  const editor = await projectFlow(host, { client: 'antigravity', check: true }, run);
  assert.deepEqual(reads, []);
  assert.equal(editor.parallel, null);
  assert.match(editor.hooks, /project instructions only/);
  assert.ok(!('Hook profile' in editor.checks));
  assert.equal(editor.checks['Project entry'], true);
});

test('hook drift and broken quest dependencies remain visible', () => {
  const hooks = { SessionStart: [{ hooks: [{ command: '$HOME/bin/first' }] }] };
  const profile = { schema: 'temperance.hook-profile.v1', status: 'active', registries: [{ path: '.codex/hooks.json', hooks }] };
  assert.equal(hookStatus(profile, { hooks: { SessionStart: [{ hooks: [{ command: 'home/bin/first' }] }] } }, 'home'), 'matched');
  assert.equal(hookStatus(profile, { hooks: {} }, 'home'), 'drift');
  assert.equal(checkSpine(arcs, spine, QUEST_LINE), true);
  assert.equal(checkSpine(arcs, spine.slice(1), QUEST_LINE), false);
  assert.equal(checkSpine(arcs, spine, QUEST_LINE.slice(1)), false);
  const broken = structuredClone(arcs);
  broken[0].edges.push({ from: 'unknown', to: 'unknown' });
  assert.equal(checkSpine(broken, spine, QUEST_LINE), false);
});

test('local portfolio holds survive a healthy quest graph and disclose no owner errors', async () => {
  const rejected = await portfolioStatus(() => { throw Error('portfolio_foundation_work_ids_invalid'); });
  assert.match(rejected.status, /held.*WorkObject/);
  const unavailable = await portfolioStatus(() => { throw Error('private-data'); });
  assert.equal(unavailable.status, 'pin reader unavailable');
  const older = await portfolioStatus(() => ({ REVIEWED_PORTFOLIO_CATALOG_VERSION: 0 }));
  assert.equal(older.status, 'held · catalog pins differ');
});
