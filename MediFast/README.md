# MediFast

Hyperlocal medicine delivery for a college campus. Students order from nearby pharmacies, pharmacists verify prescriptions and pack orders, delivery partners bring them to the hostel while the student watches on a live map, and an admin runs the whole thing.

| Guide | For |
|---|---|
| **[SETUP.md](SETUP.md)** | Running it on your computer (Docker or manual), demo accounts, demo script, tests |
| **[DEPLOY.md](DEPLOY.md)** | Putting it online on Vercel with a free Neon database, step by step |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Diagrams (system, ER, state machine, sequences), security and testing notes |
| `/api/docs` on a running server | Interactive API documentation (Swagger UI) |

## Features

| Role | What they can do |
|---|---|
| **Student** | Browse and search medicines, compare pharmacies on a map, pick a delivery point by searching or dropping a pin, pay on delivery or **online (Razorpay)**, upload a prescription to a chosen pharmacy, **track the rider live on a map with an ETA**, get notifications (bell, live, email) |
| **Pharmacy staff** | New orders and prescriptions appear **instantly**; accept, pack and hand over orders; verify or reject prescriptions; manage stock and prices; open or close the shop |
| **Delivery partner** | Accept ready orders (first come, first served), share live GPS while delivering, navigate to the student, or **simulate the ride** for demos |
| **Admin** | Dashboard (7-day trend, best sellers, delivery times), manage users, pharmacies (with a map picker) and medicines |

Optional services switch on when their keys are set, and the app works fully without them:

| Feature | With keys | Without |
|---|---|---|
| Live updates | Pusher Channels: instant | Pages refresh every 10-30 s |
| Online payments | Razorpay test mode: UPI, cards, netbanking | Pay on delivery |
| Email | Resend | Written to the log |
| Maps | OpenStreetMap, Photon and OSRM: no key ever needed | – |

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, React Router, Axios, Leaflet (OpenStreetMap), pusher-js, Lucide icons |
| Backend | Node.js 22, Express, Zod, JWT + rotating refresh tokens (httpOnly cookies), bcrypt, Multer, Pino, Helmet, express-rate-limit |
| Database | PostgreSQL 16, node-pg-migrate (6 migrations) |
| Integrations | Pusher Channels, Razorpay, Resend, Photon (address search), OSRM (routing) |
| Testing | **117** API tests (Vitest + Supertest, real PostgreSQL, local fakes of external services), **16** frontend unit tests (Testing Library), **6** end-to-end tests (Playwright) |
| Delivery | Vercel (static + serverless function + cron) with Neon; or Docker Compose; GitHub Actions CI |

## Quick start

**Docker:**
```bash
docker compose up --build
```
Then open http://localhost:8080.

**Manual** (Node.js 20+ and PostgreSQL), in `backend/`:
```bash
npm install
```
```bash
cp .env.example .env
```
Edit `DATABASE_URL` and `JWT_SECRET` in `.env`, then:
```bash
npm run db:setup
```
```bash
npm run dev
```
And in `frontend/` (second terminal):
```bash
npm install
```
```bash
npm run dev
```
Then open http://localhost:5173. Full instructions: [SETUP.md](SETUP.md).

### Demo accounts
All use the password `Password@123` (on a public deployment, set `ADMIN_PASSWORD`).

| Role | Email |
|---|---|
| Student | student@medifast.local |
| Pharmacy (Campus Chemist) | pharmacy@medifast.local |
| Pharmacy (Health Pharmacy) | pharmacy2@medifast.local |
| Delivery | delivery@medifast.local |
| Delivery (second partner) | delivery2@medifast.local |
| Admin | admin@medifast.local |

## Scripts

