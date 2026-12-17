# Shree Balaji Agro Industries — storefront

| Folder | What goes there |
|---|---|
| [`frontend/`](frontend/) | The website: React + Vite app (shop and admin panel), styles, product photos and videos |
| [`backend/`](backend/) | Server: API, database, accounts, orders, invoices, inventory — see [`backend/README.md`](backend/README.md) |

Round, square and handle cake bases use the owner's real price list. All other products still carry SAMPLE prices, labelled SAMPLE. Online payment and email stay off until the owner supplies SMTP and Razorpay details (see the backend README).

## Run it locally

```
cd backend
npm install
npx prisma migrate dev
npm run db:seed
npm run dev        # API on http://127.0.0.1:4310
```

```
cd frontend
npm install
npm run dev        # http://127.0.0.1:5173  (customers: #/login with an emailed code; admin: #/login/ADMIN)
```

The website now loads its catalogue from the API, so the backend must be running.

Project rules: [`CLAUDE.md`](CLAUDE.md) · Change history: [`REDESIGN-NOTES.md`](REDESIGN-NOTES.md)
