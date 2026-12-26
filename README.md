# Krikbuzz Live

**Krikbuzz Live** is a full-stack, real-time cricket platform built with a clean separation between frontend and backend services.

> **Current Status:** Phase 10 complete — Hardened, tested (138 backend + 8 frontend tests, 50-client WS load benchmark), and deployment-ready (`render.yaml`, `frontend/vercel.json`, `backend/Dockerfile`, [`DEPLOYMENT.md`](./DEPLOYMENT.md), [`TEST_REPORT.md`](./TEST_REPORT.md)).

## Architecture Overview

```mermaid
flowchart LR
  User["Browser / Mobile Client\n(Next.js 15 + React Query)"]
  Vercel["Vercel\n(Frontend SSR & Static Assets)"]
  Render["Render Web Service\n(Express 5 API + Socket.IO /ws)"]
  Sim["Demo Ball Simulator\n(1 ball / 3s + Mongo Lease Lock)"]
  Mongo["MongoDB Atlas\n(Source of Truth)"]
  Gemini["Google Gemini API\n(Moderation, Commentary, Q&A)"]

  User -->|HTTPS| Vercel
  User -->|REST + Bearer JWT| Render
  User <-->|Persistent WebSocket /ws| Render
  Sim -->|Persist seq first| Mongo
  Sim -.->|Non-blocking emit| Render
  Render <--> Mongo
  Render -.->|Async / Timeout-guarded| Gemini
```

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js (App Router), React, TypeScript, Tailwind CSS |
| **Backend** | Node.js, Express 5, TypeScript, Zod, bcrypt, JSON Web Tokens, Helmet, CORS |
| **Database** | MongoDB, Mongoose 8 |
| **Real-time** | Socket.IO (initialized in Phase 1; events planned in later phases) |
| **Testing** | Vitest, Supertest |
| **Tooling** | ESLint (flat config), Prettier, `tsx` |

## Project Structure

```text
krikbuzz/
├── frontend/                   # Next.js + TypeScript + Tailwind CSS app
│   ├── src/
│   │   ├── app/                # App Router pages & layouts
│   │   ├── components/         # Reusable UI components
│   │   └── lib/                # Config & Socket.IO client helpers
│   ├── public/                 # Static assets
│   ├── .env.example
│   ├── eslint.config.mjs
│   ├── next.config.ts
│   ├── postcss.config.mjs
│   ├── tsconfig.json
│   └── package.json
├── backend/                    # Express + TypeScript + MongoDB API server
│   ├── src/
│   │   ├── config/             # Env parsing & MongoDB/Mongoose connection
│   │   ├── controllers/        # Thin HTTP controllers
│   │   ├── middleware/         # Validation, 404 & centralized error handlers
│   │   ├── models/             # User, Match, Ball, Prediction, ChatMessage
│   │   ├── routes/             # /api/health, /api/matches
│   │   ├── scripts/            # Idempotent seed runner & demo dataset
│   │   ├── services/           # Match & Ball business logic
│   │   ├── sockets/            # Socket.IO server setup (Phase 1)
│   │   ├── utils/              # ApiError, asyncHandler, pagination helpers
│   │   ├── validators/         # Zod request validation schemas
│   │   ├── app.ts              # Express app factory
│   │   └── server.ts           # HTTP bootstrap & graceful shutdown
│   ├── tests/
│   │   ├── api/                # Supertest API tests
│   │   └── unit/               # Unit tests (models, validators, services, errors)
│   ├── .env.example
│   ├── eslint.config.mjs
│   ├── tsconfig.json
│   ├── vitest.config.mts
│   └── package.json
├── .gitignore
├── .prettierignore
├── .prettierrc
├── package.json                # Convenience root scripts
├── PROJECT_ROADMAP.md
└── README.md
```

## Prerequisites

- **Node.js** `>= 20.x` (verified with `v24.13.0`)
- **npm** `>= 10.x`
- **MongoDB** (local MongoDB Community Server or MongoDB Atlas URI)
  - Note: If MongoDB is temporarily unreachable at startup, the server logs a warning and continues serving `GET /api/health` (`{"status":"ok"}`), while database-backed `/api/matches*` routes respond with HTTP `503`.

