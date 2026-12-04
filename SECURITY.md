# NEXUS AI — Security Architecture & Responsible Disclosure

## 1. Threat Model & Trust Boundaries

NEXUS AI processes undergraduate student career profiles, adaptive roadmaps, portfolio metadata, job descriptions, and optional mock-interview/resume text across three security boundaries:

1. **Browser Client (`@nexus/client`) — Untrusted Execution Environment**
   - Stores **zero** Google Gemini, NVIDIA NIM, GitHub, or Firebase Admin secrets.
   - Uses Firebase Anonymous Authentication (`await auth.authStateReady()`) with browser-scoped IndexedDB credentials and communicates with Cloud Firestore exclusively via the HTTP REST `firebase/firestore/lite` client.
   - Never injects HTML via `dangerouslySetInnerHTML` and restricts rendered external links (`recommendedResources`, `evidenceUrl`, `leads[].url`, `postingUrl`) to `http:` / `https:` schemes with `rel="noreferrer"`.

2. **Express API Server (`@nexus/server`) — Authenticated Mediation & Validation Boundary**
   - **Authentication (`server/src/middleware/auth.ts`):** Every `/api/*` route except `GET /api/health` requires `Authorization: Bearer <Firebase ID Token>` verified via `firebase-admin`. When Firebase Admin credentials are absent outside test harnesses, endpoints fail closed (`503 FIREBASE_AUTH_UNCONFIGURED`).
   - **Transport & Browser Headers (`server/src/app.ts`):** Enforces Helmet Content Security Policy (`default-src 'self'`, `script-src 'self'`, explicitly scoped Firebase/Google Fonts origins, `frame-ancestors 'none'`, `object-src 'none'`), explicit origin allowlist CORS even in production (`403 CORS_FORBIDDEN`), and `express.json({ limit: '256kb' })`.
   - **Schema Validation & Sanitization:** All incoming and AI-generated payloads are parsed through strict Zod schemas in `shared/src/schemas.ts`. Outbound AI payloads pass through `sanitizePiiForAI` (`shared/src/readiness.ts`), stripping emails, phone numbers, Aadhaar numbers, and PAN numbers before provider dispatch.
   - **Secret Redaction (`server/src/middleware/errorHandler.ts`):** Maps internal failures to typed HTTP errors (`400`/`401`/`403`/`429`/`502`/`503`) and redacts API keys/tokens (`AIza...`, `nvapi-...`, `ghp_...`, `gho_...`, `github_pat_...`, `Bearer ...`) before logging or returning error strings.
   - **Outbound Request & Budget Protections (`aiProvider.ts`, `githubService.ts`, `rateLimiter.ts`, `quotaStore.ts`):**
     - Per-UID and per-IP fixed-window rate limiting (`rateLimiter.ts`).
     - File-backed Gemini RPM/RPD budget enforcement (`TempFileQuotaStore`) checks remaining time before quota reservation so slow timeouts fall back cleanly to NVIDIA Nemotron.
     - Single bounded `AbortController` timer covers both `fetch()` connection establishment and incremental UTF-8 stream reading (`readBoundedUtf8Json`, max `512 KB`), preventing memory exhaustion or hung responses.
     - GitHub lookups accept strictly validated usernames (`^[a-zA-Z0-9-]+$`) targeting fixed `https://api.github.com` endpoints (no SSRF arbitrary-URL proxy).

3. **Cloud Firestore (`firestore.rules`) — Per-User Authorization Boundary**
   - Every readable/writable path under `users/{userId}/...` requires `request.auth != null && request.auth.uid == userId`.
   - Enforces field allowlists (`hasOnly(...)`), field types, and collection size bounds (`<= 30` items) across all 9 slices (`profile/current`, `roadmap/active`, `projects/recommended`, `agent/latest`, `github/latest`, `learn/state`, `opportunities/tracked`, `identity/latest`, `applications/tracked`), ending with `allow read, write: if false;`.

---

## 2. Dependency Audit & Known Transitive Advisories

Running `npm audit --omit=dev`:

- **Critical:** `0`
- **Moderate / Low:** `0`
- **High:** `4` — all originating from one transitive browser SDK chain:
  - `firebase@13.4.0` -> `@firebase/firestore` -> `@grpc/grpc-js@1.9.16`
  - Upstream advisories: `GHSA-m9gg-hp2v-232j` and `GHSA-f596-whhp-79r4` (HTTP/2 gRPC server allocation).
- **Runtime Reachability:** **Not reachable** in NEXUS AI:
  - `@nexus/client` imports `firebase/firestore/lite` exclusively (pure HTTP REST transport) and opens zero gRPC clients or servers.
  - `@nexus/server` (`firebase-admin@14.5.1`) resolves patched `@grpc/grpc-js@1.14.7`.
- **Action Taken:** Declined `npm audit fix --force` because it attempts a breaking downgrade to `firebase@9.14.0` incompatible with modern Firestore Lite and React 19 tooling. Monitored for upstream `firebase` patch release.

---

## 3. Known Security & Privacy Limitations

- **Anonymous Authentication Device Scope:** Because student convenience requires zero-friction onboarding without passwords, Firebase Anonymous Auth credentials reside in browser IndexedDB (`await auth.authStateReady()`). Clearing site data creates a new anonymous `uid`; cross-device identity federation (Google/Email linking) is intentionally left as a future extension.
- **User-Entered Free Text:** `sanitizePiiForAI` strips common email, Indian phone, Aadhaar, and PAN formats deterministically, but users should still avoid pasting sensitive personal or employer-confidential text into job description or resume textareas (clearly disclosed in the UI).

---

## 4. Reporting a Vulnerability

Please open a GitHub Security Advisory on `https://github.com/shivdhiksh/nexus-careeros/security/advisories/new` with reproduction steps, impact assessment, and affected component paths rather than filing a public issue with exploit details.
