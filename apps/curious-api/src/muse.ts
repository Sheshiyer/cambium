import type { CuriousDb } from "./db.ts";
import { json, sha256Hex } from "./http.ts";
import { canonical, draftAndGateHashes } from "./muse-binding.ts";
import { hasScope, type Principal } from "./tokens.ts";

export const THALIA_AGENT = "thalia";

export { canonical };

export async function chainHashes(draftBody: string, gate: unknown, approval: unknown): Promise<{ draftHash: string; gateHash: string; approvalHash: string; receiptHash: string }> {
  const { draftHash, gateHash } = await draftAndGateHashes(draftBody, gate as { id: string; draftId: string; checks: unknown });
  const approvalHash = await sha256Hex(canonical(approval));
  const receiptHash = await sha256Hex(draftHash + gateHash + approvalHash);
  return { draftHash, gateHash, approvalHash, receiptHash };
}

function readOnly(principal: Principal, method: string): Response | null {
  if (principal.agent === THALIA_AGENT && method !== "GET") return json(403, { ok: false, error: "thalia_read_only" });
  return null;
}

async function insertRow(db: CuriousDb, principal: Principal, method: string, table: string, columns: string[], values: unknown[]): Promise<Response | null> {
  const denied = readOnly(principal, method);
  if (denied) return denied;
  if (!hasScope(principal, "muse:write")) return json(403, { ok: false, error: "denied" });
  const marks = columns.map((_, index) => `?${index + 1}`).join(", ");
  await db.run(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${marks})`, values);
  return null;
}

export async function handleMuse(request: Request, db: CuriousDb, principal: Principal, now: Date): Promise<Response> {
  const url = new URL(request.url);
  const at = now.toISOString();
  if (request.method === "GET" && url.pathname === "/v1/muse/signals") {
    if (!hasScope(principal, "muse:read") && !hasScope(principal, "muse:write")) return json(403, { ok: false, error: "denied" });
    return json(200, { ok: true, signals: await db.all("SELECT id, title, body, created_at FROM signals ORDER BY id") });
  }
  if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });
  if (url.pathname === "/v1/muse/approvals") return json(405, { ok: false, error: "approvals_use_mage_endpoint" });
  const payload = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!payload) return json(400, { ok: false, error: "invalid_body" });
  if (url.pathname === "/v1/muse/signals") {
    const blocked = await insertRow(db, principal, request.method, "signals", ["id", "title", "body", "created_at"], [payload.id, payload.title, payload.body, at]);
    return blocked ?? json(201, { ok: true, id: payload.id });
  }
  if (url.pathname === "/v1/muse/problems") {
    const blocked = await insertRow(db, principal, request.method, "problems", ["id", "signal_id", "statement", "created_at"], [payload.id, payload.signalId, payload.statement, at]);
    return blocked ?? json(201, { ok: true, id: payload.id });
  }
  if (url.pathname === "/v1/muse/drafts") {
    const blocked = await insertRow(db, principal, request.method, "drafts", ["id", "problem_id", "body", "created_at"], [payload.id, payload.problemId, payload.body, at]);
    return blocked ?? json(201, { ok: true, id: payload.id });
  }
  if (url.pathname === "/v1/muse/gates") {
    const denied = readOnly(principal, request.method) ?? (hasScope(principal, "muse:write") ? null : json(403, { ok: false, error: "denied" }));
    if (denied) return denied;
    // A gate may only name a draft that already exists, so Mage's later approval
    // of that gate covers content that was there when it was approved.
    if (!(await db.get<{ id: string }>("SELECT id FROM drafts WHERE id = ?1", [payload.draftId]))) return json(409, { ok: false, error: "gate_draft_missing" });
    const blocked = await insertRow(db, principal, request.method, "gates", ["id", "draft_id", "checks", "created_at"], [payload.id, payload.draftId, JSON.stringify(payload.checks ?? []), at]);
    return blocked ?? json(201, { ok: true, id: payload.id });
  }
  if (url.pathname === "/v1/muse/receipts") {
    // Check write access before any lookup so a denied caller cannot probe ids.
    const denied = readOnly(principal, request.method) ?? (hasScope(principal, "muse:write") ? null : json(403, { ok: false, error: "denied" }));
    if (denied) return denied;
    const draft = await db.get<{ body: string }>("SELECT body FROM drafts WHERE id = ?1", [payload.draftId]);
    const gate = await db.get<{ id: string; draft_id: string; checks: string }>("SELECT id, draft_id, checks FROM gates WHERE id = ?1", [payload.gateId]);
    const approval = await db.get<{ id: string; decision: string; actor: string; gate_id: string | null; draft_id: string | null; draft_hash: string | null; gate_hash: string | null }>("SELECT id, decision, actor, gate_id, draft_id, draft_hash, gate_hash FROM approvals WHERE id = ?1", [payload.approvalId]);
    if (!draft || !gate || !approval) return json(409, { ok: false, error: "receipt_prerequisites_missing" });
    // A receipt binds one draft, its own gate, and Mage's approve decision for that gate.
    if (gate.draft_id !== payload.draftId || approval.gate_id !== gate.id || approval.draft_id !== gate.draft_id || approval.decision !== "approve") {
      return json(409, { ok: false, error: "receipt_chain_mismatch" });
    }
    // The approval carries the hashes of the stored draft and gate it covered
    // when it was given. Timestamps are not evidence: a request can be held open
    // after Mage approves and still carry an earlier time.
    const bound = await draftAndGateHashes(draft.body, { id: gate.id, draftId: gate.draft_id, checks: JSON.parse(gate.checks) });
    if (!approval.draft_hash || !approval.gate_hash || approval.draft_hash !== bound.draftHash || approval.gate_hash !== bound.gateHash) {
      return json(409, { ok: false, error: "receipt_binding_mismatch" });
    }
    const hashes = await chainHashes(draft.body, { id: gate.id, draftId: gate.draft_id, checks: JSON.parse(gate.checks) }, { id: approval.id, decision: approval.decision, actor: approval.actor });
    const blocked = await insertRow(db, principal, request.method, "receipts", ["id", "gate_id", "approval_id", "draft_hash", "gate_hash", "approval_hash", "receipt_hash", "created_at"], [payload.id, payload.gateId, payload.approvalId, hashes.draftHash, hashes.gateHash, hashes.approvalHash, hashes.receiptHash, at]);
    return blocked ?? json(201, { ok: true, id: payload.id, ...hashes });
  }
  return json(404, { ok: false, error: "not_found" });
}

