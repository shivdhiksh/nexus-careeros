# NEXUS AI — Autonomous Career Intelligence OS

An adaptive, full-stack Career Operating System engineered for **engineering students** under the **PromptWars x InTheLoop** hackathon (Google for Developers & Hack2skill).

- **Chosen Vertical:** AI-Powered Career OS
- **Target Persona:** Undergraduate engineering students (`CSE`, `IT`, `AI_DS`, `ECE`, `EEE`, `MECH`, `CIVIL`, `OTHER`, Years 1–4) preparing for technical internships, core/software placements, hackathons, and open-source programs while managing semester exams and tight weekly study budgets.
- **Live Deployment URL:** `https://nexus-careeros.onrender.com`
- **Public Repository:** `https://github.com/shivdhiksh/nexus-careeros` (single `main` branch, ~286 KB)

---

## 1. Problem Statement

Engineering students face fragmented, brittle career preparation workflows:
1. **Static checklists break when life changes:** Semester exams, changing target roles, or reduced weekly study hours invalidate static study plans—and regenerating generic LLM plans wipes out already-completed progress.
2. **Disconnected silos:** Skill diagnostics, DSA/domain practice, portfolio projects, opportunity discovery, resume tuning, and internship tracking sit in unrelated tools with no shared context.
3. **Unreliable & unsafe AI tooling:** Generic chat assistants hallucinate non-existent job postings, deadlines, and proprietary ATS guarantees, leak raw resume PII (emails, phone numbers, government IDs), or expose API keys and single-provider rate-limit failures.

**NEXUS AI** solves this with a unified, privacy-preserving Career OS featuring a deterministic DAG roadmap validator, an interactive **Career Digital Twin** simulator that preserves completed milestones, hybrid **Google Gemini + NVIDIA Nemotron 3** resilience, Google Search Grounding for verifiable external links, and user-isolated **Cloud Firestore** persistence.

---

## 2. System Architecture & Data Flow

```mermaid
flowchart TD
    Student["Engineering Student (Desktop / Mobile Browser)"] -->|"WCAG 2.2 AA React 19 SPA (Lazy Code-Split Modules)"| SPA["Client Workspace (@nexus/client)"]
    SPA -->|"Anonymous Auth (await auth.authStateReady)"| FAuth["Firebase Authentication"]
    SPA <-->|"Serialized Slice Queues + runTransaction Merge"| Firestore[("Cloud Firestore + firestore.rules")]
    SPA -->|"Authorization: Bearer <Firebase ID Token>"| API["Express API Server (@nexus/server)"]

    subgraph Backend ["Stateless Server Container (Zero Client AI Secrets)"]
        API --> Sec["Helmet CSP + Strict CORS + UID/IP Rate Limit + Admin Token Verify"]
        Sec --> Zod["@nexus/shared Zod Schemas + sanitizePiiForAI"]
        Zod --> Cache["Per-UID Bounded LRU Cache (60-min TTL)"]
        Zod --> Engine["Readiness Engine + Topological DAG Validator + Diff Reconciler"]
        Cache --> AI["HybridAIProvider (TempFileQuotaStore + AbortController Deadlines)"]
    end

    AI -->|"Primary Structured JSON & Google Search Grounding"| Gemini["Google Gemini (@google/genai)"]
    AI -->|"Automatic Quota/Error Fallback & Verification"| Nemotron["NVIDIA Nemotron 3 (NIM API)"]
    API -->|"Public Repository Inspection (Sanitized)"| GitHub["GitHub REST API"]
```

### End-to-End Request & Persistence Flow
1. **Session & Hydration:** The browser renders `<main>` immediately without blocking boot, awaits `auth.authStateReady()`, signs in anonymously (`Firebase Anon Auth`), and reads all 9 user-scoped slices (`profile`, `roadmap`, `projects`, `agent`, `github`, `learn`, `opportunities`, `identity`, `applications`) using `Promise.allSettled`. If any cloud read fails, that slice is flagged read-protected (`assertSliceWritable`) so empty client state cannot overwrite cloud data.
2. **Validated AI Execution:** Every `/api/*` mutation requires a verified Firebase ID token, validates payloads against `@nexus/shared` Zod schemas, scrubs PII (`sanitizePiiForAI`), checks a user-isolated in-memory cache, and invokes `HybridAIProvider`.
3. **Concurrent Cloud Sync:** Roadmap commits run inside Firestore `runTransaction` using `mergeConcurrentRoadmaps` so completed milestones and checked daily mission steps survive concurrent tabs or recalculations without `undefined` serialization errors (`stripUndefinedDeep`).

