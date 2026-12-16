# BedWise AI Backend (Parts 1–3)

Educational hospital bed-management prototype backend built with Node.js (ES modules), Express.js, MongoDB, Mongoose, and `@google/genai`.

> **Educational & Non-Clinical Disclaimer:** BedWise AI is an educational prototype and is **not** a clinically validated medical system. It must not diagnose, prescribe treatment, triage emergencies, or make autonomous clinical or transfer decisions. Gemini output is strictly advisory; an authorized doctor or nurse makes every transfer decision.

## Requirements

- Node.js `>= 18.0.0`
- MongoDB (local MongoDB Community Server or a dedicated development/test MongoDB instance)

## Environment Variables

Copy `.env.example` to `.env` in `backend/` before starting the server:

```bash
cp .env.example .env
```

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `PORT` | No | `4000` | HTTP server port |
| `MONGODB_URI` | **Yes** | — | MongoDB connection string (`mongodb://...` or `mongodb+srv://...`). Startup fails clearly if missing or unreachable; no silent in-memory fallback is used. |
| `CORS_ORIGIN` | Yes in `production` | `http://localhost:5173` in dev | Comma-separated allowed origins for credentials-enabled CORS |
| `JWT_SECRET` | **Yes** | — | Secret key for HS256 JWT signing (minimum 32 characters) |
| `JWT_EXPIRES_IN` | No | `1d` | JWT expiration duration |
| `AUTH_COOKIE_NAME` | No | `bedwise_access_token` | `HttpOnly` session cookie name |
| `CSRF_COOKIE_NAME` | No | `bedwise_csrf_token` | Non-HttpOnly CSRF double-submit cookie name |
| `COOKIE_SAMESITE` | No | `lax` | `lax`, `strict`, or `none` |
| `BCRYPT_SALT_ROUNDS` | No | `12` | bcryptjs cost factor (`>= 10` required in production) |
| `AUTH_RATE_LIMIT_WINDOW_MS` | No | `900000` | Auth rate-limit window in milliseconds |
| `AUTH_RATE_LIMIT_MAX` | No | `20` | Max auth requests per window per IP |
| `EMAIL_PROVIDER` | No | `none` | `none` or `smtp`. When `none`, password reset requests do not claim an email was sent. |
| `EMAIL_FROM` | When `smtp` | `""` | Sender email address |
| `SMTP_HOST` | When `smtp` | `""` | SMTP server host |
| `SMTP_PORT` | When `smtp` | `""` | SMTP server port |
| `SMTP_USER` | Optional | `""` | SMTP username |
| `SMTP_PASS` | Optional | `""` | SMTP password |
| `GEMINI_API_KEY` | Optional | `""` | Server-side Google GenAI API key. Leave blank to run without AI recommendations. Never expose to frontend, logs, or API responses. |
| `GEMINI_MODEL` | No | `gemini-3.8-flash` | Configurable Gemini model ID |
| `GEMINI_TIMEOUT_MS` | No | `15000` | Per-request timeout in ms (`1000`–`60000`) |
| `GEMINI_MAX_RETRIES` | No | `2` | Bounded retries for transient errors (`0`–`5`) |
| `GEMINI_MAX_CONCURRENT` | No | `3` | Max concurrent background Gemini calls (`1`–`10`) |
| `GEMINI_MAX_OUTPUT_TOKENS` | No | `512` | Output token cap (`128`–`2048`) |
| `GEMINI_RATE_LIMIT_WINDOW_MS` | No | `60000` | Retry endpoint rate-limit window in ms |
| `GEMINI_RATE_LIMIT_MAX` | No | `20` | Max retry endpoint calls per window per IP |

### Gemini Key Rotation & Usage Limits

