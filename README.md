# BedWise AI

**AI-Powered Intelligent Hospital Bed Management & Patient Prioritization System**

> **Current Status:** Frontend UI & Backend Staff Authentication / JWT Security Implemented (Patient, Bed, Admission, and AI services are scheduled for upcoming milestones).

---

## Overview

**BedWise AI** is a clinical decision-support and hospital resource management web application designed to help hospital staff manage limited bed availability, prioritize incoming patients using clinically approved criteria, and allocate appropriate beds transparently.

### Core Medical Safety Principle

BedWise AI is a **clinical decision-support system**, not an autonomous medical decision-maker. It never independently diagnoses patients, denies emergency care, or replaces qualified healthcare professionals. Authorized medical staff review, approve, or manually override recommendations with full audit logging.

---

## Project Structure

```text
BedWise AI/
├── frontend/
│   ├── index.html          # Landing page & workflow overview
│   ├── login.html          # Staff authentication
│   ├── register.html       # Staff registration with role selection
│   ├── dashboard.html      # Role-aware hospital & clinical dashboard
│   ├── patients.html       # Patient registration, search & records
│   ├── beds.html           # Status-based bed availability management
│   ├── admissions.html     # Admissions, AI priority support & manual override
│   ├── css/
│   │   ├── style.css       # Design tokens, base typography, forms & landing styles
│   │   ├── dashboard.css   # App shell, KPI cards, tables & clinical modals
│   │   └── responsive.css  # Tablet & mobile breakpoints
│   ├── js/
│   │   ├── api.js          # Fetch API client, JWT helpers & UI utilities
│   │   ├── auth.js         # Auth forms, JWT session verification & role guards
│   │   ├── dashboard.js    # Dashboard KPIs, Chart.js setup & role views
│   │   ├── patients.js     # Patient management workflows
│   │   ├── beds.js         # Bed filtering, creation & status updates
│   │   └── admissions.js   # Admission triage, review & manual override flows
│   └── assets/
│       └── logo.svg        # BedWise AI brand mark
├── backend/
│   ├── config/
│   │   └── db.js           # MongoDB Mongoose connection (bedwise_ai)
│   ├── controllers/
│   │   └── authController.js # Staff register, sign in, profile & logout
│   ├── middleware/
│   │   ├── authMiddleware.js  # Bearer JWT verification & active-account check
│   │   ├── roleMiddleware.js  # Role-based access control
│   │   └── errorMiddleware.js # Centralized JSON error handler
│   ├── models/
│   │   └── User.js         # Staff user schema with bcrypt password comparison
│   ├── routes/
│   │   └── authRoutes.js   # /api/auth/* routes
│   ├── services/           # Pending next milestones (priority, AI, allocation)
│   ├── utils/
│   │   └── token.js        # JWT signing, verification & logout revocation
│   ├── tests/
│   │   └── auth.test.js    # Auth & JWT integration test suite
│   ├── app.js              # Express app, CORS & route wiring
│   ├── server.js           # Server entry point
│   ├── package.json
│   └── .env.example
├── .gitignore
└── README.md
```

---

## Running Locally

### 1. Start MongoDB & Backend API

1. Ensure MongoDB is running locally on `mongodb://127.0.0.1:27017` (or set `MONGO_URI` in `backend/.env`).
2. Copy `backend/.env.example` to `backend/.env` and set a strong `JWT_SECRET`.
3. Install dependencies and start the backend:

```powershell
cd backend
npm install
npm run dev
```

Available authentication endpoints:
- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/profile` (JWT required)
- `POST /api/auth/logout` (JWT required)
- `GET /api/auth/admin-check` (JWT + `Admin` role required)

### 2. Start Frontend

From the project root:

```powershell
npx serve frontend
```

Open `http://localhost:3000`, register a staff account at `/register.html`, and sign in at `/login.html`.

### 3. Run Authentication Tests

```powershell
cd backend
npm test
```

---

## Next Update (Planned)

- Patient, Bed, Admission, and AllocationHistory Mongoose schemas
- Patient, Bed, Admission, and Analytics REST APIs
- Gemini-assisted decision-support & Socket.IO real-time updates
- End-to-end verification & security audit
