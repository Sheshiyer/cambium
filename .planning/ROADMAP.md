# Roadmap: Cambium

## Overview

Cambium's v0.4 milestone established canonical doctrine anchors, deterministic read-only intent and flow projections, documentation stewardship, and safety validation without creating another planning or operational writer. Milestone v0.5 now consolidates production Cloudflare authority in Thoughtseed Labs while keeping 9d9d read-only until exact reconciliation and retirement gates pass.

## Milestones

- ✅ **v0.3 Managerial Control Loop** — Phases 1–2 shipped 2026-08-17 ([archive](./milestones/v0.3-ROADMAP.md))
- ✅ **v0.4 Cambium Infinite-Game Doctrine and Intent Graph** — Phases 3–7 shipped 2026-08-29 ([archive](./milestones/v0.4-ROADMAP.md))
- 🚧 **v0.5 Thoughtseed Labs Consolidation and Governed 9d9d Retirement** — Phases 8–10 active

## Phases

### v0.5 Thoughtseed Labs Consolidation and Governed 9d9d Retirement

<details>
<summary>✅ v0.3 Managerial Control Loop (Phases 1–2) — SHIPPED 2026-08-17</summary>

- [x] **Phase 1: D1-Leased Service-Agreement Draft** — Proved one replay-safe synthetic service-agreement flow through durable artifact readback.
- [x] **Phase 2: Telegram Operator Intake** — Exposed the bounded flow through feature-gated Telegram intake and redacted status readback.

</details>

<details open>
<summary>🚧 v0.5 Thoughtseed Labs Consolidation and Governed 9d9d Retirement (Phases 8–10) — ACTIVE</summary>

- [x] **Phase 8: Labs Authority and Profile Safety** — Made `thoughtseed-labs` the fail-closed production profile, mapped every Cloudflare primitive, and kept `9d9d` read-only.
- [ ] **Phase 9: Source Inventory and Classification** — Obtain exact authenticated source keys and digests, then classify every delta without copying.
- [ ] **Phase 10: Allowlisted Reconciliation and Retirement** — Copy only approved keys, verify parity, observe rollback, and retire through a separate gate.

### Phase 9: Source Inventory and Classification

**Goal:** Authenticated read-only inventory captures exact R2 metadata and content digests for approved prefixes, then classifies source/target deltas without copying data.

**Depends on:** Phase 8

**Requirements:** INV-01, CLASS-01

### Phase 10: Allowlisted Reconciliation and Retirement

**Goal:** Copy only founder-approved source-only keys from Phase 9 success evidence, prove Labs parity with zero source writers and zero source traffic, then retire legacy resources only after a separate rollback window and destructive gate.

**Depends on:** Phase 9

**Requirements:** COPY-01, PARITY-01, RETIRE-01

**Plans:** `10-01` copy allowlist, `10-02` parity observation, `10-03` dual-gate retirement — all held; no Cloudflare mutation is authorized by planning alone.

</details>

<details>
<summary>✅ v0.4 Cambium Infinite-Game Doctrine and Intent Graph (Phases 3–7) — SHIPPED 2026-08-29</summary>

- [x] **Phase 3: Canonical Infinite-Game Anchors** — Established one enduring Vision and one renewable Mission with explicit authority boundaries.
- [x] **Phase 4: Provenance-Preserving Intent Graph** — Published a deterministic, read-only graph with provenance and foldback protection.
- [x] **Phase 5: Ralph and Temperance Flow Projection** — Derived one dependency-safe action or a fail-closed stop without another writer.
- [x] **Phase 6: Documentation Stewardship** — Added source-backed lifecycle classification and direct-owner navigation.
- [x] **Phase 7: Deterministic Safety and Handoff** — Enforced authority, freshness, privacy, and reviewed-continuation checks.

<details>
<summary>Source-compatible archived goal selectors</summary>

### Phase 3: Canonical Infinite-Game Anchors

**Goal**: Maintainers share one enduring vision and one renewable mission, with explicit authority and terminology boundaries.

### Phase 4: Provenance-Preserving Intent Graph

**Goal**: Operators can inspect a deterministic intent graph whose references preserve authority from enduring purpose through verified learning.

</details>

</details>

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. D1-Leased Service-Agreement Draft | v0.3 | 1/1 | Complete | 2026-07-17 |
| 2. Telegram Operator Intake | v0.3 | 1/1 | Complete | 2026-07-17 |
| 3. Canonical Infinite-Game Anchors | v0.4 | 2/2 | Complete | 2026-08-17 |
| 4. Provenance-Preserving Intent Graph | v0.4 | 4/4 | Complete | 2026-08-18 |
| 5. Ralph and Temperance Flow Projection | v0.4 | 3/3 | Complete | 2026-08-19 |
| 6. Documentation Stewardship | v0.4 | 4/4 | Complete | 2026-08-20 |
| 7. Deterministic Safety and Handoff | v0.4 | 3/3 | Verified | 2026-08-22 |
| 8. Labs Authority and Profile Safety | v0.5 | 1/1 | Verified | 2026-08-31 |
| 9. Source Inventory and Classification | v0.5 | 0/1 | Planned; authenticated inventory held | — |
| 10. Allowlisted Reconciliation and Retirement | v0.5 | 0/3 | Planned; held pending Phase 9 success | — |

## Next

The Phase 9 plan is present at `phases/09-source-inventory-and-classification/09-01-PLAN.md`. Implement Task 1 and complete its synthetic verification, review the reconciliation record, then stop at the authenticated-read checkpoint. Source integration does not satisfy INV-01/CLASS-01.

Phase 10 plans are present at `phases/10-allowlisted-reconciliation-and-retirement/` (`10-01` COPY-01, `10-02` PARITY-01, `10-03` RETIRE-01). They refuse key allowlists and Cloudflare mutation until a Phase 9 success receipt exists. Do not execute Phase 10 copy, parity, or retirement from this planning packet. Cloudflare mutation, source-object transfer, parity, retirement, and release remain distinct later operations.

## GitHub roadmap

[Project 14](https://github.com/users/Sheshiyer/projects/14) tracks the human
roadmap. [Independent acceptance](https://github.com/Sheshiyer/cambium/issues/458)
owns the breakdown for the handoff review. Follow its child issues for current
dependencies and evidence. Codex returns results on the original work reference.
Hermes reconciles the issue and board. Dots handles exceptions. This cross-link
leaves the Phase 9 sequence and ISA acceptance criteria unchanged.

## 2026-09-27 source convergence

Local source work combines messaging readiness, read-only Plexus graph references, learning doctrine, Iverif draft composition/GTM contracts, website intake, mail MCP, visual provenance, and the reviewed system field guide. See [branch reconciliation](./RECONCILIATION-2026-09-27.md) for integrated, superseded, and held lineages. v0.5 remains active with Phase 9/10 external evidence incomplete.
