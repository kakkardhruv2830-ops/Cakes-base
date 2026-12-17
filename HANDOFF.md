# HANDOFF: finish the half-written work (written 18 Dec 2026)

> **Status (18 Dec 2026, later):** §5 is finished and tested. See the v6 entry in `REDESIGN-NOTES.md` for what changed and every test that was run. §8 (owner items) is still open.

This file is for whoever continues this project next, a person or another AI coding tool. The previous Claude session ran out of usage in the middle of a task. Read this whole file before changing anything.

---

## 0. Read these first (mandatory)

1. `D:/project1/CLAUDE.md` and `D:/project1/storefront/CLAUDE.md`. These are the permanent project rules:
   - mobile first;
   - genuine product photos only;
   - never invent prices, specs or certifications;
   - keep prices marked SAMPLE;
   - back up before big changes;
   - test in a real browser at 320, 360, 375, 390, 414, 768, 1024, 1440 and 1920 px.
2. `backend/README.md` explains how the server, the database, the email-code sign-in and the admin sign-in work.
3. `REDESIGN-NOTES.md` is the change history. It stops at v5.12, so it does **not** describe the backend or the sign-in work yet.

---

## 1. Project in one paragraph

This is the website for Shree Balaji Agro Industries (brand: **HAWK**). They make cake bases, pastry bases, drum boards and kraft or white paper containers.
- `frontend/` is a React 19 + Vite app (hash router in `src/store.jsx`) with the shop and the admin panel.
- `backend/` is Node + Express 5 + Prisma 6 with SQLite locally. It holds the catalogue, server-side pricing, accounts, cart, orders, invoices, inventory and settings.
- Customers sign in with an **emailed 6-digit code** (no passwords).
- Admins sign in with **email + password** at `#/login/ADMIN` (uppercase on purpose; there is no public link to it).

## 2. Run it

```
cd backend
npm install
npx prisma migrate dev
npm run db:seed
npm run dev            # API on http://127.0.0.1:4310
```
```
cd frontend
npm install
npm run dev            # http://127.0.0.1:5173  (Vite forwards /api and /uploads to 4310)
```
- `backend/.env` already exists. Do not commit it, and never print its contents.
- With no SMTP set up, sign-in codes are **printed in the backend console** (development only). Use them for testing.
- Check before handoff (18 Dec 2026):
  - `npm run build` in `frontend/` passes.
  - Every backend file passes `node --check`.
  - `npx prisma validate` passes.

## 3. Git state (important)

- The branch is `dev` and the last commit is `6ec1f5e`. **Almost all recent work is uncommitted**: the whole backend, admin panel, checkout, account page, sign-in pages and the new hero animation. Run `git status` to see it.
- **First step:** make a checkpoint commit so nothing can be lost. Check that `backend/.env`, `backend/prisma/dev.db`, `backend/uploads/`, `node_modules/` and `tools/container-frames/.work/` are git-ignored before you `git add`.
- Backups also exist in `D:/project1/backups/`. The most relevant ones:
  - `storefront-before-auth-redesign-2026-12-18/`: the **working, tested** sign-in pages from *before* the unfinished redesign. Roll back to this if needed.
  - `storefront-dev-db-before-auth-redesign-2026-12-18.db`: the database at the same point.

---

## 4. What is DONE and was tested

These were tested in a real browser by the previous session.

- **Backend.** Catalogue API, server-side prices (the browser never gets the full price list), cart quote, orders with idempotency keys, stock policy, invoices (PDF), Razorpay code (written, **untested**, no keys), email log and admin activity log. See `backend/README.md`.
- **Customer email-code sign-in** (`backend/src/otp.js`, `routes/shop.js`):
  - 6-digit codes from `crypto.randomInt`, stored hashed;
  - valid 5 minutes, single use, at most 5 attempts;
  - 60 s resend cooldown and rate limits;
  - no account enumeration.
- **Admin sign-in.** bcrypt, lockout after 8 wrong passwords, role permissions (Owner, Manager, Staff), and a forced password change on the first sign-in.
- **Guest checkout flow.** Buy now or checkout as a guest → `#/login/checkout` → code → back to checkout with the cart kept. The signup route `#/signup/checkout` does the same.
- **Hero scroll animation.** It uses the owner's approved clips as a frame sequence (`src/home/HeroShowcase.jsx`, `src/home/cinematic/`, `public/assets/container-animation/`). The pipeline is in `tools/container-frames/README.md`. Portrait (mobile) clips are still missing (see `frontend/ASSETS-NEEDED.md` §8a).