---

## 3. All Eight CareerOS Building Blocks

| Block | Module Name | Core Capabilities & Server Endpoints |
|---|---|---|
| **01** | **AI Career Discovery** | Captures branch, study year, skills (`beginner`/`intermediate`/`advanced`), interests, weekly hours (`2–60h/wk`), constraints, and a **5-axis Interest & Aptitude Matrix** (`systemsThinking`, `analyticalModeling`, `productDesign`, `infrastructureSecurity`, `preferredWorkStyle`). Generates 3 role recommendations with explainable fit scores, `strengthsMatched`, `alternativePathways`, and skill gaps (`POST /api/profile/analyze`). |
| **02** | **Adaptive Career Roadmap** | Builds 30-day & 90-day interactive SVG dependency graphs (`locked` -> `available` -> `in_progress` -> `completed`) ordered topologically by week with daily mission checklists (`POST /api/roadmap/generate`, `POST /api/roadmap/recalculate`). |
| **03** | **Learn & Upskill** | Delivers scenario-based diagnostic multiple-choice quizzes (`POST /api/learn/practice`), tracks quiz scores and recurring weak skills in `users/{uid}/learn/state`, and curates official documentation links via Google Search Grounding (`POST /api/learn/resources`). |
| **04** | **Build & Showcase** | Recommends engineering portfolio blueprints (`foundation`/`intermediate`/`capstone`) with trackable milestones, GitHub repository structure checklists, portfolio evidence URL/notes (`POST /api/projects/recommend`), and public GitHub repo inspection (`POST /api/github/analyze`). |
| **05** | **Opportunity Radar** | Searches hackathons, scholarships, competitions, developer events, workshops/certifications, and open-source programs via Google Search Grounding (`POST /api/opportunities/discover`), attaching only real grounded citation URLs + retrieval timestamps alongside manual deadline tracking (`users/{uid}/opportunities/tracked`). |
| **06** | **Professional Identity Intelligence** | Scrubs email/phone/Aadhaar/PAN PII (`sanitizePiiForAI`), computes transparent **heuristic resume alignment** + bullet/LinkedIn headline checklists (`POST /api/identity/analyze-resume`), and generates + coaches mock interviews (`/api/identity/interview/questions`, `/api/identity/interview/evaluate`), persisted in `users/{uid}/identity/latest`. |
| **07** | **Internship & Job Intelligence** | Extracts required, matched, and missing skills strictly from user-supplied job descriptions (`POST /api/jobs/analyze`) and tracks application stages (`researching` -> `preparing` -> `applied` -> `interviewing` -> `offer`/`rejected`) in `users/{uid}/applications/tracked`. Never fabricates listings, salaries, or placement guarantees. |
| **08** | **Personal AI Career Agent** | Smart dynamic assistant consuming live cross-OS context across all 8 blocks (`AgentCrossOsContextSchema`) to generate prioritized weekly actions and structured roadmap patches (`add_node`, `adjust_hours`, `reprioritize`, `replace_node`) gated by explicit student **Accept / Reject** approval (`POST /api/agent/advise`). |

---

## 4. Smart Dynamic Assistant & Context-Aware Decision Logic

### Smart Dynamic Assistant (Block 08 + Grounded Intelligence)
- Aggregates real-time student telemetry across **Profile, Active Roadmap Nodes, Quiz Weak Skills, Project Milestones/GitHub, Saved Opportunities, Resume Alignment Score, Interview Feedbacks, and Tracked Applications**.
- Proposes atomic roadmap patches with `rationale`, `proposedHours`, and `proposedWeek`; patches remain `"pending"` and never mutate the active roadmap unless the student clicks **Accept & Apply**.
- Optional NVIDIA Nemotron verification mode (`useVerificationAgent`) lets students route deep strategic plans through Nemotron with cross-provider fallback.

### Context-Aware Decision-Making Logic (`shared/src/readiness.ts` & `shared/src/roadmapGraph.ts`)
- **Transparent Readiness Planning Score (`0–100`, Labeled `PLANNING ESTIMATE · NOT A GUARANTEED OUTCOME`):**
  - **Skill Coverage (45%):** Compares student skills against role requirements (`LEVEL_VALUE`: `beginner=1`, `intermediate=2`, `advanced=3`, token-normalized matching). Distinguishes `exact` vs. `partial` keyword overlap (`Partial (~XX%)` referencing the confirmed user skill rather than misleading `"None"` labels) vs. `none`.
  - **Milestone Progress (30%):** Completed roadmap hours plus fractional `in_progress` credit proportional to checked `dailyMissionSteps`.
  - **Project Execution (15%):** Completed blueprint milestones + completed `project` category roadmap nodes.
  - **Weekly Consistency & Capacity Proxy (10%):** Weighted blend of mission step completion ratio (`70%`) and weekly study budget (`min(1, hours/15)` `30%`) — strictly returns **`0`** whenever zero mission steps have been completed to prevent unearned inflation.
