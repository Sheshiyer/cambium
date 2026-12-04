// Cloudflare Access assertion verification for POST /v1/approve.
// Access signs its JWTs with RS256; the public keys are published at
// https://<team-domain>/cdn-cgi/access/certs. This mirrors
// workers/quests/src/lib/access-jwt.ts and fails closed: an unconfigured or
// placeholder team domain or audience never verifies.

export interface AccessClaims {
  email: string;
  aud: string[];
}

export interface AccessConfig {
  teamDomain?: string;
  aud?: string;
}

interface Jwk {
  kid?: string;
  kty?: string;
  [key: string]: unknown;
}

const JWKS_TTL_MS = 3_600_000;
let jwksCache: { domain: string; keys: Jwk[]; fetchedAt: number } | null = null;

function decodeBase64Url(value: string): Uint8Array | null {
  try {
    const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

function decodeJson(segment: string): Record<string, unknown> | null {
  const bytes = decodeBase64Url(segment);
  if (!bytes) return null;
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function configured(value: string | undefined): string[] {
  return (value ?? "").split(",").map((item) => item.trim()).filter((item) => item && !item.startsWith("placeholder-"));
}

export function accessConfigured(config: AccessConfig): boolean {
  return configured(config.teamDomain).length === 1 && configured(config.aud).length > 0;
}

async function accessKeys(domain: string, fetchImpl: typeof fetch, nowMs: number): Promise<Jwk[]> {
  if (jwksCache && jwksCache.domain === domain && nowMs - jwksCache.fetchedAt < JWKS_TTL_MS) return jwksCache.keys;
  const response = await fetchImpl(`https://${domain}/cdn-cgi/access/certs`);
  if (!response.ok) return [];
  const body = await response.json() as { keys?: unknown };
  const keys = Array.isArray(body.keys) ? body.keys.filter((key): key is Jwk => Boolean(key) && typeof key === "object") : [];
  jwksCache = { domain, keys, fetchedAt: nowMs };
  return keys;
}

// Test helper only: installs a key set for a team domain so tests do not fetch.
export function primeAccessKeysForTesting(domain: string, keys: Jwk[], nowMs = Date.now()): void {
  jwksCache = { domain, keys, fetchedAt: nowMs };
}

export async function verifyAccessJwt(token: string, config: AccessConfig, fetchImpl: typeof fetch, now: Date): Promise<AccessClaims | null> {
  if (!accessConfigured(config)) return null;
  const domain = configured(config.teamDomain)[0];
  const audiences = configured(config.aud);
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const header = decodeJson(parts[0]);
  const payload = decodeJson(parts[1]);
  const signature = decodeBase64Url(parts[2]);
  if (!header || !payload || !signature) return null;
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) return null;
  const nowSec = Math.floor(now.getTime() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) return null;
  if (payload.nbf !== undefined && (typeof payload.nbf !== "number" || payload.nbf > nowSec)) return null;
  if (payload.iss !== `https://${domain}`) return null;
  const tokenAud = Array.isArray(payload.aud) ? payload.aud.filter((item): item is string => typeof item === "string") : typeof payload.aud === "string" ? [payload.aud] : [];
  if (!tokenAud.some((item) => audiences.includes(item))) return null;
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (!email) return null;
  try {
    const keys = await accessKeys(domain, fetchImpl, now.getTime());
    const jwk = keys.find((key) => key.kid === header.kid && key.kty === "RSA");
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk as JsonWebKey, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    return valid ? { email, aud: tokenAud } : null;
  } catch {
    return null;
  }
}