## Setup Instructions

### 1. Install Dependencies

From the project root:

```bash
npm run install:all
```

Or install each app individually:

```bash
cd backend && npm install
cd ../frontend && npm install
```

### 2. Configure Environment Variables

Copy each `.env.example` file to create local environment files (never commit `.env` or `.env.local`):

**Windows (PowerShell):**

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
```

**macOS / Linux:**

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Backend environment variables (`backend/.env`):

| Variable | Default | Description |
| --- | --- | --- |
| `NODE_ENV` | `development` | Runtime environment (`development` / `production`) |
| `PORT` | `5000` | HTTP port for the Express API server |
| `CLIENT_ORIGIN` | `http://localhost:3000` | Comma-separated allowed CORS origins |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/krikbuzz_live` | MongoDB connection string (never commit secrets) |
| `MONGODB_DB_NAME` | `krikbuzz_live` | Target database name |
| `MONGODB_SERVER_SELECTION_TIMEOUT_MS` | `5000` | Connection selection timeout (ms) |
| `MONGODB_MAX_POOL_SIZE` | `10` | Mongoose connection pool size |
| `MONGODB_AUTO_SEED` | `false` | If `true`, idempotently seeds the `demo` match on startup when connected |
| `DEFAULT_PAGE_LIMIT` | `20` | Default pagination page size |
| `MAX_PAGE_LIMIT` | `100` | Maximum allowed pagination page size |
| `JWT_SECRET` | *(required, ≥ 32 chars)* | Secret key used to sign/verify HS256 JWTs (never commit secrets) |
| `JWT_EXPIRES_IN` | `1h` | Access token lifetime (e.g., `15m`, `1h`, `7d`) |
| `BCRYPT_SALT_ROUNDS` | `12` | bcrypt cost factor for password hashing |
| `SIMULATOR_AUTO_START` | `true` (non-test) | Automatically ensures and simulates the `demo` match when MongoDB connects |
| `SIMULATOR_INTERVAL_MS` | `3000` | Delivery generation interval in milliseconds (default: 1 ball / 3 seconds) |
| `SIMULATOR_LOCK_TTL_MS` | `10000` | MongoDB lease TTL preventing duplicate simulation across instances |
| `CHAT_RATE_LIMIT_MAX` | `5` | Max chat messages per user per sliding window |
| `CHAT_RATE_LIMIT_WINDOW_MS` | `10000` | Chat rate-limit window duration in milliseconds |
| `GEMINI_API_KEY` | *(optional)* | Gemini API key for AI chat moderation (never commit real keys; falls back safely if unset) |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model used for moderation, commentary, and Q&A |
| `GEMINI_MODERATION_TIMEOUT_MS` | `4000` | Request timeout before falling back to local moderation safeguards |
| `GEMINI_AI_TIMEOUT_MS` | `5000` | Timeout (ms) for commentary and Ask the Match requests |
| `GEMINI_AI_MAX_RETRIES` | `1` | Retry count on transient `429`/5xx Gemini errors |
| `GEMINI_COMMENTARY_ENABLED` | `true` (non-test) | Enable asynchronous background ball commentary generation |
| `GEMINI_QA_CACHE_TTL_MS` | `15000` | Cache TTL (ms) for identical Ask the Match queries per `lastBallSeq` |
| `SOCKET_CORS_ORIGIN` | *(defaults to `CLIENT_ORIGIN`)* | Allowed Socket.IO CORS origins |
| `SOCKET_PATH` | `/ws` | Socket.IO / WebSocket endpoint path |
| `SOCKET_REQUIRE_AUTH` | `true` | Require valid Bearer JWT on WebSocket handshake |
| `SOCKET_PING_INTERVAL_MS` | `25000` | Heartbeat ping interval (ms) |
| `SOCKET_PING_TIMEOUT_MS` | `10000` | Heartbeat timeout before closing stale socket (ms) |
| `SOCKET_MAX_BUFFER_SIZE` | `2000` | Per-client replay buffer cap to protect against stalled consumers |
| `API_RATE_LIMIT_MAX` | `200` | Max general `/api` requests per IP per window (health check excluded) |
| `API_RATE_LIMIT_WINDOW_MS` | `60000` | General API rate-limit window (ms) |
| `AUTH_RATE_LIMIT_MAX` | `25` | Max login/signup attempts per IP per window |
| `AUTH_RATE_LIMIT_WINDOW_MS` | `900000` | Auth rate-limit window (15 min default) |
| `ASK_RATE_LIMIT_MAX` | `20` | Max Ask the Match requests per IP per window |
| `ASK_RATE_LIMIT_WINDOW_MS` | `60000` | Ask the Match rate-limit window (ms) |

