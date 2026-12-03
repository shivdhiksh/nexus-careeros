# NEXUS AI — Autonomous Career Intelligence OS

An adaptive, full-stack Career Operating System built for **Indian engineering students** participating in the **PromptWars x InTheLoop** hackathon (Google for Developers & Hack2skill).

NEXUS AI unifies **all eight official CareerOS building blocks** inside a single obsidian-graphite-crimson workspace powered by **Google Gemini** (`gemini-3.5-flash-lite`), **Google Search Grounding**, **Firebase Anonymous Authentication**, **Cloud Firestore** (strict `firestore.rules`), optional **NVIDIA Nemotron 3** verification/fallback, and a centerpiece **Career Digital Twin** simulator.

Live Demo: `https://nexus-careeros.onrender.com`

---

## Architecture Overview

```mermaid
flowchart TD
    Student["Indian Engineering Student (Browser)"] -->|"WCAG 2.2 AA SPA (React 19 + Lazy Modules)"| SPA["Client Workspace (@nexus/client)"]
    SPA -->|"Anonymous Auth (authStateReady)"| FAuth["Firebase Auth"]
    SPA <-->|"User-Isolated Sync + Optimistic Merge"| Firestore[("Cloud Firestore + firestore.rules")]
    SPA -->|"Authorization: Bearer <Firebase ID Token>"| API["Node.js + Express Server (PORT)"]

    subgraph Backend ["Stateless Server Container (Zero Client Secrets)"]
        API --> Sec["Helmet CSP + CORS + UID/IP Rate Limiter + Firebase Admin Auth"]
        Sec --> Zod["Shared Zod Validation + PII Scrubbing (@nexus/shared)"]
        Zod --> Cache["User-Isolated Bounded LRU/TTL Cache (60 min TTL)"]
        Zod --> Engine["Deterministic Readiness + DAG Validator + Diff Engine"]
        Cache --> AI["Hybrid AI Provider (Atomic Quota + AbortController Deadlines)"]
    end

    AI -->|"Primary Structured JSON & Google Search Grounding"| Gemini["Google Gemini (@google/genai)"]
    AI -->|"Deep Verification & Quota/Error Fallback"| Nemotron["NVIDIA Nemotron 3 (NIM API)"]
    API -->|"Public Repo Metadata (Sanitized)"| GitHub["GitHub REST API"]
```

---

## Primary Competitive Innovation: Career Digital Twin

The **Career Digital Twin** lets students simulate major life and academic changes before committing them to their active roadmap:
- **Scenario Presets & Custom Controls:** Academic Examinations (`-50%` study hours + exam buffer), Internship Prep Sprint, Career Switch Track, Newly Acquired Skill Toggles, Weekly Hours (`2–60h/wk`), Constraints, and Target Completion Dates.
- **Measurable Before vs. After Deltas:** Displays side-by-side changes in estimated completion weeks, remaining learning hours, readiness planning score, and preserved completed nodes.
- **Connected OS Workflow:** Links simulation outcomes directly into Practice Quizzes (**Learn & Upskill**), Gap-Closing **Projects**, and the **Personal AI Career Agent**.

---

## All Eight CareerOS Building Blocks

| Block | Module Name | Implemented Capabilities |
|---|---|---|
| **01** | **AI Career Discovery** | Student intake (`CSE`, `IT`, `AI_DS`, `ECE`, `EEE`, `MECH`, `CIVIL`, `OTHER`), 5-axis Interest & Aptitude Matrix, 3 personalized career recommendations with explainable fit estimates, strengths matched, alternative career pathways, and skill gaps (`POST /api/profile/analyze`). |
| **02** | **Adaptive Career Roadmap** | 30-day & 90-day interactive SVG DAG dependency graph (`locked` -> `available` -> `in_progress` -> `completed`), topological week ordering, realistic hour budgets, recalculation preserving 100% of completed achievements, and before/after diffs (`POST /api/roadmap/generate`, `POST /api/roadmap/recalculate`). |
| **03** | **Learn & Upskill** | Synced daily learning missions, AI diagnostic multiple-choice skill assessments (`POST /api/learn/practice`), quiz score & weak-skill history, and verified official learning links retrieved strictly via Google Search Grounding (`POST /api/learn/resources`). |
| **04** | **Build & Showcase** | Tailored engineering project blueprints (`POST /api/projects/recommend`), trackable milestones, GitHub repository & README checklists, portfolio evidence URL/note attachment, and optional public GitHub portfolio inspection (`POST /api/github/analyze`). |
| **05** | **Opportunity Radar** | Search-grounded discovery across Hackathons, Scholarships, Competitions, Developer Events, Workshops/Certifications, and Open-Source programs (`POST /api/opportunities/discover`) returning only genuine grounded citations with retrieval dates and deadline tracking. Never fabricates listings or deadlines. |
| **06** | **Professional Identity Intelligence** | Privacy-conscious resume analyzer with client notice + server PII scrubbing (`sanitizePiiForAI`) returning **clearly labeled heuristic alignment estimates** (never proprietary ATS claims), LinkedIn headline/About guidance (`POST /api/identity/analyze-resume`), and AI mock interview question generation & answer coaching (`/api/identity/interview/*`). |
| **07** | **Internship & Job Intelligence** | Job description skill extraction & eligibility assessment strictly from user-supplied postings (`POST /api/jobs/analyze`), preparation plans, and persistent multi-stage application pipeline tracker (`researching` -> `preparing` -> `applied` -> `interviewing` -> `offer`/`rejected`). Never fabricates jobs, salaries, or guarantees. |
| **08** | **Personal AI Career Agent** | Unified advisor consuming live context across all 8 blocks (profile, roadmap, quizzes, projects/GitHub, saved opportunities, identity score, and job applications) with explicit user **Accept / Reject** confirmation prior to atomic roadmap patching (`POST /api/agent/advise`). |

