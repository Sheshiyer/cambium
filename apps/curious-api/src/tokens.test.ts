import assert from "node:assert/strict";
import test from "node:test";
import type { Deps } from "./deps.ts";
import { route, type WorkerEnv } from "./router.ts";
import { DEFAULT_TTL_SECONDS, MAX_TTL_SECONDS, PERSONAL_SCOPE_AGENTS, SCOPE_CATALOG } from "./scopes.ts";
import { createTestAccess } from "./testing/access-keys.ts";
import { memoryDb } from "./testing/memory-db.ts";
import { installIssuerCredential } from "./tokens.ts";

const NOW = new Date("2026-11-17T00:00:00.000Z");
const ISSUER = "issuer-token-under-test";
const MAGE = "mage@example.invalid";

function deps(db: Awaited<ReturnType<typeof memoryDb>>, now = NOW): Deps {
  let n = 0;
  return {
    now: () => now,
    fetch: globalThis.fetch.bind(globalThis),
    db,
    randomBytes(size) {
      n += 1;
      return Uint8Array.from({ length: size }, (_, index) => (n * 17 + index) % 256);
    },
  };
}

async function issued(db: Awaited<ReturnType<typeof memoryDb>>, body: unknown, now = NOW) {
  await installIssuerCredential(db, ISSUER, now.toISOString());
  return route(new Request("http://127.0.0.1/v1/tokens/issue", {
    method: "POST",
    headers: { authorization: `Bearer ${ISSUER}`, "x-curious-agent": "aletheios", "content-type": "application/json" },
    body: JSON.stringify(body),
  }), {}, deps(db, now));
}

test("only aletheios may hold personal-save scopes", async () => {
  assert.deepEqual(PERSONAL_SCOPE_AGENTS, ["aletheios"]);
  const db = await memoryDb();
  const allowed = await issued(db, { agent: "aletheios", scopes: ["library:personal:read", "library:personal:write"] });
  assert.equal(allowed.status, 201);
  const refused = await issued(db, { agent: "scribe", scopes: ["library:personal:read"] });
  assert.equal(refused.status, 403);
  assert.equal((await refused.json() as { error: string }).error, "personal_scope_not_allowed");
  const wildcard = await issued(db, { agent: "scribe", scopes: ["library:personal:*"] });
  assert.equal(wildcard.status, 403);
  assert.equal((await wildcard.json() as { error: string }).error, "personal_scope_not_allowed");
  assert.equal(await db.get("SELECT id FROM tokens WHERE agent = ?1 AND scopes LIKE ?2", ["scribe", "%library:personal%"]), null);
});

test("the catalog has no approve scope and Aletheios cannot mint tokens:issue", async () => {
  assert.equal(SCOPE_CATALOG.some((scope) => scope.toLowerCase().includes("approv")), false);
  const db = await memoryDb();
  const minted = await issued(db, { agent: "scribe", scopes: ["tokens:issue"] });
  assert.equal(minted.status, 403);
  const approving = await issued(db, { agent: "scribe", scopes: ["approve"] });
  assert.equal(approving.status, 403);
  const rows = await db.all<{ action: string }>("SELECT action FROM audit ORDER BY id");
  assert.ok(rows.some((row) => row.action === "deny"));
  assert.equal(await db.get("SELECT id FROM tokens WHERE agent = ?1", ["scribe"]), null);
});

test("token ttl defaults to 12 hours and rejects a term past 7 days", async () => {
  const db = await memoryDb();
  const standard = await issued(db, { agent: "scribe", scopes: ["library:read"] });
  assert.equal(standard.status, 201);
  const standardBody = await standard.json() as { expiresAt: string };
  assert.equal(standardBody.expiresAt, new Date(NOW.getTime() + DEFAULT_TTL_SECONDS * 1000).toISOString());

  const capped = await issued(await memoryDb(), { agent: "scribe", scopes: ["library:read"], ttlSeconds: MAX_TTL_SECONDS });
  assert.equal(capped.status, 201);
  const cappedBody = await capped.json() as { expiresAt: string };
  assert.equal(cappedBody.expiresAt, new Date(NOW.getTime() + MAX_TTL_SECONDS * 1000).toISOString());

  const over = await issued(await memoryDb(), { agent: "scribe", scopes: ["library:read"], ttlSeconds: MAX_TTL_SECONDS + 1 });
  assert.equal(over.status, 400);
  assert.equal((await over.json() as { error: string }).error, "ttl_out_of_range");
});

test("no bearer token can approve, and Mage's Access identity can", async () => {
  const db = await memoryDb();
  const created = await issued(db, { agent: "scribe", scopes: ["library:read"] });
  const createdBody = await created.json() as { token: string };
  const access = await createTestAccess(NOW);
  const env: WorkerEnv = { MAGE_ACCESS_IDENTITY: MAGE, ...access.env };
  const jwt = await access.sign({ email: MAGE });
  const bearer = await route(new Request("http://127.0.0.1/v1/approve", {
    method: "POST",
    headers: {
      authorization: `Bearer ${createdBody.token}`,
      "x-curious-agent": "scribe",
      "cf-access-jwt-assertion": jwt,
      "content-type": "application/json",
    },
    body: JSON.stringify({ decision: "approve", note: "no" }),
  }), env, deps(db));
  assert.equal(bearer.status, 403);
  assert.equal(await db.get("SELECT id FROM approvals"), null);

  const allowed = await route(new Request("http://127.0.0.1/v1/approve", {
    method: "POST",
    headers: { "cf-access-jwt-assertion": jwt, "content-type": "application/json" },
    body: JSON.stringify({ decision: "approve", note: "fixture" }),
  }), env, deps(db));
  assert.equal(allowed.status, 201);
  const stored = await db.get<{ actor: string; decision: string }>("SELECT actor, decision FROM approvals");
  assert.equal(stored?.actor, MAGE);
  assert.equal(stored?.decision, "approve");
});

