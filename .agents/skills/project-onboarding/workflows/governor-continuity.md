# Governor continuity

## Shared project pickup

Use the [existing project entrypoint](project-entrypoints.md) to resolve one
exact WorkObject. Read its current governor and checkout from the owning
project map and latest verified handoff. Check the phase, wave and client
records against that WorkObject and return each result to its mapped
governor. Keep recipients, evidence and approval receipts in the project's
private record.

For client reporting, follow the [weekly client update](scheduled-review.md#weekly-client-update).
Use the relevant verified checkpoint in the owning project handoff for a
worked pickup.

## Temperance hook mapping

Use the selected host's existing hook registry and the Temperance owner
contract in `~/.temperance_engine/docs/OWNERS.md` and
`~/.temperance_engine/docs/ROUTING.md`. Check the host's registration when
callback availability matters.

| Event | Existing owner | Governor use |
| --- | --- | --- |
| `SessionStart` | Vestibule and the boundary audio adapter | Use the brief project orientation to locate the current handoff and cached issue evidence. Resolve stale or missing sources with the project owner. |
| `UserPromptSubmit` | PromptProcessing | Bind short replies to the active goal and latest checkpoint. Carry the compact Alchemy receipt, effort and launch pool through the work. |
| `PreToolUse` | SecurityPipeline | Respect the command, path and credential checks. Resolve a blocked or uncertain effect against the original attempt and owner before considering a retry. |
| `SessionEnd` | Boundary audio on the reviewed Codex host | Save proof, disposition, successor and restart condition in the authorized handoff before ending. |
| On-demand learning | Nutrix and the owning project memory | Preserve verified learning in the project. Hindsight retention requires its own approval and matching receipt. |

ISA, GSD, Founder Gate and the original owner receipts retain acceptance,
planning and authority. Use the [scheduled review](scheduled-review.md) for
the existing automation and original occurrence.

## Pick up one goal

1. Read the active turn and latest verified checkpoint for this goal. Short replies steer it until the founder pauses or replaces it. On pause or replacement, checkpoint outstanding effects and stop advancing the old goal. Preserve the current effort and launch pool.
2. Match the WorkObject, project, host, checkout, branch, revision, working edits and intended target. Consult only linked turns or cited, scoped memory needed to recover missing intent, decisions or preferences. Check dates and superseding decisions. Keep build, environment, account, device and release approvals specific to their original scope.
3. Identify the deliverable, observable proof, ISA criterion and owner, GSD plan or issue, dependencies, remaining budget and approval limits. Read the current Founder Gate decision when required and the original owner receipts for effects. A map or chat summary supplies context. For bounded work, perform the authorized step, check the result and return it directly.

## Follow the original attempt

4. Keep the parent active through a chain. Use the [workspace map](codex-workspace.md) to match parent → child, trigger or scheduled occurrence, request, original attempt and latest verified checkpoint. Include source pin and target. Recover existing handles before opening any requested child. Give each child one outcome, proof, limits and return destination.
5. Read the matching owner below. If evidence is missing, conflicting or indeterminate, hold the affected step. Resolve the original effect with its owner before considering an authorized retry. A timeout, idle chat or absent search result leaves the effect unresolved.

| Owner | Readback |
| --- | --- |
| Native chat or research | Follow the existing agent handle or use `wait_threads` with host, thread and last cursor. Use `read_thread` for the precise turn and final item. Match them to the original parent request. |
| Temperance registered stage | Use `read-bound-registered-stages` in `router/v4-dispatch-contract-cli.ts` with the original `runRef`, `sessionId`, `workspaceIdentity` and applicable admission on private stdin. Match the sealed stage and outcome. See the host's `docs/operations/registered-stage-verification-v4.md`. |
| Cambium | Read [Founder Gate status](../../../../docs/architecture/contracts/founder-gate-cli-v1.md), signed direction, Work revision, original admission, pinned executor and receipt. For [native launch](../../../../workers/quests/src/native-launch.ts), read `POST /v1/native/launch/status` with the original `contractVersion`, `requestId` and `attemptId` under the same scope. |
| Hermes | Ask the original runner owner for stored execution status, directive, attempt, lease and attestation. Compare the receipt digest and executor acknowledgment with [terminal admission](../../../../workers/quests/src/terminal-admission.ts). An unresolved acknowledgment calls for receipt recovery. Keep execution held. |

6. Follow live work on the same handles. At each return, recheck dependencies, authority and remaining budget. Continue eligible steps until proof passes, the founder pauses or replaces the goal, or no eligible work remains. Refer disputed evidence and scope, approval, budget or release decisions to the governor with options, recommendation and exact decision needed. Continue independent work.

## Return and restart

7. Each child returns the exact receipt reference or digest, source and target, evidence and limits, remaining work and recommendation. The immediate parent reads the original, checks the binding and proof, then records its own turn or handoff reference against that receipt with disposition and next owner. On repeated input, recover the existing acknowledgment. Record disputes explicitly. ISA acceptance and executor acknowledgment each stay with their owner.
8. Before ending or transferring the chat, checkpoint the goal, proof, original attempt and receipt, pending dependency, next owner and restart condition in the matching authorized handoff. Keep native handles and links in the ignored local packet. Share portable references and reviewed facts only. Verify successor pickup before [archive](archive.md).

For a native return, use the following fields in the existing private checkpoint. Mark inapplicable fields explicitly. Missing required evidence stays open.

```text
Goal / WorkObject / checkout pin / target / ISA or proof / GSD item
Effort / pool / budget / approval limits
Parent / child / trigger / request / original attempt / checkpoint
Owner receipt or exact final item / checks / limits / remaining work / recommendation
Parent acknowledgment reference / exact receipt / disposition
Dependency / next owner / restart condition
```
