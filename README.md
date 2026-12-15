# BedWise AI

Emergency-focused, AI-assisted hospital bed management built with Vanilla JavaScript + Vite, Express.js, MongoDB + Mongoose, and the official `@google/genai` SDK.

> **Educational & Non-Clinical Disclaimer:** BedWise AI is an educational prototype and is **not** a clinically validated medical system. It must not diagnose, prescribe treatment, triage emergencies, or make autonomous clinical or transfer decisions. Gemini output is advisory only; an authorized doctor or nurse must explicitly approve or reject every transfer decision.

## Technology Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES modules), Vite
- **Backend:** Node.js 18+, Express.js, MongoDB, Mongoose, Zod, Helmet, `bcryptjs`, `jsonwebtoken`, `@google/genai`
- **Persistence:** MongoDB via authenticated `/api/v1` REST APIs (no fabricated patient/bed sample data; `localStorage` is not used for hospital records or sessions)

## Local Setup & Startup

Requires Node.js 18+ and MongoDB.

### 1. Start MongoDB

```bash
docker run -d --name bedwise-mongo -p 27017:27017 mongo:7
```

*(Optional for multi-document ACID transactions: start MongoDB as a replica set with `--replSet rs0` and run `rs.initiate()`. On standalone MongoDB instances, the backend automatically enforces consistency using conditional atomic `findOneAndUpdate` guards and compensating rollback.)*

### 2. Start Backend

```bash
cd backend
cp .env.example .env
# Edit backend/.env: set MONGODB_URI, a >=32-char JWT_SECRET, and optionally GEMINI_API_KEY
npm install
npm run dev        # starts http://localhost:4000
```

### 3. Start Frontend

```bash
cd frontend
cp .env.example .env
# VITE_API_BASE_URL defaults to http://localhost:4000/api/v1
npm install
npm run dev        # opens http://localhost:5173
```

## Environment Variables & Security

- **Backend (`backend/.env`):**
  - `MONGODB_URI` (required): MongoDB connection string. Startup fails explicitly if missing or unreachable.
  - `JWT_SECRET` (required, >=32 chars): Signs `HttpOnly` session cookies.
  - `CORS_ORIGIN`: Comma-separated allowed frontend origins (`http://localhost:5173` default in dev; required in production).
  - `GEMINI_API_KEY` (optional, server-side only): Enables background Gemini advisory recommendations. Never expose in frontend files, Vite env vars, browser storage, logs, or API responses. Rotate keys periodically via your Google AI Studio / Cloud console and enforce `GEMINI_RATE_LIMIT_MAX`, `GEMINI_MAX_CONCURRENT`, and `GEMINI_MAX_OUTPUT_TOKENS` to bound usage.
  - `GEMINI_MODEL` (default `gemini-3.8-flash`), `GEMINI_TIMEOUT_MS` (default `15000`), `GEMINI_MAX_RETRIES` (default `2`).
  - See [backend/README.md](backend/README.md) for the complete variable list.
- **Frontend (`frontend/.env`):**
  - `VITE_API_BASE_URL`: Backend `/api/v1` URL only; never place API keys or secrets in Vite-prefixed variables.

## Safety, AI Advisory Flow & Limitations

- **Non-blocking registration:** `POST /api/v1/patients` commits the patient to MongoDB and returns immediately. Gemini review runs in the background; AI failures or missing API keys never block registration, daily monitoring, bed management, or manual emergency escalation.
- **De-identified prompts & strict validation:** Only de-identified clinical profile fields and bed category capabilities are sent to Gemini (`store: false`). Gemini returns strict JSON (`insufficient`, `suggestedCategory`, `rationale`, `missingInformation`); extra, malformed, or unsafe fields are rejected and text is sanitized.
- **Deterministic bed matching:** Gemini never selects or invents bed numbers. The server validates capability satisfaction against `CARE_OPTIONS` / `CATEGORY_CAPABILITIES` and selects only from persisted `Available` beds (`Reserved`, `Occupied`, `Maintenance`, and `Retired` beds are never eligible).
- **Authoritative clinical RBAC:** Public signup only allows `Nurse`, `Doctor`, and `Hospital Staff` (defaulting to `Hospital Staff`; self-assigned `Administrator` returns `403`). Only `Doctor` and `Nurse` accounts can record observations, approve/reject transfer decisions, or discharge admitted patients.
- **Limitations:** Educational prototype only; not clinically validated or production-certified. Password-reset email delivery is disabled by default (`EMAIL_PROVIDER=none`) and never claims an email was sent when unconfigured.

## Verification Commands

```bash
cd backend && npm run check && npm test
cd frontend && npm test && npm run build
```
