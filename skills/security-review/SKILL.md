---
name: security-review
description: "Security review checklist for adding authentication, handling user input, managing secrets, creating API endpoints, or implementing payment and sensitive features. Use when a change touches auth, input, secrets, endpoints, or sensitive data."
---

# Security Review

A checklist for a change that touches anything sensitive. Work through the
sections that apply; a section that does not apply is skipped, never
assumed safe.

Source: adapted from ECC's security-review skill
(https://github.com/affaan-m/ECC), MIT license. The checklist structure and
the fail/pass patterns are kept; the Solana section is dropped — SanRemes
does not ship it — and the wording is SanRemes's own.

## 1. Secrets management

FAIL — never do this:

```typescript
const apiKey = "sk-proj-xxxxx"; // Hardcoded secret
const dbPassword = "password123"; // In source code
```

PASS — always do this:

```typescript
const apiKey = process.env.OPENAI_API_KEY;
const dbUrl = process.env.DATABASE_URL;
if (!apiKey) throw new Error("OPENAI_API_KEY not configured");
```

Verify: no hardcoded API keys, tokens, or passwords anywhere — including
tests, fixtures, and example files. All secrets come from environment
variables or the secret store. Run `pnpm secret-scan` before calling the
change done; a finding the allowlist does not name stops the change.

## 2. Input validation

- Validate every user input at the boundary, with a schema. Fail fast with
  a clear error. Never trust external data.
- File uploads: check type, size, and name on the server, never only in
  the client. Store uploads outside the web root, or serve them with no
  execution.
- Verify: invalid input is rejected, not coerced; errors do not echo the
  input back unsanitized.

## 3. SQL injection prevention

FAIL — never concatenate SQL:

```typescript
const rows = await db.query(`SELECT * FROM users WHERE id = ${id}`);
```

PASS — always use parameterized queries:

```typescript
const rows = await db.query("SELECT * FROM users WHERE id = $1", [id]);
```

Verify: every query with a variable uses a parameter. No exceptions for
"internal" queries.

## 4. Authentication and authorization

- JWTs: verify the signature and the expiry on every request; never trust a
  token the server did not sign. Keep the secret out of the repo.
- Authorization checks run on every protected action, not only on the page
  that links to it. A missing check is a vulnerability, not a shortcut.
- Row-level rules: a user sees only their own rows. Test with a second
  user, not with the owner's account.
- Verify: an unauthenticated request is refused; an authenticated request
  for someone else's data is refused.

## 5. XSS prevention

- Sanitize HTML before rendering it. Escape user content in templates.
- Content Security Policy: set it, and do not weaken it to make a feature
  work.
- Verify: a `<script>` in user input never executes.

## 6. CSRF protection

- State-changing requests carry a CSRF token. Cookies that matter are
  `SameSite` and, where the transport allows, `Secure` and `HttpOnly`.
- Verify: a cross-site POST without a token is refused.

## 7. Rate limiting

- Rate-limit API endpoints, and limit expensive operations harder than
  cheap ones. A login endpoint without a limit is a brute-force invitation.
- Verify: repeated requests are throttled, and the throttle does not leak
  whether an account exists.

## 8. Sensitive data exposure

- Logs never contain secrets, tokens, passwords, or full credentials.
  Redact before logging, not after.
- Error messages do not leak internals: no stack traces, no paths, no
  query text to the client.
- Verify: read the logs the change produces and the errors it returns, and
  confirm neither carries a secret or an internal detail.

## 9. Dependency security

- Check for vulnerabilities before adding a dependency, and again on
  update. Fix what is automatically fixable; record what is not.
- Always commit lock files. Use them in CI for reproducible builds.
- Never silently add a dependency. A new dependency needs a reason, a
  license check, and a review of what it pulls in.
- Verify: `pnpm sbom` lists the new dependency, and its license is known,
  not guessed.

## Pre-deployment checklist

- All sections above that apply are verified, with evidence, not memory.
- Security tests exist for the new behaviour: an invalid input, a missing
  token, a wrong owner, a rate-limit hit.
- `pnpm secret-scan` is clean or fully allowlisted, and every allowlist
  entry names a fixture, not a real credential.