- Store `GEMINI_API_KEY` only in `backend/.env` or your host secret manager (never commit `.env` or put it in `frontend/`).
- Rotate keys by updating `GEMINI_API_KEY` in the server environment, restarting the backend process, and revoking the old key in Google AI Studio / Google Cloud.
- Bound API spend and concurrency with `GEMINI_RATE_LIMIT_MAX`, `GEMINI_MAX_CONCURRENT`, `GEMINI_TIMEOUT_MS`, `GEMINI_MAX_RETRIES`, and `GEMINI_MAX_OUTPUT_TOKENS`.

## Local MongoDB Setup & Transactions

1. Install and start MongoDB locally on port `27017` (or via Docker):
   ```bash
   docker run -d --name bedwise-mongo -p 27017:27017 mongo:7
   ```
2. Set `MONGODB_URI=mongodb://127.0.0.1:27017/bedwise_ai` and a strong `JWT_SECRET` (>=32 characters) in `backend/.env`.
3. **Replica-set transactions vs. standalone MongoDB:** Multi-document operations (transfer approval, patient discharge, observation append + patient vitals update, patient registration + activity log) run inside a MongoDB session transaction (`session.withTransaction`) when connected to a replica set or `mongos`. On standalone MongoDB instances, `runWithOptionalTransaction` automatically uses conditional atomic `findOneAndUpdate` guards and compensating rollback so concurrent bed claims cannot double-book a bed.

## Gemini Advisory & Failure Behavior

1. **Background non-blocking execution:** `POST /api/v1/patients` persists the patient immediately and schedules AI review asynchronously. If `GEMINI_API_KEY` is unset or Gemini fails/times out, registration succeeds normally, `aiReviewStatus` reflects `'unavailable'` or `'failed'`, and monitoring, bed management, and manual emergency escalation remain fully operational.
2. **Quota errors:** A Gemini `429` is an upstream Google AI project/model quota or rate limit, not the backend's retry-button limit. Rotating a key in the same project may not change that quota; check the selected model's availability, project limits, and billing. Demo recommendations can be seeded without calling Gemini.
3. **De-identification:** Prompts exclude direct identifiers (`name`, `patientId` `P-...`, `email`, staff names, free-text notes) and set `store: false`.
4. **Strict schema & deterministic bed matching:** Gemini responses are parsed with a strict Zod schema (`insufficient`, `suggestedCategory`, `rationale`, `missingInformation` only) and sanitized. The server verifies that `suggestedCategory` satisfies recorded `careReq` capabilities and deterministically selects an `Available` bed (never `Reserved`, `Occupied`, `Maintenance`, or `Retired`). Insufficient data or capability mismatches clear `suggestedBed` and flag the recommendation for human clinical review.
5. **Duplicate prevention:** Unique index `{ patientId: 1, reviewVersion: 1 }` and an in-flight review map prevent duplicate concurrent recommendations for the same patient/review version.

## Commands

Run from `backend/`:

```bash
npm install        # install dependencies
npm run dev        # run server with Node watch mode
npm start          # run server
npm run check      # syntax-check all src/ and tests/ JS files
npm test           # run focused unit/API/model/mocked-Gemini tests
npm run seed:demo-admissions # create synthetic patients for demonstration
npm run seed:demo-workflow   # add pending care-fit recommendations for clinician review
```

Run the demo seed commands only against a demo database. The workflow examples use `source: system`; their percentage is calculated from recorded care requirements and bed capabilities, not from Gemini. They remain pending until a signed-in doctor or nurse makes a decision.

## Role & Permission Matrix

Staff identity (`createdBy`, `recordedBy`, `by`, `approver`, `actor`) is always derived on the server from `req.user`.

