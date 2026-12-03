# NEXUS AI — Autonomous Career Intelligence OS

An adaptive, enterprise-grade Career Operating System built for **Indian engineering students** participating in the **PromptWars x InTheLoop** hackathon (Google for Developers & Hack2skill).

NEXUS AI replaces static career checklists and generic chatbots with a **deterministic readiness & DAG roadmap engine** paired with **Google Gemini** (plus optional **NVIDIA Nemotron 3** deep verification), **Google Search Grounding**, **Firebase Anonymous Authentication & Cloud Firestore**, and a **Career Digital Twin** simulator.

---

## Architecture Overview

```mermaid
flowchart TD
    Student["Indian Engineering Student (Browser)"] -->|"WCAG 2.2 AA UI (React 19 + Tailwind)"| SPA["Client SPA (Lazy-Loaded Modules)"]
    SPA -->|"Anonymous Session"| FAuth["Firebase Auth"]
    SPA <-->|"User-Isolated Persistence (users/{uid}/...)"| Firestore[("Cloud Firestore + firestore.rules")]
    SPA -->|"Authorization: Bearer <Firebase ID Token>"| API["Node.js + Express Server (PORT)"]

    subgraph Backend ["Cloud Run Container (Zero Client Secrets)"]
        API --> Sec["Helmet + CORS + Rate Limiter + Firebase Admin Auth"]
        Sec --> Zod["Shared Zod Validation (@nexus/shared)"]
        Zod --> Cache["User-Isolated Bounded LRU/TTL Cache"]
        Zod --> Engine["Deterministic Readiness + DAG Graph Validator + Diff Engine"]
        Cache --> AI["Hybrid AI Provider"]
    end

    AI -->|"Primary Structured JSON & Google Search Grounding"| Gemini["Google Gemini (@google/genai)"]
    AI -->|"Explicit Deep Verification Only (Graceful Gemini Fallback)"| Nemotron["NVIDIA Nemotron 3 (NIM API)"]
    API -->|"Public Repo Metadata (Sanitized)"| GitHub["GitHub REST API"]
```

---

## Core Modules & Capabilities

1. **Student Intelligence Profile:** Captures engineering branch (`CSE`, `IT`, `AI_DS`, `ECE`, `EEE`, `MECH`, `CIVIL`, `OTHER`), year of study, CGPA, current skills with proficiency levels, weekly study budget (`2–60h/wk`), academic constraints (end-sem exams, hostel bandwidth, college lab hours), and generates personalized career fit recommendations.
2. **Career Command Center:** Computes a transparent **Career Readiness Planning Estimate** (`45%` skill coverage + `30%` milestone progress + `15%` project execution + `10%` weekly consistency), explicitly labeled as a planning estimate rather than a guaranteed career outcome. Includes a skill-gap matrix, daily missions, next-best-step guidance, and **Live Career Intelligence** via Gemini Google Search Grounding with real retrieved source URLs and timestamps.
3. **Adaptive Roadmap Engine:** Generates 30-day and 90-day DAG skill trees, enforces acyclic prerequisite dependencies (`locked` -> `available` -> `in_progress` -> `completed`), recalculates unfinished tasks when constraints change, **preserves 100% of completed achievements**, and logs an explicit adaptation audit trail.
4. **Career Digital Twin:** Interactive what-if simulator where students adjust weekly hours, target career, constraints, and target completion date, inspect **Before vs. After** timeline and readiness deltas, and commit or discard revisions.
5. **Project & GitHub Portfolio Intelligence:** Recommends gap-closing projects with trackable milestones and repository/README checklists, plus optional public GitHub profile inspection via the GitHub REST API (explicitly distinguishing observed repository evidence from proof of expertise).
6. **Personal AI Career Agent:** Context-aware advisor producing structured weekly action priorities and proposed roadmap patches that students explicitly **Accept** or **Reject**.

---

## Satisfaction of Hack2skill AI Evaluation Requirements

1. **Code Quality:** Strict TypeScript monorepo (`shared`, `server`, `client`), shared Zod contracts, ESLint (`typescript-eslint` strictTypeChecked + `jsx-a11y` + `react-hooks`), modular services, and zero duplicated math between client and server.
2. **Security:**
   - Server-side-only credentials (`GEMINI_API_KEY`, `NVIDIA_API_KEY`, `GITHUB_TOKEN`, Firebase Admin credentials).
   - `helmet` CSP & security headers, strict CORS, `express-rate-limit` (180 general / 30 AI requests per 15 min per UID/IP), `256kb` JSON payload cap, and Zod request validation.
   - `firebase-admin` ID token verification on all `/api/*` AI/GitHub routes.
   - `firestore.rules` enforcing `request.auth != null && request.auth.uid == userId` with field/list size limits and default-deny on all other paths.
   - Control-character and prompt-injection filtering (`sanitizeUntrustedText`) on student and external GitHub inputs.
