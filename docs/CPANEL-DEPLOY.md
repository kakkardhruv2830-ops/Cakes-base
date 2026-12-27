# Running the shop on cPanel with MySQL

Passwords and keys are typed into cPanel by the owner. Never put them in git, chat or email.

## 1. Check the hosting first

1. cPanel → MySQL Databases: create a database and a user, give the user all rights on it.
2. Upload `cpanel-proof/` **outside** `public_html`. cPanel → Setup Node.js App: newest Node (22 or 24), startup file `app.cjs`, on a test subdomain.
3. Environment variables: `DATABASE_URL` = `mysql://USER:PASSWORD@localhost:3306/DATABASE` (special characters in the password must be URL-encoded) and `PROOF_KEY` = a long random text.
4. "Run NPM Install" (if it says the client is missing, run `npx prisma generate` in the Terminal), start, and open `https://TEST-ADDRESS/?key=PROOF_KEY`.
5. Every line must be ✅. Any ❌: stop and ask the hosting company. Delete the app afterwards.

## 2. Local MySQL for testing

`D:\project1\mariadb-test` holds MariaDB 10.11.20 (port 3307, this computer only); its addresses are in `D:\project1\mysql-test.env`. From `backend/`:

    node --env-file=../../mysql-test.env --test test/*.test.js

Tests that write to the database run only against a local database named `shop_mysql…` or `…test…`.

## 3. Settings (environment variables)

All names are explained in `backend/.env.example`. Special ones for this move:

| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `mysql://…/DATABASE?connection_limit=5` (fewer if the host allows few connections; 2 was tested) |
| `PUBLIC_URL` | the shop's https address, no slash at the end |
| `DATA_DIR` | a private folder outside `public_html` and outside the app, e.g. `/home/USER/papyron-data` |
| `SETTINGS_KEY`, `OTP_SECRET` | **the same values as on Render**, or saved email settings can't be read |
| `BACKUP_KEY` | 32+ random characters. Keep a copy away from the server: without it no backup opens |
| `CASHFREE_ENV` | `sandbox` until Cashfree approves production |
| `NO_INDEX` | `1` on the test address, so Google never lists it. **Remove it on the real domain** |
| `CLOUDFLARE` | `1` only if the domain runs through Cloudflare |

A cron job does not see the variables typed into the Node.js app screen, so put the same settings in `backend/.env` (permission 600).

## 4. Install or update

On your computer: `npm ci` and `npm run build` in `frontend/`. Upload `backend/` (without `node_modules`, `.env`, `uploads`, `private`, `backups`) and `frontend/dist/`, side by side as in the repository, outside `public_html`. In the cPanel Terminal, inside the app's Node environment:

    cd ~/papyron/backend
    npm ci --include=dev
    npx prisma generate
    npx prisma migrate deploy

The shop must be at the root of its domain or subdomain (`https://shop.example/`), not in a folder: pages have real addresses. Every address must reach the app.

Startup file: `app.cjs`. Restart the app. Make a backup before every update.

## 5. Cron jobs

Use the full path of the app's own Node (cPanel shows it on the Node.js app page):

| When | Command |
|---|---|
| every 5 minutes | `cd ~/papyron/backend && /FULL/PATH/node scripts/jobs.js` |
| every night, 02:30 | `cd ~/papyron/backend && /FULL/PATH/node scripts/jobs.js --backup` |

They print something only when there is a problem. Overlapping runs are safe.

## 6. Backups

One encrypted file with the database, photos and customer files in `DATA_DIR/backups`; the newest 14 stay (`BACKUP_KEEP`). Download one regularly: **a copy on the same server is not enough.** Settings and keys are not inside. Restore, always into a new folder and an empty database:

    RESTORE_DATABASE_URL=mysql://… npm run backup:restore -- FILE.papb NEW-FOLDER --database

## 7. Copy the live data

Needs outside access to the Render database for a short time (the owner opens it, and closes it afterwards).

    npm run mysql:prepare
    npm run mysql:copy              (copies into an empty MySQL database and compares every row)
    npm run mysql:copy -- --check   (compares again, writes nothing)

After the copy is IDENTICAL, make sure the owner's prices of 26 Dec 2026 are in (safe to repeat; it changes nothing if they already are):

    node --env-file=.env scripts/apply-price-list-2026-12-26.js

`SOURCE_DATABASE_URL` is the PostgreSQL address, `DATABASE_URL` the MySQL one. Continue only if it says **IDENTICAL**; the report is in `backend/migration-reports/`. Uploaded photos and artwork are files: copy them into `DATA_DIR` separately. The report counts the missing ones.

## 8. Go live (only with the owner's approval)

- [ ] Phases 0 to 10 of `PRODUCTION-PLAN.md` done; test address protected with a password and tried on a phone
- [ ] Client told about the break and about any Cashfree test payment
- [ ] New orders stopped on Render, final backup taken, data copied, report IDENTICAL
- [ ] Keys entered by the owner; `PUBLIC_URL`, Cashfree webhook and allowed website changed
- [ ] Domain pointed to cPanel, https works, `NO_INDEX` removed, `/sitemap.xml` shows the real domain
- [ ] Search Console and Bing set up (`SPEED-AND-SEO.md`)
- [ ] One test order: invoice, customer email, owner email, stock. Cash on Delivery still off
- [ ] Cron jobs run, first backup made, opened and copied elsewhere

## 9. Way back

Keep Render and its database at least 14 days, but its free database ends on **22 January 2027**. Before any new order on cPanel: point the domain back. After new orders: export them (Admin → Orders → Export), enter them by hand on the old shop, continue the order and invoice numbers after the highest one used, and only then point the domain back.
