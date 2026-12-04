import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Deps } from "./deps.ts";
import { chainHashes } from "./muse.ts";
import { DEFAULT_EXPORT_ROOT, exportFiles, importHistoricalFiles, parseLedger } from "./provenance.ts";
import { route, type WorkerEnv } from "./router.ts";
import { createTestAccess } from "./testing/access-keys.ts";
import { memoryDb } from "./testing/memory-db.ts";
import { installIssuerCredential } from "./tokens.ts";

const NOW = new Date("2026-11-17T00:00:00.000Z");
const ISSUER = "issuer-token-under-test";
const MAGE = "mage@example.invalid";

let sequence = 400;
function deps(db: Awaited<ReturnType<typeof memoryDb>>): Deps {
  return {
    now: () => NOW,
    fetch: globalThis.fetch.bind(globalThis),
    db,
    randomBytes(size) {
      sequence += 1;
      return Uint8Array.from({ length: size }, (_, index) => (sequence * 19 + index) % 256);
    },
  };
}

async function agentToken(db: Awaited<ReturnType<typeof memoryDb>>, agent: string, scopes: string[]) {
  await installIssuerCredential(db, ISSUER, NOW.toISOString());
  const response = await route(new Request("http://127.0.0.1/v1/tokens/issue", {
    method: "POST",
    headers: { authorization: `Bearer ${ISSUER}`, "x-curious-agent": "aletheios", "content-type": "application/json" },
    body: JSON.stringify({ agent, scopes }),
  }), {}, deps(db));
  assert.equal(response.status, 201);
  return (await response.json() as { token: string }).token;
}

test("Thalia is read-only and muse approvals are not a writable route", async () => {
  const db = await memoryDb();
  const token = await agentToken(db, "thalia", ["muse:read", "muse:write"]);
  const headers = { authorization: `Bearer ${token}`, "x-curious-agent": "thalia", "content-type": "application/json" };
  const denied = await route(new Request("http://127.0.0.1/v1/muse/signals", {
    method: "POST",
    headers,
    body: JSON.stringify({ id: "sig-thalia", title: "No", body: "No" }),
  }), {}, deps(db));
  assert.equal(denied.status, 403);
  const missing = await route(new Request("http://127.0.0.1/v1/muse/approvals", {
    method: "POST",
    headers,
    body: JSON.stringify({ decision: "approve" }),
  }), {}, deps(db));
  assert.equal(missing.status, 405);
  assert.equal(await db.get("SELECT id FROM approvals"), null);
  assert.equal(await db.get("SELECT id FROM signals"), null);
});