- **Topological Next-Best-Step Recommendation:** Selects the active `in_progress` node or first `available` prerequisite-cleared node matching weekly capacity.
- **DAG Cycle & Dependency Normalization (`normalizeAndValidateRoadmapGraph`):** Prunes dangling prerequisite references, breaks any AI-proposed cycles via topological ordering, unlocks root/prerequisite-met nodes automatically, and clamps `status` transitions.

---

## 5. Career Digital Twin Algorithm & Innovation

Instead of destructive roadmap regeneration, the **Career Digital Twin** (`CareerDigitalTwin.tsx` + `reconcileAdaptiveRoadmap` in `server/src/services/roadmapDiff.ts`) implements a deterministic, reversible simulation pipeline:

1. **Scenario Parameterization:** Students select one-click life/academic presets—**Academic Exams** (`-50%` weekly hours + exam constraint), **Internship Prep Sprint**, **Career Switch Track**, **Skill Boost**—or adjust target role, skill proficiency upgrades, weekly study budget (`2–60h/wk`), constraints, and target dates.
2. **Immutable Anchor Preservation:** `reconcileAdaptiveRoadmap` isolates every `completed` milestone (`status === 'completed'`, forcing `dailyMissionSteps` to `done: true`) as immutable prerequisite anchors in `completedIdSet`.
3. **Constrained Recalculation & Hydration:** Only unfinished milestones are sent to `POST /api/roadmap/recalculate`. `hydrateRecalculatedNodes` safely merges partial/compact AI node patches against existing node metadata (`description`, `horizon`, `category`, `skillsTargeted`, `dailyMissionSteps`).
4. **DAG Validation & Diff Computation:** Deduplicates proposed IDs against `completedIdSet`, runs `normalizeAndValidateRoadmapGraph`, and outputs a **Before vs. After Digital Twin Diff** (`preservedCompletedCount`, added/modified/removed milestone titles, remaining hours delta, estimated weeks delta, and readiness planning delta).
5. **Uncommitted-Edit Guard:** Editing any simulation control invalidates stale previews and disables **Commit Revised Roadmap** until re-simulated.

---

## 6. Practical Real-World Usability

- **Honest Anti-Hallucination Design:** No fabricated jobs, salaries, or hidden ATS percentages. Search-grounded links display retrieved URLs, timestamps, and explicit verification disclaimers.
- **Responsive Accessible Navigation & Prerequisite Flows:** All 10 navigation destinations use responsive wrapping with zero horizontal nav overflow and full mouse/touch/keyboard (`Tab`, `Enter`, `Space`) access from startup—never blocked by `disabled` or `cursor-not-allowed` states. Visiting a module before onboarding or roadmap creation renders an actionable prerequisite screen (`ModulePrerequisiteGate`) with direct actions to configure the student profile or generate a roadmap. Code-split route chunks (`15–36 kB` each), non-blocking `<main id="main-content">` rendering, WCAG 2.2 AA contrast & focus rings, `prefers-reduced-motion` support, and verified zero horizontal overflow on desktop (`1280x800`) and mobile (`390x844`).
- **Graceful Degradation, Draft Recovery & Queue Safety:** Automatic `localStorage` draft preservation on `ProfileIntake` across tab switches (`profile_draft`), write-local-first fallback marking `pending_sync` when Firestore writes are temporarily unavailable (`Retry Cloud Sync` without wiping user edits), serialized per-slice Cloud Firestore write queues (`enqueueSliceWrite`) with settled-entry cleanup and rejection isolation (`QUALITY-01`), and an explicit non-AI `Load Offline Starter Plan (Non-AI)` template (`DETERMINISTIC STARTER TEMPLATE · NOT LIVE AI`) offered only when live AI roadmap generation fails.

---

## 7. Gemini, NVIDIA & Firebase Integrations