| Where | Command | What it does |
|---|---|---|
| `backend/` | `npm run dev` | API with auto-restart, http://localhost:5000 |
| `backend/` | `npm test` | 117 API tests against `medifast_test` (created automatically) |
| `backend/` | `npm run db:setup` | Create the database if missing, migrate, add demo data if empty |
| `backend/` | `npm run db:migrate` | Apply new migrations |
| `backend/` | `npm run db:reset` | **Delete all data**, migrate and seed again |
| `backend/` | `npm run migrate:create -- my-change` | New empty SQL migration |
| `frontend/` | `npm run dev` | App on http://localhost:5173 (forwards `/api` to the API) |
| `frontend/` | `npm test` | Frontend unit tests |
| `frontend/` | `npm run build` | Production build into `dist/` |
| `e2e/` | `npm test` | Starts API + app and runs Playwright end-to-end tests |

## Project layout
```
api/index.js             Vercel serverless entry: hands every /api request to Express
vercel.json              Vercel build, routing, region and cron settings
docker-compose.yml       database + API + web (nginx) for local use
backend/
  migrations/            versioned SQL schema changes
  scripts/               db.js (setup/migrate/seed/reset/deploy), seed.sql
  src/
    app.js, server.js    Express app (security, logging, docs, routes) and local server
    routes/index.js      every endpoint: path, roles, validation, controller
    validators/          Zod schemas (also used to generate the API docs)
    controllers/         read the request, call services, fire events, respond
    services/            business rules + SQL: orders, payments, delivery, maps,
                         prescriptions, notifications, events, realtime, email, admin
    middleware/          auth, validation, uploads, rate limits, errors
    docs/openapi.js      builds the OpenAPI spec from the real router
  tests/                 API tests + fakeServices.js (local Pusher/Razorpay/Resend/maps)
frontend/src/
  pages/                 one file per screen (pages/admin/ for the admin tabs)
  components/            LiveMap, TrackingPanel, AddressPicker, NotificationBell, ...
  context/               auth (in-memory token + refresh) and cart
  realtime.js            Pusher connection and the useLive() hook
  utils/razorpay.js      opens Razorpay Checkout and verifies the payment
  test/                  unit tests
e2e/tests/               Playwright end-to-end tests
.github/workflows/ci.yml backend, frontend and end-to-end tests on every push
```

## Business rules (enforced by the server, and tested)

- **Pricing:** the server calculates subtotal, the pharmacy's delivery fee and the total; the cart only shows a preview.
- **Stock:** placing an order locks the stock rows, so simultaneous orders can't oversell. Cancelling or expiring returns stock.
- **Order flow:** `PLACED → ACCEPTED → PREPARING → ASSIGNED (ready) → PICKED_UP → OUT_FOR_DELIVERY → DELIVERED`, with `CANCELLED` allowed up to `PREPARING`. Every change is logged with who made it and when.
- **Payments:** an online order can't be accepted until paid. Razorpay signatures are checked on the server (HMAC-SHA256, constant time) and by webhook. Cancelling refunds in full. Unpaid orders expire after 30 minutes. A payment that arrives after expiry is refunded automatically.
- **Delivery:** partners claim ready orders atomically, so only one can win. Only the assigned partner can update the order or share its location, and the student sees that location only while the order is on its way.
- **Prescriptions:** sent to one pharmacy and visible only to it; valid for 30 days at that pharmacy. Files are stored in the database (type checked by content, 4 MB max) and served only to the owner, that pharmacy and admins.
- **Sessions:** 15-minute access tokens in memory, plus a 30-day refresh token in an httpOnly cookie, rotated on every use. A reused (stolen) refresh token signs the user out everywhere. Logout, password change and deactivation revoke sessions.
- **Rate limits:** 20 login attempts per IP per 15 minutes, and 300 requests a minute **per user**. Per user, not per IP, because students on campus Wi-Fi share an IP.
- **Soft delete:** users, pharmacies and medicines are deactivated, never deleted, so order history stays intact.

## Notes
- Map tiles load from the internet in the browser.
- College project: online payments run in Razorpay **test mode** (no real money), and prescription verification is a demo, not a licensed e-pharmacy workflow.
