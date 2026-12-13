// Read-only project projection. The host owns classification and routing.
import { realpathSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { SYSTEM_ATLAS } from '../shared/cambium-system-atlas.ts';
import { CLIENTS, nesting, projectFlow } from './codex-flow.mjs';

const WORK_OBJECT = 'sapling:cambium';
const PHASES = ['observe', 'think', 'plan', 'build', 'execute', 'verify', 'learn'];
const UNKNOWN = 'unknown';
const NA = 'unavailable';
const isName = value => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_.:-]{0,79}$/.test(value);
const names = value => Array.isArray(value) ? value.filter(isName).slice(0, 32) : [];
const isModel = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9.:_+~/-]{0,127}$/.test(value)
  && !/(^|\/)(noesis-|temperance-|auto\/)/i.test(value);
const label = value => isName(value) ? value : NA;
const title = value => value.slice(0, 1).toUpperCase() + value.slice(1).toLowerCase();
const isPool = value => ['noesis-s', 'noesis-a', 'noesis-free'].includes(value);

export function options(args) {
  const strings = ['client', 'phase', 'tier', 'capability', 'candidate'];
  const { values } = parseArgs({ args, options: {
    ...Object.fromEntries(strings.map(key => [key, { type: 'string' }])),
    full: { type: 'boolean' }, check: { type: 'boolean' }, github: { type: 'boolean' },
  } });
  values.client ??= 'codex';
  if (values.client === 'grok-build') values.client = 'cursor';
  if (!Object.hasOwn(CLIENTS, values.client)) throw Error('client');
  if (values.github) values.check = true;
  if (values.phase !== undefined && !PHASES.includes(values.phase)) throw Error('phase');
  if (values.tier !== undefined && (values.client === 'codex' || !/^E[1-5]$/.test(values.tier))) throw Error('tier');
  if (strings.some(key => values[key] !== undefined && !isName(values[key]))) throw Error('identifier');
  return values;
}

// Follow PromptProcessing's exact thread and worktree. Never select a recent
// session by timestamp, print its identifier or carry the raw record forward.
export function readBinding({ read, readState, thread, root, now }, client = 'codex') {
  // The editor hook receives a conversation ID, but the app terminal does
  // not own a Codex thread, even if it inherited the parent's environment.
  if (client !== 'codex') return {};
  if (typeof thread !== 'string' || !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(thread)) return {};
  const file = thread + '.json';
  const rail = readState('rail', file);
  if (rail?.schema !== 'temperance.session-rail.v1' || rail.session_id !== thread ||
      rail.cwd !== root || !/^[a-f0-9]{64}$/.test(rail.alchemy_receipt_digest)) return {};

  const task = rail.alchemy_task;
  const tier = Number.isInteger(task?.tier) && task.tier >= 1 && task.tier <= 5 ? 'E' + task.tier : null;
  const pool = rail.alchemy_launch_pool;
  const bound = {
    task: isName(task?.task_class) && /^[a-z-]{1,32}$/.test(task.task_class) ? task.task_class : NA,
    tier, pool: pool === 'native' || isPool(pool) ? pool : UNKNOWN,
  };
  // Task and pool survive a quiet follow-up. Phase evidence has a 30 minute lifetime.
  for (const [source, item] of [['rail', read('.temperance_engine/state/session-rail/' + file)],
    ['tracker', readState('algorithms', file)], ['hook', rail]]) {
    if (!item || (item.cwd && item.cwd !== root) || (item.session_id && item.session_id !== thread)) continue;
    const time = item.phase_at ?? (source === 'rail' ? item.timestamp : item.phaseStartedAt) ?? item.updated_at;
    const age = now - (typeof time === 'number' ? time : Date.parse(time));
    const id = String(item.phase || item.currentPhase || '').toLowerCase();
    if (age >= 0 && age <= 30 * 60_000 && PHASES.includes(id)) return { ...bound, phase: id, source };
  }
  return { ...bound, phase: 'observe', fallback: true };
}

