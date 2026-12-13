// A single read pass. Nothing in a proposal or a board column authorizes work.
import { execFile } from 'node:child_process';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';

const REPO = 'Sheshiyer/cambium';
// Only clients with an installed Temperance profile have hook evidence.
export const CLIENTS = {
  codex: { name: 'Codex', hooks: '.codex/hooks.json' },
  cursor: { name: 'Cursor / Grok Build', hooks: '.cursor/hooks.json' },
  antigravity: { name: 'Antigravity', hooks: null },
};
const repoName = origin => /^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(origin)?.[1];
const issueUrl = n => `https://github.com/${REPO}/issues/${n}`;
const exec = promisify(execFile);

function text(root, file) {
  try {
    const path = join(root, file);
    const stat = statSync(path);
    if (!stat.isFile() || realpathSync(path) !== path || stat.size > 1024 * 1024) return '';
    return readFileSync(path, 'utf8');
  } catch { return ''; }
}

function localJson(root, path) {
  try { return JSON.parse(text(root, path)); } catch { return null; }
}

// Grok Build can drop the empty reset before a second, URL-scoped Git helper.
// Restore only that pair for local metadata reads. Never change the parent,
// the configured helper itself, or the environment of GitHub requests.
export function cursorGitEnv(source) {
  const env = { ...source };
  const count = Number(env.GIT_CONFIG_COUNT);
  for (let i = 0; i + 1 < count; i++) {
    const key = env[`GIT_CONFIG_KEY_${i}`];
    if (!key) break;
    if (/^credential\.https:\/\/\S+\.helper$/i.test(key) &&
        key === env[`GIT_CONFIG_KEY_${i + 1}`] && env[`GIT_CONFIG_VALUE_${i + 1}`]) {
      env[`GIT_CONFIG_VALUE_${i}`] ??= '';
    }
  }
  return env;
}

