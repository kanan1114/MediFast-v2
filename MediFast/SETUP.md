# MediFast setup guide

This guide runs MediFast on your own computer. To put it online, see **[DEPLOY.md](DEPLOY.md)**.

There are two ways to run it. Pick one.

| | Option A: Docker | Option B: Manual |
|---|---|---|
| You install | Docker Desktop | Node.js and PostgreSQL |
| Commands to run | 1 | about 6 |
| Best for | Demos and quick try-outs | Development (code changes reload instantly) |

---

## Option A: Docker

### 1. Install Docker Desktop
Download it from https://www.docker.com/products/docker-desktop/ and start it. Wait until it says **Engine running**.

### 2. Start MediFast
Open a terminal in the `MediFast` folder (the one that contains `docker-compose.yml`):

```bash
docker compose up --build
```

The first run downloads and builds everything, which takes a few minutes. It's ready when you see `MediFast API running`.

### 3. Open the app
- App: http://localhost:8080
- API health check: http://localhost:8080/api/health
- API documentation: http://localhost:8080/api/docs

Log in with any demo account below. To stop the app, press `Ctrl+C`. To start it again later, run `docker compose up` (add `--build` after changing code).

To wipe all data and start fresh:
```bash
docker compose down -v
```

To try the optional features (live updates, online payments, email) in Docker, add their variables under `api: environment:` in `docker-compose.yml`. The names are in `backend/.env.example`.

---

## Option B: Manual setup

### 1. Install the tools

**Node.js 20 or newer** (22 LTS recommended): https://nodejs.org. Check it worked:
```bash
node -v
```

