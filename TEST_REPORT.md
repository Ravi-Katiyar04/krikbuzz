# Krikbuzz Live — Test & Performance Report (Phase 10)

**Generated:** 2026-12-26  
**Environment:** Windows, Node.js `v24.13.0`, Vitest `v5.1.2`, Next.js `15.5.31`

> **Methodology Note:** Every metric below comes directly from executed automated tests and production builds in this workspace. Database models were mocked where no local `mongod` instance was available; live cloud deployment verification against MongoDB Atlas, Render, and Vercel requires user-supplied credentials and is documented in [`DEPLOYMENT.md`](./DEPLOYMENT.md). No numbers are fabricated.

---

## 1. Summary

| Suite | Files Passed | Tests Passed | Status |
| --- | --- | --- | --- |
| Backend (Unit + API + Contract + Security + WS + Load) | **28 / 28** | **138 / 138** | ✅ Passed |
| Frontend (Unit & API Helper Tests) | **2 / 2** | **8 / 8** | ✅ Passed |
| Backend ESLint & TypeScript (`tsc --noEmit`) | — | — | ✅ 0 errors |
| Frontend ESLint & TypeScript (`tsc --noEmit`) | — | — | ✅ 0 errors |
| Backend Production Build (`tsc -p tsconfig.json`) | — | — | ✅ Clean |
| Frontend Production Build (`next build`) | — | — | ✅ Clean (8 routes) |
| Frontend SSR Smoke & Security Header Probe | 6 / 6 routes | 200 OK | ✅ Passed |

---

## 2. Mandatory API Contract Verification (`backend/tests/api/contract.test.ts`)

All 10 mandatory endpoints passed exact status code, payload schema, validation, and RBAC checks:

| # | Endpoint | Verified Behavior | Result |
| --- | --- | --- | --- |
| 1 | `GET /api/health` | Exact `200 {"status":"ok"}` | ✅ |
| 2 | `POST /api/auth/signup` | `201`, assigns `role: "fan"`, omits `passwordHash` | ✅ |
| 3 | `POST /api/auth/login` | `200 { token, user }`, omits `passwordHash` | ✅ |
| 4 | `GET /api/matches` | `200` paginated `{ data, pagination }` | ✅ |
| 5 | `GET /api/matches/:id/balls?since=<seq>` | `200` ascending `seq`, returns `latestSeq` | ✅ |
| 6 | `POST /api/matches/:id/predictions` | `401` unauth, `403` admin, `201` fan | ✅ |
| 7 | `GET /api/matches/:id/leaderboard` | `200` ranked entries, excludes email/passwordHash | ✅ |
| 8 | `POST /api/matches/:id/chat` | `401` unauth, `201` approved chat message | ✅ |
| 9 | `POST /api/matches/:id/ask` | `200 { answer }` grounded in match stats | ✅ |
| 10 | `POST /api/matches/:id/simulate` | `401` unauth, `403` fan, `400` invalid action | ✅ |

---

## 3. Security Testing (`backend/tests/api/security.test.ts`)

9 / 9 security tests passed:

- Helmet headers verified (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`), `X-Powered-By` absent.
- Strict CORS allowlist allows configured origin and non-browser requests without `Origin`, rejects untrusted origins (`https://evil.example.com`) with HTTP `403 FORBIDDEN`.
- Recursive NoSQL operator (`$gt`, `$ne`, `$where`, dotted keys) and prototype-pollution (`__proto__`, `constructor`, `prototype`) sanitization verified.
  - **Bug discovered & fixed:** JS object literals containing `__proto__` alter their own prototype, which bypassed the initial `Object.getPrototypeOf(value) === Object.prototype` guard. Updated `sanitize.ts` to skip only built-in non-plain objects (`Date`, `RegExp`, `Map`, `Set`, `ArrayBuffer`, typed arrays) and sanitize all other objects via `Object.keys(...)`.
- NoSQL object injection on `POST /api/auth/login` rejected with HTTP `400 VALIDATION_ERROR`.
- Oversized JSON request body (`120 KB > 100 KB` limit) rejected with HTTP `413 PAYLOAD_TOO_LARGE`.
- Malformed JSON body rejected with HTTP `400 INVALID_JSON`.
- Tampered JWT (`401`) and expired JWT (`401 TOKEN_EXPIRED`) rejected on protected routes.
- Sliding-window rate limiter emits `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `Retry-After` headers and returns `429` when exceeded.
- Gzip JSON compression (`compressJson`) verified over raw `node:http` wire bytes for responses > 1 KB (compressed payload strictly smaller than decoded payload).

### Frontend Production Security Headers (Live SSR Probe)

Verified against `next start` on `127.0.0.1:3099`:

- `x-content-type-options: nosniff`
- `x-frame-options: DENY`
- `referrer-policy: strict-origin-when-cross-origin`
- `permissions-policy: camera=(), microphone=(), geolocation=()`
- `x-powered-by: null`
- Routes returning HTTP `200`: `/`, `/login`, `/signup`, `/profile`, `/admin`, `/matches/demo`

---

## 4. Performance & Load Testing (`backend/tests/integration/load.test.ts`)

Executed against a real loopback Express + Socket.IO HTTP server (`127.0.0.1`):

| Benchmark | Measured Result | Target | Status |
| --- | --- | --- | --- |
| 50 simultaneous WebSocket clients (live ball delivery) | **50/50 delivered**, `avg=7.46ms`, `p95=8.8ms`, `max=8.93ms`, 0 duplicates | `< 1000ms` | ✅ |
| Reconnect + missed-ball replay (`since=11`, balls `12..14`) | Exact sequence `1..14`, 0 gaps, 0 duplicates | Zero loss/dupes | ✅ |
| 50 concurrent API requests (`GET /api/matches`) | `total=75.88ms`, `avg=71.42ms`, `p95=74.62ms`, `max=74.89ms`, 0% error rate | Low latency | ✅ |
| 8 simultaneous chat posts (same user) | **5 accepted (`201`)**, **3 rate-limited (`429`)** | Max 5 / 10s | ✅ |
| 4 simultaneous duplicate predictions (same fan, same over) | **1 created (`201`)**, **3 rejected (`409`)** | No dupes | ✅ |

---

## 5. Frontend Production Bundle Sizes (`next build`)

| Route | Route JS | First Load JS |
| --- | --- | --- |
| Shared across all routes | — | `103 kB` |
| `/` (Match Directory) | `4.21 kB` | `121 kB` |
| `/_not-found` | `994 B` | `104 kB` |
| `/admin` | `4.69 kB` | `112 kB` |
| `/login` | `3.5 kB` | `111 kB` |
| `/matches/[id]` (Live Match Centre) | `25.2 kB` | `142 kB` |
| `/profile` | `4.51 kB` | `112 kB` |
| `/signup` | `3.71 kB` | `111 kB` |

---

## 6. Known Testing Limitations

- **External services not running in local sandbox:** No local `mongod`, Docker daemon, `k6`, or `GEMINI_API_KEY` was available, so database queries in automated tests use Vitest mocks and live external Atlas/Render/Vercel verification must be executed once deployed using the checklist in [`DEPLOYMENT.md`](./DEPLOYMENT.md).
- **In-process rate limiter:** The sliding-window rate limiter stores counters in Node process memory. If scaling beyond 1 backend instance in the future, migrate rate-limit counters to Redis (and add `@socket.io/redis-adapter`).
