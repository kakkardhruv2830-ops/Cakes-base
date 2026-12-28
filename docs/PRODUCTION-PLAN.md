# cPanel and MySQL: plan and progress

Since 29 Dec 2026 both `main` and `dev` hold the MySQL code (the old `cpanel-mysql` branch was merged).

**Check before anything is pushed to `main`:** if Render still deploys `main` against its PostgreSQL database, that deploy will fail to start. Point Render at an older commit or pause its auto-deploy until the shop has moved to cPanel.

| Phase | What | State (26 Dec 2026) |
|---|---|---|
| 0 | Hosting check: open `cpanel-proof/` on the real cPanel | App ready, waiting for the cPanel |
| 1 | MySQL schema, stock and payment locking, copy script | Done, tested on MariaDB 10.11 on this computer |
| 2 | cPanel start file, cron jobs, encrypted backups and restore | Done, tested on this computer |
| 3 | Speed: indexes, page-by-page admin lists, no full tables in memory, compression, cache headers, code splitting | Done |
| 4 | Public data cache with a version number in the database, so every process sees an admin change | Done |
| 5 | Photo sizes 320 to 1600 made on upload, for old photos too | Done |
| 6 | Real page addresses (`/products/…`) with HTML, titles, structured data, sitemap, robots, old links redirected | Done |
| 7 | Automatic SEO text per product with an SEO section in Add/Edit Product; Website Health in Settings | Done. See `SPEED-AND-SEO.md` |
| 8 | Hero animation: measure first, change only what measures badly | Next |
| 9 | Security review, Lighthouse before and after, full test run | Next |
| 10 | Test copy on a protected cPanel address, then go live | Needs the cPanel and the owner's approval |

## What the audit found

- 34 tables, checked against `schema.prisma`. Money is already whole paise, so no rounding is involved in the move.
- Six stock queries, 26 searches and 21 migrations worked on PostgreSQL only.
- Five weak points **also present in the live code**, fixed on this branch with tests that failed first (`backend/test/mysql.test.js`):
  1. two payments for one checkout arriving together could make two orders;
  2. cancelling the same order twice at once could give stock back twice;
  3. dispatching the same order twice at once could take stock twice;
  4. a payment message cut off halfway was ignored when the provider sent it again;
  5. several invoices at once could use up all database connections and time out.
- A new, empty shop would have started with Cash on Delivery on. Now off, with a test.
- The public pages use `#/…` addresses, so search engines see one page. Phase 6 changes that.
- `/api/catalog` and `/api/site` are read from the database on every visit. Phase 4.
- The customer bundle holds checkout, account and designer code on every page (admin is already separate). Phase 3.
- Orders, dashboard, reports, customers and exports read whole tables or date ranges. Phase 3.

## MySQL against PostgreSQL (26 Dec 2026)

The PostgreSQL version (commit `db7e43f`) and this one ran side by side on the same data, and got the same 363 requests: visitor, sign-up, addresses, cart, wishlist, logo design, paying, orders, support, and the whole admin. Every answer had the same status, and prices, totals, stock and order numbers were equal. Found and fixed: saved items changed their order, and lists with equal rows had no fixed order. Clicking through the screens also found two faults of step 6 (the address step and the sign-in page did not open the next page); both are fixed and have a test.

This was on one Windows computer with MariaDB 10.11. **Repeat it on the cPanel test copy.**

## Not tested yet

MySQL 8 itself (only MariaDB 10.11), a Linux server, the real cPanel, real Cashfree messages on MySQL, and a copy of the live data (only the local test data).
