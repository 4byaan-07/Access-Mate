# AccessMate — Accessible Campus Navigation, Digital QR Gate Pass & Escort Dispatch Platform
 PROJECT of [ NEXORA TEAM ]
 [Team Head ] Abyaan Basit (Gen AI coder and ApI Handeler with UI/UX) ;
 Abdul Basit (Bug bounty and Media Manager) ;
 Abdur Rehman Butt (Site testing and Review) ;


 Oral demo vedio link : https://drive.google.com/file/d/1f1Cw_-PoZha9pm4dP5dFlsLGJCFD-l5U/view?usp=drivesdk

 portfolio link : https://zer0-day.ai.studio

 
Here is the live link : https://access-mate-two.vercel.app


Aistudio live link : https://accessmate.ai.studio



Here is the log file (Errors saves link) : https://github.com/4byaan-07/Access-Mate/blob/main/server/logger.test.ts


Here is the technical instruction and architechture pdf : https://github.com/4byaan-07/Access-Mate/blob/main/AccessMate_Complete_Technical_and_Pitch_Documentation.pdf 


**Active Pilot Institution:** Allama Iqbal Open University (AIOU), Sector H-8, Ashfaq Ahmed Road, Islamabad, Pakistan  
**Languages:** English (`LTR`) & Urdu / اردو (`RTL`) with bilingual Web Speech API voice guidance



Admin password : AIOU123 and there is no Gmail added

AccessMate is a full-stack accessible campus wayfinding, digital gate security, and disability-support operations platform designed specifically around the physical realities of **Allama Iqbal Open University (AIOU), Sector H-8, Islamabad**. It connects visitors, students with mobility or visual needs, shuttle services, and gate security teams in one unified bilingual application.

---

## 1. Executive Pitch

### The Elevator Pitch
Large South Asian university campuses were not built for first-time visitors, distance-learning students arriving for workshops and degree verification, or students with mobility and visual impairments. **AccessMate** replaces fragmented campus signage, paper gate registers, and guesswork accessibility with a single intelligent platform: **accessibility-aware A\* campus navigation** (step-free ramps, tactile paving, shaded walkways, voice guidance), **self-service QR gate check-in and exit checkout**, **wheelchair/visual escort dispatch**, and a **role-based Campus Management Dashboard**—all grounded strictly on verified institutional data.

### Why AIOU Sector H-8 as the Flagship Pilot?
Allama Iqbal Open University serves hundreds of thousands of learners nationwide, with thousands of students, parents, examiners, and external visitors converging on its Sector H-8 campus every week for degree verification, regional workshops, examinations, and facilitation services. Unlike conventional closed residential universities, AIOU handles high daily volumes of **first-time walk-in visitors** alongside **long-term academic and student cohorts**—making gate clearance speed, accurate step-free wayfinding, and transparent transport coordination mission-critical.

### Value Proposition by Stakeholder

| Stakeholder | Core Value Delivered |
| :--- | :--- |
| **Students & Persons with Disabilities** | Step-free wheelchair routing, tactile-preferring visual routes, shade-prioritized walking paths, Urdu/English voice turn-by-turn guidance, high-contrast & large-text modes, and one-tap wheelchair/visual escort dispatch. |
| **First-Time Campus Visitors** | Scan a QR code at Gate 1, Gate 2, or Gate 3, submit verified CNIC/Passport & ID photo entry in under a minute, receive a digital QR entry/exit pass, and tap **Navigate to Destination** immediately. |
| **Campus Security & Gate Operators** | Eliminates slow handwritten gate ledgers; enforces CNIC/Passport & vehicle plate validation, watchlist screening, overdue visitor alerts, one-scan QR exit checkout, and formula-safe CSV audit exports. |
| **University Administration** | Live telemetry on on-campus visitor/vehicle counts, crowd-sourced accessibility barrier reports that automatically reroute wheelchair/visual users, shuttle schedule management, and multi-campus readiness. |

---

## 2. Problem Statement

Field analysis of large open university campuses such as AIOU Sector H-8 reveals five interconnected operational and accessibility failures:

1. **Opaque Accessibility Infrastructure & "Surprise Barriers"**  
   Campus maps rarely indicate whether a walkway has outdoor terrace steps, steep grades, broken elevators, construction blocks, or tactile paving. A student in a wheelchair or a visually impaired visitor often discovers a blocked ramp only after traversing hundreds of meters in heat or rain.
