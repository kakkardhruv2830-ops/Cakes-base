# Backend — Shree Balaji Agro Industries storefront

Node.js (Express 5) + SQLite API behind the website in `../frontend/`. It keeps the owner's price list,
logs customers in with an email code, keeps their saved addresses, takes orders paid by UPI QR, issues
a GST tax invoice (the owner's own layout) and emails it, stores enquiries and quote requests, keeps the
logo files customers upload in the designer, and gives the owner an inbox (`#/admin` on the website)
for enquiries, orders, prices and invoice details.

**Payments: UPI QR, no gateway.** With `UPI_ID` set, the order page shows a UPI QR (and, on phones, a
"Pay with a UPI app" button) carrying the exact amount and order number — a standard NPCI `upi://pay`
link drawn on the server with the free `qrcode` package. **Scanning proves nothing**: the owner checks
the bank account and marks the order paid in the inbox; only then is the order confirmed and the tax
invoice numbered and emailed. A UTR the customer types is only a hint. Automatic confirmation needs the
bank's merchant API or webhook. Prices stay marked SAMPLE (and invoices say "SAMPLE PRICES — NOT A
VALID TAX INVOICE") until the owner unticks "Prices are still SAMPLE". The server always prices orders
itself and never trusts a price sent by the browser.

## The flow

1. **Designer** (`#/design/…`): the customer uploads a logo → `POST /api/logos` stores the original
   file and returns an id. "Add to cart" puts that id and the print text on the cart line.
2. **Cart → Request quote** (`#/contact`): the cart travels with the quote request as items.
   **Footer bulk form**: name, phone, product & quantity.
3. `POST /api/enquiries` checks every item against the catalogue (product, size, colour, quantity
   steps, logo printing allowed), saves it, and answers with a reference like **SB-26-0042**, which the
   customer sees. The owner gets an email (if SMTP is set) with the logo files attached.
4. **Owner's inbox** (`#/admin`, needs `ADMIN_TOKEN`): filter and search, call / WhatsApp / email the
   customer, download the logo, move the status *New → Contacted → Quoted → Won / Lost* (or *Spam*)
   with notes, export CSV.

**Orders**

5. **Prices & invoice** (`#/admin/prices`): price per product and size (blank = the catalogue's SAMPLE
   "from" price), logo-print charge, GST rate, the **HSN code** of each product, and the seller details
   printed on the tax invoice (GSTIN, address, contact, bank, terms, number prefix and next number). These
   details live in the database, not in the code. The cart, checkout and invoice share one rule: tax per
   line, total rounded to the rupee ("Round off").
6. **Log in** (`#/checkout` or `#/account`): email → 6-digit code (10 minutes, 5 tries, newest code only,
   stored hashed) → an HttpOnly session cookie (30 days). Without SMTP the code is printed in the server
   log — for local testing only.
7. **Address** : saved addresses (add, edit, delete, default; up to 20). The PIN code fills city and
   state and suggests the area (`GET /api/pincode/:pin`, India Post's public lookup, called by the server
   and cached). Optional billing address with GSTIN for the invoice.
8. **Pay**: `POST /api/orders` re-prices the cart and saves the order (**SO-26-0001**, *Awaiting
   payment*); the customer lands on `#/order/<ref>/<token>` with the UPI QR and an optional UTR box. That
   page checks every 15 s and turns "Order confirmed" by itself.
9. **Confirm** (`#/admin/orders`): the owner marks it paid after checking the bank → the order is
   confirmed, the **tax invoice** gets its number (**SBAI/WEB/2026-27/1**, per financial year) and is
   emailed to the customer's login email (copy to `NOTIFY_TO`). Then *Processing → Shipped → Delivered*,
   or *Cancelled*. The owner can add the IRN / Ack no. / Ack date from the GST portal and the vehicle
   number, and send the invoice again.
10. **My account** (`#/account`): profile, addresses, past orders with their invoices.

**E-invoicing:** for B2B sales a business above the e-invoice threshold must get an IRN from the GST
portal (IRP). This server does not talk to the IRP; the owner generates the e-invoice in the billing
software or portal and copies the IRN into the order. (An IRP / GSP integration can be added later.)

If the API cannot be reached (for example the static build on GitHub Pages) the website forms fall back
to preparing an email, as the prototype always did.

## Run it

```
cd backend
npm install
cp .env.example .env        # then set ADMIN_TOKEN (and SMTP_* for email)
npm run dev                 # http://127.0.0.1:8787/api, restarts on changes
```

In another terminal run the website (`cd frontend && npm run dev`). Vite forwards `/api` to port 8787,
so open http://127.0.0.1:5173 as usual. The inbox is at http://127.0.0.1:5173/#/admin.

**One server in production:** `npm run build` in `frontend/`, then set `SERVE_FRONTEND=1` here and
`npm start`. The site and the API share one origin. Behind nginx or a host's proxy, also set
`TRUST_PROXY=1` so rate limits see real client IPs. To call an API on another origin from a separately
hosted site, build the frontend with `VITE_SB_API=https://api.example.com/api` and add that site to
`CORS_ORIGINS`.

Tests: `npm test` (real HTTP requests against a throwaway database).

Needs Node 20.19 or newer. `better-sqlite3` is pinned to 11.x because it ships ready-built binaries
for Node 20 on Windows; on Node 22+ it can be updated.

## Settings

All in `.env` (see `.env.example`): `ADMIN_TOKEN` switches the inbox on (16+ characters);
`SMTP_HOST/PORT/SECURE/USER/PASS`, `MAIL_FROM` and `NOTIFY_TO` switch email on; `DATA_DIR` is where
`storefront.db` and `uploads/` live (git-ignored; back it up). Rate limits: `ENQUIRY_LIMIT` and
`UPLOAD_LIMIT` per IP per 10 minutes. Logos that never made it into an enquiry are deleted after
`LOGO_KEEP_DAYS`. UPI: `UPI_ID`, `UPI_NAME`, `UPI_SEND_REF`. `SITE_URL` for the invoice link in emails;
`ORDER_LIMIT` per IP per 10 minutes. Login: `OTP_MINUTES` (10), `SESSION_DAYS` (30), `COOKIE_SECURE`
(`auto` follows HTTPS; behind a proxy also set `TRUST_PROXY=1`), `PINCODE_API`. Customer emails (login
codes, invoices) need SMTP; for Gmail use an app password.

## API

| Method & path | What |
|---|---|
| `GET /api/health` | `{ ok, email }` |
| `GET /api/catalogue` | Products with sizes, colours, quantity steps, SAMPLE "from" price |
| `POST /api/logos` | multipart field `logo`; PNG, JPG or SVG (checked by content), max 5 MB → `{ id }` |
| `POST /api/enquiries` | JSON `{ kind: "bulk"\|"quote", name, phone, email?, product?, message?, items?: [{ id, size, colour, qty, custom?, logoId?, text? }] }` → `{ ref, estimate }` |
| `GET /api/pricing` | Price list (paise) + `orders: true`, `upi` (on/off) |
| `POST /api/auth/request` · `POST /api/auth/verify` | `{ email }` → code by email · `{ email, code }` → session cookie |
| `GET /api/auth/me` · `POST /api/auth/logout` | The signed-in customer (or `null`) · log out |
| `PATCH /api/account` | `{ name, phone }` |
| `GET/POST /api/account/addresses` · `PATCH/DELETE …/:id` · `POST …/:id/default` | Saved addresses |
| `GET /api/account/orders` | The customer's orders |
| `GET /api/pincode/:pin` | `{ city, state, areas }` |
| `POST /api/orders` | Logged in. `{ addressId, billingAddressId?, note?, items }` → `{ ref, token, total }` |
| `GET /api/orders/:ref?t=<token>` | Order data |
| `GET /api/orders/:ref/invoice?t=<token>` | The tax invoice as a printable page (once paid) |
| `GET /api/orders/:ref/upi?t=<token>` | `{ uri, svg, amount, vpa, name }` while awaiting payment; 404 if UPI is off |
| `POST /api/orders/:ref/claim` | `{ token, utr }`: the customer's UTR, a hint for the owner (status unchanged) |
| `GET /api/admin/stats` | Count per status |
| `GET /api/admin/enquiries?status=&q=&limit=&offset=` | List; `status=open` = new + contacted + quoted |
| `GET /api/admin/enquiries/:ref` | One enquiry with items and history |
| `PATCH /api/admin/enquiries/:ref` | `{ status?, note? }` |
| `GET/PUT /api/admin/pricing` | Price table; PUT `{ prices: { id: { size: paise\|null } }, logoCharge, gstRate, sample, hsn: { id: code } }` |
| `GET/PUT /api/admin/invoice-settings` | Seller details on the invoice, prefix, `nextNo` |
| `GET /api/admin/orders?status=&q=` | List; `status=open` = awaiting payment + paid + processing + shipped |
| `GET/PATCH /api/admin/orders/:ref` | One order; PATCH `{ status?, note?, paymentRef?, einvoice?: { irn, ackNo, ackDate, vehicleNo } }` |
| `POST /api/admin/orders/:ref/send-invoice` | Email the invoice again |
| `GET /api/admin/logos/:id` | Download the original logo file |
| `GET /api/admin/export.csv` | Same filters as the list |

Admin routes need `Authorization: Bearer <ADMIN_TOKEN>`.

## Code

| File | What |
|---|---|
| `src/server.js` | Entry point: loads `.env`, opens the database, starts the server |
| `src/app.js` | Express app (also used by the tests) |
| `src/catalogue.js` | Validation against `../frontend/src/catalogue.js`, the one copy of the product data |
| `src/routes/public.js` | Logo upload and enquiries |
| `src/routes/orders.js` | Price list, orders, invoice numbering and page, UPI QR and UTR |
| `src/routes/account.js` | Email-code login, sessions, saved addresses, PIN lookup |
| `src/invoice.js` | The GST tax invoice (email and printable page), amount in words, state codes |
| `src/routes/admin.js` | Owner's inbox: enquiries, orders, prices |
| `src/pricing.js` | The owner's price list and settings |
| `src/upi.js` | UPI payment link and QR for an order |
| `src/db.js` | SQLite schema, as numbered migrations |
| `src/notify.js` | Emails: login codes, invoices, enquiries, new orders, customer UTRs |
| `src/http.js` | Errors, rate limit, CORS, admin token check |
| `src/cleanup.js` | Removes unused old logo uploads |

Spam protection: a hidden "website" field (bots fill it; those requests are dropped silently) and
per-IP rate limits. Uploaded SVGs are only ever served as downloads with a sandboxing CSP.
