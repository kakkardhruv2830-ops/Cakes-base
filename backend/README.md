# Backend — Shree Balaji Agro Industries (PAPYRON) storefront

The server for the shop and the admin panel: catalogue and prices, customer accounts, carts, orders, invoices, inventory and settings. The website itself lives in `../frontend/`.

Rules: see `../CLAUDE.md`. Never invent business data (prices, GST rates, HSN codes, stock levels, GSTIN, bank details).

## Stack

Node 20.9+ (cPanel runs Node 22; tests pass on Node 20, 22 and 26) · Express 5 · Prisma 6 · MySQL 8 / MariaDB 10.6+ (tested on MariaDB 10.11 and MySQL 9.3) · bcryptjs · nodemailer (SMTP) · pdfkit (invoices) · zod (validation).

**Database:** MySQL / MariaDB only (since 26 Dec 2026; the shop does not run on SQLite or PostgreSQL any more: it relies on row locks, `GET_LOCK` and `mysqldump`). Both `main` and `dev` hold this code. `prisma/migrations/` holds the MySQL baseline, `prisma/postgres/` the old PostgreSQL schema that `npm run mysql:copy` reads from, `prisma/migrations-sqlite-archive/` the first SQLite ones. Hosting, cron jobs and the move itself: `../docs/CPANEL-DEPLOY.md`; progress: `../docs/PRODUCTION-PLAN.md`. Money is stored as whole paise (integers), never floats. Create a database and login, put the URL in `DATABASE_URL`, then `npm run db:deploy` and `npm run db:seed`.

## Run it locally

```
cd backend
npm install
copy .env.example .env      # then fill in ADMIN_EMAIL and ADMIN_PASSWORD
npx prisma migrate dev      # creates the tables in the MySQL database
npm run db:seed             # catalogue from frontend data + settings + first admin
npm run dev                 # API on http://127.0.0.1:4310
```

In another terminal run the website (`cd ../frontend && npm run dev`). Vite forwards `/api` and `/uploads` to the API, so open http://127.0.0.1:5173/ for the shop. Administrators sign in at http://127.0.0.1:5173/#/login/ADMIN (exact, case-sensitive; there is no link to it on the public site), and the panel itself is at `/admin/dashboard`.

Production: `npm run build` in `frontend/`, then `NODE_ENV=production npm start` here. The API then also serves `frontend/dist` (shop at `/`, admin at `/admin`). Put it behind HTTPS (cookies are marked `Secure` in production) and set `PUBLIC_URL`.

Other scripts: `npm run db:deploy` (apply migrations in production), `npm run db:reset` (wipe the local database and re-seed).

## Configuration (`.env`, never committed)

| Variable | What it does |
|---|---|
| `PUBLIC_URL` | The website address, used in email links |
| `ALLOWED_ORIGINS` | Extra browser origins allowed to call the API (e.g. a tunnel hostname) |
| `DATABASE_URL` | MySQL URL, e.g. `mysql://user:password@127.0.0.1:3306/shop?connection_limit=5` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First admin, created by the seed only if no admin exists. Stored hashed; must be changed at first sign-in |
| `SMTP_*`, `MAIL_FROM` | Outgoing email. Empty = emails are logged as "not configured" and nothing is faked. SMTP can instead be set in Admin → Settings → Email / SMTP; once switched on there, those settings win; if a host is saved there but switched off, email stays off even with `SMTP_*` set |
| `SETTINGS_KEY` | Long random string (e.g. `openssl rand -hex 32`) that encrypts secrets saved in the database, such as the SMTP password (AES-256-GCM). **Required in production**: the server refuses to save or read secrets without it. In development one is generated once and appended to `.env`. Keep it safe and keep it the same: changing it makes saved secrets unreadable, so they must be entered again |
| `OTP_SECRET` | Long random string used to hash sign-in codes. **Required in production**; in development a temporary one is made at start-up (codes then stop working after a restart) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Online payment. Empty = online payment stays off |

## What is still needed from the owner

- **SMTP account** (host, port, user, password, from-address). **Customers cannot log in or sign up without it**, because they sign in with an emailed code; the login page says so and gives the phone number. Order and invoice emails also wait on it. In development the codes are printed in the API console (never in production).
- **Terms of Use and Privacy Policy** text. Sign-up asks customers to accept them; `/legal/terms` and `/legal/privacy` currently only say the documents are being prepared.
- **Razorpay** live or test keys, plus a webhook (`POST /api/payments/razorpay/webhook`, events `payment.captured`, `payment.failed`) and its secret. Then switch it on in Admin → Settings → Payments. The Razorpay flow is written but has **not been tested**, because there are no keys.
- **Bank transfer details** (Admin → Settings) before enabling bank transfer.
- **GSTIN** of the business (Admin → Settings → Business). Without it invoices are plain invoices, not tax invoices.
- **GST rate and HSN code per product** (Admin → Products). Without them GST isn't itemised on invoices.
- **Real prices** for every product except the round, square and handle cake bases. The others carry SAMPLE prices, labelled SAMPLE on the site, on orders and on invoices.
- **Stock levels**, only for items kept in stock (Admin → Inventory). By default nothing is stock-tracked (made to order).
- Invoice number prefix (default `PAP`), shipping note and the unpaid-order hold time (Admin → Settings → Orders).
- Price question: the 6″ round base is 3.30 at 50 pieces but 3.35 at 100 pieces — kept exactly as supplied; please confirm.

## How it works

**Prices.** The full price list never goes to the browser. The shop gets each product's quantity steps and an entry price, and asks `GET /api/price?id&size&qty` for the price of the chosen size and quantity. Cart and checkout totals come from `POST /api/cart/quote`. Order placement recalculates every price on the server and ignores any price the browser sends.

