# Krikbuzz Live

A full-stack real-time cricket application featuring live ball-by-ball simulation, Socket.IO scoreboard sync, next-over fan predictions, a live leaderboard, AI-moderated fan chat, Gemini ball commentary, and an **Ask the Match** assistant.

## Features

- **Live Match Centre** — Real-time scoreboard, overs, run rate, extras, recent deliveries, and batting/bowling scorecard.
- **Ball Simulator** — Realistic delivery simulation (dots, singles/doubles/triples, fours, sixes, wickets, wides, no-balls, byes, leg-byes) for the always-available `demo` match, with MongoDB-backed persistence and restart recovery.
- **Real-Time WebSockets** — Socket.IO (`/ws`) with JWT auth, automatic reconnection, sequence tracking, and race-free missed-ball replay.
- **Predictions & Leaderboard** — Fans predict runs in the next over (`0-5`, `6-10`, `11+`), locked server-side before the over begins, scored automatically (`10` exact / `3` adjacent / `0` miss), and ranked live.
- **Moderated Fan Chat** — Match-specific chat rooms with rate limiting (`5` messages / `10s`) and Gemini AI moderation (with safe local fallback).
- **AI Commentary & Ask the Match** — Asynchronous Gemini ball-by-ball commentary plus a grounded Q&A assistant that answers strictly from stored MongoDB match data.
- **Authentication & RBAC** — Secure signup/login (`bcrypt` + HS256 JWT) with `fan` and `admin` roles.
- **Admin Console** — Start, stop, or restart the demo match simulator.

## Architecture

```mermaid
flowchart LR
  User["Browser / Mobile\n(Next.js 15 + React Query)"]
  Vercel["Vercel\n(Frontend)"]
  Render["Render\n(Express 5 + Socket.IO /ws)"]
  Sim["Ball Simulator\n(1 ball / 3s)"]
  Mongo["MongoDB Atlas"]
  Gemini["Google Gemini API"]

  User -->|HTTPS| Vercel
  User -->|REST + JWT| Render
  User <-->|WebSocket /ws| Render
  Sim -->|Persist seq| Mongo
  Sim -.->|Broadcast| Render
  Render <--> Mongo
  Render -.->|Async / Timeout-guarded| Gemini
```

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, Lucide React, TanStack React Query, Socket.IO Client
- **Backend:** Node.js, Express 5, TypeScript, Mongoose 8, Socket.IO, Zod, bcrypt, JSON Web Tokens, Helmet, CORS, `@google/genai`
- **Database:** MongoDB / MongoDB Atlas
- **Testing & Tooling:** Vitest, Supertest, ESLint, Prettier

## Project Structure

```text
krikbuzz/
├── frontend/              # Next.js web application
│   ├── src/app/           # Pages (/, /matches/[id], /login, /signup, /profile, /admin)
│   ├── src/components/    # UI, layout, auth & live match components
│   ├── src/hooks/         # useMatchSocket real-time hook
│   └── src/lib/           # API client, auth context, Socket.IO client, helpers
├── backend/               # Express + Socket.IO API server
│   ├── src/config/        # Environment parsing & MongoDB connection
│   ├── src/controllers/   # HTTP controllers
│   ├── src/middleware/    # Auth, validation, rate limiting, sanitization, compression
│   ├── src/models/        # User, Match, Ball, Prediction, ChatMessage
│   ├── src/routes/        # API routes
│   ├── src/scripts/       # Seed script & production index sync
│   ├── src/services/      # Business logic & Gemini AI services
│   ├── src/simulation/    # Cricket outcomes, scoring & prediction logic
│   ├── src/sockets/       # Socket.IO server, auth, replay & broadcaster
│   └── tests/             # Unit, API, contract, security & load tests
├── render.yaml            # Render deployment blueprint
├── DEPLOYMENT.md          # Production deployment guide
└── TEST_REPORT.md         # Automated test & load benchmark results
```

## Quick Start

### 1. Prerequisites

- Node.js `>= 20.x`
- npm `>= 10.x`
- MongoDB (local or MongoDB Atlas)

### 2. Install Dependencies

