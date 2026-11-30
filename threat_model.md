# Threat Model

## Project Overview

SONA / "Motion" is an invite-only music discovery community. Stack: Node.js +
Express (TypeScript, run via tsx), React + Vite frontend, PostgreSQL via
Drizzle ORM. Users register with an invite code, share SoundCloud/YouTube track
URLs (metadata fetched via provider oEmbed), build "crates" (playlists), like,
bookmark, comment, and follow. Additional integrations: Google Gemini (AI taste
analysis), SoundCloud OAuth 2.1 (liked-tracks sync), Cloudinary (image upload),
Resend (email alerts). Deployed on Replit. Authentication is a custom HMAC-signed
session cookie (`sona_session`) plus optional Clerk bearer tokens.

## Assets

- **User accounts & sessions** — scrypt password hashes, HMAC session cookies,
  emails. Compromise enables impersonation / account takeover.
- **Admin privileges** — role-based admin dashboard controls moderation, DMCA,
  verification, invites, user roles, and email broadcast.
- **Content integrity** — posts (shared tracks) and their visibility
  (`isHidden`). Takedown/hiding is a protected state.
- **Application secrets** — `SESSION_SECRET`, `GEMINI_API_KEY`, SoundCloud OAuth
  tokens, Cloudinary secret, Resend API key, `ADMIN_BOOTSTRAP_CODE`.
- **Third-party cost surface** — Gemini AI calls and outbound provider fetches
  incur real cost / resource usage.

## Trust Boundaries

- **Browser → API** — all `/api/*` routes. Client is untrusted.
- **Public vs Authenticated** — browsing/search/profiles/crates are public via
  `optionalAuth`; mutations use `requireAuth`.
- **User vs Admin** — admin dashboard routes use `requireAdmin`.
- **API → PostgreSQL** — Drizzle parameterized queries (no raw concatenation of
  user input observed; SQL injection surface is low).
- **API → External (Gemini, SoundCloud, Cloudinary, Resend, oEmbed)** — outbound
  calls; SSRF is constrained by host allowlists in `oembed.ts`.

## Scan Anchors

- Production entry points: `server.ts`, routers under `src/server/routes/`.
- Auth core: `src/server/auth.ts` (session HMAC, requireAuth/requireAdmin).
- Highest-risk areas:
  - `src/server/routes/soundcloud.ts` — OAuth callback renders HTML with
    request-controlled values (XSS).
  - `src/server/routes/tasteEngine.ts` — unauthenticated, un-rate-limited AI
    endpoint (cost abuse).
  - `src/server/routes/admin.ts` (`/dmca/report`) and
    `src/server/routes/posts.ts` (`/admin/posts/:id/flag`) — content takedown
    reachable by unauth / low-priv callers.
- Public surfaces: `/api/posts`, `/api/search`, `/api/users/:id`,
  `/api/crates`, `/api/communities`, `/api/playlists/resolve`,
  `/api/taste-engine/analyze`, `/api/soundcloud/*`.
- Note: SHA-1 in `media.ts` is the Cloudinary signature algorithm (required by
  the provider), not a security defect. `VITE_CLERK_PUBLISHABLE_KEY` is an
  intentionally public key.

## Threat Categories

### Tampering / Information Disclosure (XSS)
The SoundCloud OAuth callback builds an HTML page by string-interpolating the
`error` query parameter and exception messages without escaping, yielding
reflected XSS on the application origin. Any HTML returned to a browser MUST
escape untrusted values.

### Denial of Service / Cost
`/api/taste-engine/analyze` and `/api/playlists/resolve` are reachable without
authentication and (for taste-engine) without any rate limit, invoking paid
Gemini AI calls and outbound fetches. Expensive/paid operations MUST require
authentication and rate limiting.

### Elevation of Privilege / Integrity
Content hiding must be restricted. Unauthenticated DMCA reports and any-user
flagging currently hide arbitrary posts, enabling censorship/availability abuse.
Interim takedown is acceptable but MUST be rate/abuse-controlled and auditable.

### Spoofing
Session tokens are HMAC-signed with `SESSION_SECRET`; if the secret is unset the
server falls back to an ephemeral per-process secret (sessions invalidated on
restart) — acceptable but `SESSION_SECRET` MUST be set in production. Session
cookies use `SameSite=None` over HTTPS; CSRF is mitigated mainly by JSON-only
body parsing + absence of permissive CORS.
