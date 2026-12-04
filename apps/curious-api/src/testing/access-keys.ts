// Test-only Cloudflare Access stand-in: an ephemeral RSA key pair, a primed
// key set for a synthetic team domain, and an RS256 signer.
import { primeAccessKeysForTesting } from "../access.ts";
import { base64Url } from "../http.ts";

export const TEST_TEAM_DOMAIN = "curious-test.cloudflareaccess.com";
export const TEST_ACCESS_AUD = "curious-test-aud";

export interface TestAccess {
  env: { ACCESS_TEAM_DOMAIN: string; ACCESS_AUD: string };
  sign(claims: Record<string, unknown>, options?: { now?: Date; kid?: string; alg?: string }): Promise<string>;
}

export async function createTestAccess(now = new Date()): Promise<TestAccess> {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  ) as CryptoKeyPair;
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey) as JsonWebKey;
  primeAccessKeysForTesting(TEST_TEAM_DOMAIN, [{ ...publicJwk, kid: "test-kid" }], now.getTime());
  const encode = (value: unknown) => base64Url(new TextEncoder().encode(JSON.stringify(value)));
  return {
    env: { ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN, ACCESS_AUD: TEST_ACCESS_AUD },
    async sign(claims, options = {}) {
      const issuedAt = Math.floor((options.now ?? now).getTime() / 1000);
      const header = encode({ alg: options.alg ?? "RS256", kid: options.kid ?? "test-kid", typ: "JWT" });
      const payload = encode({ iss: `https://${TEST_TEAM_DOMAIN}`, aud: [TEST_ACCESS_AUD], iat: issuedAt, nbf: issuedAt, exp: issuedAt + 600, ...claims });
      const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(`${header}.${payload}`)));
      return `${header}.${payload}.${base64Url(signature)}`;
    },
  };
}