2. **High Friction for First-Time & Distance-Learning Visitors**  
   AIOU visitors arriving at Sector H-8 for Degree Verification, Admissions, or Exams frequently enter the wrong gate, struggle to locate specific blocks (e.g., *Student Facilitation Center* vs. *ICT & Examination Complex*), and lose significant time asking for verbal directions.
3. **Slow, Unverifiable Paper Gate Registers & Missing Exit Logs**  
   Traditional paper logbooks at campus gates create queues, capture inconsistent phone/CNIC formatting, offer no automated repeat-visit or watchlist screening, expose raw national ID numbers on open clipboards, and rarely record reliable **exit timestamps**—leaving security unaware of who or which vehicles remain inside the campus.
4. **Disconnected Accessible Transport & Metro Feeder Information**  
   Visitors arriving via the Islamabad Metro Bus or internal campus shuttles lack clear visibility into which routes operate wheelchair lifts, where boarding bays sit relative to accessible ramps, and whether a shuttle is currently operating, limited, or suspended.
5. **No Single Source of Truth for Campus Staff & Multi-Role Operations**  
   Gate security, disability escort teams, and campus administrators operate in silos without shared real-time visibility into pending wheelchair/visual escort requests, active barrier alerts, or per-gate traffic load.

---

## 3. Solution Overview & Key Capabilities

AccessMate addresses every gap above through eight tightly integrated modules:

### A. Role-Based Bilingual Startup Hub (`EN` / `اردو`)
- Opens with an uncluttered institutional welcome screen (**Visitor Entry & Gate QR**, **Student & Accessibility Navigation**, **Campus Map**, and **Administrative Login**) plus instant **English ↔ Urdu** switching that updates layout direction (`LTR` / `RTL`) and localized labels across the entire app.
- Deep-link URL support (`?view=gate-pass&gate=aiou-gate-1`, `?from=...&to=...&mode=wheelchair`, `?pass=...&token=...`) allows gate standees, shared routes, and QR exit receipts to open directly into the target workflow.

### B. Dual-Mode Campus Map & Guided "Start Navigation"
AccessMate pairs two complementary map experiences strictly scoped to **AIOU Sector H-8**:
1. **AIOU Campus Map (Default Interactive Schematic View)**  
   - Clean, high-legibility vector map covering **13 campus buildings/facilities** and **3 QR Entry/Exit Gates** (`Gate 1 — Main Entrance`, `Gate 2 — Facilitation & ICT Gate`, `Gate 3 — Hostel & Medical Gate`), complete with step-free ramps, stair indicators, shuttle stops, and active barrier alert pins.
   - Pressing **Start Navigation** launches an interactive turn-by-turn walk/roll simulation along the computed polyline with live remaining distance, ETA, compass bearing, spoken step announcements, and automatic arrival completion when reaching the destination.
2. **Google Maps (AIOU — Bounded Campus View)**  
   - Powered by `@vis.gl/react-google-maps`, Google Maps JavaScript API, Places API (New), and Routes API, strictly clamped to AIOU Sector H-8 boundaries (`getAiouCampusBounds`, `strictBounds: true`, `minZoom: 17`, `tilt: 45`) so panning and zooming never drift outside university grounds.
   - Supports **Live Device GPS tracking** as well as a **Simulated Walk from Gate 1** fallback, dynamic step advancement (`pickActiveStepIndex` via Haversine proximity), voice guidance, and automatic journey completion upon arrival.

### C. Accessibility-Aware A\* Pathfinding & Live Barrier Rerouting
The routing engine (`src/utils/pathfinding.ts`) enforces strict per-institution graph isolation and computes routes across **four distinct modes**:

| Mode | Pathfinding Weighting Strategy | Walk Speed Assumption |
| :--- | :--- | :--- |
| **Wheelchair (`wheelchair`)** | Hard-rejects (`Infinity`) any edge with stairs, lacking wheelchair accessibility, or flagged by an active barrier report. | `62 m/min` |
| **Visual Aid (`visual`)** | Hard-rejects blocked segments; heavily penalizes stairs (`2.4×`) and missing tactile paving (`1.55×`), preferring tactile-guided paths. | `56 m/min` |
| **Shaded (`shaded`)** | Penalizes unshaded corridors (`1.65×`) and stairs (`1.25×`) to protect users from heat and sun exposure. | `68 m/min` |
| **Standard (`standard`)** | Optimizes shortest physical walking distance (applies a `6×` penalty to reported barriers while keeping non-mobility paths available with warnings). | `78 m/min` |