## 5. What is HALF-WRITTEN: redesign of the sign-in pages (your main task)

The owner approved final designs for the sign-in pages. A second session started building them, and then the usage limit hit. **None of it has been run or tested.**

**Approved design images** (saved from that session):
- `assets/design-references/auth-pages/login-desktop.webp`
- `assets/design-references/auth-pages/otp-verify-desktop.webp`
- `assets/design-references/auth-pages/admin-login-desktop.webp`

(There are no mobile reference images. Build the mobile layout from the rules in §6.)

### 5a. Already written (unchecked)
| File | State |
|---|---|
| `frontend/src/pages/Auth.jsx` | **Rewritten** (350 lines). It contains:<ul><li>Login, Signup and a shared `OtpScreen`;</li><li>`AuthScene`, a product composition built from layered genuine cut-outs on CSS "stone" platforms;</li><li>`Benefits`, the 4-item strip;</li><li>`Frame`, the two-column layout;</li><li>`Legal`.</li></ul>It still exports `Field`, `useForm` and `Msg`, which `Account.jsx` and `Checkout.jsx` import. Keep those exports. |
| `frontend/src/auth.css` | **New** (≈12.8 KB). Styles for `.au-*` (customer pages) and `.adp-*` (admin portal). |
| `frontend/src/icons.jsx` | New thin-line icons were appended: `LeafLine`, `Layers`, `ShieldTick`, `Truck`, `Sprig`, `ClockIco`, `MailIco`, `UserLine` and others. |
| `frontend/public/assets/auth/` | Optimised WebP copies of genuine product cut-outs plus `logo.webp`, used by `AuthScene`. |

### 5b. To do, in this order
1. **Import the CSS.** `auth.css` is **not imported anywhere yet**, so the new pages render unstyled. Add `import "../auth.css";` at the top of `src/pages/Auth.jsx`. The admin portal needs it too (step 4).
2. **Run both servers and open `#/login`.** Fix any runtime errors in the new `Auth.jsx` and check the console.
   - Login, signup and code entry must still call the **same backend endpoints** as before:
     - `POST /api/auth/otp/login` and `/login/verify`;
     - `POST /api/auth/otp/signup` and `/signup/verify`.
   - If something is unclear, compare with the backup `Auth.jsx` in `D:/project1/backups/storefront-before-auth-redesign-2026-12-18/frontend/src/pages/`.
3. **Compare with the reference images** and fix the visual differences:
   - warm ivory or cream background across the full width;
   - deep green buttons;
   - serif headings (`var(--serif)` = DM Serif Display) with italic accents;
   - rounded cream card with thin input borders;
   - leaf divider under the heading;
   - benefits strip under the login page.
4. **Restyle the admin portal.** It is `AdminPortal` → `Login` in `frontend/src/admin/AdminApp.jsx` (around line 115). It still has the old markup. Rebuild it to match `admin-login-desktop.webp` using the `.adp-*` classes already in `auth.css`:
   - product scene on the left, with the heading "HAWK Administrator *Control Panel*" and the line "MANAGE PRODUCTS | INVENTORY | ORDERS | INVOICES";
   - on the right: logo, shield icon, "Administrator Login", Admin Email, Password with a show/hide eye, "Login to Admin →", and "Secure Administrator Access Only";
   - **no public shop navigation** on this page;
   - keep the existing `POST /api/admin/auth/login` call, the first-login password change and the redirect to `/admin/dashboard`. Import `auth.css` in the admin bundle.
5. **Signup page.**
   - Left heading "Create Your *HAWK Account*" and the line "Register with your email and verify with OTP to start ordering."
   - Card: Full Name, Email, Terms and Privacy checkbox, "Send Verification OTP".
   - After the code is accepted: success toast, then the login page with the email filled in. This uses `sessionStorage` key `sb-login-email`; that is not a secret, only the email.
6. **Code screen.**
   - Six boxes that fit at **320 px**, auto-advance, Backspace goes back, paste of the full code works, and `autocomplete="one-time-code"`.
   - Countdown "Resend OTP in 60s", then "Change Email Address".
   - Messages for a wrong code, an expired code, too many attempts and an email delivery failure must come from the real backend response.
7. **Test** everything in §7 and fix what fails.
8. **Write it down.**
   - Add a v6 entry to `REDESIGN-NOTES.md` covering the backend, the email-code sign-in, the admin portal and the sign-in redesign, plus the tests you actually ran.
   - Update `frontend/ASSETS-NEEDED.md` if any asset is missing.
9. Commit.

