# Temperance project rail

The portable project identity and GitHub Project pointer live in
`project.json`. Run the commands from the Cambium root. The installed host
checks enrollment against the actual checkout.

## Two layers

| Layer | Location | Owns |
|---|---|---|
| **Host TE** | `~/.temperance_engine`, `~/.config/opencode` | Lifecycle, effort, launch pool, routing and budgets |
| **Project rail** | `.temperance/`, `.planning/`, `ISA.md`, `AGENTS.md` | What work is next, acceptance, agent contract |

Codex retains its native model. CLI launches use `noesis-a` by default.
The fleet identifier `noesis-execute` remains a compatibility alias for
the existing owner tools. A phase transition keeps the launch pool.

## Commands

```bash
npm run --silent codex:banner
npm run --silent codex:check
npm run --silent codex:reconcile
npm run --silent cambium -- --client cursor --phase verify --check
npm run --silent cambium -- --client antigravity --phase verify --check
```

See [PROJECT.md](../PROJECT.md#shared-cambium-banner) for evidence and exit codes.
Keep generated waves local. The host verifies their checkout, age and source
fingerprints. Only the swarm control ledger claims execution approval.