function recommendation(route, id, flags, index, bound) {
  const stage_context = { work_object: WORK_OBJECT, stage: id };
  if (id === 'execute') {
    if (flags.capability) stage_context.primary_capability = flags.capability;
    if (flags.candidate) stage_context.skill_id = flags.candidate;
  }
  // The stage-aware branch uses the installed membership check. A generic
  // keyword search or the V4 default hubs can disagree with Cambium's choices.
  let result;
  const task = ['Cambium', id, bound.task, bound.tier, stage_context.primary_capability].filter(Boolean).join(' ');
  try { result = route?.({ task, stage_context }); } catch { return NA; }
  if (result?.work_object !== WORK_OBJECT || result.stage !== id ||
      result.advisory !== true || result.skill_execution !== false) return NA;
  if (result.unresolved === true) return 'held · ' + label(result.reason);
  const candidate = result.candidates?.[0];
  if (result.unresolved !== false || !isName(result.cluster) || !isName(candidate?.skill_id) ||
      candidate.skill_id !== result.dispatch || !['active-hub', 'active-spoke'].includes(candidate.status)) return NA;
  const matches = Object.entries(index?.cluster_agents?.agents ?? {})
    .filter(([, agent]) => agent?.cluster === result.cluster);
  const agent = matches.length === 1 ? label(matches[0][0]) : NA;
  return `${result.cluster} → ${candidate.skill_id} (${candidate.status}) → ${agent}`;
}

function effort(map, tier, resolveEffort, flow, withClasses = false) {
  if (!tier) return 'effort unknown';
  const bands = map?.babysit_by_complexity?.bands;
  const band = Array.isArray(bands) && bands.find(row => names(row?.tiers).includes(tier));
  const pool = band?.pool;
  const bandLabel = isPool(pool) ? pool.replace('noesis-', '').toUpperCase() + ` (${pool})` : NA;
  const contract = resolveEffort?.(tier)?.value;
  const shape = new Map([
    ['single-operation', 'one operation'], ['single-phase', 'one phase'],
    ['planned-multi-phase', 'multiple planned phases'], ['seven-phase', 'seven phases'],
    ['portfolio-fleet', 'portfolio and fleet'],
  ]).get(contract?.persistence);
  const classes = names(band?.model_class?.[tier]?.classes);
  const plan = nesting(contract, flow?.parallel, flow?.width);
  const split = plan ? `${plan.parallel} parallel + ${plan.review} independent review${plan.review ? ' after work' : ''}` : NA;
  return [tier, shape, 'band ' + bandLabel, 'nested proposal ' + split,
    plan && `limit ${plan.cap} concurrent`, plan?.isolated && 'isolated worktrees',
    withClasses && (classes.join(', ') || NA)].filter(Boolean).join(' · ');
}

function modelMap({ read, now, freshSeconds }) {
  const snapshot = read('.temperance_engine/state/hosted-combos.snapshot.json', 2 * 1024 * 1024);
  const fetched = Date.parse(snapshot?.fetched_at);
  const age = (now - fetched) / 1000;
  if (snapshot?.schema !== 'temperance.hosted-combos.v1' || snapshot.router !== 'phloem' ||
      !(age >= 0) || !Number.isFinite(freshSeconds)) return 'Model lists unavailable';
  const stamp = new Date(fetched).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  if (age > freshSeconds) return `Model lists unavailable · stale local snapshot from ${stamp}`;
  const lines = [`**Configured models** · ${stamp} · serving identity unverified`];
  for (const pool of ['noesis-s', 'noesis-a', 'noesis-free']) {
    const seats = snapshot.combos?.[pool]?.seats;
    const models = Array.isArray(seats) ? seats.slice(0, 32)
      .filter(s => isName(s?.provider) && isModel(s.model))
      .map(s => s.provider + '/' + s.model) : [];
    lines.push(`- ${pool} · ${models.join(', ') || NA}`);
  }
  return lines.join('\n');
}

