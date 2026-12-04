import type { CuriousDb } from "./db.ts";
import { sha256Hex } from "./http.ts";

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => canonical(item)).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export interface StoredGate {
  id: string;
  draft_id: string;
  checks: string;
}

export async function draftAndGateHashes(draftBody: string, gate: { id: string; draftId: string; checks: unknown }): Promise<{ draftHash: string; gateHash: string }> {
  const draftHash = await sha256Hex(draftBody);
  const gateHash = await sha256Hex(canonical(gate) + draftHash);
  return { draftHash, gateHash };
}

export type StoredBinding =
  | { ok: true; draftId: string; draftHash: string; gateHash: string }
  | { ok: false; error: "approval_draft_required" | "approval_gate_missing" | "approval_draft_missing" | "approval_draft_mismatch" };

/**
 * Resolves the stored gate and draft an approval names and hashes them as they
 * are now. Both must already exist and the gate must belong to that draft, so
 * an approval can only ever cover content that was persisted before it.
 */
export async function bindStoredGate(db: CuriousDb, gateId: string, draftId: unknown): Promise<StoredBinding> {
  if (typeof draftId !== "string" || !draftId) return { ok: false, error: "approval_draft_required" };
  const gate = await db.get<StoredGate>("SELECT id, draft_id, checks FROM gates WHERE id = ?1", [gateId]);
  if (!gate) return { ok: false, error: "approval_gate_missing" };
  if (gate.draft_id !== draftId) return { ok: false, error: "approval_draft_mismatch" };
  const draft = await db.get<{ body: string }>("SELECT body FROM drafts WHERE id = ?1", [draftId]);
  if (!draft) return { ok: false, error: "approval_draft_missing" };
  const hashes = await draftAndGateHashes(draft.body, { id: gate.id, draftId: gate.draft_id, checks: JSON.parse(gate.checks) });
  return { ok: true, draftId, ...hashes };
}