| Service | Configuration & Purpose | Resilience Controls |
|---|---|---|
| **Google Gemini (`@google/genai`)** | `gemini-3.5-flash-lite` primary structured JSON generation + Google Search Grounding (`/api/learn/resources`, `/api/opportunities/discover`, `/api/intelligence/live-trends`). | Server-only `GEMINI_API_KEY`; `TempFileQuotaStore` (`nexus-gemini-quota.json`) enforces free-tier `5 RPM` / `20 RPD` bounds across restarts after checking remaining budget; concurrency slot cap (`MAX_CONCURRENT_AI = 6`); bounded primary timeout preserving fallback window. |
| **NVIDIA Nemotron 3 (NIM API)** | `nvidia/nemotron-3.5-lightning-30b-a3b` fallback & optional verification path (`/chat/completions` with `enable_thinking: false`). | Automatic seamless fallback whenever Gemini reaches quota, times out, or errors; single `raceWithAbort` scope across `fetch` + incremental UTF-8 stream reader (`readBoundedUtf8Json`, 512 KB cap); parses `content \|\| reasoning_content`. |
| **Firebase Auth & Cloud Firestore** | Client Anonymous Auth (`await auth.authStateReady()`), `firebase/firestore/lite` HTTP persistence, and server `firebase-admin` JWT verification. | `firestore.rules` enforces `request.auth.uid == userId`, per-document key allowlists, payload caps (`<= 30`), and final default-deny; `VITE_ENABLE_EXTENDED_FIRESTORE=true` activates cloud sync for all extended modules (`learn`, `opportunities`, `identity`, `applications`). |

---

## 8. Setup & Clean-Checkout Execution Instructions

### Prerequisites
- Node.js `>= 20` and npm `>= 10`
- A Firebase project (`Authentication -> Anonymous` enabled; `Firestore Database` created with [firestore.rules](firestore.rules) published)
- Google AI Studio key (`GEMINI_API_KEY`) and/or NVIDIA NIM key (`NVIDIA_API_KEY`)

### Clean Checkout & Local Run
```bash
git clone https://github.com/shivdhiksh/nexus-careeros.git
cd nexus-careeros
npm ci --include=dev
cp .env.example .env
```

Configure `.env` with your credentials:
- **Server:** `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_RPM_LIMIT=5`, `GEMINI_RPD_LIMIT=20`, `NVIDIA_API_KEY`, `NVIDIA_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b`, `FIREBASE_PROJECT_ID` (plus `FIREBASE_SERVICE_ACCOUNT_JSON` if using service-account credentials).
- **Client (Vite build-time):** `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_ENABLE_EXTENDED_FIRESTORE=true`.

Run locally or build production bundle:
```bash
npm run dev       # Express API (:8080) + Vite SPA (:5173)
npm run build     # Builds shared -> client -> server
npm start         # Serves built API + SPA on PORT (default 8080)
```

### Verification Commands
```bash
npm run lint          # Builds @nexus/shared declarations + ESLint strict TS & jsx-a11y
npm run typecheck     # Typechecks shared, server, and client
npm test              # Runs Vitest suite (11 files, 53 tests)
npm run test:e2e      # Runs Playwright E2E + Axe WCAG 2.2 AA suite (4 specs)
npm run verify:live   # Isolated verification of Gemini, Nemotron, and Firebase Admin
npm run audit:deps    # Runs npm audit --omit=dev
```

### Deployment
- **Render Free ([render.yaml](render.yaml)):**
  - Build Command: `npm ci --include=dev && npm run build`
  - Start Command: `npm start`
  - Health Check: `/api/health`
  - Publish [firestore.rules](firestore.rules) in Firebase Console and set `VITE_ENABLE_EXTENDED_FIRESTORE=true` in Render Environment before deploying.
- **Google Cloud Run ([Dockerfile](Dockerfile)):** Multi-stage non-root container accepting `VITE_FIREBASE_*` build arguments and binding `$PORT`.

---

## 9. Assumptions & Limitations

1. **Anonymous Auth Identity Scope:** Firebase Anonymous Auth stores session credentials in browser IndexedDB (`await auth.authStateReady()`), recovering state cleanly across page refreshes in the same browser profile—**it does not support automatic cross-device recovery** without adding federated login (Google/Email linking).
2. **Planning & Heuristic Estimates:** Readiness scores, resume alignment scores, and JD match scores are deterministic/AI heuristics built for personal study planning, not proprietary ATS metrics or placement guarantees.
3. **Unauthenticated GitHub Rate Limits:** Without `GITHUB_TOKEN`, shared cloud egress IPs may hit GitHub REST API's 60 req/hr unauthenticated limit (`403`/`429`), which `/api/github/analyze` detects and returns as an actionable `429 GITHUB_RATE_LIMITED` wait-window message without requiring users to provide private tokens or blocking milestone tracking.
4. **Grounded Search Quota:** Search-grounded endpoints (`/api/opportunities/discover`, `/api/learn/resources`, `/api/intelligence/live-trends`) depend on active Gemini Search Grounding quota; manual opportunity bookmarking and tracking work independently in Firestore.

