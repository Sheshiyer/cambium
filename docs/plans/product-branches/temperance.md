---
schema: cambium.product_branch_packet.v1
product_id: temperance
canonical_work_id: sapling:temperance
identity_scope: canonical-work-object
branch_kind: product
name: Temperance Engine
role: Client- and flow-agnostic AI operator system, proof-only inside Cambium
promotion_state: proof-only
current_gate: Verify public-engine acceptance and the current listing before proposing any launch change.
packet_owner: cambium
---

# Temperance Engine

Use the [existing launch record](../../../.agents/skills/sapling-lifecycle/references/temperance-draft.md) as dated evidence. The current listing state needs a fresh owner readback. Noesis acceptance is separate.

## Product Seed

| Field | Value |
| --- | --- |
| product_id | `temperance` |
| branch_kind | product |
| one_sentence_seed | A shared operating layer for AI coding tools. |
| founder_intent | Carry project context and verification across clients. |
| target_customer | People working across coding tools. |
| pain_or_desire | Keep the same project boundaries across sessions. |
| offer | A configurable local runtime with guided onboarding. |
| survival_metric | One attributable check on a clean host. |
| better_than_survival_metric | Reproduce verification on a second client. |
| GTM_channel | Public repository and owner-managed listing. |
| constraints | Retain public-engine acceptance and launch holds. |
| third_party_apps | GitHub and Product Hunt. |
| autonomy_boundary | Check one source on request and stop before changes. |
| approvals | The owner controls release and listing decisions. |

## Organ Routing

| Organ | Owner | Input | Output | Proof Path | Current Gate | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Genesis | Product owner | Source record | Product identity | Launch record | Confirm source | pending |
| Taste | Designer | Draft | Copy comparison | Existing draft | Read only | pending |
| Hands | Maintainer | Engine build | Acceptance evidence | Clean-host readback | Verify public engine | pending |
| Will | Founder | Acceptance and listing | Launch decision | Owner record | Publication held | blocked |
| Cortex | Cambium | Original reference | Evidence link | Evidence Ledger | Preserve source | pending |
| Hermes | Handoff owner | Review result | Acknowledgement | Original issue | No dispatch requested | pending |
| Garden | Reviewer | One observation | Review result | Proof Foldback | On demand | pending |

## Variable Contract Payload

| Group | Current Source | Status |
| --- | --- | --- |
| `brand_system` | Temperance Engine | Historical |
| `copy_system` | Draft copy | Check against original |
| `visual_system` | Existing widget | Needs readback |
| `section_plan` | Public repository | Needs readback |
| `interaction_plan` | Guided onboarding | Needs verification |
| `acceptance_checks` | Clean-host proof and listing readback | Pending |

## Adapter / Service Map

| Provider / Route | Inputs | Outputs | Failure Modes | Tenant Mapping | Privacy Boundary |
| --- | --- | --- | --- | --- | --- |
| GitHub | Engine source | Reviewed revision | Missing evidence | none | Public references |
| Product Hunt | Owner readback | Listing status | Historical state only | none | No account or listing edits |

## Evidence Ledger

| Status | Evidence |
| --- | --- |
| historical | The November review recorded a missing return-to-draft control. |
| pending | Recheck the existing listing before drawing a conclusion about its current status. |

## Gate Ledger

| Gate | Status | Required Proof |
| --- | --- | --- |
| Human approvals | pending | Separate owner approval for changes. |
| Public engine | pending | Clean-host acceptance evidence. |
| Product Hunt | blocked | Current listing readback and accepted public engine. |
| Credentials | blocked | Keep credentials outside Cambium. |

## Quest Queue

| quest_id | title | status |
| --- | --- | --- |
| temperance-draft-proof | Verify one draft or graph observation | pending |

## Loop Control Inputs

| loop_id | title | cadence | objective | metric | boundary_color | one_change_rule | state_file | stop_rule | model_route | proof_required |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| temperance-draft-proof-review | Temperance manual draft-proof review | manual, one selected round only | Review one draft, widget or graph proof while preserving launch and milestone holds. | Exactly one observation is verified or one concrete blocker is recorded. | yellow | Select exactly one proof question. | .operator/branch-loops/temperance-draft-proof-review.md | Stop after that one observation, on an uncertain external result, or before an unapproved action. | Resolve the current read/verify lane from the owning host. | Attributable original-source readback, terminal graph result, or explicit blocked-state evidence. |

## Branch Story Controls

| Control | Value |
| --- | --- |
| arc_title | Temperance draft review |
| vision | Keep source evidence verifiable across clients. |
| icp | People using multiple coding tools. |
| current_frontier | Verify one source or record a blocker. |
| narrative_voice | Report only observed results. |
| anti_claims | No inferred launch, provider access or deployment. |

## Mission Control Inputs

| mission_id | title | type | owner | gate | proof_required | dispatch_target |
| --- | --- | --- | --- | --- | --- | --- |
| temperance-draft-proof | Verify one observation | proof | product owner | Read only | Original source | cambium |

## KPI Control Inputs

| kpi_id | label | survival | better_than_survival | source | current_state |
| --- | --- | --- | --- | --- | --- |
| temperance-readback | Observations verified | One observation | Reproducible readback | Original source | pending |

## Policy / Permission Inputs

| permission | status | required_approval | failure_mode |
| --- | --- | --- | --- |
| source review | pending | One requested read | Stop on missing evidence |
| publication | blocked | Separate owner decision | Stop before changes |

## Dispatch Inputs

| route | payload_hint | allowed_when | blocked_when |
| --- | --- | --- | --- |
| cambium-bridge-assignment | One proof reference | Requested review | Changes required |
| hermes-topic-assignment | Original issue | Exact approved assignment | Reference missing or stale |

## Proof Foldback

| proof_id | source_path | validates | promotes |
| --- | --- | --- | --- |
| temperance-draft-proof | .agents/skills/sapling-lifecycle/references/temperance-draft.md | Historical launch boundary | Proof only |

## Promotion Rule

Temperance remains proof-only. The ladder is proof-only -> supervised branch -> autonomous branch. Current proof and an owner decision are required for promotion.
