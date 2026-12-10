# BedWise AI

**AI-Powered Intelligent Hospital Bed Management & Patient Prioritization System**

> **Current Status:** Frontend UI & Client Modules Implemented (Backend, MongoDB, and AI services will be added and updated in the next milestone).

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
│   │   ├── auth.js         # Auth forms, validation & role-based guards
│   │   ├── dashboard.js    # Dashboard KPIs, Chart.js setup & role views
│   │   ├── patients.js     # Patient management workflows
│   │   ├── beds.js         # Bed filtering, creation & status updates
│   │   └── admissions.js   # Admission triage, review & manual override flows
│   └── assets/
│       └── logo.svg        # BedWise AI brand mark
├── backend/                # Folder structure initialized (implementation pending next update)
│   ├── config/
│   ├── controllers/
│   ├── models/
│   ├── routes/
│   ├── middleware/
│   ├── services/
│   └── utils/
├── .gitignore
└── README.md
```

---

## Frontend Preview

You can preview the static frontend pages by opening `frontend/index.html` or serving the `frontend/` folder with a local static server (such as VS Code Live Server or `npx serve frontend`).

> **Note:** Because the Node.js/Express backend and MongoDB database are scheduled for the next update, API calls in `frontend/js/api.js` target `/api/*` endpoints and display clean offline/pending-backend states until the backend is running.

---

## Next Update (Planned)

- Backend initialization (`backend/package.json`, `server.js`, `.env.example`)
- MongoDB & Mongoose schemas (`User`, `Patient`, `Bed`, `Admission`, `AllocationHistory`)
- Authentication, Patient, Bed, Admission, and Analytics REST APIs
- Gemini-assisted decision-support & Socket.IO real-time updates
- Security audit & end-to-end verification


## update next time