---

## 10. Security Controls & Remaining Dependency Advisories

- **Server Hardening:** Helmet CSP (`'self'`, `apis.google.com`, `*.firebaseapp.com`, `firestore.googleapis.com`), explicit CORS allowlist, per-UID/IP rate limiting, bounded 256 KB JSON bodies, `errorHandler.ts` redacting bearer tokens/API keys (`AIza...`, `nvapi-...`, `gh*_...`), and `sanitizePiiForAI` scrubbing emails, phone numbers, Aadhaar, and PAN numbers before AI calls.
- **Firestore Rules Enforcement:** Strict `isOwner(userId)` ownership checks, field allowlists and payload caps across all 9 user document paths, and final `allow read, write: if false;` catch-all deny.
- **Dependency Audit (`npm audit --omit=dev`):** Reports **4 High** transitive advisories strictly inside one browser client dependency chain (`firebase@13.4.0 -> @firebase/firestore -> @grpc/grpc-js@1.9.16`: upstream gRPC server advisories `GHSA-m9gg-hp2v-232j` and `GHSA-f596-whhp-79r4`). Not reachable in NEXUS AI's runtime because the SPA exclusively uses `firebase/firestore/lite` over HTTP REST and starts zero gRPC servers, while server-side `firebase-admin@14.5.1` already resolves patched `@grpc/grpc-js@1.14.7`. Avoided breaking downgrade to `firebase@9.14.0`.

---

## 11. Observed Verification Results

- **Lint (`npm run lint`):** Passed (`0` errors, `0` warnings).
- **Typecheck (`npm run typecheck`):** Passed (`@nexus/shared`, `@nexus/server`, `@nexus/client`).
- **Vitest (`npm test`):** **11/11 files, 53/53 tests passed** (readiness math & partial skill-match evidence, DAG topological validation, client roadmap/agent state transitions, GitHub 429 rate-limit recovery, concurrent write-queue serialization/cleanup/no unhandled rejections, profile draft & offline sync-pending recovery, incremental streaming body limits, budget-before-quota checks, primary-to-fallback latency budgeting, PII scrubbing, rate-limit/CORS isolation, all 8-block routes, and static `firestore.rules` checks).
- **Playwright + Axe (`npm run test:e2e`):** **4/4 specs passed** against isolated `e2eTestServer.ts` (all 10 nav tabs reachable via keyboard `Tab`/`Enter`/`Space` & mouse before onboarding with zero nav overflow or `not-allowed` cursors, post-profile pre-roadmap prerequisite gates, full 8-block student journey, WCAG 2.2 AA zero-violation scans, `390x844` mobile navigation + overflow check, and `LIVE-01/02/03` profile draft retention, partial skill overlap formatting, and explicit non-AI starter fallback under simulated `504`).
- **Lighthouse (`http://localhost:8080` production build):** Accessibility **100**, SEO **100**, Best Practices **96**, Performance **80**.
- **Live Production Verification (`https://nexus-careeros.onrender.com`):**
  - Extended bundle verification (`VITE_ENABLE_EXTENDED_FIRESTORE=true` confirmed active in `/assets/index-Bg6AjfAl.js`).
  - Live Cloud Firestore verification across two independent anonymous users (`UID A` vs. `UID B`): owner write + readback passed and cross-user `getDoc`/`setDoc` returned `permission-denied` across `profile/current` (`aptitudeProfile`), `learn/state`, `opportunities/tracked`, `identity/latest`, and `applications/tracked`.
  - Live browser `localStorage.clear()` + `page.reload()` recovery verified milestone completion + Opportunity Radar item recovered purely from Cloud Firestore with **0 console errors, 0 sync warnings, 0 page errors, and 0 failed HTTP requests**.
  - Live API endpoint verification returned **`HTTP 200`** across `/api/health`, `/api/profile/analyze`, `/api/roadmap/generate`, `/api/roadmap/recalculate` (Digital Twin), `/api/learn/practice`, `/api/projects/recommend`, `/api/identity/analyze-resume`, `/api/jobs/analyze`, and `/api/agent/advise` via `nvidia-nemotron` fallback (`gemini-3.5-flash-lite` + `nvidia/nemotron-3.5-lightning-30b-a3b` + `firebase-admin` also verified directly via `npm run verify:live`). Note: `/api/github/analyze` returned a handled `502` (`GitHub API returned status 403/403`) on unauthenticated shared Render egress.