// Completion markers must come from this workspace's registered run. The
// operator's next stage and a phase selected for a reply are separate signals.
export function progress(result) {
  const unavailable = { summary: NA, marks: [] };
  if (result?.status === 'held') {
    const reasons = ['unenrolled-workspace', 'missing-binding', 'ambiguous-binding', 'invalid-native-input',
      'registered-read-held', 'owner-domain-held'];
    return { summary: reasons.includes(result.reason) ? 'held · ' + result.reason : NA, marks: [] };
  }
  const run = result?.projection;
  if (result?.status !== 'bound' || run?.domain !== 'production' || run.admission !== 'current-registered-run' ||
      run.authority !== 'registered-seven-stage-artifacts' || run.claimsSkillExecution !== false ||
      run.wholeLifecycleAccepted !== false || !Array.isArray(run.stages) || run.stages.length !== PHASES.length) return unavailable;
  const symbols = new Map([['passed', '✓ '], ['not-started', ''], ['held', '⏸ '], ['failed', '✗ '], ['indeterminate-no-replay', '? ']]);
  let first;
  const marks = [];
  for (const [i, row] of run.stages.entries()) {
    if (row?.stage !== PHASES[i] || !symbols.has(row.status) || (first && row.status !== 'not-started')) return unavailable;
    if (row.status !== 'passed') first ??= row;
    marks.push(symbols.get(row.status));
  }
  const status = !first ? 'stages-complete' : first.status === 'not-started' ? 'ready' : 'blocked';
  if (run.status !== status || (status === 'ready' && run.nextStage !== first.stage)) return unavailable;
  const summary = !first ? '7/7 passed · acceptance separate' :
    status === 'ready' ? 'next ' + title(first.stage) : title(first.stage) + ' · ' + first.status;
  return { summary, marks };
}

// The registered stage owner only accepts the primary checkout. Git identity
// for a linked worktree is a separate, independently verifiable observation.
export function checkoutStatus(admission, root) {
  if (admission?.status !== 'admitted' || admission.project_id !== 'cambium' ||
      admission.repository_id !== 'github:Sheshiyer/cambium' || !root || admission.execution_root !== root) return NA;
  if (admission.reason_code === 'git_verified_worktree') return 'verified worktree';
  if (admission.reason_code === 'git_exact_root') return 'verified primary';
  return NA;
}