function reader(root, client) {
  return async (tool, args) => {
    try {
      const metadata = tool === 'git' && client === 'cursor' &&
        (isDeepStrictEqual(args, ['remote', 'get-url', 'origin']) || isDeepStrictEqual(args, ['rev-parse', 'HEAD']) ||
          args[0] === 'merge-base');
      const { stdout } = await exec(tool, args, { cwd: root, timeout: 15_000, maxBuffer: 1024 * 1024,
        env: { ...(metadata ? cursorGitEnv(process.env) : process.env),
          GH_HOST: 'github.com', GH_PROMPT_DISABLED: '1', GIT_OPTIONAL_LOCKS: '0',
          GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' } });
      return stdout.trim();
    } catch { return null; }
  };
}

function section(markdown, heading) {
  const sections = markdown.split(/^## /m).filter(s => s.startsWith(heading + '\n'));
  return sections.length === 1 ? sections[0] : '';
}

export function planningState(state, roadmap, readPlan) {
  const position = section(state, 'Current Position');
  const phase = Number(/^Phase:\s*(\d+)\b/im.exec(position)?.[1]);
  const plan = /^Plan:\s*(\d+-\d+)\b/im.exec(position)?.[1];
  const phaseRows = [...roadmap.matchAll(/^- \[(.)\] \*{0,2}Phase (\d+):/gim)].filter(m => Number(m[2]) === phase);
  const paths = [...roadmap.matchAll(/\b(phases\/(\d+)-[\w-]+\/(\d+-\d+)-PLAN\.md)\b/g)]
    .filter(m => Number(m[2]) === phase && m[3] === plan);
  const files = [...new Set(paths.map(m => m[1]))];
  const path = files.length === 1 ? '.planning/' + files[0] : null;
  const front = path && /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(readPlan(path))?.[1];
  const aligned = !!phase && !!plan && Number(plan.split('-')[0]) === phase &&
    position.match(/^(?:Plan|Phase|Status):/gim)?.length === 3 && /^Status:\s*active\s*$/im.test(position) &&
    phaseRows.length === 1 && phaseRows[0][1] === ' ' &&
    !!front && /^phase: (.+)$/m.exec(front)?.[1] === files[0].split('/')[1] &&
    /^plan: (\d+)$/m.exec(front)?.[1] === plan.split('-')[1];
  return { phase: phase || null, plan, path, aligned };
}

// Limit the proposed width to distinct parallel tasks from the current checkout.
// A verification session follows the work and never consumes a simultaneous slot.
export function nesting(contract, parallel, availableTasks = 0) {
  if (!contract || !Number.isInteger(contract.maxConcurrency) || contract.maxConcurrency < 1) return null;
  const configured = parallel?.max_concurrent_agents;
  const cap = parallel?.enabled === true && parallel.task_level === true &&
    Number.isInteger(configured) && configured > 0 ? Math.min(contract.maxConcurrency, configured) : 1;
  const width = Math.min(cap, availableTasks);
  return { cap, parallel: width >= 2 ? width : 0, review: contract.verification?.independent === true ? 1 : 0,
    isolated: contract.worktreeRequired === true };
}

export function concurrencyLimits(config, codex) {
  const agents = codex?.agents;
  const project = config?.parallelization;
  if (!codex?.features?.multi_agent || !Number.isInteger(agents?.max_depth) || agents.max_depth < 1 ||
      !Number.isInteger(agents.max_threads) || agents.max_threads < 2 ||
      !Number.isInteger(project?.max_concurrent_agents)) return null;
  // Reserve the parent thread. Codex enforces depth for nested callers.
  return { ...project, max_concurrent_agents: Math.min(project.max_concurrent_agents, agents.max_threads - 1) };
}

export function waveWidth(snapshot, packet, head, plan) {
  const wave = snapshot?.projections?.planning?.wave;
  const handoff = packet?.orchestration?.cockpit_handoff;
  if (!plan?.aligned || wave?.availability !== 'available' || wave.source_refs_verified !== true ||
      wave.action !== 'dispatch_parallel' || wave.mode !== 'parallel' || !Array.isArray(wave.tasks) ||
      !/^[a-f0-9]{40}$/.test(head) || handoff?.git_head !== head || handoff.status !== 'ready' ||
      Number(/^(\d+)\b/.exec(handoff.gsd_phase)?.[1]) !== plan.phase || handoff.gsd_phase_label !== wave.phase ||
      packet.github !== REPO || packet.cwd !== snapshot.project_path || packet.generated_at !== snapshot.projections.planning.observed_at ||
      packet.wave?.action !== wave.action || packet.wave.mode !== wave.mode || packet.wave.phase !== wave.phase ||
      packet.wave.tasks?.length !== wave.tasks.length) return 0;
  const sources = packet.orchestration.source_fingerprints;
  if (!Array.isArray(sources) || !sources.some(row => row?.path === '.planning/STATE.md')) return 0;
  const ids = new Set();
  for (const [i, task] of wave.tasks.entries()) {
    const raw = packet.wave.tasks[i];
    if (!task?.id || task.parallel !== true || raw?.parallel !== true || task.id !== raw.id ||
        task.source !== raw.source || ![plan.path, 'ISA.md'].includes(task.source) ||
        !sources.some(row => row?.path === task.source) || ids.has(task.id)) return 0;
    ids.add(task.id);
  }
  return ids.size;
}

const validIssue = item => Number.isSafeInteger(item?.number) && item.number > 0 && item.url === issueUrl(item.number);
const issueLimit = 501;
export function reconcile(issues, board, roadmap) {
  if (board?.status !== 'verified-exact' || !Array.isArray(board.issues)) return { status: 'board unavailable' };
  if (!Array.isArray(issues) || !issues.every(i => validIssue(i) && ['OPEN', 'CLOSED'].includes(i.state)) ||
      !board.issues.every(validIssue)) return { status: 'issue metadata unavailable' };
  const byNumber = new Map(issues.map(i => [i.number, i.state]));
  const columns = new Map(board.issues.map(i => [i.number, i.status]));
  if (!board.complete || issues.length >= issueLimit || columns.size !== board.issues.length ||
      byNumber.size !== issues.length || board.issues.some(i => !byNumber.has(i.number))) return { status: 'partial coverage' };
  const open = issues.filter(i => i.state === 'OPEN').map(i => i.number).sort((a, b) => b - a);
  const unlisted = open.filter(n => !columns.has(n));
  const mismatched = [], unknown = [], active = [];
  for (const [n, status] of columns) {
    if (!['Todo', 'In Progress', 'Done'].includes(status)) unknown.push(n);
    else if ((status === 'Done') !== (byNumber.get(n) === 'CLOSED')) mismatched.push(n);
    else if (status === 'In Progress') active.push(n);
  }
  const links = section(roadmap, 'GitHub roadmap');
  const linked = [...new Set([...links.matchAll(/(?:https:\/\/github\.com\/Sheshiyer\/cambium\/issues\/|(?:^|[\s(])#)([1-9]\d*)\b/gim)]
    .map(m => Number(m[1])))];
  return { status: 'read', open: open.length, board: board.itemCount, tracked: open.length - unlisted.length,
    unlisted, mismatched, unknown, active, linked,
    missing: linked.filter(n => !byNumber.has(n) || !columns.has(n)) };
}

// Inspect at most three explicit roadmap roots. Sub-issues describe scope,
// never concurrency. A partial or changing read cannot establish closure.
async function family(parent, issues, board, run) {
  const unavailable = { parent, status: 'unavailable' };
  try {
    const children = JSON.parse(await run('gh', ['api', '--method', 'GET', `repos/${REPO}/issues/${parent}/sub_issues`,
      '-f', 'per_page=100', '--jq', 'map({number, url: .html_url, state: (.state | ascii_upcase)})']));
    if (!Array.isArray(children) || children.length >= 100 ||
        new Set(children.map(i => i.number)).size !== children.length ||
        !children.every(i => validIssue(i) && i.number !== parent && issues.some(t => t.number === i.number && t.state === i.state))) return unavailable;
    const openIds = children.filter(i => i.state === 'OPEN').map(i => i.number).sort((a, b) => a - b);
    return { parent, status: 'read', total: children.length, childIds: children.map(row => row.number), open: openIds.length, openIds,
      parentClosed: issues.find(i => i.number === parent).state === 'CLOSED',
      missing: children.filter(i => !board.issues.some(t => t.number === i.number)).map(i => i.number) };
  } catch { return unavailable; }
}

// Compare the saved dependency map with the current, complete child list.
// Closing an issue never substitutes for that owner's acceptance evidence.
export function roadmapDependencies(review, families) {
  const family = families.find(row => row.parent === review?.parent_issue);
  const children = review?.children;
  if (family?.status !== 'read' || !Array.isArray(children) || children.length !== family.total ||
      new Set(children.map(row => row?.issue)).size !== children.length) return null;
  const dependencies = [];
  for (const row of children) {
    const after = row?.after ?? [];
    if (!family.childIds.includes(row?.issue) || !Array.isArray(after) || new Set(after).size !== after.length ||
        !after.every(n => n !== row.issue && family.childIds.includes(n))) return null;
    if (after.length && family.openIds.includes(row.issue)) dependencies.push({ issue: row.issue, after });
  }
  return dependencies;
}

// Only compare an existing return with a complete read. The board may have
// changed since pickup. New gaps never join the proposed scope automatically.
export function reconcileHandoff(request, issues, result) {
  const ids = request?.issue_numbers;
  const parent = result.families?.find(row => row.parent === request?.parent_issue);
  if (result.status !== 'read' || request?.repository !== REPO || request.project !== result.number ||
      request.owner !== 'Hermes' || request.target_status !== 'Todo' || request.status !== 'proposed' ||
      request.dispatch !== false || request.board_writes !== false ||
      parent?.status !== 'read' || parent.parentClosed || !parent.openIds.includes(request.return_issue) ||
      parent.missing.includes(request.return_issue) || !Array.isArray(ids) || !ids.length || ids.length > 100 ||
      new Set(ids).size !== ids.length || !ids.every(n => Number.isSafeInteger(n) && n > 0)) return { status: 'held' };
  const states = new Map(issues.map(row => [row.number, row.state]));
  const open = ids.filter(n => states.get(n) === 'OPEN');
  return { status: 'read', returnIssue: request.return_issue,
    candidates: open.filter(n => result.unlisted.includes(n)),
    listed: open.filter(n => !result.unlisted.includes(n)),
    closed: ids.filter(n => states.get(n) === 'CLOSED'),
    unavailable: ids.filter(n => !states.has(n)),
    outside: result.unlisted.filter(n => !ids.includes(n)) };
}

// A handoff cannot pin its own squash. Prove baseline <= live main <= checkout
// using local history, even when the live tip still matches the saved baseline.
async function compareMain(baseline, branch, run) {
  const tip = branch?.target?.oid;
  const oid = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
  if (!branch?.name || !oid(baseline) || !oid(tip)) return null;
  if (branch.name !== 'main') return 'default branch changed';
  if (tip !== baseline) {
    const common = await run('git', ['merge-base', baseline, tip]);
    if (!oid(common)) return null;
    if (common !== baseline) return 'history diverged';
  }
  const local = await run('git', ['merge-base', tip, 'HEAD']);
  if (!oid(local)) return null;
  if (local !== tip) return 'missing from checkout';
  return tip === baseline ? 'unchanged' : 'advanced';
}

// One metadata-only read of the original PR stack. Never infer approval
// from a stable head, a merge calculation or a resolved thread.
export async function reviewPins(review, run) {
  const unavailable = { status: 'unavailable' };
  if (!Array.isArray(review?.changes) || !review.changes.length) return unavailable;
  const query = `query { repository(owner:"Sheshiyer",name:"cambium") {
    defaultBranchRef { name target { oid } }
    pullRequests(states:OPEN,first:31) { totalCount nodes {
      number headRefOid headRefName baseRefOid baseRefName changedFiles mergeable
      reviewThreads(first:30) { nodes { isResolved } pageInfo { hasNextPage } }
    } }
  } }`;
  try {
    const result = JSON.parse(await run('gh', ['api', 'graphql', '-f', 'query=' + query]));
    const { defaultBranchRef, pullRequests } = result.data.repository;
    const rows = pullRequests.nodes;
    const saved = new Map(review.changes.map(row => [row.pr, row]));
    const live = new Map(rows.map(row => [row.number, row]));
    if (result.errors?.length || saved.size !== review.changes.length || live.size !== rows.length ||
        live.size !== pullRequests.totalCount || ![...saved.keys(), ...live.keys()].every(n => Number.isSafeInteger(n) && n > 0) ||
        rows.some(r => r.reviewThreads.pageInfo.hasNextPage !== false ||
          r.reviewThreads.nodes.some(t => typeof t.isResolved !== 'boolean'))) return unavailable;
    const mainState = await compareMain(review.main, defaultBranchRef, run);
    if (!mainState) return unavailable;
    const changed = [...saved].filter(([number, pin]) => {
      const row = live.get(number);
      const base = pin.base === 'main' ? 'main' : live.get(Number(/^#(\d+)$/.exec(pin.base)?.[1]))?.headRefName;
      return !row || !base || row.baseRefName !== base || row.baseRefOid !== pin.base_oid ||
        row.headRefOid !== pin.head || row.changedFiles !== pin.files;
    }).map(([number]) => number);
    return { status: 'read', count: live.size, changed, added: [...live.keys()].filter(n => !saved.has(n)),
      mainState, mainOid: defaultBranchRef.target.oid,
      conflicts: rows.filter(r => r.mergeable === 'CONFLICTING').map(r => r.number),
      unknown: rows.filter(r => !['MERGEABLE', 'CONFLICTING'].includes(r.mergeable)).map(r => r.number),
      unresolved: rows.filter(r => r.reviewThreads.nodes.some(t => !t.isResolved)).map(r => r.number) };
  } catch { return unavailable; }
}

async function readBoard(project, run) {
  const args = [String(project.number), '--owner', project.owner, '--format', 'json'];
  const board = JSON.parse(await run('gh', ['project', 'view', ...args]));
  if (!board?.id || board.url !== project.url || board.number !== project.number ||
      board.closed !== false || board.public !== false) return null;
  const query = '{totalCount, items: [.items[] | {status, content: (.content | {type, number, repository, url})}]}';
  const data = JSON.parse(await run('gh', ['project', 'item-list', ...args, '--limit', '100', '--jq', query]));
  if (!Array.isArray(data?.items)) return null;
  const issues = [];
  let complete = data.items.length === data.totalCount && data.totalCount === board.items?.totalCount;
  for (const { content, status } of data.items) {
    if (content?.type === 'DraftIssue') continue;
    const kind = content?.type === 'Issue' ? 'issues' : content?.type === 'PullRequest' ? 'pull' : null;
    if (!kind || !Number.isSafeInteger(content.number) || content.number < 1 ||
        !/^[\w.-]+\/[\w.-]+$/.test(content.repository) ||
        content.url !== `https://github.com/${content.repository}/${kind}/${content.number}`) {
      complete = false;
      continue;
    }
    if (kind === 'issues' && content.repository === REPO) {
      issues.push({ number: content.number, url: content.url, status });
    }
  }
  return { status: issues.length ? 'verified-exact' : 'unconfirmed', complete, itemCount: data.totalCount, issues };
}

export async function readGitHub(packet, origin, roadmap, run, request, review) {
  const project = packet?.planning?.github_project;
  if (repoName(origin)?.toLowerCase() !== REPO.toLowerCase() || packet?.github !== REPO ||
      packet.repository_id !== 'github:' + REPO || project?.owner !== REPO.split('/')[0] ||
      project.repo !== 'cambium' || !Number.isInteger(project.number) ||
      project.url !== `https://github.com/users/${project.owner}/projects/${project.number}`) return { status: 'binding mismatch' };
  try {
    const [board, issues] = await Promise.all([
      readBoard(project, run),
      run('gh', ['issue', 'list', '--repo', REPO, '--state', 'all', '--limit', String(issueLimit), '--json', 'number,url,state']),
    ]);
    const rows = JSON.parse(issues);
    const result = reconcile(rows, board, roadmap);
    if (result.status !== 'read') return result;
    const parents = result.linked.filter(n => !result.missing.includes(n)).slice(0, 3);
    const families = await Promise.all(parents.map(n => family(n, rows, board, run)));
    const boardGaps = !result.linked.length || [result.mismatched, result.unlisted, result.unknown, result.missing].some(rows => rows.length)
      || families.some(f => f.status !== 'read' || f.missing.length || (f.parentClosed && f.open));
    const report = { ...result, number: project.number, families, boardGaps };
    const handoff = reconcileHandoff(request, rows, report);
    const prs = review && review.return_issue === handoff.returnIssue &&
      families.some(f => f.parent === request?.parent_issue && f.childIds?.includes(review.issue))
      ? await reviewPins(review, run) : undefined;
    const staleReview = prs?.status !== 'read' || !['unchanged', 'advanced'].includes(prs.mainState) ||
      prs.changed.length > 0 || prs.added.length > 0;
    return { ...report, handoff, prs, gaps: boardGaps || handoff.status !== 'read' || handoff.unavailable.length > 0 || staleReview };
  } catch { return { status: 'GitHub unavailable' }; }
}

export function hookStatus(profile, installed, home, path = CLIENTS.codex.hooks) {
  const rows = Array.isArray(profile?.registries) ? profile.registries.filter(row => row?.path === path) : [];
  const expected = rows.length === 1 && rows[0].hooks;
  if (profile?.schema !== 'temperance.hook-profile.v1' || profile.status !== 'active' ||
      !expected || !Object.keys(expected).length || !installed?.hooks || !home) return 'unavailable';
  // Installer expands the account home. Compare the event names, matchers,
  // order, timeouts and commands, without printing commands or private paths.
  const actual = JSON.parse(JSON.stringify(installed.hooks).replaceAll(home + '/', '$HOME/'));
  return isDeepStrictEqual(actual, expected) ? 'matched' : 'drift';
}

export function checkSpine(arcs, spine, quests) {
  const ids = arcs.map(a => a.questId);
  const nodes = arcs.flatMap(a => a.nodes.map(n => n.nodeId));
  return ids.length === 7 && new Set(ids).size === ids.length && new Set(nodes).size === nodes.length &&
    arcs.every((a, i) => a.writesGoalGraph === false && ids[i] === quests[i]?.id && a.nodes.length &&
      a.edges.every(e => nodes.includes(e.from) && nodes.includes(e.to))) &&
    spine.length === ids.length - 1 && spine.every((edge, i) => edge.from === ids[i] && edge.to === ids[i + 1]);
}

async function topology(root) {
  const { QUEST_ARC_TEMPLATES: arcs, QUEST_ARC_SPINE: spine } = await import('../shared/quest-graph-templates.ts');
  const { QUEST_LINE } = await import('../bin/operator/quests/quests.ts');
  const { loadBranchStories } = await import('../bin/quine/hyphae/branch-stories.ts');
  const { deriveBranchLoopLibrary } = await import('../bin/operator/quests/branch-loop-library.ts');
  const { SYSTEM_ATLAS } = await import('../shared/cambium-system-atlas.ts');
  const stories = loadBranchStories({ root }, 'cambium');
  const loops = deriveBranchLoopLibrary(stories);
  const organs = SYSTEM_ATLAS.organs.filter(o => o.family === 'cambium');
  const routes = organs.length > 0 && new Set(organs.map(o => o.name)).size === organs.length &&
    stories.every(s => organs.every(o => {
      const matches = s.controls.organRouting.filter(r => r.organ === o.name);
      return matches.length === 1 && ['owner', 'input', 'output', 'proofPath', 'currentGate'].every(k => matches[0][k]?.trim());
    }));
  const ok = stories.length > 0 && routes && loops.total > 0 && checkSpine(arcs, spine, QUEST_LINE);
  return { ok, quests: arcs.length, edges: spine.length, branches: stories.length, organs: organs.length,
    read: loops.green, review: loops.yellow, restricted: loops.red };
}

async function checkLocal(root, run) {
  const scripts = {
    'Branch packets': ['scripts/validate-product-branch-packets.mjs'],
    'Intent Graph': ['scripts/generate-intent-graph.mjs', '--check'],
    'Flow archive': ['scripts/generate-temperance-flow.mjs', '--check'],
    'System Atlas': ['scripts/generate-system-atlas.mjs', '--check'],
    'Ecosystem Graph': ['scripts/validate-ecosystem-graph.mjs'],
  };
  const checks = {};
  for (const [name, args] of Object.entries(scripts)) checks[name] = await run('node', args) !== null;
  const graph = await topology(root).catch(() => ({ ok: false }));
  // This comparison is advisory for local checks. The existing pin reader
  // independently rejects an unreviewed set before exposing any IDs.
  const portfolio = await portfolioStatus();
  return { checks, graph, portfolio };
}

export async function portfolioStatus(loadPins = () => import('./portfolio-foundation-pins.mjs')) {
  let catalog = 'catalog unavailable';
  try {
    const { PORTFOLIO_REVIEWED_CATALOGS, PORTFOLIO_DISPLAY_CATALOG } = await import('../workers/quests/src/portfolio-catalog.ts');
    const current = PORTFOLIO_REVIEWED_CATALOGS.at(-1);
    catalog = `v${current.version} · ${current.workIds.length} action records · ${PORTFOLIO_DISPLAY_CATALOG.records.length} display records`;
    const pins = await loadPins();
    const aligned = pins.REVIEWED_PORTFOLIO_CATALOG_VERSION === current.version &&
      pins.REVIEWED_PORTFOLIO_CATALOG_DIGEST === current.catalogDigest &&
      pins.REVIEWED_PORTFOLIO_WORK_IDS.length === current.workIds.length &&
      current.workIds.every(id => pins.REVIEWED_PORTFOLIO_WORK_IDS.includes(id));
    return { catalog, status: aligned ? 'pins match' : 'held · catalog pins differ' };
  } catch (error) {
    return { catalog, status: error.message === 'portfolio_foundation_work_ids_invalid'
      ? 'held · WorkObject set rejected by local pins' : 'pin reader unavailable' };
  }
}

export async function projectFlow({ root, home, read }, flags, run = reader(root, flags.client)) {
  const client = flags.client ?? 'codex';
  const config = localJson(root, '.planning/config.json');
  let codex;
  if (client === 'codex') {
    try { codex = globalThis.Bun?.TOML.parse(text(root, '.codex/config.toml')); }
    catch { /* No native fan-out when the local thread limits are unavailable. */ }
  }
  const parallel = concurrencyLimits(config, codex);
  const state = text(root, '.planning/STATE.md');
  const roadmap = text(root, '.planning/ROADMAP.md');
  const plan = planningState(state, roadmap, file => text(root, file));
  const packet = localJson(root, '.temperance/project.json');
  const origin = await run('git', ['remote', 'get-url', 'origin']);
  const continuation = flags.github && localJson(root, '.planning/HANDOFF.json')
    ?.continuations?.temperance_architecture?.cambium_codex_banner;
  const live = flags.github && readGitHub(packet, origin, roadmap, run, continuation?.hermes_handoff, continuation?.pr_review);
  let snapshot;
  try {
    const raw = JSON.parse(await run(join(home, '.temperance_engine/bin/temperance-project-snapshot'), ['.', '--dry-run']));
    if (raw?.schema === 'temperance.project-snapshot.v2' && raw.project_path === root && raw.project_id === 'cambium' &&
        raw.projections?.planning?.effects_authorized === false) snapshot = raw;
  } catch { /* Missing host or a snapshot bound to a different checkout. */ }
  const wave = snapshot?.projections.planning.wave;
  const sameRepo = packet?.github === REPO && packet.repository_id === 'github:' + REPO &&
    repoName(origin)?.toLowerCase() === REPO.toLowerCase();
  const width = sameRepo && wave?.availability === 'available' ? waveWidth(snapshot, localJson(root, '.planning/NEXT-WAVE.json'),
    await run('git', ['rev-parse', 'HEAD']), plan) : 0;
  const cached = snapshot?.projections.github;
  const cache = sameRepo && cached?.repo === REPO && ['available', 'empty'].includes(cached.availability) &&
    Date.parse(cached.observed_at) <= Date.now() && Date.now() < Date.parse(cached.expires_at) &&
    Array.isArray(cached.issues) && cached.issues.every(validIssue) ? cached.issues.length : null;
  const path = CLIENTS[client].hooks;
  const hooks = path ? hookStatus(read('.temperance_engine/router/hooks-profile.v1.json'), read(path), home, path)
    : 'unverified · project instructions only';
  const local = flags.check ? await checkLocal(root, run) : null;
  if (local) {
    // All clients use the same repository entry point. Never treat a Codex
    // MCP declaration as proof of an editor integration in a different app.
    const entry = localJson(root, 'package.json')?.scripts?.cambium;
    const instructions = text(root, 'AGENTS.md');
    local.checks['Project entry'] = entry === 'bun --no-install --no-env-file scripts/codex-banner.mjs' &&
      instructions.includes('npm run --silent cambium -- --client ' + client);
    if (path) local.checks['Hook profile'] = hooks === 'matched';
    if (client === 'codex') {
      const enabled = codex?.mcp_servers?.['temperance-skills']?.enabled_tools;
      local.checks['Route configuration'] = isDeepStrictEqual(enabled, ['skills_route']);
    }
  }
  const github = await live;
  if (github?.status === 'read') {
    github.dependencies = roadmapDependencies(continuation?.roadmap_review, github.families);
    if (!github.dependencies) github.gaps = true;
  }
  return { plan, isa: /^## Goal\b/m.test(text(root, 'ISA.md')), parallel, width,
    wave: width >= 2 ? 'parallel proposal' : wave?.availability === 'available' ? 'no verified parallel work' : 'unavailable',
    cache, hooks, project: packet?.planning?.github_project?.number, github, ...local };
}
