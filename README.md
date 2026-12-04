# NEXUS AI — Autonomous Career Intelligence OS

An adaptive, full-stack Career Operating System engineered for **engineering students** under the **PromptWars x InTheLoop** hackathon (Google for Developers & Hack2skill).

- **Chosen Vertical:** AI-Powered Career OS
- **Target Persona:** Undergraduate engineering students (`CSE`, `IT`, `AI_DS`, `ECE`, `EEE`, `MECH`, `CIVIL`, `OTHER`, Years 1–4) preparing for technical internships, core/software placements, hackathons, and open-source programs while managing semester exams and tight weekly study budgets.
- **Live Deployment URL:** `https://nexus-careeros.onrender.com`
- **Public Repository:** `https://github.com/shivdhiksh/nexus-careeros` (single `main` branch, well under 10 MB limit)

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
| **03** | **Learn & Upskill** | Delivers scenario-based diagnostic multiple-choice quizzes (`POST /api/learn/practice`), tracks quiz scores and recurring weak skills in `users/{uid}/learn/state`, and retrieves external web references (requiring independent verification) via Google Search Grounding (`POST /api/learn/resources`). |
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

### Context-Aware Decision-Making & Deterministic Career Engine (`shared/src/careerEngine.ts`, `shared/src/readiness.ts`, `shared/src/roadmapGraph.ts`)
- **8-Branch Deterministic Career & Starter Roadmap Catalog (`CAREER_TRACK_CATALOG`):** Provides structured, priority-ranked track evaluation (`evaluateCareerFitDeterministic`), realistic weekly study capacity diagnostics (`analyzeStudentConstraints`), gap-prioritized 30/90-day offline starter roadmaps (`buildDeterministicStarterRoadmap`) covering `CSE`, `IT`, `AI_DS`, `ECE`, `EEE`, `MECH`, `CIVIL`, and `OTHER` without skipping weekly buckets, and deterministic roadmap reconciliation when live AI quotas are exhausted.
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
- **Responsive Accessible Navigation & Prerequisite Flows:** All 10 navigation destinations use responsive wrapping with zero horizontal nav overflow and full mouse/touch/keyboard (`Tab`, `Enter`, `Space`) access from startup—never blocked by `disabled` or `cursor-not-allowed` states. Visiting a module before onboarding or roadmap creation renders an actionable prerequisite screen (`ModulePrerequisiteGate`) with direct actions to configure the student profile or generate a roadmap. Code-split route chunks (`15.37–40.57 kB` raw / `2.76–6.78 kB` gzipped each), non-blocking `<main id="main-content">` rendering, WCAG 2.2 AA contrast & focus rings, `prefers-reduced-motion` support, and verified zero horizontal overflow on desktop (`1280x800`), tablet (`768x1024`), and mobile (`390x844`).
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
npm run format:check  # Verifies Prettier code formatting across all TS/TSX/E2E files
npm run lint          # Builds @nexus/shared declarations + ESLint strict TS, complexity <= 10, max-depth <= 3 & jsx-a11y
npm run typecheck     # Typechecks shared, server, and client
npm run test:coverage # Runs Vitest suite + deterministic benchmark with V8 coverage thresholds
npm run test:e2e      # Runs Playwright E2E + Axe WCAG 2.2 AA suite (desktop, tablet, mobile)
npm run verify:live   # Isolated verification of Gemini, Nemotron, and Firebase Admin
npm run audit:deps    # Runs npm audit --audit-level=high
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

See [SECURITY.md](SECURITY.md) for the full threat model and responsible disclosure policy.