test("a worked draft, gate, and receipt keep their hashes, and historical approvals stay events", async () => {
  const db = await memoryDb();
  const token = await agentToken(db, "composer", ["muse:write", "muse:read"]);
  const headers = { authorization: `Bearer ${token}`, "x-curious-agent": "composer", "content-type": "application/json" };
  const post = async (pathName: string, body: unknown) => route(new Request(`http://127.0.0.1${pathName}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  }), {}, deps(db));
  assert.equal((await post("/v1/muse/signals", { id: "sig-fixture", title: "Fixture signal", body: "A fixture signal" })).status, 201);
  assert.equal((await post("/v1/muse/problems", { id: "prob-fixture", signalId: "sig-fixture", statement: "Fixture problem" })).status, 201);
  const draftBody = "Fixture draft body";
  assert.equal((await post("/v1/muse/drafts", { id: "draft-fixture", problemId: "prob-fixture", body: draftBody })).status, 201);
  assert.equal((await post("/v1/muse/gates", { id: "gate-fixture", draftId: "draft-fixture", checks: ["reviewed"] })).status, 201);

  const access = await createTestAccess(NOW);
  const env: WorkerEnv = { MAGE_ACCESS_IDENTITY: MAGE, ...access.env };
  const approved = await route(new Request("http://127.0.0.1/v1/approve", {
    method: "POST",
    headers: { "cf-access-jwt-assertion": await access.sign({ email: MAGE }), "content-type": "application/json" },
    body: JSON.stringify({ decision: "approve", draftId: "draft-fixture", gateId: "gate-fixture", note: "fixture" }),
  }), env, deps(db));
  assert.equal(approved.status, 201);
  const approvalId = (await approved.json() as { approvalId: string }).approvalId;

  const receipt = await post("/v1/muse/receipts", { id: "receipt-fixture", draftId: "draft-fixture", gateId: "gate-fixture", approvalId });
  assert.equal(receipt.status, 201);
  const receiptBody = await receipt.json() as { draftHash: string; gateHash: string; approvalHash: string; receiptHash: string };
  const approval = await db.get<{ id: string; decision: string; actor: string }>("SELECT id, decision, actor FROM approvals WHERE id = ?1", [approvalId]);
  const expected = await chainHashes(draftBody, { id: "gate-fixture", draftId: "draft-fixture", checks: ["reviewed"] }, approval);
  assert.deepEqual(receiptBody, { id: "receipt-fixture", ok: true, ...expected });

  const ledger = await readFile(new URL("../fixtures/pr-team/ledger.md", import.meta.url), "utf8");
  const agentApproval = await readFile(new URL("../fixtures/pr-team/approvals/agent-note.json", import.meta.url), "utf8");
  const workspaceApproval = await readFile(new URL("../fixtures/workspace/approvals/agent-note.json", import.meta.url), "utf8");
  const imported = await importHistoricalFiles(db, [
    { path: "pr-team/ledger.md", text: ledger },
    { path: "pr-team/approvals/agent-note.json", text: agentApproval },
    { path: "/workspace/approvals/agent-note.json", text: workspaceApproval },
  ], NOW.toISOString());
  assert.equal(imported.events, 2);
  assert.deepEqual(imported.derivedRows, parseLedger(ledger));
  const approvalCount = await db.get<{ count: number }>("SELECT COUNT(*) AS count FROM approvals");
  assert.equal(approvalCount?.count, 1);
  const historical = await db.all<{ body: string }>("SELECT body FROM events WHERE kind = 'historical_approval'");
  assert.equal(historical.length, 2);
  assert.equal(historical.every((row) => JSON.parse(row.body).authority === "none"), true);
  const storedLedger = await db.get<{ body: string }>("SELECT body FROM ledger_items");
  assert.equal(storedLedger?.body, ledger);

  const root = await mkdtemp(path.join(tmpdir(), "curious-export-"));
  const existing = "pr-team/approvals/agent-note.json";
  await mkdir(path.join(root, "pr-team/approvals"), { recursive: true });
  await writeFile(path.join(root, existing), "different bytes");
  const exported = await exportFiles(root, [
    { relativePath: existing, contents: agentApproval },
    { relativePath: "pr-team/signals/sig-fixture.json", contents: "{\"id\":\"sig-fixture\"}\n" },
  ]);
  assert.equal(exported.conflicts.length, 1);
  assert.equal(exported.conflicts[0].path, existing);
  assert.equal(await readFile(path.join(root, existing), "utf8"), "different bytes");
  assert.deepEqual(exported.written, ["pr-team/signals/sig-fixture.json"]);
  const same = await exportFiles(root, [{ relativePath: "pr-team/signals/sig-fixture.json", contents: "{\"id\":\"sig-fixture\"}\n" }]);
  assert.deepEqual(same.unchanged, ["pr-team/signals/sig-fixture.json"]);
  assert.deepEqual(same.written, []);
  assert.equal(DEFAULT_EXPORT_ROOT, "/workspace/pr-team");
  assert.deepEqual(await exportFiles(undefined, []), { written: [], unchanged: [], conflicts: [] });
});

test("a receipt refuses a gate from another draft, an approval for another gate, and a reject decision", async () => {
  const db = await memoryDb();
  const token = await agentToken(db, "composer", ["muse:write", "muse:read"]);
  const headers = { authorization: `Bearer ${token}`, "x-curious-agent": "composer", "content-type": "application/json" };
  const post = async (pathName: string, body: unknown, extra: Record<string, string> = headers) => route(new Request(`http://127.0.0.1${pathName}`, {
    method: "POST",
    headers: extra,
    body: JSON.stringify(body),
  }), {}, deps(db));
  const access = await createTestAccess(NOW);
  const env: WorkerEnv = { MAGE_ACCESS_IDENTITY: MAGE, ...access.env };
  const decide = async (decision: string, gateId: string, draftId: string) => {
    const response = await route(new Request("http://127.0.0.1/v1/approve", {
      method: "POST",
      headers: { "cf-access-jwt-assertion": await access.sign({ email: MAGE }), "content-type": "application/json" },
      body: JSON.stringify({ decision, draftId, gateId }),
    }), env, deps(db));
    assert.equal(response.status, 201);
    return (await response.json() as { approvalId: string }).approvalId;
  };
  assert.equal((await post("/v1/muse/signals", { id: "sig-chain", title: "Signal", body: "Signal" })).status, 201);
  assert.equal((await post("/v1/muse/problems", { id: "prob-chain", signalId: "sig-chain", statement: "Problem" })).status, 201);
  assert.equal((await post("/v1/muse/drafts", { id: "draft-a", problemId: "prob-chain", body: "Draft A" })).status, 201);
  assert.equal((await post("/v1/muse/drafts", { id: "draft-b", problemId: "prob-chain", body: "Draft B" })).status, 201);
  assert.equal((await post("/v1/muse/gates", { id: "gate-a", draftId: "draft-a", checks: ["reviewed"] })).status, 201);
  assert.equal((await post("/v1/muse/gates", { id: "gate-b", draftId: "draft-b", checks: ["reviewed"] })).status, 201);
  const approveA = await decide("approve", "gate-a", "draft-a");
  const rejectB = await decide("reject", "gate-b", "draft-b");

  const mismatch = async (body: unknown) => {
    const response = await post("/v1/muse/receipts", body);
    assert.equal(response.status, 409);
    assert.equal((await response.json() as { error: string }).error, "receipt_chain_mismatch");
  };
  await mismatch({ id: "r1", draftId: "draft-b", gateId: "gate-a", approvalId: approveA });
  await mismatch({ id: "r2", draftId: "draft-b", gateId: "gate-b", approvalId: approveA });
  await mismatch({ id: "r3", draftId: "draft-b", gateId: "gate-b", approvalId: rejectB });
  assert.equal(await db.get("SELECT id FROM receipts"), null);

  const reader = await agentToken(db, "observer", ["muse:read"]);
  const probe = await post("/v1/muse/receipts", { id: "r4", draftId: "nope", gateId: "nope", approvalId: "nope" }, { ...headers, authorization: `Bearer ${reader}`, "x-curious-agent": "observer" });
  assert.equal(probe.status, 403);

  const ok = await post("/v1/muse/receipts", { id: "r5", draftId: "draft-a", gateId: "gate-a", approvalId: approveA });
  assert.equal(ok.status, 201);
});