**PostgreSQL 16** (15 and 17 also work):
- **Windows**: download the installer from https://www.postgresql.org/download/windows/. During setup, **remember the password you choose for the `postgres` user**. Keep port `5432`. You can skip Stack Builder.
- **macOS**: install [Postgres.app](https://postgresapp.com) and click Initialize. The user is your Mac username, with no password.
- **Ubuntu/Debian**: `sudo apt install postgresql`, then set a password: `sudo -u postgres psql -c "ALTER USER postgres PASSWORD 'password';"`

You don't need to create the database yourself. The setup script does that.

### 2. Configure the backend
Open a terminal in the `MediFast/backend` folder.

Install the packages:
```bash
npm install
```

Create your settings file from the example. On macOS or Linux:
```bash
cp .env.example .env
```
On Windows (PowerShell or Command Prompt):
```bash
copy .env.example .env
```

Open `backend/.env` in an editor and change two lines:

```ini
DATABASE_URL=postgresql://postgres:YOUR_POSTGRES_PASSWORD@localhost:5432/medifast
JWT_SECRET=paste_a_long_random_string_here
```

- Replace `YOUR_POSTGRES_PASSWORD` with the password from step 1. On Postgres.app use `postgresql://YOUR_MAC_USERNAME@localhost:5432/medifast`.
- For `JWT_SECRET`, generate a random value and paste it in:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```

Everything else in `.env.example` is optional. See "Optional features" below.

### 3. Create the database and demo data
Still in `backend/`:
```bash
npm run db:setup
```
You should see the database created, six migrations applied, and:
```
Seeded demo data. All demo accounts use the password Password@123
```

### 4. Start the API
```bash
npm run dev
```
Leave this terminal open. Check http://localhost:5000/api/health; it should say `MediFast API is running`.

### 5. Start the frontend
Open a **second** terminal in `MediFast/frontend`:
```bash
npm install
```
```bash
npm run dev
```
Open http://localhost:5173. The app forwards `/api` requests to the API on port 5000 by itself, so no extra configuration is needed. The API docs are at http://localhost:5173/api/docs.

---

## Demo accounts

Every account uses the password **`Password@123`**. The login page also has one-click buttons.

| Role | Email | Try this |
|---|---|---|
| Student | student@medifast.local | Order, pick a delivery pin, pay online, track the rider |
| Pharmacy | pharmacy@medifast.local | Campus Chemist: accept orders, verify prescriptions, edit stock |
| Pharmacy | pharmacy2@medifast.local | Health Pharmacy: shows that pharmacies can't see each other's data |
| Delivery | delivery@medifast.local | Accept and deliver orders, share live location |
| Delivery | delivery2@medifast.local | A second partner, to show that only one can take an order |
| Admin | admin@medifast.local | Dashboard, manage users, pharmacies and medicines |

## A 5-minute demo walkthrough

Use separate browser windows (normal, incognito, or different browsers) so several people can be signed in at once.

1. **Student:** Medicines → open *Dolo 650* → add it from *Campus Chemist* → Checkout. Search for a hostel or drop the pin on the map. The total includes Campus Chemist's ₹10 delivery fee. Place the order.
2. **Pharmacy** (another window): the new order appears (instantly, if Pusher is set up). Accept → Start preparing → Ready for pickup.
3. **Delivery:** Dashboard → *Accept delivery* → *Picked up from pharmacy*. Allow location access, or click **Simulate the ride**.
4. **Student:** the order page shows the rider moving on the map with "Arriving in about N min", each step's time, and the partner's name. The bell shows a notification at each step.
5. **Delivery:** Start delivery → Mark delivered.
6. **Prescriptions:** as the student, upload any image or PDF to *Campus Chemist*. As `pharmacy2` it's not there. As `pharmacy`, verify it. Now the student can order *Prescription Medicine A* from Campus Chemist, but not from another pharmacy.
7. **Online payment** (needs Razorpay test keys): choose *Pay online now* at checkout, and pay with UPI ID `success@razorpay`. The pharmacy can accept only after payment. Cancel it and see the refund.
8. **Admin:** Users → add a staff account. Medicines → deactivate one and watch it disappear from the student's catalogue. Pharmacies → click the map to move a pharmacy.

## Optional features

Add these to `backend/.env` and restart the API. Each one switches on by itself. http://localhost:5000/api/config shows which are active.

| Feature | Variables | Where to get them |
|---|---|---|
| Live updates | `PUSHER_APP_ID`, `PUSHER_KEY`, `PUSHER_SECRET`, `PUSHER_CLUSTER` | https://pusher.com (free) → Channels → Create app → App Keys |
| Online payments | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | https://dashboard.razorpay.com → Test Mode → API Keys |
| Email | `RESEND_API_KEY` | https://resend.com → API Keys |
| Your campus | `CAMPUS_LAT`, `CAMPUS_LNG` | Right-click your campus in Google Maps |

Maps (address search, routes, live tracking) need no key. [DEPLOY.md](DEPLOY.md) has step-by-step instructions for each service.

## Running the tests

### Backend: 117 API tests
They use a separate database called `medifast_test`, which is created automatically, so your real data is never touched. External services (Pusher, Razorpay, email, maps) are replaced by a local fake.

```bash
cd backend
npm test
```

The tests connect with `postgresql://postgres:password@localhost:5432/medifast_test`. If your PostgreSQL user or password is different, set `TEST_DATABASE_URL` first.

macOS or Linux:
```bash
TEST_DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/medifast_test npm test
```

Windows PowerShell:
```powershell
$env:TEST_DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/medifast_test"; npm test
```

### Frontend: 16 unit tests
```bash
cd frontend
npm test
```

### End to end: 6 browser tests
These start the API and the app by themselves and click through them in a real browser. Stop any `npm run dev` you have running first. The database is `medifast_e2e`; set `E2E_DATABASE_URL` if your password differs.

Install the test tools and the browser once:
```bash
cd e2e
npm install
```
```bash
npx playwright install chromium
```
Then run:
```bash
npm test
```
To watch the browser while it runs, use `npm run test:headed`.

## Putting it on GitHub and online

See **[DEPLOY.md](DEPLOY.md)**. It covers pushing to GitHub and deploying to Vercel. The project already has a git history. GitHub Actions then runs all three test suites on every push (see the **Actions** tab).

## Troubleshooting

| Problem | Fix |
|---|---|
| `Missing required environment variables` | You haven't created `backend/.env`. Do step 2 again. |
| `Can't connect to PostgreSQL` | PostgreSQL isn't running, or the host/port in `DATABASE_URL` is wrong. On Windows, open *Services* and start `postgresql-x64-16`. |
| `password authentication failed for user "postgres"` | The password in `DATABASE_URL` doesn't match the one you set when installing PostgreSQL. |
| `permission denied to create database` | Use the `postgres` user, or create the `medifast` database yourself in pgAdmin, then run `npm run db:setup` again. |
| Password contains `@`, `#`, `/` or `:` | Encode it in `DATABASE_URL`: `@` → `%40`, `#` → `%23`, `/` → `%2F`, `:` → `%3A`. |
| `EADDRINUSE: address already in use :::5000` | Something else uses port 5000 (on macOS often AirPlay Receiver). Set `PORT=5001` in `backend/.env`, and create `frontend/.env` containing `VITE_PROXY_TARGET=http://localhost:5001`. |
| The app says "Can't reach the server" | The API isn't running. Start it with `npm run dev` in `backend/`. |
| Signed out after every reload | Open the app at http://localhost:5173 (not the API's port) so the login cookie belongs to the same address. |
| Login fails with "Too many attempts" | 20 tries per 15 minutes. Wait, or restart the API. |
| The map is grey | Map tiles come from the internet; check your connection. |
| "Location access is blocked" for the rider | Allow location for the site in the browser, or use **Simulate the ride**. |
| Tests: `Port 4599 is busy` | Another test run is still going. Wait for it or stop it. |
| Docker: `port is already allocated` | Something else is using port 8080. Stop it, or change `8080:80` in `docker-compose.yml`. |
| I want a clean database | Manual setup: `npm run db:reset`. Docker: `docker compose down -v`. |