- **Server Hardening:** Helmet CSP (`'self'`, `apis.google.com`, `*.firebaseapp.com`, `firestore.googleapis.com`), explicit CORS allowlist, per-UID/IP rate limiting, bounded 256 KB JSON bodies, `errorHandler.ts` redacting bearer tokens/API keys (`AIza...`, `nvapi-...`, `gh*_...`), and `sanitizePiiForAI` scrubbing emails, phone numbers, Aadhaar, and PAN numbers before AI calls.
- **Firestore Rules Enforcement:** Strict `isOwner(userId)` ownership checks, field allowlists and payload caps across all 9 user document paths, and final `allow read, write: if false;` catch-all deny.
- **Dependency Audit (`npm audit --omit=dev`):** Reports **4 High** (0 Critical) transitive advisories strictly inside one browser client dependency chain (`firebase@13.4.0 -> @firebase/firestore -> @grpc/grpc-js@1.9.16`: upstream gRPC server advisories `GHSA-m9gg-hp2v-232j` and `GHSA-f596-whhp-79r4`). Not reachable in NEXUS AI's runtime because the SPA exclusively uses `firebase/firestore/lite` over HTTP REST and starts zero gRPC servers, while server-side `firebase-admin@14.5.1` already resolves patched `@grpc/grpc-js@1.14.7`. Avoided breaking downgrade to `firebase@9.14.0`.

---

## 11. Requirements Traceability Matrix & Verified Engineering Metrics

### Requirements Traceability Matrix

| Requirement / Block | Implementation Files | Automated & E2E Verification | Status |
|---|---|---|---|
| **Block 01: AI Career Discovery** | `client/src/components/profile/ProfileIntake.tsx`, `profileDraftUtils.ts`, `ProfileSubsections.tsx`, `server/src/routes/profile.ts` | `nexusBenchmark.test.ts` (36 dev + 18 holdout + contract), `componentsIntegration.test.tsx`, `modulesDeepCoverage.test.tsx`, `student-journey.spec.ts` | **Verified** |
| **Block 02: Adaptive Career Roadmap** | `shared/src/careerEngine.ts`, `shared/src/roadmapGraph.ts`, `server/src/routes/roadmap.ts`, `SkillTreeView.tsx` | `readinessAndGraph.test.ts`, `nexusBenchmark.test.ts`, `apiAndSync.test.ts`, `modulesDeepCoverage.test.tsx`, `student-journey.spec.ts` | **Verified** |
| **Block 03: Learn & Upskill** | `server/src/routes/learn.ts`, `client/src/components/learn/LearnUpskillModule.tsx` | `careerOsBlocks.test.ts`, `routesAndAuth.test.ts`, `modulesDeepCoverage.test.tsx`, `student-journey.spec.ts` | **Verified** |
| **Block 04: Build & Showcase + GitHub** | `server/src/routes/projects.ts`, `github.ts`, `services/githubService.ts`, `ProjectIntelligence.tsx` | `githubService.test.ts` (incl. single-endpoint `403` rate-limit & `Retry-After` handling), `routesAndAuth.test.ts`, `componentsIntegration.test.tsx`, `student-journey.spec.ts` | **Verified** |
| **Digital Twin What-If Engine** | `server/src/services/roadmapDiff.ts`, `client/src/components/twin/{CareerDigitalTwin,TwinComparisonSection,twinUtils}.ts*` | `roadmapDiff.test.ts`, `componentsIntegration.test.tsx`, `modulesDeepCoverage.test.tsx`, `hooksAndFlows.test.tsx`, `student-journey.spec.ts` | **Verified** |
| **Block 05: Opportunity Radar** | `server/src/routes/opportunities.ts`, `client/src/components/radar/OpportunityRadarModule.tsx` | `careerOsBlocks.test.ts`, `modulesDeepCoverage.test.tsx`, `student-journey.spec.ts` | **Verified** |
| **Block 06: Professional Identity** | `server/src/routes/identity.ts`, `ProfessionalIdentityModule.tsx`, `sanitizePiiForAI` | `hybridAndSecurity.test.ts`, `routesAndAuth.test.ts`, `modulesDeepCoverage.test.tsx`, `student-journey.spec.ts` | **Verified** |
| **Block 07: Internships & Jobs** | `server/src/routes/jobs.ts`, `client/src/components/jobs/InternshipJobModule.tsx` | `careerOsBlocks.test.ts`, `modulesDeepCoverage.test.tsx`, `hooksAndFlows.test.tsx`, `student-journey.spec.ts` | **Verified** |
| **Block 08: Personal AI Career Agent** | `server/src/routes/agent.ts`, `client/src/components/agent/CareerAgentPanel.tsx`, `applyAgentProposalToRoadmap` | `routesAndAuth.test.ts`, `roadmapState.test.ts`, `modulesDeepCoverage.test.tsx`, `student-journey.spec.ts` | **Verified** |
| **AI Fallback & Offline Resilience** | `server/src/services/{aiProvider,aiErrors,quotaStore}.ts`, `client/src/utils/starterRoadmap.ts` | `aiProvider.test.ts`, `servicesDeepCoverage.test.ts`, `auditRegressions.test.ts`, `hardening.test.ts`, `student-journey.spec.ts` | **Verified** |
| **Security, Isolation & Queue Safety** | `firestore.rules`, `server/src/middleware/{auth,errorHandler,rateLimiter}.ts`, `client/src/lib/{firebase,storage}.ts`, `SECURITY.md` | `hardening.test.ts`, `servicesDeepCoverage.test.ts`, `firebaseAndState.test.ts`, `storageResilience.test.ts`, `apiAndSync.test.ts`, live 2-UID Firestore check | **Verified** |
| **WCAG 2.2 AA & Multi-Viewport UI** | `AppShell.tsx`, `ModuleRouter.tsx`, `ModulePrerequisiteGate.tsx`, `WorkspaceNotices.tsx`, `SkillGapChart.tsx` | `student-journey.spec.ts` (`1280x800`, `768x1024`, `390x844` + Axe `wcag22aa` = 0 violations), `modulesDeepCoverage.test.tsx` | **Verified** |

