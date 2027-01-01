# Server stability audit, 30 December 2026

**The outage is not solved.** At 11:33 pm IST papyron.co.in was still unreachable. The evidence points to the hosting side (a firewall or network filter), but only the host's logs can prove it. The weak points found in the shop's program are fixed and tested on a local copy. They are **not live**.

## 1. The outage

**Confirmed (measured from outside):**

| Time (IST) | What | Source |
|---|---|---|
| about 10:15 pm | Live shop updated to 39500e4; it answered afterwards | update notes |
| 10:41 to 10:55 pm | No connection | [brand report](seo/BRAND-REPORT-2026-12-30.md) |
| about 10:57 pm | Answered for a minute or two | the same |
| 10:59 pm on | No connection | the same |
| 11:13 to 11:33 pm | Seven port checks: 80, 443, 25, 110, 587, 2083 and 2087 never answer; most other ports refuse at once. Ping: 8 ms, nothing lost | this audit |
| 11:16 pm | 12 of 12 test places worldwide: "No route to host" on the web and cPanel ports. Ping worked from 10 of 10 | brand report |

- Website, mail, cPanel and WHM were out **together**. The shop runs none of the last three.
- "No route to host" while ping works is what a firewall or network filter answers when it turns connections away. A slow or crashed Node program gives a timeout from the web server or an error page (502/503).
- It is not a ban of our own address: places that had never opened the shop failed too.

**Assumptions, not proven:**

- A firewall, attack protection or network change at the host caused it (most likely).
- The whole server was overloaded (less likely: it answers ping and refuses closed ports at once). If so, our account could have added to it, see section 2.

**Not checked, because cPanel was unreachable:** server and Passenger logs, CPU, memory and process limits of the account, disk and inodes, number of running copies, database limits, whether the live `.env` has `connection_limit`, and the cron log.

## 2. Weak points in our program: confirmed and fixed

None of them explains mail and cPanel going down worldwide. Each could make a busy server worse.

| Problem | Proof | Fix |
|---|---|---|
| Logos were prepared all at the same time | 12 large logos at once: 508 MB, other visitors waited up to 590 ms | One at a time, 8 may wait, then "try again in a minute" (`limits.js`, `artwork.js`) |
| The program ended when the database was away at the start, so the host would start a new copy (about 150 MB) again and again | Started without a database: it exits | Starts, answers, and tries again every 5 seconds (`server.js`) |
| Without `connection_limit` Prisma opens 2 connections per processor core + 1 in every copy (65 on 32 cores) | Prisma's rule; no limit in the code | 5 unless `DATABASE_URL` says otherwise (`core.js`) |
| Timed jobs could run over themselves when the database is slow | Every 10 seconds, without a check | A turn is skipped while the last one runs |
| A restart cut off what customers were doing | No handling of the stop signal | Requests under way are finished first, 10 seconds at most |
| The update built two packages at once at full priority on the live server | `update-live.sh` | One after the other, lowest priority |
| No limit for one address asking without end | No limit on pages and the catalogue | 1,200 pages/answers a minute for each address; files, health checks and payment messages are not counted |
| Razorpay request without a time limit (not in use) | Code | 12 seconds |
| Animation downloads went on after leaving the page | Code | They are cancelled |

## 3. Checked and in order

- **Database:** the lists used most have their indexes. With 4,000 test orders the admin pages answer in 7 to 53 ms. Transactions repeat after a deadlock.
- **Cache:** prices per pincode are never mixed: the stored catalogue is the same for every visitor, and prices for a delivery area and the cart are worked out for each request and never stored. API answers are `no-store` unless they are public; payment and sign-in answers are never cached. An admin change shows on the next request.
- **Animation:** 15 pictures with the page, the rest after the visitor's first move, 3 at a time (phone: 2), WebP, separate phone set, each once, kept 7 days in the browser. Not changed.
- **Background work:** email, Cashfree, pincode, IndexNow and Inkscape have time limits. Webhooks and jobs may run twice without harm (existing tests).
- **Limits already there:** sign-in, login codes, checkout, uploads, designs, pincode, enquiries.

## 4. Load test

Local production copy, Node 26, 6 cores, MariaDB 10.11, no emails, no payments. The live server is different, so read these as a comparison, not as its capacity.

| Visitors at once | Requests/s | 95% of pages and API within, before → after | Memory at most, before → after | Errors |
|---|---|---|---|---|
| 10 | 160 | 33 → 30 ms | 184 → 168 MB | 0 |
| 25 | 400 | 42 → 50 ms | 196 → 194 MB | 0 |
| 50 | 765 | 97 → 86 ms | 283 → 225 MB | 0 |
| 100 | 1,360 | 301 → 376 ms | 327 → 304 MB | 0 |
| 25 with all phone pictures | 5,100 to 5,500 | 104 → 46 ms | 269 → 254 MB | 0 |
| **12 large logos at once** | | other visitors waited up to **590 → 78 ms** | **508 → 220 MB** | 3 of 12 asked to try again |

Ordinary visits did not become faster or slower: the differences are normal variation. 5 database connections for the shop in every run. 0% CPU when idle. No sign of a memory leak in runs of about a minute; days of running were not tested.

**Tests:** all pass (one log test fails the first time on a new, empty database, as before, and passes when repeated). New: `backend/test/stability.test.js`. Browser: pincode popup, prices and the animation at 390, 768 and 1440 px.

## 5. Watching the shop

- `/api/health`: the program runs. `/api/health/db`: the database answers too (asked at most every 5 seconds).
- Server log: slow answers, slow database questions, memory above 400 MB, every start and stop with its memory.
- `.github/workflows/uptime.yml` emails when the shop goes down and when it is back. **Not proven:** GitHub had not started its first run after 50 minutes. A free outside service (UptimeRobot, for example) is the safer choice; it needs an account.
- CPU, memory and process alerts for the account can only come from the host.

## 6. Hosting

- **Estimated need:** 1 GB memory at least, 2 GB to be comfortable (shop 150 to 300 MB, a second copy during a restart, the cron job, the update); 2 cores; 20 or more database connections; 30 or more processes.
- **Traffic:** the whole animation is about 23 MB on a computer and 5.4 MB on a phone, once per visitor and week.
- **Do not raise limits** before the account's real ones are known.
- **If the host can't explain the outage or it returns:** move to a small server of our own. A service such as Cloudflare in front would take over the pictures, but would not have prevented this outage.

## 7. Message for the host

> papyron.co.in (server 103.205.64.128, account papyronco) was unreachable on 30 December 2026 from about 10:41 to 10:55 pm and again from 10:59 pm IST. Ping works, but ports 80, 443, 2083, 2087 and mail do not answer. 12 of 12 test locations worldwide got "No route to host".
>
> 1. What caused it: firewall, attack protection, network or server load? Please send the log lines for 10:30 to 11:45 pm.
> 2. Were other customers on this server affected?
> 3. Did our account reach a limit (CPU, memory, processes, connections)? What are our limits?
> 4. Was our Node.js application stopped or restarted? How many copies may run?
> 5. How will you prevent it from happening again? Please never block Googlebot, Bingbot or Cashfree's payment messages.

## 8. When the server answers again

1. Read the logs, limits, process list, disk, inodes and the cron log (reading only).
2. Check that the live `DATABASE_URL` has `connection_limit`.
3. After approval: update the live shop, then look at the log for a few days.