test("an approval must name a stored draft and gate, so content written after it cannot be covered", async () => {
  const db = await memoryDb();
  let clock = NOW.getTime();
  const ticking = (): Deps => ({ ...deps(db), now: () => new Date((clock += 1000)) });
  const token = await agentToken(db, "composer", ["muse:write", "muse:read"]);
  const headers = { authorization: `Bearer ${token}`, "x-curious-agent": "composer", "content-type": "application/json" };
  const post = async (pathName: string, body: unknown) => route(new Request(`http://127.0.0.1${pathName}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  }), {}, ticking());
  // A request whose body is still open: the server has already stamped its start time.
  const held = (pathName: string, body: unknown) => {
    const encoder = new TextEncoder();
    let release = () => {};
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        release = () => {
          controller.enqueue(encoder.encode(JSON.stringify(body)));
          controller.close();
        };
      },
    });
    const response = route(new Request(`http://127.0.0.1${pathName}`, { method: "POST", headers, body: stream, duplex: "half" } as RequestInit), {}, ticking());
    return { release, response };
  };
  const access = await createTestAccess(NOW);
  const env: WorkerEnv = { MAGE_ACCESS_IDENTITY: MAGE, ...access.env };
  const approve = async (body: Record<string, unknown>) => route(new Request("http://127.0.0.1/v1/approve", {
    method: "POST",
    headers: { "cf-access-jwt-assertion": await access.sign({ email: MAGE }), "content-type": "application/json" },
    body: JSON.stringify({ decision: "approve", ...body }),
  }), env, ticking());
  assert.equal((await post("/v1/muse/signals", { id: "sig-late", title: "Signal", body: "Signal" })).status, 201);
  assert.equal((await post("/v1/muse/problems", { id: "prob-late", signalId: "sig-late", statement: "Problem" })).status, 201);

  // A gate cannot name a draft that does not exist yet.
  const early = await post("/v1/muse/gates", { id: "gate-early", draftId: "draft-later", checks: [] });
  assert.equal(early.status, 409);
  assert.equal((await early.json() as { error: string }).error, "gate_draft_missing");

  // The held-open attack: draft and gate requests start before Mage approves and
  // stay open, so they would be stamped before the approval.
  const lateDraft = held("/v1/muse/drafts", { id: "draft-late", problemId: "prob-late", body: "Chosen after approval" });
  const lateGate = held("/v1/muse/gates", { id: "gate-late", draftId: "draft-late", checks: [] });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const early1 = await approve({ draftId: "draft-late", gateId: "gate-late" });
  assert.equal(early1.status, 409);
  assert.equal((await early1.json() as { error: string }).error, "approval_gate_missing");
  lateDraft.release();
  assert.equal((await lateDraft.response).status, 201);
  lateGate.release();
  assert.equal((await lateGate.response).status, 201);
  assert.equal(await db.get("SELECT id FROM approvals"), null);
  const forged = await post("/v1/muse/receipts", { id: "receipt-forged", draftId: "draft-late", gateId: "gate-late", approvalId: "apr_none" });
  assert.equal(forged.status, 409);
  assert.equal(await db.get("SELECT id FROM receipts"), null);

  // An approval row that does not carry the stored hashes is not a receipt basis,
  // whatever its timestamp says.
  await db.run("INSERT INTO approvals (id, gate_id, decision, actor, note, created_at) VALUES ('apr_legacy', 'gate-late', 'approve', ?1, '', ?2)", [MAGE, new Date(NOW.getTime() + 999999).toISOString()]);
  const legacy = await post("/v1/muse/receipts", { id: "receipt-legacy", draftId: "draft-late", gateId: "gate-late", approvalId: "apr_legacy" });
  assert.equal(legacy.status, 409);
  assert.equal((await legacy.json() as { error: string }).error, "receipt_chain_mismatch");

  // Approval must name the draft, and the draft must be the gate's.
  assert.equal((await approve({ gateId: "gate-late" })).status, 409);
  assert.equal((await post("/v1/muse/drafts", { id: "draft-other", problemId: "prob-late", body: "Another" })).status, 201);
  const wrongDraft = await approve({ draftId: "draft-other", gateId: "gate-late" });
  assert.equal(wrongDraft.status, 409);
  assert.equal((await wrongDraft.json() as { error: string }).error, "approval_draft_mismatch");

  // Approving the stored draft and gate works, and drafts and gates stay immutable.
  const approvedAfter = await approve({ draftId: "draft-late", gateId: "gate-late" });
  assert.equal(approvedAfter.status, 201);
  const approvalId = (await approvedAfter.json() as { approvalId: string }).approvalId;
  await assert.rejects(db.run("UPDATE drafts SET body = 'swapped' WHERE id = 'draft-late'"));
  await assert.rejects(db.run("DELETE FROM gates WHERE id = 'gate-late'"));
  assert.equal((await post("/v1/muse/receipts", { id: "receipt-ok", draftId: "draft-late", gateId: "gate-late", approvalId })).status, 201);
});