Every computed route returns step-by-step turn directions (`start`, `straight`, `left`, `right`, `arrive`), surface descriptions, step-free verification, **% tactile paving coverage**, **% shaded coverage**, and automatic detour warnings whenever a crowd-sourced barrier report reroutes the path.

### D. Digital QR Gate Check-In & Exit Checkout System
- **Printable Gate QR Standees**: Dedicated standee generator for Gate 1, Gate 2, and Gate 3 producing scannable QR codes linking directly to each gate's check-in URL.
- **Self-Service Visitor Registration**: Captures validated visitor name, **CNIC (`XXXXX-XXXXXXX-X`) or Passport**, Pakistani mobile number (`03XX-XXXXXXX`), purpose of visit, host/office, destination building, **Pedestrian vs. Vehicle** details (vehicle type, formatted plate, color), and a mandatory **live camera or uploaded ID photo** (compressed client-side and validated server-side via magic bytes).
- **Digital Gate Pass & QR Exit Receipt**: Issues a pass (`AIOU-XXXX`) embedded with a signed verification QR code containing a one-time `receiptToken` and a direct **"Navigate to Destination"** button from the arrival gate.
- **Two-Way Exit Checkout**:
  - **Self-Service Visitor Checkout**: Scanning the exit QR pass or opening the receipt link allows verified departure checkout via `POST /api/gate-entries/pass/:passCode/checkout` with receipt token validation.
  - **Gate Staff Checkout**: Security operators can scan or click **Mark Exit** directly in the Gate Register.

### E. Wheelchair & Visual Escort Dispatch
- Visitors and students can request physical assistance (`Wheelchair Shuttle`, `Visual Guide`, or `Medical Priority`) specifying pickup building/gate, destination, and special notes.
- Generates an instant ticket (`ESC-XXXX`) routed straight to the staff **Escort Dispatch** queue for assignment (`assignedUnit`), status updates (`pending` → `dispatched` → `completed` / `cancelled`), and staff coordination notes.

### F. Crowd-Sourced Accessibility Barrier Reporting
- Any user can report issues (`Blocked Ramp`, `Elevator Outage`, `Uneven Surface`, `Missing Signage`, `Poor Lighting`, `Accessible Restroom`, `Other`) with severity (`low`, `medium`, `high`) and an optional **`blocksStepFree`** flag.
- When `blocksStepFree` is flagged on a walkway edge (`open` or `in_progress`), the server exposes it in `blockedEdgeIds` and **all A\* routes immediately reroute around the obstruction** until resolved or dismissed by an administrator.

### G. Grounded AI Campus Assistant
- Powered server-side via `@google/genai` (`gemini-4-hydrogen` with `ThinkingLevel.LOW` and strict JSON `responseSchema`).
- Receives **only public, non-sensitive institutional data** (buildings, hours, departments, services, accessibility features, shuttles, and active notices—zero visitor PII).
- Returns concise plain-language answers alongside structured `recommendedBuildingIds`, `suggestedMode`, and `suggestedOriginId` chips so users can apply the AI suggestion directly onto the route planner.

### H. Transport & Metro Feeder Directory
- Lists internal campus shuttles, city point buses, and Islamabad Metro Connector routes (`4` active seeded routes, including `2` wheelchair-ramp equipped routes), boarding locations, frequencies, operating hours, and real-time operational status (`operating`, `limited`, `suspended`).

### I. Staff Operations & Campus Management Dashboard (RBAC)
- Role-separated portal supporting **`Campus Administrator`** and **`Gate Operator`** accounts:
  - **Overview**: On-campus visitors & vehicles, daily pedestrian/vehicle traffic charts, per-gate load breakdown, step-free building coverage, open reports, pending escorts, watchlist alerts, and overdue visitor counters.
  - **Gate Register**: Live search/filter by gate, mode, and status; one-click **Mark Exit**; authenticated ID photo viewer; audited **Reveal Full Document**; and formula-safe **CSV export**.
  - **Escort Dispatch**: Live queue management and unit assignment.
  - **Watchlist**: Plate and document screening rules (`advisory` vs. `restrict`).
  - **Admin-Only Catalog Management**: Full CRUD for **Buildings**, **Access Reports**, **Transport Routes**, **Staff Accounts**, and **Multi-Institution Scaffolding** (`draft_unconfigured` institutions ready for future expansion without touching AIOU pilot data).