function flowLines(flow) {
  if (!flow) return [];
  const { plan, checks, graph, github: gh } = flow;
  const numbers = rows => rows.length ? rows.map(n => '#' + n).join(', ') : 'none';
  const current = plan.aligned ? `phase ${plan.phase} · plan ${plan.plan}` : 'plan or roadmap mismatch';
  const project = Number.isSafeInteger(flow.project) ? `Project ${flow.project}` : 'Project unbound';
  const cached = flow.cache == null ? 'no fresh issue cache' : `${flow.cache} cached issue refs`;
  const source = gh?.status === 'read' ? `${gh.tracked}/${gh.open} open issues on board · ${gh.board} items` : gh?.status || cached;
  const lines = [`**Planning** · ISA ${flow.isa ? 'present' : NA} · GSD ${current} · wave ${flow.wave} · ${project} · ${source}`];
  if (gh?.status === 'read') {
    lines.push(`**Reconcile** · ${gh.boardGaps ? 'board gaps found' : 'board aligned'} · missing from board ${numbers(gh.unlisted)} · state conflicts ${numbers(gh.mismatched)} · unknown status ${numbers(gh.unknown)}`,
      `**Roadmap** · in progress ${numbers(gh.active)} · local links ${numbers(gh.linked)} · unresolved ${numbers(gh.missing)}`);
    for (const row of gh.families) {
      const state = row.status === 'read' ? `${row.open}/${row.total} children open ${numbers(row.openIds)} · missing from board ${numbers(row.missing)}` : NA;
      lines.push(`**#${row.parent}** · ${state}` + (row.parentClosed && row.open ? ' · closed parent has open children' : ''));
    }
    if (gh.dependencies === null) lines.push('**Dependencies** · refresh the handoff against the current child issues');
    else if (gh.dependencies?.length) lines.push('**Dependencies** · ' +
      gh.dependencies.map(row => `#${row.issue} follows ${numbers(row.after)}`).join(' · ') + ' · recheck owner evidence');
    const handoff = gh.handoff;
    if (handoff?.status === 'read') {
      const details = [['already listed', handoff.listed], ['closed', handoff.closed],
        ['unavailable', handoff.unavailable], ['outside request', handoff.outside]];
      lines.push([`**Hermes handoff · #${handoff.returnIssue}**`, 'Todo candidates ' + numbers(handoff.candidates),
        ...details.filter(([, ids]) => ids.length).map(([name, ids]) => name + ' ' + numbers(ids)),
        'no writes or dispatch'].join(' · '));
    } else lines.push('**Hermes handoff** · held · verify request and original issue');
    const prs = gh.prs;
    if (prs?.status === 'read') {
      lines.push([`**PR review** · ${prs.count} open`, `main ${prs.mainState} · ${prs.mainOid.slice(0, 12)}`,
        'changed or no longer open ' + numbers(prs.changed), 'new since review ' + numbers(prs.added),
        'conflicts ' + numbers(prs.conflicts), 'unresolved threads on ' + numbers(prs.unresolved),
        ...(prs.unknown.length ? ['merge state unknown ' + numbers(prs.unknown)] : [])].join(' · '));
    } else lines.push('**PR review** · unavailable');
  }
  if (checks) {
    lines.push('**Checked** · ' + Object.entries(checks).map(([name, ok]) => name + (ok ? ' ✓' : ' failed')).join(' · '));
    lines.push(graph.ok ? `**Topology** · ${graph.quests} quest arcs / ${graph.edges} dependencies · ${graph.organs} organ routes across ${graph.branches} branches · loops ${graph.read} read-only / ${graph.review} approval / ${graph.restricted} supervised` :
      '**Topology** · quest spine or organ routes unavailable or inconsistent');
    lines.push(`**Portfolio** · ${flow.portfolio.catalog} · ${flow.portfolio.status} · live tenant progress unverified`);
  }
  return lines;
}

