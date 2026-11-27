# MediFast architecture

The diagrams below are written in [Mermaid](https://mermaid.js.org). GitHub draws them automatically. To put one in a report, paste the code into https://mermaid.live and export it as PNG or SVG.

## 1. System overview

```mermaid
flowchart LR
  subgraph Browser
    UI["React app<br/>(Vite build)"]
  end
  subgraph Vercel["Vercel (or Docker: nginx + Node)"]
    STATIC["Static files<br/>index.html, assets"]
    subgraph FN["Serverless function /api/*"]
      MW["Middleware<br/>helmet · rate limit · logging<br/>JWT auth · Zod validation"]
      C[Controllers]
      S["Services<br/>business rules + SQL"]
      EV["Events<br/>notifications · push · email"]
      MW --> C --> S
      C --> EV
    end
    CRON["Vercel Cron<br/>daily"]
  end
  DB[("PostgreSQL (Neon)<br/>data + prescription files")]
  PUSH["Pusher Channels"]
  RZP["Razorpay"]
  MAIL["Resend"]
  MAPS["Photon + OSRM<br/>(OpenStreetMap)"]
  TILES["Map tiles"]

  UI --> STATIC
  UI -- "/api, Bearer token<br/>+ refresh cookie" --> MW
  UI <-- "WebSocket" --> PUSH
  UI -- "Checkout widget" --> RZP
  UI --> TILES
  S --> DB
  S --> RZP
  S --> MAPS
  EV --> PUSH
  EV --> MAIL
  RZP -- "webhook" --> FN
  CRON -- "expire unpaid orders" --> FN
```

**One origin.** The app and the API are served from the same address: Vercel routes `/api/*` to the function, Vite does the same in development, and nginx in Docker. This is what lets the login cookie be `httpOnly` and `SameSite=Lax` with no CORS setup.

**Request path.** `routes/index.js` lists every endpoint with its middleware chain:

1. `helmet` (security headers), the rate limiter (per user, or per IP for visitors who aren't signed in), and `pino-http` (one log line per request, with a request id)
2. `authenticate`: checks the JWT, then **loads the user from the database**, so deactivation or a role change takes effect immediately
3. `authorize(...roles)`
4. `validate({ body, query, params })`: Zod schemas, field-level `400` errors
5. **Controller**: calls services; after the transaction commits, fires **events**
6. **Service**: business rules and SQL; multi-step changes use `withTransaction()`
7. **Events**: save in-app notifications, then send Pusher events and emails in the background (`waitUntil` on Vercel). They never fail the request.
8. `errorHandler`: `HttpError` and known Postgres errors become JSON; unexpected errors are logged and hidden from the client

**Optional services degrade gracefully.** Without keys, Pusher is replaced by polling, Razorpay by cash on delivery, and Resend by log lines. `/api/config` tells the frontend what's on. Routing falls back to a straight-line estimate if OSRM is down.

## 2. Database (ER diagram)

```mermaid
erDiagram
  USERS ||--o{ ORDERS : places
  USERS ||--o{ PRESCRIPTIONS : uploads
  USERS }o--o| PHARMACIES : "staff of"
  USERS ||--o{ ORDERS : "delivers"
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ REFRESH_TOKENS : "signed in with"
  PHARMACIES ||--o{ INVENTORY : stocks
  MEDICINES ||--o{ INVENTORY : "stocked as"
  CATEGORIES ||--o{ MEDICINES : groups
  PHARMACIES ||--o{ ORDERS : fulfils
  PHARMACIES ||--o{ PRESCRIPTIONS : reviews
  ORDERS ||--|{ ORDER_ITEMS : contains
  MEDICINES ||--o{ ORDER_ITEMS : "ordered as"
  PRESCRIPTIONS |o--o{ ORDERS : authorises
  ORDERS ||--o{ ORDER_STATUS_LOG : history

  USERS {
    int user_id PK
    string email UK
    string role "STUDENT|PHARMACY|DELIVERY|ADMIN"
    int pharmacy_id FK
    bool is_active
  }
  REFRESH_TOKENS {
    int token_id PK
    char token_hash UK "SHA-256, never the token"
    timestamp expires_at
    timestamp revoked_at
    string revoked_reason "rotated|logout|password|deactivated|reuse"
  }
  PHARMACIES {
    int pharmacy_id PK
    decimal latitude
    decimal longitude
    decimal delivery_fee
    bool is_open
    bool is_active
  }
  MEDICINES {
    int medicine_id PK
    decimal price
    bool requires_prescription
    bool is_active
  }
  INVENTORY {
    int quantity "CHECK >= 0"
    decimal price_override
  }
  ORDERS {
    int order_id PK
    string status
    decimal subtotal
    decimal delivery_fee
    decimal amount
    decimal delivery_lat
    decimal delivery_lng
    int delivery_partner_id FK
    decimal partner_lat "live"
    decimal partner_lng "live"
    string payment_method "COD|ONLINE"
    string payment_status
    string razorpay_order_id UK
  }
  ORDER_ITEMS {
    int quantity
    decimal unit_price "price at time of order"
  }
  PRESCRIPTIONS {
    int prescription_id PK
    int pharmacy_id FK
    bytea file_data
    string verification_status
    timestamp valid_until
  }
  NOTIFICATIONS {
    int notification_id PK
    string title
    string link
    timestamp read_at
  }
  ORDER_STATUS_LOG {
    string from_status
    string to_status
    int changed_by FK
    timestamp created_at
  }
```

Design notes:
- `order_items.unit_price` stores the price **at the time of ordering**.
- Users, pharmacies and medicines are **soft-deleted** (`is_active`), because orders keep referring to them.
- Prescription files live in a `bytea` column, because serverless functions have no permanent disk. The 4 MB cap keeps requests under Vercel's 4.5 MB body limit.
- The schema is built by six **migrations** in `backend/migrations/`, recorded in the `pgmigrations` table. On Vercel they run during each build over the **direct** (unpooled) Neon connection, since the pooler doesn't support the session locks migrations use.

## 3. Order lifecycle (state machine)

```mermaid
stateDiagram-v2
  [*] --> PLACED: student checks out
  PLACED --> ACCEPTED: pharmacy (online orders only once PAID)
  PLACED --> CANCELLED: student, pharmacy, or not paid in 30 min
  ACCEPTED --> PREPARING: pharmacy
  ACCEPTED --> CANCELLED: pharmacy
  PREPARING --> ASSIGNED: pharmacy (ready for pickup)
  PREPARING --> CANCELLED: pharmacy
  ASSIGNED --> ASSIGNED: a delivery partner claims it
  ASSIGNED --> PICKED_UP: assigned partner
  PICKED_UP --> OUT_FOR_DELIVERY: assigned partner
  OUT_FOR_DELIVERY --> DELIVERED: assigned partner
  DELIVERED --> [*]
  CANCELLED --> [*]: stock returned, paid orders refunded
```

Payment status, separately: `NOT_REQUIRED` (cash) or `PENDING → PAID` (`FAILED` on a failed attempt) and, after cancellation, `REFUNDED` or `REFUND_FAILED`.

## 4. Paying online (sequence)

```mermaid
sequenceDiagram
  actor S as Student
  participant UI as React app
  participant API as MediFast API
  participant R as Razorpay
  participant P as Pharmacy dashboard

  S->>UI: Pay online
  UI->>API: POST /orders {paymentMethod: ONLINE}
  API->>API: lock stock, create order (PENDING)
  API->>R: POST /v1/orders {amount in paise}
  R-->>API: razorpay_order_id
  API-->>UI: order + checkout params
  UI->>R: Checkout widget (UPI / card)
  R-->>UI: payment_id + signature
  UI->>API: POST /orders/:id/payment/verify
  API->>API: HMAC-SHA256(order_id|payment_id, secret) == signature?
  API->>API: payment_status = PAID
  API-->>P: Pusher "payment" event → Accept button appears
  R-)API: webhook payment.captured (signed), a backup if the tab was closed
```

If the student never pays, the order is cancelled after 30 minutes and its stock released. A payment that arrives after that is refunded automatically.

## 5. Live tracking (sequence)

```mermaid
sequenceDiagram
  participant D as Delivery partner's phone
  participant API as MediFast API
  participant PU as Pusher
  participant S as Student's order page

  D->>API: POST /delivery/orders/:id/location {lat, lng} (every 10 s)
  API->>API: only the assigned partner, only while active
  API->>PU: trigger private-order-:id "location"
  PU-->>S: location event (WebSocket)
  S->>S: move the rider marker
  S->>API: GET /maps/route (only if the rider moved > 40 m)
  API->>API: cached OSRM route, or straight-line estimate
  API-->>S: distance, duration, path → "Arriving in about N min"
```

Private Pusher channels are authorised by `POST /api/realtime/auth`. The server signs a channel only for people allowed to see it: a student's own orders, a pharmacy's own orders, the assigned partner, and admins.

## 6. Concurrency

| Problem | Solution | Test |
|---|---|---|
| Two students order the last items at once | `SELECT ... FOR UPDATE` on stock rows inside a transaction, plus `CHECK (quantity >= 0)` | "never oversells when two orders race" |
| Two partners accept the same order | One conditional `UPDATE ... WHERE delivery_partner_id IS NULL` | "gives the order to exactly one partner" |
| Two tabs refresh the same session | Revoke-and-replace succeeds only once | session tests |
| Browser and webhook both confirm a payment | `UPDATE ... WHERE payment_status IN ('PENDING','FAILED')` makes it happen once | "is idempotent" |
| Expiry job running twice in parallel | `FOR UPDATE SKIP LOCKED` | expiry tests |

## 7. Security summary

| Concern | Measure |
|---|---|
| Passwords | bcrypt; never returned by the API |
| Sessions | 15-minute access token kept **in memory** (not localStorage); 30-day refresh token in an **httpOnly, Secure, SameSite=Lax** cookie, stored hashed and rotated on every use; reuse of a rotated token revokes all of the user's sessions |
| Account changes | The user is re-read on every request; deactivation and password changes revoke sessions |
| Brute force and abuse | 20 login attempts per IP per 15 minutes; 300 requests a minute **per signed-in user** (campus Wi-Fi shares one IP); map endpoints need sign-in |
| Input | Zod on every body, query and URL parameter; SQL always parameterised |
| Authorization | Role checks per route plus ownership checks in services; private realtime channels authorised by the server |
| Payments | Signatures checked server-side with constant-time comparison; webhook signed separately; amounts always from the database |
| Files | Type checked by the file's actual bytes, not its name; 4 MB; served only to allowed users with `Cache-Control: no-store` |
| Output | Email text HTML-escaped; Helmet headers; a strict CSP, and a separate narrow one for the docs page |
| Secrets | Never sent to the browser (`/api/config` exposes public keys only); `.env` is git-ignored; the server won't start without `JWT_SECRET` |

## 8. Testing strategy

| Suite | What | Where |
|---|---|---|
| **API** (117) | Real Express app through Supertest, against a real PostgreSQL that is reset between tests. Pusher, Razorpay, Resend, Photon and OSRM are replaced by `tests/fakeServices.js`, which records what the app sent, so tests check exact payloads, signatures, paise amounts, refund calls and outage behaviour. | `backend/tests/` |
| **Frontend** (16) | Helpers, the order timeline, cart rules, and the token-refresh logic (several failed requests → one refresh → all retried) | `frontend/src/test/` |
| **End to end** (6) | Playwright drives the real app in Chromium: order → pharmacy → delivery with GPS → delivered; online payment and pay-later; prescription privacy; admin catalogue and deactivation | `e2e/tests/` |

Some tests were checked by deliberately breaking the code (removing the stock lock, the delivery-partner check, the signature check) to confirm they fail. CI runs all three suites on every push.

## 9. Ideas for future work

- Native mobile app for delivery partners (background location while the phone is locked)
- Self-hosted OSRM/Photon, or a commercial maps plan, for heavy traffic
- Store prescription files in object storage (S3/R2) once they outgrow the database
- Push notifications on phones (Web Push)
- Pharmacy analytics and automatic low-stock reordering