3. **Efficiency:** Compact JSON prompts instead of verbose chat replay, user-isolated SHA-256 LRU/TTL response cache (`250` entries, `60 min` TTL), optional Nemotron invocation only on explicit verification requests (with automatic Gemini-quota fallback), and `React.lazy` + `Suspense` route/module code splitting.
4. **Testing:**
   - Vitest unit & integration tests (6 files, 25 tests) for deterministic readiness math, DAG cycle/dangling-dependency repair, completed-work preservation, prompt-injection sanitization, malformed AI JSON rejection, timeouts, 401/400/403/502/503 API error handling, 429 rate limiting, UID-isolated caching, Nemotron-to-Gemini fallback, and static `firestore.rules` assertions.
   - Playwright E2E + `@axe-core/playwright` automated WCAG 2.2 AA checks across the complete student journey (running against an isolated E2E test server `server/src/e2eTestServer.ts` and `client/dist-e2e`).
5. **Accessibility (WCAG 2.2 AA):** Semantic landmarks, skip-to-main link, high-contrast obsidian/graphite/platinum/crimson palette, visible focus indicators, keyboard-navigable skill tree nodes, `aria-live` status updates, non-color-only priority badges, and `prefers-reduced-motion` support in both CSS and the canvas `ParticleCore`.
6. **Google Services:** Genuine `@google/genai` integration (structured outputs + Google Search grounding), Firebase Anonymous Auth + Cloud Firestore, and Cloud Run containerization (`Dockerfile` listening on `PORT`).
7. **Problem Statement Alignment:** Every module directly serves Indian engineering students navigating career uncertainty, academic constraints, and continuous roadmap adaptation—never a generic chatbot.

---

## Local Development Setup

### Prerequisites
- Node.js `>= 22.0.0` and npm `>= 10`
- A Google Gemini API key (`GEMINI_API_KEY`)
- A Firebase project with **Anonymous Authentication** and **Cloud Firestore** enabled (or Firebase Local Emulator Suite)
- *(Optional)* An NVIDIA NIM API key (`NVIDIA_API_KEY`) for Nemotron 3 deep verification

### Setup & Run
1. Install workspace dependencies:
   ```bash
   npm install
   ```
2. Copy environment template and fill in your credentials (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
3. Run development servers (API on `:8080`, Vite client on `:5173`):
   ```bash
   npm run dev
   ```

### Verification Commands
```bash
npm run lint         # ESLint strict TypeScript + jsx-a11y
npm run typecheck    # Strict tsc across shared, server, client
npm test             # Vitest unit & integration tests
npm run build        # Production shared + client + server build
npm run test:e2e     # Playwright end-to-end + Axe-core WCAG 2.2 AA audit
npm run verify:live  # Non-destructive check against configured .env services
npm run audit:deps   # Dependency vulnerability check
```

---

## Render Free Deployment (Recommended Without Cloud Billing)

A Blueprint file (`render.yaml`) is included for zero-cost deployment on Render:

1. Push this repository to a public GitHub repo (`.gitignore` excludes `.env`, `node_modules/`, `dist/`, `dist-e2e/`, `test-results/`, and any `*service-account*.json`).
2. In Render -> **New -> Web Service** (or **Blueprint** via `render.yaml`), connect your GitHub repository:
   - **Runtime:** `Node`
   - **Plan:** `Free`
   - **Build Command:** `npm ci --include=dev && npm run build` *(required so Vite/TypeScript devDependencies run even with `NODE_ENV=production`)*
   - **Start Command:** `npm start` *(runs `node server/dist/index.js` bound to `0.0.0.0:$PORT`)*
   - **Health Check Path:** `/api/health`
3. Add Environment Variables in Render:
   - **Server Secrets:** `NODE_ENV=production`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_RPM_LIMIT=5`, `GEMINI_RPD_LIMIT=20`, `FIREBASE_PROJECT_ID=nexus-careeros`, `CLIENT_ORIGIN=https://<your-render-service>.onrender.com`, plus optional `NVIDIA_API_KEY`, `NVIDIA_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b`, `GITHUB_TOKEN`.
   - **Public Client Firebase Config (baked into Vite at build time):** `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID`, `VITE_USE_FIREBASE_EMULATOR=false`.

---

## Google Cloud Run Deployment Prerequisites

1. Ensure a Google Cloud project exists with **Cloud Run API**, **Artifact Registry API** (or Cloud Build), and **Secret Manager API** enabled and an active billing account linked.
2. Publish `firestore.rules` in Firebase Console (or via `firebase deploy --only firestore:rules`).
3. Store `GEMINI_API_KEY` (and optional `NVIDIA_API_KEY`, `GITHUB_TOKEN`) in **Google Secret Manager** and mount them on a least-privilege Cloud Run service account.
4. Pass `VITE_FIREBASE_*` build args when building the container image (`Dockerfile` supports `ARG VITE_FIREBASE_*`), and deploy listening on `$PORT` (`8080`) with `NODE_ENV=production`, `FIREBASE_PROJECT_ID`, and `CLIENT_ORIGIN` set.
   *(The app opens directly with Firebase Anonymous Authentication so students can start immediately without manual sign-up while keeping every user's Firestore documents strictly isolated by UID.)*
