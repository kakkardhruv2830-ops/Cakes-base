# Fixes and open issues

Checked on 28 and 29 December 2026: the local shop (MariaDB 10.11 and MySQL 9.3) and the cPanel test shop (https://test.papyron.co.in).
The live shop is still the one on Render (branch `main`). This repository is public: never write passwords, keys or customer data here.

## 1. Fixed

| Problem | Fix |
|---|---|
| `/admin` redirected in a circle and did not open | Folder redirects are off in `backend/src/server.js`; test in `backend/test/pages.test.js` |
| cPanel Application Manager could not start the shop | Start file `backend/app.js` added |
| Contact email was the old one | Now info@papyron.co.in |
| http did not switch to https on the test address | Redirect switched on in cPanel |
| Wrong links showed no "not found" message | "Page not found" page |
| `robots.txt` and `sitemap.xml` missing | Both are served |
| Delivery rates missing for some products | All 306 size, quantity and area combinations have a price with delivery |

The last three are fixed on `dev`, not on the live Render shop.

Fixed on 29 December 2026 (branch `Rahul_dev`):

| Problem | Fix |
|---|---|
| The enquiries migration failed on a fresh MySQL 8/9 database (`DEFAULT ''` on a TEXT column) | `DEFAULT ('')`, as in the baseline |
| The test shop and the live shop on one MariaDB server could block each other's cron jobs and nightly backup (lock names are shared by the whole server) | Lock names carry a short code of the shop's own database (`lockName` in `backend/src/jobs.js`, test in `backend/test/cpanel.test.js`) |
| No content security policy (old no. 14) | Policy added in report-only mode, so it cannot break a page. Reports go to the server log as `csp:` lines. `CSP_MODE=enforce` switches it on after a week without reports |
| Customers learned only at the last step that payment is off (old no. 8) | The cart says so, when no way of paying is switched on |
| Admin settings showed Razorpay (old no. 10) | They show the real state of online payment (Cashfree); keys stay on the server |
| On phones the Back button covered the "Add new address" heading, and Continue to Payment floated over the form (old no. 11, 12) | The form scrolls clear of the Back button and the bar stays put while the form is open |
| Name and pincode were not filled into a new address (old no. 13) | Name from the account, pincode from the delivery pincode asked on the first visit; city and state stay typed by the customer |
| `sharp` (customer artwork and photos) had known vulnerabilities (part of old no. 7) | Updated to 0.35.6 |

## 2. Not working: stops the launch

| No. | Problem | Who | Status |
|---|---|---|---|
| 1 | Email is off on cPanel: no sign-up or login codes, order emails or enquiry alerts. The mail service refuses connections, and the MX, SPF and DKIM records are missing | Hosting company | Waiting |
| 2 | Online payment is off on cPanel. It needs approved Cashfree live keys | Owner | Waiting |
| 3 | Real customers and orders are only on Render. Its free database ends about 22 January 2027 | Developer, after the owner's OK | Open |
| 4 | papyron.co.in shows "403 Forbidden". The shop is only on the test address | Developer, at launch | Open |
| 5 | First admin login on cPanel not done; the second admin is not added | Owner | Open |
| 6 | No automatic backup or background jobs on cPanel. One manual backup worked | Developer, after the owner's OK | Open |

## 3. Code to fix

| No. | Problem | Where |
|---|---|---|
| 7 | `npm audit` still reports 7 packages: Prisma's command-line tools and `exceljs` (used only to write the admin export). The fixes are major version changes (Prisma 7, an old `exceljs`), so they wait until after launch | `backend/package.json` |
| 9 | Admin has no button to cancel an order (removed at the owner's request on 23 Dec 2026, so ask first) | `frontend/src/admin/pages/Orders.jsx` |
| 15 | After a quiet time the first visitor waits 4 to 5 seconds, because cPanel puts the shop to sleep. The cron job in `docs/CPANEL-DEPLOY.md` keeps it warm | cPanel |
| 16 | The server still sends the header `X-Powered-By: Phusion Passenger`. It is added by cPanel, not by the shop; the host can switch it off | cPanel |
| 17 | The rate limits count visitors by the address cPanel passes on. Check after the first admin login that Admin → Activity shows the real address, not `127.0.0.1` | cPanel |
| 18 | The pincode check uses the free `api.postalpincode.in` service; if it is down the zone is worked out from state and city only | `backend/src/pincode.js` |

## 4. Details needed from the owner

- [ ] Real stock numbers (almost every item shows 5,000)
- [ ] Bank details and terms for the invoice on cPanel
- [ ] WhatsApp number, support hours and social links
- [ ] Email: send from orders@ with replies to contact@, or send from both
- [ ] Cancel button in admin: wanted or not

## 5. Tested

- [x] Automated tests: 131 pass on Node 22.24 with local MySQL 9.3, including backup and restore and the new migration (earlier: 125 on Node 26 with MariaDB)
- [x] Local, in a browser, on the real catalogue and price list: sign-up, cart, address, simulated payment, order, invoice PDF, admin Dispatched and Delivered; phone width 375 px has no sideways scrolling
- [x] Content security policy: pages visited on the built site report only one thing (an embedded font in the logo designer), which is now allowed
- [x] Local, 41 steps: sign-up, cart, simulated payment, order, invoice, admin, dispatched, delivered, logout
- [x] Local: admin and customer pages at 375 and 1280 px, no broken photos or sideways scrolling
- [x] cPanel: home, products, all 10 product pages, cart, contact and login at 375 and 1280 px; every price; private files and admin data locked

## 6. Not tested

- [ ] cPanel: login, orders, payment, emails, photo uploads
- [ ] A payment with Cashfree's live keys (tell the client first)
- [ ] Restoring a cPanel backup
