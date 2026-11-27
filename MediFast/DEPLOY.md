# Deploying MediFast to Vercel

This puts the whole app online for free: the React site and the API on one Vercel address, with a free Neon PostgreSQL database. It takes about 15 minutes.

```
https://your-app.vercel.app          → the React app (static files)
https://your-app.vercel.app/api/...  → the Express API (one serverless function, Mumbai region)
                                     → Neon PostgreSQL (free)
```

You need a **GitHub** account and a **Vercel** account (sign up at https://vercel.com with GitHub; the free *Hobby* plan is enough).

---

## Step 1: Put the code on GitHub

1. On GitHub, create a new **empty** repository (no README, no .gitignore), for example `medifast`.
2. Open a terminal in the `MediFast` folder (the one with `vercel.json`) and push.

Connect the repository (use your own URL):
```bash
git remote add origin https://github.com/YOUR_USERNAME/medifast.git
```

Push the code:
```bash
git push -u origin main
```

`.env` files and `node_modules` are git-ignored, so no secrets are uploaded.

> If your unzip tool skipped the hidden `.git` folder, run `git init -b main`, `git add .` and `git commit -m "MediFast"` first.

## Step 2: Create the Vercel project

1. In Vercel, click **Add New… → Project**.
2. Find your `medifast` repository and click **Import**.
3. On the configuration screen:
   - **Framework Preset:** leave it as **Other**.
   - **Root Directory:** leave it as `./`.
   - **Build and Output Settings:** don't change anything. They come from `vercel.json`.
   - Open **Environment Variables** and add these two:

     | Name | Value |
     |---|---|
     | `JWT_SECRET` | A long random string. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
     | `ADMIN_PASSWORD` | A password for the admin account (8+ characters). Everyone knows the demo password, so don't skip this on a public site. |

4. Click **Deploy**.

The first build finishes with a warning that **no database is connected yet**. That's expected; the database comes next. The site loads, but signing in won't work until then.

## Step 3: Add the database

1. In your project, open the **Storage** tab, then **Create Database** (or **Connect Database**).
2. Choose **Neon** (Serverless Postgres), accept the terms, and pick the **Free** plan.
3. Region: choose **Asia Pacific (Mumbai)**, which is next to the API's region (`bom1` in `vercel.json`).
4. Connect it to your project. Tick **Production** and **Preview** (and Development if offered).

Neon now adds `DATABASE_URL` (pooled, used by the app) and `DATABASE_URL_UNPOOLED` (direct, used for migrations) to your project's environment variables.

## Step 4: Redeploy

Environment variables only take effect on a new deployment.

1. Open the **Deployments** tab.
2. On the latest deployment, click **⋯ → Redeploy**.

This time the build log shows:
```
Applied migrations: 1732100000000_initial-schema, ... 1732600000000_online-payments
Seeded demo data. All demo accounts use the password Password@123
Admin password set from ADMIN_PASSWORD
```

## Step 5: Check it works

Open your site (the **Visit** button) and try:

| Check | Expected |
|---|---|
| `https://YOUR-APP.vercel.app/api/health` | `{"success":true,"message":"MediFast API is running"}` |
| `https://YOUR-APP.vercel.app/api/config` | Shows which optional features are on (all `null` for now) |
| `https://YOUR-APP.vercel.app/api/docs` | Interactive API documentation |
| Log in as `student@medifast.local` / `Password@123` | Works, and you stay signed in after a page reload |
| Log in as `admin@medifast.local` with your `ADMIN_PASSWORD` | Admin dashboard |

The app is fully usable now. Live updates fall back to refreshing every few seconds, checkout offers pay on delivery, and emails are only logged. The next steps switch those on.

---

## Optional: turn on the extra features

Each feature switches on when its keys are present. After adding variables, **redeploy** (Step 4) for them to apply. `/api/config` shows what's active.

### Live updates (Pusher)

1. Sign up at https://pusher.com (free *Sandbox* plan, no card needed).
2. **Channels → Create app.** Name it `medifast` and pick cluster **ap2 (Mumbai)**.
3. Open **App Keys** and add these four variables in Vercel:

   | Name | From Pusher |
   |---|---|
   | `PUSHER_APP_ID` | app_id |
   | `PUSHER_KEY` | key |
   | `PUSHER_SECRET` | secret |
   | `PUSHER_CLUSTER` | cluster, e.g. `ap2` |

4. Redeploy. Order pages and dashboards now show a green **Live** badge and update instantly.

### Online payments (Razorpay, test mode)

1. Sign up at https://dashboard.razorpay.com. Test mode works without completing KYC.
2. Make sure the **Test Mode** switch is on. Then **Account & Settings → API Keys → Generate Key**.
3. Add the key ID (starts with `rzp_test_`) as `RAZORPAY_KEY_ID` and the secret as `RAZORPAY_KEY_SECRET`.
4. **Webhook (recommended):** in **Account & Settings → Webhooks → Add New Webhook**:
   - URL: `https://YOUR-APP.vercel.app/api/payments/razorpay/webhook`
   - Secret: make up a random string, and add the same value in Vercel as `RAZORPAY_WEBHOOK_SECRET`.
   - Events: `payment.captured` and `payment.failed`.
5. Redeploy. Checkout now offers **Pay online now**. To test, use UPI ID `success@razorpay`, or a test card from Razorpay's docs ("Test Card Details"). No real money moves.

### Email (Resend)

1. Sign up at https://resend.com and create an **API key**.
2. Add it in Vercel as `RESEND_API_KEY`.
3. Until you verify a domain in Resend, emails can only go to **your own** Resend account address, and must be sent from `onboarding@resend.dev` (the default). To email everyone, verify a domain and set `EMAIL_FROM`, e.g. `MediFast <orders@yourdomain.com>`.

### Expiring unpaid orders (cron)

Add `CRON_SECRET` (any long random string). Vercel then calls `/api/cron/expire-payments` once a day; the free plan allows daily cron jobs only. Unpaid orders are also expired whenever order lists are opened, so the daily run is just a safety net.

### Your campus location

The map centres on the campus in `CAMPUS_LAT` / `CAMPUS_LNG` (the default is in Patiala). Set yours, and `MAX_DELIVERY_KM` for how far you deliver. To get coordinates, right-click a spot in Google Maps; the first item is the latitude and longitude.

---

## Updating the site

Push to GitHub, and Vercel deploys automatically. New database migrations run during the build.

Push changes:
```bash
git push
```

Pull requests and other branches get their own **preview** URL. By default they use the **same database** as production, so don't test destructive things there. Neon can give each preview its own database branch; see the Neon integration's settings.

## Alternative: deploy from the command line

Install the Vercel CLI:
```bash
npm i -g vercel
```

From the `MediFast` folder, deploy (it asks to log in and to link a project the first time):
```bash
vercel --prod
```

Steps 2 to 5 (environment variables and database) are still done in the dashboard.

## Troubleshooting

| Problem | Fix |
|---|---|
| Build log: "No database connected yet" | Do Steps 3 and 4. |
| Build fails during migrations | Check that `DATABASE_URL_UNPOOLED` exists in **Settings → Environment Variables** for that environment (Production or Preview). |
| Every API call returns 500, and the function log says "Missing required environment variables" | Add `JWT_SECRET` (and the database), then redeploy. |
| Signing in works but you're signed out after a reload | Open the site on its `https://…vercel.app` address. The login cookie is HTTPS-only in production. |
| "Too many attempts" when logging in | 20 tries per 15 minutes per IP. Wait, or raise `AUTH_RATE_LIMIT`. |
| Map is grey | Map tiles come from OpenStreetMap/CARTO in the browser; check the network or ad blocker. |
| "Address search is unavailable" | The free Photon server is busy. Students can still drop a pin on the map. |
| No **Live** badge | Pusher variables are missing or wrong; check `/api/config` and redeploy after fixing. |
| **Pay online now** isn't offered | `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` missing; check `/api/config`. |
| Changed a variable, nothing happened | Variables apply only to new deployments. Redeploy. |

## Limits of the free setup

- **Neon free:** 0.5 GB storage. Prescription files are stored in the database, so it holds roughly a few hundred uploads. Plenty for a demo.
- **Vercel Hobby:** for personal, non-commercial use, with limits on function time and bandwidth. A real business would need the Pro plan.
- **Pusher Sandbox:** 100 simultaneous connections and 200,000 messages a day.
- **Public map servers:** Photon and OSRM's demo server are shared and rate-limited. MediFast caches their answers, but heavy real-world use should run its own.
