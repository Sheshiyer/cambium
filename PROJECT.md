# Cambium

## Packet status

This is the canonical project entry point for the `cambium`
repository. This packet is **reviewed-held** — reviewed from registry,
repository, and owner approval evidence. No path move, registry write,
session migration, or provider change is implied by this packet.

## Registry evidence

- Portfolio: `thoughtseed`
- Repository: `cambium`
- Registry WorkObject: `sapling:cambium` (`Cambium`, kind: sapling)
- GitHub: `Sheshiyer/cambium` (identity_status: verified, portfolio-catalog-authority)
- Knowledge authority: `00-meta/entity-registry.md`
- Current pickup: `.planning/HANDOFF.json`; history: `.project/HANDOFF.md`

## Authority and pickup

Codex is the default interactive governor for this repository. Antigravity,
Cursor (Grok Build), Claude, OpenCode and Kimi share the bounded files listed in
`.project/project.yaml`. OmniRoute may route model calls beneath that
control rail; it does not own project identity, repository history, native
sessions, or vault knowledge.

Read `AGENTS.md`, `CLAUDE.md`, `.project/CONTEXT.md`, and only the first
12 lines of `.project/HANDOFF.md` before changing the repository. Follow
the bounded pickup below. Native client sessions, Paseo workspaces,
provider stores, and credentials are intentionally outside this packet.

### Bounded session pickup

Use the existing `.planning/HANDOFF.json` for current pickup. Paths in
the project packet are references, not a request to preload every file.
Start with the root summary and continuation names:

```bash
python3 - <<'PY'
import json
with open('.planning/HANDOFF.json') as source:
    handoff = json.load(source)
fields = ('updated', 'status', 'active_task', 'next_action', 'next_command')
print(json.dumps({key: handoff.get(key) for key in fields}, indent=2))
print('continuations:', ', '.join(handoff.get('continuations', {})))
PY
```

Then print only the continuation matching the user's task. Follow its
owning handoff or proof only as needed to establish status, holds and the
next safe action; other streams remain unloaded. Hash a cited artifact
without printing its body, and select needed JSON fields or source ranges.
Use ISA/GSD for the relevant acceptance or planning question. A handoff
pointer or proposed command does not authorize execution. If structured
state or local proof is missing, stale or conflicting, report that limit.

`.project/HANDOFF.md` preserves historical checkpoints. Do not `cat` it,
read it in full, or load it into startup context. For a specific missing
fact, locate a matching heading with bounded `rg -n` output and read only
that section with `sed -n`; expand further only when that fact requires it.
If no continuation matches, show the available names and report the gap
rather than scanning all history. Record future pickup state in the existing
structured continuation and retain only a bounded historical checkpoint.

### Canonical doctrine anchors

| Anchor | Path | Authority |
|---|---|---|
| Enduring Vision | [`VISION.md`](./VISION.md) | Canonical near-invariant doctrine |
| Current Repository Mission | [`MISSION.md`](./MISSION.md) | Canonical renewable doctrine horizon |

The root anchors own doctrine only. [`ISA.md`](./ISA.md) owns approved goals and acceptance; GSD under [`.planning/`](./.planning/) owns finite planning state. Supporting and generated surfaces link to those authorities rather than copying them.

### Doctrine & planning maps (additive indexes)

| Map | Path |
|---|---|
| Root doctrine catalog | [`docs/doctrine/README.md`](./docs/doctrine/README.md) |
| Docs discovery index | [`docs/README.md`](./docs/README.md) |
| On-demand documentation inventory | [`docs/architecture/contracts/documentation-inventory-v1.md`](./docs/architecture/contracts/documentation-inventory-v1.md) |
| Lifecycle (current vs historical) | [`docs/LIFECYCLE.md`](./docs/LIFECYCLE.md) |
| GSD `.planning/` map | [`.planning/README.md`](./.planning/README.md) |
| Loops → graphs (quests) | [`docs/architecture/loops-to-graphs.md`](./docs/architecture/loops-to-graphs.md) |

## Local commands

```bash
npm install
npm run test
```

`npm run test` is the current deterministic verification
command.

### Shared Cambium banner

