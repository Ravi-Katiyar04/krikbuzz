# Krikbuzz Live

**Krikbuzz Live** is a full-stack, real-time cricket platform built with a clean separation between frontend and backend services.

> **Current Status:** Phase 1 complete — Project Setup & Architecture foundation.

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js (App Router), React, TypeScript, Tailwind CSS |
| **Backend** | Node.js, Express, TypeScript, Helmet, CORS |
| **Database** | MongoDB, Mongoose |
| **Real-time** | Socket.IO |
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
├── backend/                    # Express + TypeScript + Socket.IO API server
│   ├── src/
│   │   ├── config/             # Env validation & MongoDB connection
│   │   ├── middleware/         # 404 & centralized error handlers
│   │   ├── routes/             # REST API routes (/api/health)
│   │   ├── sockets/            # Socket.IO server initialization
│   │   ├── app.ts              # Express app configuration
│   │   └── server.ts           # HTTP server bootstrap & graceful shutdown
│   ├── .env.example
│   ├── eslint.config.mjs
│   ├── tsconfig.json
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
- **MongoDB** (local instance or MongoDB Atlas URI — optional during Phase 1 startup; the server logs a warning and still serves `/api/health` if MongoDB is unreachable)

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

Default values:

- **Backend (`backend/.env`):**
  - `NODE_ENV=development`
  - `PORT=5000`
  - `CLIENT_ORIGIN=http://localhost:3000`
  - `MONGODB_URI=mongodb://127.0.0.1:27017/krikbuzz_live`
  - `SOCKET_CORS_ORIGIN=http://localhost:3000`
- **Frontend (`frontend/.env.local`):**
  - `NEXT_PUBLIC_API_URL=http://localhost:5000`
  - `NEXT_PUBLIC_SOCKET_URL=http://localhost:5000`

### 3. Run in Development

Start both apps in separate terminals:

```bash
# Terminal 1 — Backend (http://localhost:5000)
npm run dev:backend

# Terminal 2 — Frontend (http://localhost:3000)
npm run dev:frontend
```

### 4. Verify Health Endpoint

```bash
curl http://localhost:5000/api/health
```

Expected response (`200 OK`):

```json
{"status":"ok"}
```

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run install:all` | Install dependencies for both `backend` and `frontend` |
| `npm run dev:backend` | Run Express backend with hot reload (`tsx watch`) |
| `npm run dev:frontend` | Run Next.js frontend dev server |
| `npm run build` | Type-check/compile backend and build frontend |
| `npm run lint` | Run ESLint in both packages |
| `npm run typecheck` | Run TypeScript checks in both packages |
| `npm run format` | Format source files with Prettier |
| `npm run format:check` | Verify formatting with Prettier |

## Roadmap

See [PROJECT_ROADMAP.md](./PROJECT_ROADMAP.md) for the complete phased development plan and checklists.