---

## 4. System Architecture & Tech Stack

```
┌────────────────────────────────────────────────────────────────────────────┐
│                        Browser Client (React 19 + Vite)                    │
│  ┌──────────────┐  ┌─────────────────┐  ┌──────────────┐  ┌─────────────┐  │
│  │ Startup Hub  │  │  NavigateView   │  │ GatePassView │  │  Dashboard  │  │
│  │ (EN / اردو)  │  │  A* Pathfinding │  │ QR Check-In  │  │  RBAC Ops   │  │
│  └──────┬───────┘  │  SVG Map +      │  │ & Checkout   │  └──────┬──────┘  │
│         │          │  Google Maps    │  └──────┬───────┘         │         │
│         │          └────────┬────────┘         │                 │         │
└─────────┼───────────────────┼──────────────────┼─────────────────┼─────────┘
          │                   │                  │                 │ Bearer Token
          ▼                   ▼                  ▼                 ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                   Express 4 API & SPA Server (server.ts, Port 3000)        │
│  • Public Campus & Routing APIs   • QR Pass & Receipt Checkout Endpoints   │
│  • Rate-Limited Staff Auth / RBAC • Magic-Byte Image & Input Validation    │
│  • Formula-Safe CSV Export        • Structured Logger (dev-server-errors)  │
└───────────────────┬────────────────────────────────────┬───────────────────┘
                    │                                    │
                    ▼                                    ▼
┌────────────────────────────────────┐   ┌───────────────────────────────────┐
│   Persistent Local Store           │   │   Server-Side Gemini AI Proxy     │
│   (server/store.ts)                │   │   (server/gemini.ts)              │
│   • data/accessmate-db.json        │   │   • @google/genai                 │
│   • data/uploads/ (ID photos)      │   │   • gemini-4-hydrogen             │
│   • In-memory 8h Bearer sessions   │   │   • Strictly public campus context│
└────────────────────────────────────┘   └───────────────────────────────────┘
```

### Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide Icons, Motion, QRCode (`qrcode`) |
| **Mapping & Live Nav** | Custom Interactive SVG Campus Map (`CampusMapSvg`), Google Maps JS / Places (New) / Routes APIs (`@vis.gl/react-google-maps`), Web Speech API (`speechSynthesis`), Browser Geolocation |
| **Routing Engine** | Custom multi-criteria A\* graph solver (`src/utils/pathfinding.ts`) with Euclidean admissible heuristic and dynamic barrier blocking |
| **Backend** | Node.js, Express 4 (`server.ts`), TSX runtime in dev (`tsx server.ts`) |
| **AI Assistant** | `@google/genai` SDK (`gemini-4-hydrogen`) with structured JSON schema output |
| **Persistence & Logs** | File-backed JSON store (`data/accessmate-db.json`), disk-isolated ID photo uploads (`data/uploads/`), rotating file/console logger (`server/logger.ts`) |
| **Testing & Quality** | Node native test runner (`node:test` via `tsx --test`), TypeScript strict check (`tsc --noEmit`), Vite production build (`vite build`) |

---

## 5. Data, Privacy & Security Design

AccessMate treats visitor identification and campus security records as sensitive operational data:

- **Zero PII in Public Payloads**: `/api/campus` never returns gate entries, visitor phone numbers, CNIC/passport numbers, or staff accounts.
- **Masked Document Display & Audited Reveal**: Gate register listings mask CNIC/Passport numbers (`***** - ****567 - 1`, preserving only `documentLast4`). Unmasking requires an authenticated staff action (`POST /api/gate-entries/:id/reveal`) which records a `lastRevealedAt` audit timestamp.
- **ID Photo Validation & Isolation**: Uploaded ID images must be valid base64 `image/jpeg`, `image/png`, or `image/webp` under 2.5 MB, verified server-side by inspecting binary magic bytes (`parseDataUrlImage`) before writing to `data/uploads/` and served only behind authenticated `/api/admin/gate-entries/:id/photo`.
- **Receipt-Token Protected QR Checkout**: Self-service visitor checkout requires matching both `passCode` and the cryptographically generated `receiptToken` issued at check-in.
- **Role-Based Access Control (RBAC) & Rate Limiting**:
  - `Campus Administrator`: Full access to campus catalogs, accessibility reports, transport routes, watchlist rules, staff creation/deactivation, and institutions.
  - `Gate Operator`: Scoped to operational dashboards, gate check-in/checkout register, ID verification, and escort dispatch.
  - Authentication endpoints enforce per-IP rate limiting, salted `scrypt` password hashing (`ADMIN_PASSCODE` override supported), and 8-hour Bearer session tokens.