Generate a strong `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Frontend environment variables (`frontend/.env.local`):

- `NEXT_PUBLIC_API_URL=http://localhost:5000`
- `NEXT_PUBLIC_SOCKET_URL=http://localhost:5000`

### 3. Seed Demo Data

With MongoDB running and `MONGODB_URI` configured in `backend/.env`, run the idempotent seed script to create the `demo` match (`India vs Australia — 1st T20I`), 12 sequential balls (`seq: 1..12`), sample users, a prediction, and a chat message:

```bash
npm run seed:backend
# or inside backend/:
npm run seed
```

### 4. Run in Development

```bash
# Terminal 1 — Backend (http://localhost:5000)
npm run dev:backend

# Terminal 2 — Frontend (http://localhost:3000)
npm run dev:frontend
```

### 5. Run Backend Tests

```bash
npm run test:backend
# or inside backend/:
npm test
```

## Backend API Endpoints (Phases 2–8)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health check returning `{"status":"ok"}` |
| `POST` | `/api/auth/signup` | Public | Register a new `fan` account (`{ name, email, password }`) |
| `POST` | `/api/auth/login` | Public | Authenticate and receive `{ token, user }` |
| `GET` | `/api/auth/me` | Bearer JWT | Return the authenticated user's profile |
| `GET` | `/api/auth/admin-check` | Bearer JWT (`admin`) | Verify server-side admin-only RBAC |
| `GET` | `/api/matches` | Public | Paginated match list (`page`, `limit`, `status`, `format`) |
| `GET` | `/api/matches/:id` | Public | Match details by slug (e.g., `demo`) or MongoDB ObjectId |
| `GET` | `/api/matches/:id/balls` | Public | Paginated ball-by-ball feed ordered by `seq` asc (`since`, `page`, `limit`) |
| `POST` | `/api/matches/:id/simulate` | Bearer JWT (`admin`) | Start, stop, or restart ball simulation (`{ action, intervalMs? }`) |
| `POST` | `/api/matches/:id/predictions` | Bearer JWT (`fan`) | Submit next-over run prediction (`{ innings, over, bucket }`) |
| `GET` | `/api/matches/:id/leaderboard` | Public | Paginated ranked prediction leaderboard for a match |
| `GET` | `/api/matches/:id/chat` | Public | Fetch recent approved chat history (`limit`, optional ISO `since`) |
| `POST` | `/api/matches/:id/chat` | Bearer JWT | Send moderated fan chat message (`{ text }`; rate-limited 5 / 10s) |
| `POST` | `/api/matches/:id/ask` | Public | Ask natural-language questions grounded strictly in MongoDB match data |

### Demo Ball Simulator (Phase 4)

- When MongoDB is connected and `SIMULATOR_AUTO_START=true`, the backend automatically seeds/reconciles the `demo` match and generates **one realistic delivery every 3 seconds** (dots, 1/2/3s, 4s, 6s, wickets, wides, no-balls, byes, leg-byes) independent of any frontend connection.
- Wides and no-balls do **not** increment legal deliveries or overs.
- Every generated ball is permanently stored with a strictly increasing unique `seq`. Restarting a completed demo match advances `cycleStartSeq` without deleting historical deliveries.
- Scoreboards, extras breakdowns, run rates, and batting/bowling statistics are automatically reconciled from persisted balls on server startup.
- Admin control examples:

```bash
# Start simulator (3s interval)
curl -X POST http://localhost:5000/api/matches/demo/simulate \
  -H "Authorization: Bearer <ADMIN_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"action":"start","intervalMs":3000}'

# Stop simulator
curl -X POST http://localhost:5000/api/matches/demo/simulate \
  -H "Authorization: Bearer <ADMIN_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"action":"stop"}'

# Restart demo match cycle (preserves ball history & strictly increasing seq)
curl -X POST http://localhost:5000/api/matches/demo/simulate \
  -H "Authorization: Bearer <ADMIN_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"action":"restart","intervalMs":3000}'
```

### Real-Time WebSocket Delivery (Phase 5)

- **Endpoint:** Socket.IO server mounted on the Express HTTP server at path **`/ws`**.
- **Subscription query:** `matchId=<id>&since=<seq>` (e.g., `?matchId=demo&since=12`).
- **Authentication:** Pass JWT via `auth: { token }`, `Authorization: Bearer <token>`, or `?token=<jwt>` when `SOCKET_REQUIRE_AUTH=true`.
- **Ball event payload (`ball` event):**
  ```json
  {
    "type": "ball",
    "seq": 13,
    "data": { "id": "...", "matchId": "demo", "seq": 13, "innings": 1, "over": 2, "ballInOver": 1, "runs": { "batter": 4, "extras": 0, "total": 4 } }
  }
  ```
- **Race-free replay:** Newly connected subscribers are registered synchronously in `replaying` mode before the MongoDB query runs. Live broadcasts arriving mid-replay are buffered, deduplicated against historical results, drained ascending by `seq`, and followed by `replay_complete` before switching to live delivery.
- **Persistence first:** The simulator awaits `BallModel.create` and `MatchModel.updateOne` before scheduling non-blocking broadcasts via `setImmediate`.
- **Client reconnection:** `frontend/src/lib/socket.ts` exports `createMatchSocketClient(...)` which tracks `lastSeq`, drops duplicates, and automatically updates `since` to `lastSeq` on every `reconnect_attempt`.

### Predictions & Live Leaderboard (Phase 6)

- **Buckets:** `0-5`, `6-10`, `11+` (0-indexed `over`, matching `Ball.over`).
- **Scoring:** Exact bucket = **`10` pts**, adjacent bucket = **`3` pts**, opposite bucket = **`0` pts**.
- **Locking:** Server-side only (never trusts client timestamps). Rejects submissions with HTTP `409` if the match isn't live, the innings finished, the over already started (by legal ball count or any persisted wide/no-ball), or the fan already predicted that over.
- **Idempotency & restarts:** Unique compound index prevents duplicate predictions under concurrent requests; atomic `findOneAndUpdate` prevents double scoring; `cycleStartSeq` isolates predictions across demo simulator restarts.
- **WebSocket events:** `prediction_update` (aggregated bucket counts), `prediction_status` (`locked` / `scored`), and `leaderboard` (live ranked standings after scoring).

### Fan Chat & AI Moderation (Phase 7)

- **Rate limiting:** Sliding-window server-side limit of **5 messages per user per 10 seconds** (`429 RATE_LIMIT_EXCEEDED` with `Retry-After` header). Enforced before AI moderation so spammers cannot exhaust Gemini quota.
- **Moderation pipeline:** Sanitizes control/zero-width characters → deterministic pre-check against threats/hate/abuse (defeats prompt injection) → Gemini API classification via `x-goog-api-key` header with `<user_message_data>` delimiters & `4000ms` timeout → safe local fallback on timeout/error/unset key.
- **Zero persistence of rejected content:** Blocked messages return HTTP `422 MESSAGE_REJECTED` and are **never** stored in MongoDB or broadcast.
- **Real-time delivery:** Approved messages emit `chat_message` strictly to subscribers of that match room. Recent/missed history is available via `GET /api/matches/:id/chat?since=<ISO>&limit=50` or WebSocket `get_chat_history` → `chat_history`.