**Stock policy.** Each variant (product × size × colour) has *track stock* off by default (made to order). When it is on, stock is taken at the moment an order is placed, inside the same database transaction, and only if enough is left. It is put back once if the order is cancelled. Online (Razorpay) orders that stay unpaid are cancelled automatically after the hold time (default 24 h), which releases their stock. Cash on delivery and bank transfer orders keep their stock until an admin cancels them.

**Orders.** Numbers look like `PAP-000001`. Each checkout sends an idempotency key, so double-clicking or retrying returns the same order instead of a second one. Order items keep a frozen copy of name, size, colour, SKU and price. Every customer email is confirmed, since accounts are created only after the emailed code is entered. Status flow: pending → confirmed → processing → packed → shipped → delivered, or cancelled (customers can cancel while pending and unpaid).

**Invoices.** Issued by an admin, numbered `PREFIX/2026-27/0001` per financial year without gaps, and frozen (a snapshot) once issued. The PDF says "Tax invoice" only when the business GSTIN is set, and itemises GST only when every line has a GST rate. Sending by email asks for confirmation first and reports honestly when SMTP isn't set up.

**Customer sign-in (email code, no passwords).** `POST /api/auth/otp/login {email}` or `POST /api/auth/otp/signup {name, email, acceptTerms:true}` returns `{challenge, email (masked), expiresIn: 300, resendIn: 60}`; then `POST /api/auth/otp/login/verify` (starts a session) or `/api/auth/otp/signup/verify` (creates the account, no session: the customer then logs in with a fresh code) with `{challenge, code}`. Codes are 6 digits from `crypto.randomInt`, stored only as an HMAC-SHA256 with `OTP_SECRET` (table `OtpChallenge`), valid 5 minutes, single use, at most 5 attempts (counted before the comparison, compared in constant time). A new code voids every older code for that email and purpose. Limits: one code per email per 60 s, 5 per email per hour, 10 requests per IP per 15 min, 30 verify attempts per IP per 15 min. Against account enumeration, the answer is identical whether or not the email has an account: a login code is only emailed to existing active customers, and a sign-up for an email that already has an account emails the owner a "you already have an account" note instead of a code, while the browser sees the same "code sent" screen. Emails are sent in the background so response times don't differ. Codes are never in API responses or production logs. Expired challenges are purged every 15 minutes. The old customer password, verify-email, forgot and reset routes are removed (404).

**Admin sign-in (email and password only).** `#/login/ADMIN` loads the Administrator Portal from the admin bundle and posts to `POST /api/admin/auth/login`; customers can't use it, and admins can't use the customer code login (they have no CUSTOMER role, so no code is sent). Signing out, or opening `/admin/...` while signed out, returns to the portal. Successful, failed and refused admin sign-ins go to the activity log.

**Security.** Admin passwords hashed with bcrypt (cost 12). Sessions are random tokens in HTTP-only, SameSite=Lax cookies (customer and admin cookies are separate); only a SHA-256 of the token is stored. Sign-in, code and order endpoints are rate-limited; admin accounts lock for 15 minutes after 8 wrong passwords. Changing an admin password signs out other sessions. Non-GET API calls must come from an allowed origin. Admin endpoints check the role's permissions on the server (`src/auth.js`, `PERMS`): **Owner** (everything, including admin users, settings, SMTP and the activity log), **Manager** (dashboard, products, inventory, orders, invoices, customers, reports and email log; can view settings but not change them), **Inventory Manager** (dashboard, products and inventory), **Order Manager** (dashboard, orders, invoices and the email log; can view customers, products and stock). The owner can grant extra permissions per user. There is no public admin sign-up: only the owner adds admins (Admin → Settings → Admin Users), and the new admin gets a temporary password that is shown once (and emailed when SMTP works) and must be changed at first sign-in. Nobody can change their own role or disable their own account, and the last active owner can't be disabled or demoted. Every admin change is written to the activity log.

**Backups.** One encrypted file (AES-256-GCM, key `BACKUP_KEY`) with the database, uploaded photos and private customer files. Made by the nightly cron job (`npm run jobs -- --backup`) or from Admin → Settings → Activity Logs (owner only); there is no automatic copy without that cron job. Files go to `DATA_DIR/backups` and the newest `BACKUP_KEEP` (14) are kept. Copy them, and the key, away from the server. Restore with `npm run backup:restore` into a new folder and an empty database (`test/backup.test.js` proves it).

## Folder layout

```
prisma/schema.prisma        data model (users, sessions, addresses, categories, products,
                            sizes, colours, images, variants, price tiers, inventory
                            transactions, carts, wishlists, orders, order items, status
                            history, notes, payments, invoices, counters, settings,
                            admin activity log, email log)
prisma/migrations/          database migrations
prisma/seed.js              seeds catalogue, settings and the first admin (safe to re-run)
prisma/catalogue-source.json  catalogue as extracted from the old frontend data file
src/server.js               app setup, security headers, origin check, static files
src/routes/shop.js          public, customer-account, cart, checkout and order API (/api)
src/routes/admin.js         admin API (/api/admin)
src/auth.js                 sessions, admin passwords, roles and permissions
src/otp.js                  customer email sign-in codes (create, check, purge)
src/catalog.js              catalogue output and server-side pricing
src/orders.js               order placement, status changes, stock release, unpaid expiry
src/invoice.js              invoice numbering, snapshot and PDF
src/payments.js             Razorpay order, signature check, webhook (untested without keys)
src/mail.js                 SMTP email with an email log
uploads/                    product photos uploaded in the admin panel (not committed)
```
