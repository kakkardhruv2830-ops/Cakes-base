# Fixes and open issues

Checked on 28 December 2026: the local shop and the cPanel test shop (https://test.papyron.co.in), both on MariaDB.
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
| 7 | `npm audit` reports 8 packages (7 high, 1 moderate): sharp, prisma's and exceljs's dependencies | `backend/package.json` |
| 8 | Customers learn that payment is off only at the last step | Cart, `frontend/src/pages/Checkout.jsx` |
| 9 | Admin has no button to cancel an order (removed at the owner's request on 23 Dec 2026, so ask first) | `frontend/src/admin/pages/Orders.jsx` |
| 10 | Payment settings show Razorpay, not Cashfree | `frontend/src/admin/pages/Settings.jsx` |
| 11 | On phones, the Back button covers the "Add new address" heading | Checkout |
| 12 | On phones, "Continue to Payment" covers part of the address form | Checkout |
| 13 | Name and pincode are not filled into the address form | `frontend/src/components/Address.jsx` |
| 14 | No content security policy header | `backend/src/server.js` |
| 15 | After a quiet time the first visitor waits 4 to 5 seconds, because cPanel puts the shop to sleep | cPanel |

## 4. Details needed from the owner

- [ ] Real stock numbers (almost every item shows 5,000)
- [ ] Bank details and terms for the invoice on cPanel
- [ ] WhatsApp number, support hours and social links
- [ ] Email: send from orders@ with replies to contact@, or send from both
- [ ] Cancel button in admin: wanted or not

## 5. Tested

- [x] Automated tests: 125 pass (Node 26, local MariaDB)
- [x] Local, 41 steps: sign-up, cart, simulated payment, order, invoice, admin, dispatched, delivered, logout
- [x] Local: admin and customer pages at 375 and 1280 px, no broken photos or sideways scrolling
- [x] cPanel: home, products, all 10 product pages, cart, contact and login at 375 and 1280 px; every price; private files and admin data locked

## 6. Not tested

- [ ] cPanel: login, orders, payment, emails, photo uploads
- [ ] A payment with Cashfree's live keys (tell the client first)
- [ ] Automated tests on Node 22, the version on cPanel
- [ ] Restoring a cPanel backup
