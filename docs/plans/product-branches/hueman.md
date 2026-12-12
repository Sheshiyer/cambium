---
schema: cambium.product_branch_packet.v1
product_id: hueman
canonical_work_id: sapling:hueman
identity_scope: canonical-work-object
branch_kind: product
name: Hueman
role: Mac display comfort app, proof-only inside Cambium
promotion_state: proof-only
current_gate: Verify Hueman release and site evidence before making public claims.
packet_owner: cambium
---

# Hueman

Use the [Hueman source repository](https://github.com/Sheshiyer/hueman) for source review.
The website and published download remain unverified.

The [app owner’s rename record](https://github.com/Sheshiyer/hueman/blob/e7afc3e4d217e1907238d5291bfe772b4336ffe0/.planning/STATE.md)
confirms the Hueman name, version 2.0.0 source and day-arc icon on 5 December
2026. The [app README](https://github.com/Sheshiyer/hueman/blob/e7afc3e4d217e1907238d5291bfe772b4336ffe0/README.md)
describes release requirements. Product identity is the only change carried
forward from the former name. Old receipts, listing dates and site claims
stay bound to the product version they describe.

## Product Seed

| Field | Value |
| --- | --- |
| product_id | `hueman` |
| branch_kind | product |
| one_sentence_seed | A macOS menu bar app that adjusts display color through the day. |
| founder_intent | Keep the renamed app visible while preserving the original evidence. |
| target_customer | People working long hours on one or more Mac displays. |
| pain_or_desire | Adjust screen comfort as ambient light changes. |
| offer | Hueman for macOS. The GitHub repository provides the app source. |
| survival_metric | Verify a public download against the correct release. |
| better_than_survival_metric | Confirm that the approved home links to the same build. |
| GTM_channel | GitHub releases and an owner-confirmed website. |
| constraints | Treat earlier site, listing and film evidence as historical. |
| third_party_apps | GitHub, Apple, site hosting and Product Hunt. |
| autonomy_boundary | Review evidence locally. Publishing, release and listing changes need separate approval. |
| approvals | The founder owns name, release, site and listing changes. |

## Organ Routing

| Organ | Owner | Input | Output | Proof Path | Current Gate | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Genesis | Product owner | Hueman source | Product identity | Sheshiyer/hueman at e7afc3e | Rename verified | complete |
| Taste | Design owner | Brand kit and day-arc icon | Site comparison | App README and approved site | Confirm public home | pending |
| Hands | App maintainer | Release artifacts | Distribution readback | GitHub release and Apple verification | Verify build | pending |
| Will | Founder | Site and listing evidence | One publication decision | Owner decision | No launch approval | blocked |
| Cortex | Cambium | Earlier product proof and rename | Continuity record | Evidence Ledger | Keep old receipts intact | complete |
| Hermes | Handoff owner | Original reference | Status readback | Original task | No execution request | pending |
| Garden | Reviewer | Verified change | Next proof review | Proof Foldback | On demand | pending |

## Variable Contract Payload

| Group | Current Source | Status |
| --- | --- | --- |
| `brand_system` | Hueman brand kit | Source verified |
| `copy_system` | App README | Source verified |
| `visual_system` | Day-arc icon | Source verified |
| `section_plan` | Approved product home | Awaiting site readback |
| `interaction_plan` | Release link and install | Awaiting release proof |
| `acceptance_checks` | Source name, published build and matching home | Partial |

## Adapter / Service Map

| Provider / Route | Inputs | Outputs | Failure Modes | Tenant Mapping | Privacy Boundary |
| --- | --- | --- | --- | --- | --- |
| GitHub app | `Sheshiyer/hueman` | Source and published release metadata | A source version alone cannot prove a release | none | Public metadata only |
| Website | Approved home | Name and download match | Old branding or unknown operator | none | No site writes |
| Product Hunt | Owner-confirmed listing | Current status | Prior schedule is historical | none | No listing edits |

## Evidence Ledger

| Status | Evidence |
| --- | --- |
| verified | Owner rename and source on [5 December](https://github.com/Sheshiyer/hueman/commit/e7afc3e4d217e1907238d5291bfe772b4336ffe0). |
| verified | The branch packet and display record use `sapling:hueman`. |
| pending | The app repository listed no releases on 12 December 2026. Confirm the published artifact and website with the app owner. |
| no-signal | No current listing, film visibility, tenant registration or runtime approval follows from the rename. |

## Gate Ledger

| Gate | Status | Required Proof |
| --- | --- | --- |
| Human approvals | pending | A separate owner decision for any public edit. |
| Release | pending | A versioned published asset and its verification result. |
| Product Hunt | blocked | Confirm current listing identity and state before proposing a change. |
| Public claims | blocked | Verify the current site, film and release independently. |
| Credentials | blocked | Keep credentials outside this packet. |

## Quest Queue

| quest_id | title | status |
| --- | --- | --- |
| hueman-source | Confirm the renamed app and source | complete |
| hueman-release | Verify one published Hueman build | pending |
| hueman-home | Compare the approved home with the published build | blocked |

Current frontier is evidence for the named release. Garden runs on demand.
Cortex retains the original product proof separately from the rename.

## Loop Control Inputs

| loop_id | title | cadence | objective | metric | boundary_color | one_change_rule | state_file | stop_rule | model_route | proof_required |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| hueman-launch-loop | Hueman distribution review | on demand | Match one public release to the approved home | One matching release and link | yellow | Propose exactly one correction | .operator/branch-loops/hueman-launch-loop.md | Stop on missing proof or before publication | existing review workflow | Versioned artifact and current site readback |

## Branch Story Controls

| Control | Value |
| --- | --- |
| arc_title | Hueman release verification |
| vision | Keep product identity and distribution evidence consistent. |
| icp | Mac users working across displays. |
| current_frontier | Verify the release artifact and current website. |
| narrative_voice | Use the product’s current name and describe observed behavior. |
| anti_claims | No implied notarization, launch, listing schedule or site migration. |

## Mission Control Inputs

| mission_id | title | type | owner | gate | proof_required | dispatch_target |
| --- | --- | --- | --- | --- | --- | --- |
| hueman-source | Confirm the Hueman identity | proof | founder | Source verification | Rename commit | cambium |
| hueman-release | Verify current distribution | proof | app maintainer | Release evidence | Artifact and notarization readback | cambium |
| hueman-home | Check the approved website | proof | site owner | Release evidence | Site and version match | cambium |

## KPI Control Inputs

| kpi_id | label | survival | better_than_survival | source | current_state |
| --- | --- | --- | --- | --- | --- |
| hueman-download | Public download | Verified release | Approved site points to the same asset | GitHub release | pending |

## Policy / Permission Inputs

| permission | status | required_approval | failure_mode |
| --- | --- | --- | --- |
| source review | approved | Read-only rename request | No change to external state |
| publication | blocked | Explicit release or site decision | Stop before external action |

## Dispatch Inputs

| route | payload_hint | allowed_when | blocked_when |
| --- | --- | --- | --- |
| cambium-bridge-assignment | Hueman proof reference | Review requested | Request would mutate a product or tenant |
| hermes-topic-assignment | Original work reference | Exact owner-approved assignment | Reference missing or stale |

## Proof Foldback

| proof_id | source_path | validates | promotes |
| --- | --- | --- | --- |
| hueman-name | Sheshiyer/hueman at e7afc3e | Product name and repository | Proof only |
| hueman-build | GitHub release readback | Version and artifact | Review after verification only |

## Promotion Rule

Hueman remains proof-only. The ladder is proof-only -> supervised branch -> autonomous branch.
A rename grants no schedule, deployment, goal graph write or execution authority.
