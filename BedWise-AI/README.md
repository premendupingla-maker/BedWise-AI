# BedWise AI

Emergency-focused, AI-assisted hospital bed management. **Phase 1: frontend only.**

> Educational prototype. It is **not** a clinically validated medical system. The AI only *suggests*; a doctor or authorised nurse makes every final decision. The app runs in **Demo Mode - Backend Not Connected**.

## Frontend technology

- HTML5, CSS3, JavaScript (ES modules, no framework)
- Vite (dev server and build, the only dependency)
- Inline Lucide-style SVG icons (no icon package)
- Browser `localStorage` for locally entered records; no patient or bed sample data is preloaded

## Run it

Requires Node.js 18 or newer.

```bash
cd frontend
npm install
npm run dev        # opens http://localhost:5173
npm run build      # production build in frontend/dist
```

## Project structure

```text
BedWise-AI/
├── README.md
├── .gitignore
├── backend/                  # empty for now (Node.js, Express, MongoDB, Gemini next phase)
│   └── README.md
└── frontend/
    ├── index.html
    ├── package.json
    ├── public/assets/logo.svg
    └── src/
        ├── main.js           # entry point
        ├── App.js            # shell, hash router, re-render on store changes
        ├── styles/main.css
        ├── data/             # beds.js (bed categories and statuses)
        ├── services/         # store.js (locally entered state; replace with API)
        ├── components/       # icons, ui (modal/toast/badge), layout, regForm, recTable, patientView, escalation
        ├── pages/            # the seven pages
        └── utils/helpers.js
```

## Pages

| Page | What it does |
|---|---|
| Dashboard | Counts from locally entered records, bed overview, quick registration, recommendations status, activity and shortcuts |
| Emergency Registration | 5 required fields; everything else optional and shown as "Not Provided" |
| Patient Records | Search, filter, full record and observation history |
| Daily Monitoring | New dated observation per admitted patient, timeline, staff-recorded improvement/deterioration flags |
| Bed Management | Add actual hospital beds, filter by category/status, and record bed status |
| AI Bed Recommendations & Transfer Requests | Empty until a backend AI service is connected |
| Transfer History | Log of approved and rejected decisions, reset demo data |

## Beds

Bed categories are labels only; bed numbers, inventory and status are entered by staff. Reserved, Maintenance and Retired beds never count as Available.

## Data and recommendations

No fictional patient or bed records are loaded. New browser storage starts empty, and records are entered by staff. AI recommendations are unavailable until a backend service is connected; the frontend does not generate simulated recommendations.

## Approval flow (demo)

The recommendation decision workflow requires recommendations from a connected backend. No transfer decisions are fabricated by the frontend.

## Safety and performance

- Registration saves immediately and never waits for AI; AI runs in the background.
- Missing data is never generated.

## Next phase

Replace `store.js` and `mockAiService.js` with API calls to the `backend/` folder (Node.js, Express.js, MongoDB, Gemini API, authentication).