```bash
npm run install:all
```

### 3. Configure Environment Variables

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

Set these required values in `backend/.env`:

```env
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/krikbuzz_live
JWT_SECRET=<random-secret-at-least-32-chars>
CLIENT_ORIGIN=http://localhost:3000
GEMINI_API_KEY=<optional-gemini-api-key>
```

Generate a strong `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

And in `frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:5000
NEXT_PUBLIC_SOCKET_URL=http://localhost:5000
```

> Never commit `.env`, `.env.local`, API keys, or database credentials.

### 4. Seed Demo Data (Optional)

When `SIMULATOR_AUTO_START=true`, the backend automatically ensures the `demo` match exists on startup. You can also seed manually:

```bash
npm run seed:backend
```

### 5. Run Locally

```bash
# Terminal 1 — Backend (http://localhost:5000)
npm run dev:backend

# Terminal 2 — Frontend (http://localhost:3000)
npm run dev:frontend
```

Open http://localhost:3000 (or go straight to http://localhost:3000/matches/demo).

## Admin Account

Signup always assigns the `fan` role for security.

- **Seeded Admin Email:** `maya.demo@krikbuzz.live`
- **Password:** Randomly generated on seed (no hardcoded password is stored in the repository).

To use admin features (`/admin` simulator controls), sign up with your own email at `/signup` and promote it in MongoDB:

```javascript
db.users.updateOne(
  { email: "your-email@example.com" },
  { $set: { role: "admin" } }
)
```

*(Then log out and log back in so your JWT includes `role: "admin"`.)*

## API Endpoints

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health check (`{"status":"ok"}`) |
| `POST` | `/api/auth/signup` | Public | Register a `fan` account (`{ name, email, password }`) |
| `POST` | `/api/auth/login` | Public | Login and receive `{ token, user }` |
| `GET` | `/api/auth/me` | JWT | Current authenticated user profile |
| `GET` | `/api/matches` | Public | Paginated list of matches |
| `GET` | `/api/matches/:id` | Public | Match details by slug (`demo`) or ObjectId |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Ball feed ordered by `seq` ascending |
| `POST` | `/api/matches/:id/simulate` | JWT (`admin`) | Start, stop, or restart simulator |
| `POST` | `/api/matches/:id/predictions` | JWT (`fan`) | Submit prediction (`{ innings, over, bucket }`) |
| `GET` | `/api/matches/:id/leaderboard` | Public | Ranked prediction leaderboard |
| `GET` | `/api/matches/:id/chat` | Public | Recent approved chat messages |
| `POST` | `/api/matches/:id/chat` | JWT | Send moderated message (`5` / `10s` limit) |
| `POST` | `/api/matches/:id/ask` | Public | Grounded **Ask the Match** Q&A |

### WebSocket Endpoint

- **Path:** `/ws`
- **Query:** `matchId=<id>&since=<seq>`
- **Auth:** `auth: { token }` or `Authorization: Bearer <token>`
- **Server events:** `ball`, `replay_complete`, `commentary_update`, `prediction_update`, `prediction_status`, `leaderboard`, `chat_message`, `chat_history`, `error_event`

## Scripts

| Command | Description |
| --- | --- |
| `npm run install:all` | Install backend & frontend dependencies |
| `npm run dev:backend` | Run backend in watch mode |
| `npm run dev:frontend` | Run Next.js frontend dev server |
| `npm run seed:backend` | Seed the `demo` match and sample records |
| `npm --prefix backend run db:sync-indexes` | Sync MongoDB indexes in production |
| `npm run test:backend` | Run all backend tests |
| `npm --prefix frontend test` | Run all frontend tests |
| `npm run build` | Build backend & frontend for production |
| `npm run lint` | Run ESLint in both packages |
| `npm run typecheck` | Run TypeScript checks in both packages |

## Deployment & Testing

- **Deployment Guide:** [DEPLOYMENT.md](./DEPLOYMENT.md) (`render.yaml`, `backend/Dockerfile`, `frontend/vercel.json`)
- **Test & Load Report:** [TEST_REPORT.md](./TEST_REPORT.md)