---

## Security, Privacy & Production Resilience Controls

- **Zero Exposed Secrets & Error Redaction:** Credentials remain server-side only; `errorHandler.ts` strips API keys/tokens (`AIza...`, `nvapi-...`, `gh*_...`, `Bearer ...`) and attaches 8-char request correlation IDs.
- **PII Minimization:** `sanitizePiiForAI` scrubs email addresses, phone numbers, and government ID patterns (Aadhaar/PAN) before resume or JD text is sent to model providers.
- **Firestore Integrity & Concurrency Resilience:**
  - `stripUndefinedDeep` strips `undefined` fields prior to Firestore serialization.
  - `Promise.allSettled` read tracking prevents destructive cloud overwrites when a read fails or schema validation fails.
  - Serialized per-slice write queues paired with Firestore `runTransaction` optimistic merging preserve completed milestones across concurrent updates.
  - `firestore.rules` enforces `request.auth != null && request.auth.uid == userId`, schema key allowlists, payload caps, and final default-deny.
- **Dependency Audit Status (`npm audit --omit=dev`):**
  - Reports **4 High** advisories strictly inside one transitive client chain (`firebase@13.4.0 -> @firebase/firestore -> @grpc/grpc-js@1.9.16`, upstream gRPC server advisories `GHSA-m9gg-hp2v-232j` and `GHSA-f596-whhp-79r4`). The browser SPA uses `firebase/firestore/lite` HTTP transport (no gRPC server is instantiated), while server `firebase-admin` resolves `@grpc/grpc-js@1.14.7`. Documented transparently without forced breaking downgrades to `firebase@9.14.0`.

---

## Verification Results

- **Lint (`npm run lint`):** Passed (`eslint .` strict TypeScript + `jsx-a11y`, 0 errors, 0 warnings).
- **Typecheck (`npm run typecheck`):** Passed across `@nexus/shared`, `@nexus/server`, and `@nexus/client`.
- **Unit & Integration Tests (`npm test` -> `vitest run`):** **9/9 files, 41/41 tests passed** (readiness math, topological graph normalization, concurrent merge & `undefined` sanitization, PII scrubbing, per-UID quota/cache/rate-limit enforcement, NVIDIA response-body timeout, concurrency-before-quota ordering, 0/1-node recalculation, malformed JSON 502 handling, provider fallback, all 8-block routes, and static `firestore.rules` assertions).
- **End-to-End & Accessibility (`npm run test:e2e` -> Playwright + `@axe-core/playwright`):** **2/2 specs passed** against isolated `e2eTestServer.ts` (full 8-block student journey, WCAG 2.2 AA zero-violation scans, and `390x844` mobile overflow check).
- **Lighthouse Audit (Production Build on `http://localhost:8080`):**
  - **Accessibility:** `100`
  - **SEO:** `100`
  - **Best Practices:** `96`
  - **Performance:** `80` (lazy-split React modules `15–36 kB` each; `TBT` dominated by Firebase Web SDK runtime initialization).

---

## Local Setup & Commands

```bash
npm install
cp .env.example .env    # Fill GEMINI_API_KEY, FIREBASE_PROJECT_ID, VITE_FIREBASE_*, optional NVIDIA_API_KEY
npm run dev             # API (:8080) + Vite client (:5173)
```

### Quality & Verification Scripts
```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run verify:live
npm run audit:deps
```

---

## Deployment (Render Free & Google Cloud Run)

- **Render Free Blueprint (`render.yaml`):**
  - Build Command: `npm ci --include=dev && npm run build`
  - Start Command: `npm start`
  - Health Check Path: `/api/health`
  - Optional Extended Cloud Collections: Published `firestore.rules` in Firebase Console currently covers `profile`, `roadmap`, `projects`, `agent`, `github`. Publish the updated [firestore.rules](firestore.rules) in Firebase Console and set `VITE_ENABLE_EXTENDED_FIRESTORE=true` on rebuild if you also want `learn`, `opportunities`, `identity`, and `applications` synced in Cloud Firestore (otherwise they persist cleanly per user in browser `localStorage` without console permission errors).
- **Google Cloud Run (`Dockerfile`):** Supports `VITE_FIREBASE_*` build args, Secret Manager runtime credentials, `PORT` binding (`8080`), and stateless scaling.