- **CSV Formula Injection Neutralization**: `escapeCsvCell` sanitizes values beginning with `=`, `+`, `-`, `@`, tab, or carriage return before exporting gate registers.
- **Strict Tenant Isolation**: All queries, A\* nodes/edges, reports, gate logs, and watchlist rules filter by `institution_id` (`aiou-h8-islamabad` active pilot).

---

## 6. REST API Reference

### Public & Visitor Endpoints
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/institutions` | Lists configured institutions and default pilot ID. |
| `GET` | `/api/campus?institution_id=...` | Returns public campus payload (buildings, nav nodes/edges, shuttles, active reports, `blockedEdgeIds`). |
| `POST` | `/api/reports` | Submits a crowd-sourced accessibility barrier report (triggers instant rerouting if `blocksStepFree: true`). |
| `POST` | `/api/gate-entries` | Registers a pedestrian/vehicle gate visitor with validated CNIC/Passport & ID photo; returns digital QR pass & `receiptToken`. |
| `GET` | `/api/gate-entries/pass/:passCode?token=...` | Retrieves a visitor's digital gate pass receipt using its `receiptToken`. |
| `POST` | `/api/gate-entries/pass/:passCode/checkout` | Completes self-service QR exit checkout using `passCode` + `receiptToken`. |
| `POST` | `/api/escort-requests` | Creates a wheelchair shuttle, visual guide, or medical priority escort ticket (`ESC-XXXX`). |
| `POST` | `/api/assistant` | Queries the server-side Gemini assistant grounded strictly on public campus data. |

### Staff Authentication Endpoints
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/auth/status` | Checks whether initial administrator bootstrap setup is needed or `ADMIN_PASSCODE` override is active. |
| `POST` | `/api/auth/bootstrap` | Creates the first Campus Administrator credential on initial setup. |
| `POST` | `/api/auth/login` | Authenticates staff/admin credentials and issues an 8-hour Bearer token. |
| `POST` | `/api/auth/logout` | Revokes the active session token. |
| `GET` | `/api/auth/me` | Returns the authenticated staff user profile and role. |

### Protected Staff & Admin Endpoints (`Authorization: Bearer <token>`)
| Role Scope | Method & Endpoint | Purpose |
| :--- | :--- | :--- |
| **Staff (All)** | `GET /api/admin/overview` | Campus occupancy, traffic breakdown, gate stats, open reports, pending escorts, overdue/watchlist counts. |
| **Staff (All)** | `GET /api/admin/gate-entries` | Lists masked gate entries with filter support. |
| **Staff (All)** | `GET /api/admin/gate-entries/export` | Downloads formula-safe CSV gate register export. |
| **Staff (All)** | `GET /api/admin/gate-entries/:id/photo` | Streams the stored visitor ID photo. |
| **Staff (All)** | `POST /api/admin/gate-entries/:id/reveal` | Audits and returns the unmasked document number. |
| **Staff (All)** | `POST /api/admin/gate-entries/:id/checkout` | Marks a visitor as checked out from the gate console. |
| **Staff (All)** | `GET /api/admin/escort-requests` · `PATCH /api/admin/escort-requests/:id` | Views and dispatches/updates escort tickets. |
| **Staff (All)** | `GET /api/admin/watchlist` | Views active watchlist rules. |
| **Admin Only** | `POST/PATCH/DELETE /api/admin/watchlist` | Creates, toggles, or deletes plate/document watchlist rules. |
| **Admin Only** | `POST/PUT/DELETE /api/admin/buildings` | Manages campus buildings and gate metadata. |
| **Admin Only** | `GET/PATCH /api/admin/reports` | Triages accessibility reports and resolves barriers (re-opening blocked paths). |
| **Admin Only** | `POST/PUT/DELETE /api/admin/transport` | Updates shuttle and Metro feeder routes and statuses. |
| **Admin Only** | `GET/POST/PATCH /api/admin/staff` | Creates and activates/deactivates `Gate Operator` or `Campus Administrator` accounts. |
| **Admin Only** | `GET/POST/DELETE /api/admin/institutions` | Lists institutions and manages future draft campus scaffolds. |

---

## 7. Project Structure & Local Setup

### Directory Layout