export function renderReport(host, flags = {}) {
  const { read, route, resolveEffort } = host;
  const client = flags.client ?? 'codex';
  const source = (name, schema) => {
    const value = read('.temperance_engine/router/' + name + '.json');
    return value?.schema === 'temperance.' + schema ? value : null;
  };
  const ontology = source('phase-ontology.generated', 'phase-ontology.v1');
  const stages = source('alchemy-stage-hub-map.v4', 'alchemy-stage-hub-map.v4')?.stages;
  const combos = source('phase-combo-map', 'phase-combo-map.v2');
  const index = read('.agents/skill-clusters/skill-index.json', 4 * 1024 * 1024);
  const bound = readBinding(host, client);
  const run = progress(client === 'codex' ? host.registered : undefined);
  const preview = client !== 'codex' && flags.tier;
  const current = flags.phase ?? bound.phase ?? (client !== 'codex' ? (flags.check ? 'verify' : 'observe') : undefined);
  const steps = PHASES.map((id, i) => (run.marks[i] || '') + (id === current ? `**${title(id)}**` : title(id)));
  function describe(id, i) {
    const row = ontology?.phases?.[i];
    const stage = stages?.[i];
    const valid = row?.id === id && row.ordinal === i + 1 && row.total === 7;
    const sigil = valid && /^\p{Symbol}$/u.test(row.sigil) ? row.sigil : '';
    const phase = `${sigil} ${valid ? label(row.stage) : NA} · ${title(id)} ${i + 1}/7`.trim();
    const kosha = valid ? `${title(label(row.kosha))} (${label(row.kosha_label)})` : NA;
    const role = stage?.id === id && stage.phase_role === 'phase.' + id ? stage.phase_role : NA;
    return { phase, kosha, role, skill: recommendation(route, id, flags, index, bound) };
  }
  const rows = new Map();
  PHASES.forEach((id, i) => {
    if (flags.full || flags.check || current === id) rows.set(id, describe(id, i));
  });
  const mapped = [...rows].filter(([id, r]) => r.role !== NA && !r.phase.includes(NA) && !r.kosha.toLowerCase().includes(NA) &&
    r.skill !== NA && (!r.skill.startsWith('held') || (id === 'execute' && !flags.capability && !flags.candidate &&
      r.skill === 'held · task-specific-skill-required'))).length;
  const valid = mapped === PHASES.length;
  const row = rows.get(current);
  const heading = row ? `${row.phase} · ${row.kosha}` : 'phase unavailable';
  const entry = bound.phase ? title(bound.phase) + (bound.fallback ? ' (default)' : ' (' + bound.source + ')') : NA;
  const checkout = checkoutStatus(host.admission, host.root);
  const registered = checkout === 'verified worktree' && run.summary === 'held · unenrolled-workspace'
    ? 'held · primary checkout required' : run.summary;
  const lines = [
    `**Cambium · ${flags.phase || (current && !bound.phase) ? 'work focus · ' : ''}${heading}**`,
    steps.join(' → '),
    `**${CLIENTS[client].name}** · pool ${bound.pool || UNKNOWN} · model unknown · phase evidence ${entry} · hooks ${host.flow?.hooks || NA} · checkout ${checkout} · registered run ${registered}`,
    `**Task** · ${preview ? 'tier preview' : bound.task || NA} · ${effort(combos, preview || bound.tier, resolveEffort, host.flow)}`,
    row ? `**Advisory** · ${row.role} · ${row.skill}` : '**Advisory** · unavailable',
    ...(flags.check ? [`**Routing** · ${mapped}/7 stage lookups matched · advisory only`] : []),
    ...flowLines(host.flow),
  ];
  const compact = lines.join('  \n');
  if (!flags.full) return { markdown: compact, valid };

  const commands = source('gsd-rail-map', 'gsd-rail-map.v3')?.commands;
  const detail = [
    compact, '', '**Phase map · advisory**', '',
    '| Phase | Kosha | Role | Cluster → candidate → agent | GSD workflows |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const [id, r] of rows) {
    const gsd = names(Object.keys(commands ?? {}).filter(key => commands[key]?.stage === id ||
      (Array.isArray(commands[key]?.route_sequence) && commands[key].route_sequence.includes('phase:' + title(id)))));
    detail.push(`| ${r.phase} | ${r.kosha} | ${r.role} | ${r.skill} | ${gsd.join(', ') || (commands ? '—' : NA)} |`);
  }
  detail.push('', '**Effort and model classes · advisory**', '');
  for (const tier of ['E1', 'E2', 'E3', 'E4', 'E5']) {
    detail.push('- ' + effort(combos, tier, resolveEffort, host.flow, true));
  }
  const workflows = read('.agents/skill-clusters/workflows/registry.json', 256 * 1024)?.workflows;
  const organs = family => SYSTEM_ATLAS.organs.filter(item => item.family === family)
    .map(item => `${item.name} (${item.verb.toLowerCase()})`).join(', ');
  detail.push('', modelMap(host), '', '**Configured references · execution unverified**', '',
    `**Cambium organs** · ${organs('cambium')}  `,
    ...(client === 'codex' ? ['**Expected lifecycle** · Vestibule at startup · PromptProcessing per prompt · SecurityPipeline before tools · Nutrix on verified outcome  '] : []),
    `**Delivery workflows** · ${names(Array.isArray(workflows) && workflows.map(w => w?.id)).join(', ') || NA}  `,
    '**Planning** · GSD · **Acceptance** · ISA.md');
  return { markdown: detail.join('\n'), valid };
}