Open this worktree as the project root. [AGENTS.md](./AGENTS.md) is the
shared instruction file for [Codex](https://developers.openai.com/codex/guides/agents-md/),
[Antigravity](https://antigravity.google/docs/rules/) and
[Cursor / Grok Build](https://docs.grok.com/build/agents-window/rules).
All three use the same Bun renderer, project snapshot in dry mode, phase map,
ISA, GSD plan and roadmap. No command here claims work or starts a model,
skill, worker or scheduled task.

Use the command for the current client. These local checks report project
readiness. Confirm actual rule pickup in a new conversation separately.

```bash
npm run --silent cambium -- --client codex --phase verify --check
npm run --silent cambium -- --client antigravity --phase verify --check
npm run --silent cambium -- --client cursor --phase verify --check
```

`grok-build` is an alias for the Cursor editor. The separate Grok terminal
has its own lifecycle. Codex reads its exact thread and checkout. Cursor
compares its own hook profile. Antigravity uses project instructions alone.
The editor commands never read the Codex thread or borrow its thread limits.
If the editor supplied a tier, `--tier E1` through `--tier E5` preview its
effort and review requirements. Without verified client concurrency, parallel
work stays at zero. Missing hooks, credentials or session evidence stay visible.

If Antigravity reports excluded skills, preview `node scripts/antigravity-skills.mjs`
from this checkout. On a host with the managed Alchemy selection, add `--write`
to create an ignored [discovery manifest](https://antigravity.google/docs/customization-discovery/)
at `.agents/skills.json`. It defers shared skills outside the current selection
while keeping project skills and the originals available. It leaves other
clients and plugins alone and refuses to replace a different manifest.
Reopen Cambium in Project Settings and check the customization totals before
starting a new conversation. To undo or refresh, move the generated file
aside, then rerun the command if needed.

Omit `--check` for the compact reply. Add `--github` to reconcile on request.
The existing Codex commands remain available.

```bash
npm run --silent codex:banner -- --full
npm run --silent codex:check -- --phase verify
npm run --silent codex:reconcile
```

`--phase` describes the work in the reply. The live phase and registered
run stay visible separately. `--full` adds installed role and workflow maps.
Execute accepts `--capability git.read` or `--candidate` with an exact skill
ID for advisory membership lookup. E1–E3 normally stay in one session. E4
adds independent review. E5 can split a verified wave up to the smaller
of the host and project limits, with isolated worktrees and later review.
The tier never selects the serving model.

`--check` runs the Intent Graph, historical Flow, System Atlas and
Ecosystem Graph checks. It also validates the branch packets, quest dependency
spine and organ routes and counts loop boundaries. Bound E3–E5 Codex replies
in Verify and Learn run these checks automatically. Live tenant
progress requires a scoped receipt. `npm run branch-loops:check` reads the
loop library. Use `branch-loops:write` only to export a local index.

`--github` adds authenticated GitHub CLI reads for the bound repository,
its private Project and up to three explicit roots in the GitHub roadmap
section of `.planning/ROADMAP.md`. It compares issue state, board columns
and child coverage. It matches the dependency map to the current child
list and reads `hermes_handoff` in the Cambium banner
continuation of `.planning/HANDOFF.json`. Only requested open issues still
missing from the board appear as Todo candidates. New gaps, closed issues
and existing rows stay separate. A missing or closed return issue holds the
proposal. The linked PR review compares heads, base revisions, stack targets
and file counts and reports unresolved threads and conflicts. The saved
`pr_review.main` is the review baseline. A later squash needs no handoff edit
when live `main` descends from that baseline and the checkout contains the
live tip. The command prints the observed revision and checks ancestry locally.
If history is missing, fetch it and update the checkout before retrying.
An advance never renews approval or clears changes to the reviewed stack.
This command neither sends messages nor writes to GitHub.
Partial reads stay unavailable. Both checks display
portfolio pin drift separately from graph validity. Exit 0 means the requested
checks passed, 1 means a failed check or incomplete read, 2 means invalid
arguments, and 3 reports board, handoff, PR or portfolio gaps during
reconciliation. A new draft can change the PR list while the board remains
aligned. A listed issue never reappears as a new Todo candidate on that read.
Hermes owns board updates.

## Graph and sapling tooling

The repository-owned [sapling skill](.agents/skills/sapling-lifecycle/SKILL.md)
reuses the existing workflow owners. These are manually invoked source tools:

```bash
npm run sapling -- review temperance
npm run sapling:hooks
npm run department:owner-read:test
npm run proof:field-atlas
npm run proof:field-atlas -- --write-canonical
npm run proof:field-atlas:check -- --json
```

Use [OWNER-READERS.md](docs/plans/department-pilot/OWNER-READERS.md) for the
explicit owner-reader inputs and held GSD/release gates. Hook discovery is not
callback acceptance. Field Atlas captures default to ignored review output. Explicit canonical
source publication requires unchanged clean source and preserves the previous
artifact directory before replacement. The [current3Dproof contract](docs/visual/field-atlas-viewport-proof.md)
retains the original47assertion identities and a strict operational release gate.
Source/layout evidence grants no live/device acceptance or deployment. No hook or
cadence is installed.