```text
.
├── server.ts                       # Express API server + Vite dev / static prod serving (port 3000)
├── server/
│   ├── gemini.ts                   # Grounded @google/genai campus assistant proxy
│   ├── logger.ts                   # Structured logging + data/dev-server-errors.log writer
│   ├── logger.test.ts              # Logger unit tests
│   ├── store.ts                    # Persistent JSON store, RBAC, gate pass & watchlist logic
│   └── store.test.ts               # Store, RBAC, checkout & CSV isolation unit tests
├── src/
│   ├── App.tsx                     # Root state, URL deep-link sync, view & modal orchestration
│   ├── index.css                   # Tailwind CSS v4 styles, high-contrast & large-text themes
│   ├── data/
│   │   └── aiouSeed.ts             # Verified AIOU Sector H-8 buildings, gates, graph & shuttles
│   ├── types/
│   │   └── campus.ts               # Shared TypeScript interfaces for campus, routing & RBAC
│   ├── utils/
│   │   ├── api.ts                  # Typed client API wrapper
│   │   ├── campusMedia.ts          # Campus imagery helpers
│   │   ├── i18n.ts                 # English & Urdu (RTL) copy + voice utterance builders
│   │   ├── liveNavigation.ts       # Haversine, bearing, bounded AIOU geo-projection & GPS helpers
│   │   ├── liveNavigation.test.ts  # Geo/bounds/navigation unit tests
│   │   ├── pathfinding.ts          # Multi-mode A* router + dynamic barrier avoidance
│   │   ├── pathfinding.test.ts     # A* routing & mode unit tests
│   │   ├── validation.ts           # CNIC, Passport, PK phone, plate, photo & CSV validators
│   │   └── validation.test.ts      # Validation & security sanitizer unit tests
│   └── components/
│       ├── StartupScreen.tsx       # Role-based bilingual welcome hub
│       ├── TopBar.tsx              # Header navigation, language switch & Scan Gate QR action
│       ├── NavigateView.tsx        # Route planner, building search, AI guide & voice controls
│       ├── CampusMapSvg.tsx        # Default AIOU schematic vector map + guided navigation
│       ├── GoogleCampusMap.tsx     # Bounded Google Maps AIOU view + live/simulated GPS nav
│       ├── DirectoryView.tsx       # Searchable campus building & facility accessibility directory
│       ├── TransportView.tsx       # Accessible shuttle & Metro feeder status directory
│       ├── GatePassView.tsx        # QR gate standees, visitor check-in, digital pass & checkout
│       ├── QrCodeGraphic.tsx       # Client-side QR code renderer
│       ├── EscortRequestModal.tsx  # Wheelchair & visual escort request modal
│       ├── ReportBarrierModal.tsx  # Crowd-sourced accessibility barrier submission modal
│       ├── DashboardView.tsx       # Staff authentication & operations shell
│       ├── DashboardGateRegister.tsx # Live gate register, ID photo viewer & CSV export
│       ├── DashboardCatalogTabs.tsx  # Admin CRUD tabs (buildings, reports, transport, staff, watchlist)
│       └── CampusImage.tsx         # Resilient building photo component
├── public/
│   ├── accessmate-prompt.txt       # Full build specification prompt reference
│   └── assets/aistudio/            # Institutional & brand icon assets
├── data/                           # Runtime JSON database, uploaded ID photos & error logs
├── .env.example                    # Environment variable template
├── metadata.json                   # App manifest & capability declarations
└── package.json                    # Scripts & dependencies
```

### Environment Configuration
Copy `.env.example` to `.env` (or configure secrets in your hosting environment):

```env
# Required for the server-side AI Campus Assistant
GEMINI_API_KEY=

# Optional base URL for printed QR gate standee links in production
APP_URL=

# Optional admin passcode override; leave unset on first run to set a password in the Dashboard UI
ADMIN_PASSCODE=

# Required for live Google Maps (AIOU) campus view, Places (New), and Routes API
VITE_GOOGLE_MAPS_API_KEY=
```

### Installation, Running & Verification

```bash
# 1. Install dependencies
npm install

# 2. Start the full-stack dev server (Express + Vite middleware on http://localhost:3000)
npm run dev

# 3. Run all unit tests (pathfinding, validation, live navigation, logger, store/RBAC)
npx --yes tsx --test src/utils/*.test.ts server/*.test.ts

# 4. Type-check and build for production
npm run lint
npm run build

# 5. Start production server
npm start
```