export const renderBanner = (host, flags) => renderReport(host, flags).markdown;

// Only load installed modules from the account's runtime. No server startup,
// discovery scan, transcript, global last-used model or network fallback.
async function installed({ full, client }) {
  const home = userInfo().homedir;
  const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
  const load = name => import(join(home, '.temperance_engine/router/', name + '.ts')).catch(() => ({}));
  const { readBoundedOwnerFile } = await load('bounded-owner-file.v1');
  function json(path, limit = 65536) {
    try { return JSON.parse(readBoundedOwnerFile(path, limit).toString('utf8')); }
    catch { return null; }
  }
  const read = (path, limit) => json(join(home, path), limit);
  const paths = client === 'codex' ? await import(join(home, '.codex/hooks/lib/paths.ts')).catch(() => null) : null;
  // Only use the Codex path helper when it resolves to the same home as PromptProcessing.
  const stateRoot = paths?.getPaiDir?.() === join(home, '.claude') && paths.getMemoryDir?.();
  const readState = (kind, file) => stateRoot ? json(join(stateRoot, 'STATE', kind, file)) : null;
  const { toolSkillsRoute } = await load('temperance-skills-mcp-server');
  const { resolveEffortContract } = await load('effort-contract');
  const freshSeconds = full ? (await load('hosted-combos-snapshot')).FRESH_S : undefined;
  const thread = client === 'codex' ? process.env.CODEX_THREAD_ID || process.env.CODEX_SESSION_ID : undefined;
  let registered, admission;
  const { createHandsContext, admissionForRepo } = await load('temperance-hands');
  try {
    const context = createHandsContext({ HOME: home, PATH: '/usr/bin:/bin',
      TEMPERANCE_PROJECT_ENROLLMENTS: join(home, '.temperance_engine/state/project-enrollments.v1.json') });
    admission = admissionForRepo(context, root).admission;
  } catch { /* Enrollment evidence unavailable. Never fall back to another root. */ }
  if (thread) {
    const { projectProductionRegisteredHost } = await load('registered-host-projection.v4');
    try { registered = projectProductionRegisteredHost?.({ session_id: thread, cwd: root }); }
    catch { /* Host not available for this checkout. */ }
  }
  return { read, readState, home, thread, root, now: Date.now(), registered, admission, route: toolSkillsRoute, resolveEffort: resolveEffortContract, freshSeconds };
}

if (import.meta.main) {
  let flags;
  try { flags = options(process.argv.slice(2)); }
  catch {
    console.error('Use --client codex|cursor|grok-build|antigravity, --phase <step>, --full, --check, --github, --capability <id> or --candidate <id>. Editors can preview --tier E1 through E5.');
    process.exit(2);
  }
  const host = await installed(flags);
  const bound = readBinding(host, flags.client);
  // The current tier controls automatic local work. A route preview never
  // initiates a network refresh, a skill or an external worker.
  const autoCheck = ['E3', 'E4', 'E5'].includes(bound.tier) && ['verify', 'learn'].includes(flags.phase ?? bound.phase);
  flags.check ||= autoCheck;
  const flow = await projectFlow(host, flags);
  const report = renderReport({ ...host, flow }, flags);
  console.log(report.markdown);
  if (flags.check && (!report.valid || !flow.graph.ok || !Object.values(flow.checks).every(Boolean) ||
    !flow.isa || !flow.plan.aligned)) process.exitCode = 1;
  if (flags.github && (flow.github.status !== 'read' || flow.github.prs?.status === 'unavailable' ||
    flow.github.families.some(f => f.status !== 'read'))) process.exitCode = 1;
  if (!process.exitCode && (flow.github?.gaps || (flags.github && flags.check && flow.portfolio.status !== 'pins match'))) process.exitCode = 3;
}