### Observed Verification Results

- **Formatting (`npm run format:check`):** Passed across all `shared`, `server`, `client`, and E2E sources.
- **Lint (`npm run lint`) & Complexity Guard:** Passed (`0` errors, `0` warnings) with permanent ESLint rules `complexity <= 10` (measured max `10`, mean `2.34`), `max-depth <= 3`, `0.46%` normalized duplication (`0` circular dependencies, `0` rule suppressions), and strict `jsx-a11y` checks across all `64` production source files (`14,131` raw / `12,644` normalized lines).
- **Typecheck (`npm run typecheck`):** Passed (`@nexus/shared`, `@nexus/server`, `@nexus/client`).
- **Vitest + V8 Coverage (`npm run test:coverage`):** **19/19 test files, 147/147 tests passed**, including the **58-assertion deterministic benchmark** (`36 dev` + `18 holdout` + determinism/contract assertions across all 8 engineering branches and Years 1–4), `ENGINE-01..04`, `SYNC-01`, and phase-budget timeout regressions. Full-monorepo V8 coverage across all production source files: **88.57% Statements | 74.70% Branches | 89.67% Functions | 90.86% Lines** (enforced by permanent CI thresholds `85% / 72% / 86% / 88%`).
- **Playwright + Axe (`npm run test:e2e`):** **5/5 specs passed** against isolated `e2eTestServer.ts` covering desktop (`1280x800`), tablet (`768x1024`), and mobile (`390x844`) viewports, keyboard navigation (`Tab`/`Enter`/`Space`), zero horizontal overflow, reload/nav draft retention, partial-match formatting, explicit non-AI starter fallback on `504`, and **0 Axe WCAG 2.2 AA violations**.
- **Runtime Performance:** Production server cold boot `1529.75 ms`, cold `/api/health` `47.43 ms`, warm `/api/health` `6.06 ms`; client production bundle `1,359.74 kB` raw assets across code-split lazy route chunks (`15.37–40.57 kB` raw / `2.76–6.77 kB` gzip).
- **Live Production Verification (`https://nexus-careeros.onrender.com`):**
  - Extended bundle verification (`VITE_ENABLE_EXTENDED_FIRESTORE=true` confirmed active).
  - Live Cloud Firestore verification across two independent anonymous users (`UID A` vs. `UID B`): owner write + readback passed and cross-user `getDoc`/`setDoc` returned `permission-denied` across all 9 collections.
  - Live API endpoint verification confirmed healthy `/api/health` and AI generation with Gemini primary + NVIDIA Nemotron fallback and Firebase Admin JWT authentication.