---

## 6. Owner's requirements for the sign-in pages (summary of the approved brief)

**Do not touch** the homepage, scroll animations, video frames, catalogue, nav, cart or checkout beyond what is needed.

**Customer login `#/login`.**
- Header: the existing site header.
- Desktop: about 55 % product scene on the left and 45 % card on the right; card max-width about 480–540 px.
- Card: logo, "Welcome Back", "Login to your HAWK account with Email OTP", Email field, "Send OTP →", "or", "New to HAWK? Create an Account" and "← Continue Shopping".
- Below the card, the benefits strip: Food-Grade Materials · Wide Product Range · Premium Quality · Bulk & Business Orders.
- **No** password field, remember-me option, forgot-password link or social login.

**Product scene.** Use only products HAWK sells:
- round and square cake bases in gold and black;
- pastry bases with and without a handle;
- drum boards;
- kraft and white paper containers with **clear** lids.

Use the genuine cut-outs only. Never use the whole reference screenshot as a background, never use stock images, and never generate products. If a proper composition photo is needed, **ask the owner** and list it in `ASSETS-NEEDED.md`.

**Mobile (< 768 px), the highest priority.** Do not just scale the desktop down.
- A compact product scene about **160–220 px** tall near the top, showing all five product families uncropped, with the form right below it.
- Side padding 20–24 px.
- Inputs at least 48 px tall with a font size of at least 16 px; buttons 50–54 px; touch targets at least 44 px.
- No horizontal overflow, no cropped products, no fixed heights that hide fields.
- The form stays usable when the keyboard is open.
- The admin page on mobile has a compact logo and heading and a restrained scene.

**Tablet (768–1024 px).** Two columns where they fit, otherwise stacked.

**Motion.** Gentle only: page and card entrance, focus transitions, button press, and a smooth switch from email to code. **No** scroll-driven animation on these pages. Do not load the homepage frame sequence on them. Note: the project overrides reduced motion (see `RESPECT_REDUCED_MOTION` in `src/data.js`).

**Security (must stay true).**
- No fake success and no hard-coded code or password.
- The code never appears in the frontend.
- Admin checks happen on the server, not only in the browser.
- No admin link anywhere on the public site.
- Auth data is not kept in localStorage.

**Messages.** Branded toasts and inline errors for:
- code sent;
- invalid email;
- incorrect code;
- expired code;
- account created;
- login successful;
- invalid admin credentials;
- email delivery failed;
- session expired;
- network error.

Show loading states and block double submits.

**Font note.** `CLAUDE.md` says "no oversized decorative serifs". The owner explicitly asked for elegant serif headings on the sign-in pages, so use the serif **only on these pages** and keep it at a moderate size.

## 7. Test checklist (report only tests you actually ran)

- [ ] `#/login`, `#/signup`, the code screen and `#/login/ADMIN` at 320, 360, 375, 390, 414, 768, 1024, 1440 and 1920 px. For each width, check that `document.documentElement.scrollWidth <= innerWidth`.
- [ ] Login with a real code from the backend console: correct code, wrong code (clears and refocuses), expired code, 5 wrong attempts, resend after 60 s, and pasting the full code.
- [ ] Signup: the account exists **only after** the code; then the success toast and login with the email filled in.
- [ ] Guest flow: add to cart → checkout → login → back at checkout with the cart intact.
- [ ] Admin: wrong password message, correct login → first-time password change → `/admin/dashboard`; sign out; `/admin/...` while signed out goes back to the portal; lowercase `#/login/admin` does **not** open the admin portal.
- [ ] The public bundle contains no admin link (`grep -r "login/ADMIN" frontend/dist/static/App-*.js index-*.js` should find nothing).
- [ ] Console clean (expected 4xx from wrong codes are fine), no broken images, `npm run build` passes.
- [ ] Screenshots at desktop and mobile, compared with the 3 reference images.

## 8. Still needed from the owner (do not invent these)

- **SMTP account.** Real customers cannot receive codes without it.
- Terms of Use and Privacy Policy text. `#/legal/terms` and `#/legal/privacy` are placeholders.
- Razorpay keys and webhook secret, bank transfer details, GSTIN, GST rate and HSN code per product, and stock levels.
- Real prices for everything except the round, square and handle cake bases. Those three already use real prices; all other prices stay **SAMPLE**.
- Portrait (mobile) hero animation clips (`frontend/ASSETS-NEEDED.md` §8a).
- Optional: a real product-composition photo for the sign-in pages, if the CSS-layered cut-out scene does not look premium enough.