### Gemini AI Commentary & Ask the Match (Phase 8)

- **Official SDK:** Uses `@google/genai` (`backend/src/services/ai.service.ts`) with timeouts, controlled exponential-backoff retries on transient `429`/5xx errors, and bounded TTL caching.
- **Async ball commentary:** After each delivery is stored and broadcast, `enqueueBallCommentary()` runs in the background (`setImmediate`), prevents duplicate generation via in-flight lock + `commentarySource` guard, falls back to deterministic commentary on failure, updates MongoDB, and emits `commentary_update` over WebSockets.
- **Ask the Match (grounded RAG):**
  ```bash
  curl -X POST http://localhost:5000/api/matches/demo/ask \
    -H "Content-Type: application/json" \
    -d '{"question":"Who is the top scorer?"}'
  ```
  Retrieves actual MongoDB match stats + recent deliveries, refuses out-of-scope/missing facts explicitly (`"That information is not available in the match data."`), caches answers keyed by `lastBallSeq`, and falls back deterministically when Gemini is unavailable.

### Frontend Pages (Phase 9)

| Route | Access | Features |
| --- | --- | --- |
| `/` | Public | Broadcast hero, live API health badge, matches directory |
| `/matches/[id]` | Public (WS/chat/predict require login) | Live scoreboard, recent deliveries, AI commentary feed, batting/bowling scorecard, next-over predictions (`0-5`, `6-10`, `11+`), live leaderboard, moderated fan chat, and **Ask the Match** AI chat |
| `/login` | Public | Email/password login form with JWT persistence |
| `/signup` | Public | Fan registration with inline validation & auto-login |
| `/profile` | Protected | User profile, role badge, and prediction statistics |
| `/admin` | Protected (`admin`) | Ball simulator start/stop/restart console |

Example authentication flow:

```bash
# 1. Signup (always creates role: "fan")
curl -X POST http://localhost:5000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"name":"Rohit Fan","email":"rohit@example.com","password":"Password123"}'

# 2. Login to get JWT token
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"rohit@example.com","password":"Password123"}'

# 3. Call protected endpoint with Bearer token
curl http://localhost:5000/api/auth/me \
  -H "Authorization: Bearer <JWT_TOKEN>"
```

Example health check:

```bash
curl http://localhost:5000/api/health
# {"status":"ok"}
```

Example match balls cursor fetch:

```bash
curl "http://localhost:5000/api/matches/demo/balls?since=8&limit=10"
```

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run install:all` | Install dependencies for both `backend` and `frontend` |
| `npm run dev:backend` | Run Express backend with hot reload (`tsx watch`) |
| `npm run dev:frontend` | Run Next.js frontend dev server |
| `npm run seed:backend` | Idempotently seed the `demo` match and sample records |
| `npm run test:backend` | Run Vitest unit & API tests for the backend |
| `npm run build` | Compile backend and build frontend |
| `npm run lint` | Run ESLint in both packages |
| `npm run typecheck` | Run TypeScript checks in both packages |
| `npm run format` | Format source files with Prettier |
| `npm run format:check` | Verify formatting with Prettier |

## Deployment & Live Verification

- Production deployment manifests are ready at [`render.yaml`](./render.yaml) (Render backend + WebSockets), [`backend/Dockerfile`](./backend/Dockerfile) (containerized option), and [`frontend/vercel.json`](./frontend/vercel.json) (Vercel frontend).
- Step-by-step MongoDB Atlas, Render, Vercel, index-sync (`npm --prefix backend run db:sync-indexes`), and post-deployment smoke test instructions are in **[DEPLOYMENT.md](./DEPLOYMENT.md)**.
- Latest automated test, security, bundle-size, and 50-client load-test results are in **[TEST_REPORT.md](./TEST_REPORT.md)**.
- **Live URLs:** *Pending cloud deployment (no Render/Vercel/MongoDB Atlas credentials are configured in this local environment).*

## Roadmap

See [PROJECT_ROADMAP.md](./PROJECT_ROADMAP.md) for the complete phased development plan and checklists.
