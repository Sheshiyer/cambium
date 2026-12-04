# Approve route Access policy

This is a description for a later, separate attachment. This repository does not call the Access API and does not attach a policy, an application, or a service token.

## Decision

Allow.

## Include

One identity: the runtime value of `MAGE_ACCESS_IDENTITY`. The value is not stored in this repository.

## Application

`POST /v1/approve` on the non-production Worker `curious-api-dev`, when an owner later attaches a policy.

## Excluded

- Any bearer token, including a token held by Aletheios
- Aletheios
- A service token
- Any scope named `approve`. The token catalog has no such scope

The Worker also refuses the route when `Authorization` is present, when `MAGE_ACCESS_IDENTITY` is unset, when `ACCESS_TEAM_DOMAIN` or the audience is unset or still a placeholder, or when the `Cf-Access-Jwt-Assertion` JWT does not verify. Verification follows Cloudflare Access: RS256 against the team's public keys at `https://<ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs`, with `exp` and `nbf` checked, `iss` equal to `https://<ACCESS_TEAM_DOMAIN>`, and the configured audience present in `aud` (string or array). Signature material is not committed.

`ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are placeholders in `wrangler.jsonc`. TODO: Mage fills both at deploy. This draft does not call the Access API, and a value that starts with `placeholder-` is not treated as a real team domain or audience. `ACCESS_AUD` (or `CURIOUS_ACCESS_AUD` when `ACCESS_AUD` is unset) may hold comma-separated audiences; one must appear in the JWT `aud` claim. No real audience is committed here.