| Action / Resource | Doctor | Nurse | Hospital Staff | Administrator |
|---|---|---|---|---|
| View dashboard, beds, patients, observations, escalations, activity, transfers, recommendations | Allowed | Allowed | Allowed | Allowed |
| Register patient (`POST /patients`), update patient profile (`PATCH /patients/:id`) | Allowed | Allowed | Allowed | Allowed |
| Add bed (`POST /beds`), change unoccupied bed status (`PATCH /beds/:no/status`) | Allowed | Allowed | Allowed | Allowed |
| Log manual escalation (`POST /escalations`) | Allowed | Allowed | Allowed | Allowed |
| Retry AI recommendation review (`POST /recommendations/retry`, `POST /recommendations/patients/:id/retry`) | Allowed | Allowed | Allowed | Allowed |
| Record daily observation (`POST /patients/:id/observations`) | Allowed | Allowed | **Denied (403)** | **Denied (403)** |
| Approve / reject transfer decision (`POST /recommendations/:id/decide`) | Allowed | Allowed | **Denied (403)** | **Denied (403)** |
| Discharge admitted patient (`POST /patients/:id/discharge`) | Allowed | Allowed | **Denied (403)** | **Denied (403)** |
| Admin user provisioning (`POST /auth/admin/users`) | **Denied (403)** | **Denied (403)** | **Denied (403)** | Allowed |

## API Endpoints (`/api/v1`)

### Health & Authentication
- `GET /api/v1/health` — Service, MongoDB readiness, and safe AI availability status (`200` connected, `503` disconnected; zero secrets)
- `GET /api/v1/auth/csrf-token` — Issue/refresh CSRF token cookie
- `POST /api/v1/auth/signup` — Public staff signup (`Nurse`, `Doctor`, `Hospital Staff`)
- `POST /api/v1/auth/signin` — Sign in with `identifier` (username or email) and `password`
- `POST /api/v1/auth/signout` — Clear auth and CSRF cookies (CSRF-checked when authenticated)
- `GET /api/v1/auth/me` — Current authenticated staff profile
- `POST /api/v1/auth/password-reset-request` — Non-enumerating reset request via configurable mail boundary
- `POST /api/v1/auth/password-reset-confirm` — Confirm reset token and rotate `tokenVersion`
- `POST /api/v1/auth/admin/users` — Admin-only staff/admin creation (`Administrator` only)

### Clinical, Beds, Recommendations & Audit
- `GET /api/v1/dashboard` — Live bed counts by status/category, patient counts, pending recommendations, recent activity, AI status
- `GET /api/v1/patients` — List/search/filter patients (`q`, `type`, `page`, `limit`)
- `POST /api/v1/patients` — Register new candidate (`P-<seq>`) and trigger background AI review
- `GET /api/v1/patients/:id` — Fetch single patient with chronological observation timeline
- `PATCH /api/v1/patients/:id` — Update permitted patient profile/intake fields
- `POST /api/v1/patients/:id/discharge` — Discharge admitted patient and release linked bed (`Doctor` / `Nurse`)
- `GET /api/v1/patients/:id/observations` — Fetch patient observations timeline
- `POST /api/v1/patients/:id/observations` — Append dated observation to admitted patient (`Doctor` / `Nurse`)
- `GET /api/v1/beds` — List/filter/search beds (`q`, `category`, `status`, `page`, `limit`)
- `POST /api/v1/beds` — Add bed with unique positive integer `no`
- `GET /api/v1/beds/:no` — Fetch single bed
- `PATCH /api/v1/beds/:no/status` — Change status of unoccupied bed (`409 BED_OCCUPIED` if linked)
- `GET /api/v1/escalations` & `POST /api/v1/escalations` — List and log manual emergency escalations
- `GET /api/v1/activity` — Paginated audit/activity feed
- `GET /api/v1/transfers` — Paginated transfer decision history (`q`, `outcome`, `page`, `limit`)
- `GET /api/v1/recommendations` — List/filter recommendations (`q`, `patientType`, `status`, `page`, `limit`) and AI status
- `GET /api/v1/recommendations/:id` — Fetch single recommendation details
- `POST /api/v1/recommendations/retry` — Queue bounded retry for failed/missing reviews (`202`, rate-limited)
- `POST /api/v1/recommendations/patients/:id/retry` — Queue or return existing pending review for a patient (`202`/`200`, rate-limited)
- `POST /api/v1/recommendations/:id/decide` — Approve/reject pending recommendation atomically (`Doctor` / `Nurse`; `409` on stale bed or non-pending recommendation)
