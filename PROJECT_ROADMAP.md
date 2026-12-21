# Krikbuzz Live — Project Roadmap

This roadmap tracks every phase of **Krikbuzz Live** development from initial architecture through production deployment.

---

## Phase 1: Project Setup & Architecture

- [x] Inspect workspace and Git repository state
- [x] Create separate `frontend/` and `backend/` applications
- [x] Configure Next.js + TypeScript + Tailwind CSS (frontend)
- [x] Configure Node.js + Express + TypeScript (backend)
- [x] Configure MongoDB (Mongoose) connection module with graceful fallback
- [x] Initialize Socket.IO server and client helpers
- [x] Add `.env.example` files and local environment configuration
- [x] Configure ESLint, Prettier, and `.gitignore`
- [x] Create `README.md` and `PROJECT_ROADMAP.md`
- [x] Build starter frontend and backend apps with `GET /api/health` returning `{"status":"ok"}`
- [x] Verify both apps build and start successfully
- [ ] Push initial commit once remote GitHub repository is connected

---

## Phase 2: Database Schemas & Authentication

- [ ] Design MongoDB schemas (Users, Matches, Teams, Players, Innings, Commentary, Predictions)
- [ ] Implement user registration and login APIs with password hashing
- [ ] Implement JWT authentication middleware and refresh/logout flow
- [ ] Add role-based access control (Admin / Scorer / User)
- [ ] Add request validation (e.g., Zod) and structured API error responses
- [ ] Build frontend auth pages and protected route handling

---

## Phase 3: Core Match Management & Live Scoreboard

- [ ] Build REST APIs for creating, listing, and updating matches, teams, and squads
- [ ] Implement ball-by-ball scoring engine (runs, extras, wickets, overs, strike rotation)
- [ ] Broadcast live score updates via Socket.IO match rooms
- [ ] Build responsive live scoreboard and match detail pages on the frontend
- [ ] Build admin/scorer control panel for live match updates
- [ ] Implement real-time commentary feed

---

## Phase 4: Match Predictions, Polls & Fan Engagement

- [ ] Design prediction rules, markets, and scoring/leaderboard logic
- [ ] Build REST APIs for submitting predictions and fetching user history
- [ ] Real-time poll updates and match momentum widgets via Socket.IO
- [ ] Build prediction UI and global/match leaderboards
- [ ] Prevent duplicate or late submissions after lock windows

---

## Phase 5: Analytics, Notifications & Search

- [ ] Add match statistics (run rate, worm/Manhattan charts, partnerships, player stats)
- [ ] Add filtering and search across live, upcoming, and completed matches
- [ ] Implement user notifications for wickets, milestones, and match starts
- [ ] Optimize database indexes and caching for read-heavy endpoints

---

## Phase 6: Testing, Security & Polish

- [ ] Add unit and integration tests for backend APIs and scoring engine
- [ ] Add frontend component and end-to-end tests
- [ ] Security hardening (rate limiting, input sanitization, CORS review, CSP)
- [ ] Accessibility audit and responsive mobile polish
- [ ] Performance optimization (bundle analysis, image/font optimization, Socket.IO scaling)

---

## Phase 7: Deployment & Observability

- [ ] Configure Dockerfiles / Docker Compose for local full-stack development
- [ ] Set up CI pipeline (lint, typecheck, build, tests)
- [ ] Configure production hosting (Frontend, Backend, Managed MongoDB)
- [ ] Set up structured logging, error monitoring, and uptime checks on `/api/health`
- [ ] Document deployment, backup, and rollback runbooks