test("a revoked token is denied and audit records issue, use, deny, and revoke", async () => {
  const db = await memoryDb();
  const created = await issued(db, { agent: "scribe", scopes: ["library:read"] });
  const createdBody = await created.json() as { token: string; tokenId: string };
  const headers = { authorization: `Bearer ${createdBody.token}`, "x-curious-agent": "scribe" };
  const used = await route(new Request("http://127.0.0.1/v1/session", { headers }), {}, deps(db));
  assert.equal(used.status, 200);
  const revoked = await route(new Request("http://127.0.0.1/v1/tokens/revoke", {
    method: "POST",
    headers: { authorization: `Bearer ${ISSUER}`, "x-curious-agent": "aletheios", "content-type": "application/json" },
    body: JSON.stringify({ tokenId: createdBody.tokenId, reason: "fixture" }),
  }), {}, deps(db));
  assert.equal(revoked.status, 200);
  const again = await route(new Request("http://127.0.0.1/v1/session", { headers }), {}, deps(db));
  assert.equal(again.status, 403);
  const actions = (await db.all<{ action: string }>("SELECT action FROM audit ORDER BY id")).map((row) => row.action);
  for (const action of ["issue", "use", "revoke", "deny"]) assert.ok(actions.includes(action), action);
});

test("the deploy-time CURIOUS_ISSUER_TOKEN secret can issue tokens without a D1 row and does not expire after 12 hours", async () => {
  const db = await memoryDb();
  const later = new Date(NOW.getTime() + (DEFAULT_TTL_SECONDS + 60) * 1000);
  const env: WorkerEnv = { CURIOUS_ISSUER_TOKEN: ISSUER };
  const minted = await route(new Request("http://127.0.0.1/v1/tokens/issue", {
    method: "POST",
    headers: { authorization: `Bearer ${ISSUER}`, "x-curious-agent": "aletheios", "content-type": "application/json" },
    body: JSON.stringify({ agent: "scribe", scopes: ["library:read"] }),
  }), env, deps(db, later));
  assert.equal(minted.status, 201);
  assert.equal(await db.get("SELECT id FROM tokens WHERE id = ?1", ["issuer-aletheios"]), null);
  const mismatch = await route(new Request("http://127.0.0.1/v1/tokens/issue", {
    method: "POST",
    headers: { authorization: `Bearer ${ISSUER}`, "x-curious-agent": "scribe", "content-type": "application/json" },
    body: JSON.stringify({ agent: "scribe", scopes: ["library:read"] }),
  }), env, deps(db, later));
  assert.equal(mismatch.status, 403);
  const missing = await route(new Request("http://127.0.0.1/v1/tokens/issue", {
    method: "POST",
    headers: { authorization: `Bearer ${ISSUER}`, "x-curious-agent": "aletheios", "content-type": "application/json" },
    body: JSON.stringify({ agent: "scribe", scopes: ["library:read"] }),
  }), {}, deps(db, later));
  assert.equal(missing.status, 401);
});

test("approve verifies the Access assertion with RS256, exp, nbf, iss, and aud, and fails closed when unconfigured", async () => {
  const db = await memoryDb();
  const access = await createTestAccess(NOW);
  const env: WorkerEnv = { MAGE_ACCESS_IDENTITY: MAGE, ...access.env };
  const approve = async (assertion: string, withEnv: WorkerEnv = env) => route(new Request("http://127.0.0.1/v1/approve", {
    method: "POST",
    headers: { "cf-access-jwt-assertion": assertion, "content-type": "application/json" },
    body: JSON.stringify({ decision: "approve" }),
  }), withEnv, deps(db));
  const rejected = async (assertion: string, withEnv: WorkerEnv = env) => {
    const response = await approve(assertion, withEnv);
    assert.equal(response.status, 403);
  };
  const nowSec = Math.floor(NOW.getTime() / 1000);
  await rejected(await access.sign({ email: MAGE, exp: nowSec - 1 }));
  await rejected(await access.sign({ email: MAGE, nbf: nowSec + 600 }));
  await rejected(await access.sign({ email: MAGE, iss: "https://other-team.cloudflareaccess.com" }));
  await rejected(await access.sign({ email: MAGE, aud: ["another-aud"] }));
  await rejected(await access.sign({ email: "someone@example.invalid" }));
  await rejected(await access.sign({ email: MAGE }, { kid: "unknown-kid" }));
  await rejected(await access.sign({ email: MAGE }, { alg: "HS256" }));
  // A new key set replaces the old one: a token signed by the replaced key no longer verifies.
  const rotated = await createTestAccess(NOW);
  await rejected(await access.sign({ email: MAGE }));
  const good = await rotated.sign({ email: MAGE.toUpperCase(), aud: "curious-test-aud" });
  await rejected(good.replace(/\.[^.]+$/, ".AAAA"));
  assert.equal((await approve(good)).status, 201);
  const valid = await rotated.sign({ email: MAGE });
  await rejected(valid, { MAGE_ACCESS_IDENTITY: MAGE });
  await rejected(valid, { MAGE_ACCESS_IDENTITY: MAGE, ACCESS_TEAM_DOMAIN: "placeholder-access-team-domain", ACCESS_AUD: "placeholder-access-aud" });
  const approvals = await db.all<{ actor: string }>("SELECT actor FROM approvals");
  assert.equal(approvals.length, 1);
});
