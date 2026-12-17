# HANDOFF 1 of 2: Admin panel upgrade (HAWK)

> **For the new Claude session.** The previous session hit the usage limit in the middle of this task. Read this whole file, then `D:/project1/CLAUDE.md` and `D:/project1/storefront/CLAUDE.md` (project rules: mobile first, genuine photos only, never invent business data, test in a real browser before saying it is done). Then continue from **section 4, "What is left"**. Don't restart the work, and don't rebuild what is already written.
>
> **Another session is working in the same folder at the same time** on the customer shop and checkout (`HANDOFF-CUSTOMER.md`). Stay in your lane (section 6).

Paste this as the first message of the new session (opened in `D:\project1\storefront`):

```
Read HANDOFF-ADMIN.md in this folder, then D:/project1/CLAUDE.md and storefront/CLAUDE.md.
Continue the admin panel work from section 4 "What is left", step by step.
Do not touch the customer checkout/account files listed in section 6.
```

---

## 1. The task in one paragraph

Upgrade the HAWK (Shree Balaji Agro Industries) admin panel into a full e-commerce back office with four tabs: **Dashboard, Orders, Inventory, Settings**. Use real database data only. It must match the approved forest-green / ivory admin design: dark green sidebar, ivory workspace, serif headings with italic accents, white rounded cards and status pills. The full original briefs from the owner are at the bottom of this file (Appendix A: functional brief, Appendix B: design brief).

Approved design images (saved in the project):
- `assets/design-references/admin-panel/admin-dashboard.webp`
- `assets/design-references/admin-panel/admin-orders.webp`
- `assets/design-references/admin-panel/admin-settings.webp`

The owner mentioned five designs, but the **Inventory and Add Product designs were never received**. Build those two pages in the same design system, and say so in the final report.

## 2. How to run it (isolated test setup)

The previous session tested on **separate test servers with a separate database**, so the owner's own data is never touched:

| What | Command (run from `D:/project1`) | Port |
|---|---|---|
| Test API on `backend/prisma/test.db` | `cmd /c "cd storefront\backend && set PORT=4311&& set DATABASE_URL=file:./test.db&& node --env-file=.env src/server.js"` | 4311 |
| Test website pointed at the test API | `cmd /c "cd storefront\frontend && set HAWK_API=http://127.0.0.1:4311&& npx vite --host 127.0.0.1 --port 5174 --strictPort"` | 5174 |

These are also saved as `admin-api-test` and `admin-site-test` in `D:/project1/.claude/launch.json`.

- Admin login: `http://127.0.0.1:5174/#/login/ADMIN`. After login the admin lives at `http://127.0.0.1:5174/admin/dashboard`.
- Test owner account: `owner.test@hawk.test`. Its password is in `D:/project1/backups/admin-test-tools-2026-12-18/test-admin.json`. Never print it in chat.
- The test-data scripts are in the same folder (`seed-test.mjs`, `orders-test.mjs`). They refuse to run unless `DATABASE_URL` contains `test.db`. `test.db` already holds 5 test orders, `HWK-000001` to `HWK-000005`, with test customers `buyer.test@hawk.test` and `cafe.test@hawk.test`.
- The owner's real servers are the API on **4310** and the website on **5173**. They were still running **old code** and need a restart to pick up the new code and migrations. If Prisma says `EPERM ... query_engine-windows.dll.node`, the running API on 4310 is locking the file. Ask the owner to stop it, or rename the locked file aside the way the last session did.
- Never print or commit `backend/.env`.

## 3. What is already done

### Backend (Node + Express 5 + Prisma + SQLite, in `backend/`): finished and API-tested on test.db
- **Migrations, applied to dev.db and test.db:**
  - `20261217213918_admin_upgrade`: products, variants, orders, payments, invoices and roles extended; new `OrderAdjustment` table; SUPER_ADMIN → OWNER, STAFF → ORDER_MANAGER.
  - `20261217215022_address_company`: adds `company` to addresses.
  - `20261217220826_customer_checkout` was added by the **customer session**, not this one.
- **New or rewritten modules in `src/`:**
  - `settings.js`: settings with defaults, AES-256-GCM secret encryption with `SETTINGS_KEY`, theme contrast checks, `publicSite()`.
  - `mail.js`: SMTP settings from the database, with "sent" recorded only when the provider accepts the message.
  - `freight.js`: fixed, free, free above a value, or manual freight.
  - `orders.js`: `HWK-000001` numbering; stock reserved when an order is placed and deducted once at dispatch; status transitions, payments, refunds and adjustments.
  - `invoice.js`: invoice PDF stored with the invoice; preview watermark.
  - `auth.js`: roles OWNER, MANAGER, INVENTORY_MANAGER and ORDER_MANAGER, with permissions.
  - `backup.js`: SQLite backups with `VACUUM INTO`, keeping the last 14.
- **Routes in `src/routes/`:**
  - `admin.js`: auth, settings, SMTP test, admin users, logs, search, backups.
  - `adminDashboard.js`: dashboard KPIs, reports, notifications.
  - `adminOrders.js`: orders, stage changes and dispatch, freight, payments, refunds, invoices, customers.
  - `adminCatalog.js`: categories, products, photos via `sharp`, inventory adjust, bulk actions, history, CSV.
  - `adminUtil.js`: shared helpers.
- **Wiring:** `server.js` calls `reloadMail()` and `scheduleBackups()`. `shop.js` gained `GET /api/site`, freight and tax in `/cart/quote`, and a company field on addresses.
- **Checks already run:** `node --check` passes on every backend file. Over HTTP on 4311: login, dashboard KPIs, order tabs, inventory summary, notifications, search, and the oversell guard. Stock 60 → 10 was deducted exactly once at dispatch.

### Admin frontend (React + Vite, in `frontend/src/admin/`): all written, build passes, only partly browser-tested
- `ctx.js` holds the context, routing helpers and formatters. `ui.jsx` holds the shared UI kit: icons, pills, modal and drawer, toggles, skeletons, pager, range picker.
- `AdminApp.jsx` is the new shell: sidebar, top bar, global search, notification bell, profile menu, mobile drawer, toasts and confirm dialog. The `#/login/ADMIN` portal is unchanged.
- `admin.css` is fully rewritten in the approved green and ivory design. The navy design is gone.
- `pages/Dashboard.jsx`, `pages/Orders.jsx` (with Invoices and Customers as sub-tabs), `pages/Inventory.jsx` (Stock, Products and Categories), `pages/Products.jsx` (the tabbed Add/Edit Product page) and `pages/Settings.jsx` (General, Brand, Appearance, Email/SMTP, Shipping & Freight, Invoice, Admin Users, Activity Logs).
- The old `pages/Overview.jsx`, `Sales.jsx` and `Catalogue.jsx` are **deleted**. Copies are in `D:/project1/backups/storefront-before-admin-upgrade-2026-12-18/`.
- **Browser-checked so far:** Dashboard at 1440 px shows real test data, and the invisible sidebar logo text was fixed. Orders at 1440 px: the row menu and expand chevron were merged into one cell.

### Git state
Most of this work was committed in `3a1a683` (the customer session made a checkpoint). **These admin changes are still uncommitted:** `admin.css`, `pages/Orders.jsx`, the deleted Overview/Sales/Catalogue pages, and the new `pages/Settings.jsx`. Commit them early (section 4, step 1).

## 4. What is left (do these in order)

1. **Commit the uncommitted admin files** listed above, on branch `dev`. Leave `backend/.env` out.
2. **Orders table overflow:** at 1440 px the Orders table is still about 40 px wider than its panel. Make it fit, without page-level horizontal scroll.
3. **Desktop browser checks** at 1024, 1440 and 1920 px on the test site (5174). Fix whatever is broken:
   - Expanded order row: 3 columns with Order Items, Customer & Delivery, and Order Summary, plus Download Invoice, Send Invoice and Print.
   - Status dropdown and the dispatch dialog (courier, tracking number, URL, dates).
   - Freight edit, record payment and refund dialogs; invoice Preview, Generate, Download, Send and Resend.
   - Inventory: summary cards, filters, bulk actions, availability toggle, the **Add Stock** drawer and stock history.
   - Products list, the **Add Product** tabs (Basic Details, Variants & Pricing, Inventory & Shipping, Specifications, Preview), photo drag-and-drop upload, Save Draft and Save & Publish.
   - Categories.
   - Every Settings tab. SMTP must never show the saved password, and Test Connection must show the real result. Also check the unsaved-changes pill, Reset and Save Changes.
   - Admin Users: the temporary password is shown once; the last owner cannot be disabled.
4. **Mobile checks** at 320, 360, 375, 390, 414, 430 and 768 px: drawer sidebar, 2-column KPI grid, order cards that expand, inventory cards, bottom-sheet dialogs, scrollable settings tabs, touch targets of at least 44 px. Check that `document.documentElement.scrollWidth <= innerWidth` holds and that there are no console errors.
5. **Storefront hookups that belong to the admin brief.** They must not change the homepage, the scroll animations or the login/signup pages:
   - The website reads `GET /api/site` for theme colours and the business phone, email and WhatsApp. Today `PHONE` and `EMAIL` are hard-coded in `frontend/src/data.js`.
   - Products that are unavailable (`p.available === false`, or a variant listed in `p.off`) show "Unavailable" and cannot be added to the cart.
   - Use variant prices (`p.vp`), `maxQty` and the quantity increment (`inc`) in the product quantity and price logic.
   - **Coordinate first:** the customer session is rebuilding the cart and checkout. Do only the catalogue/product-page part here, and leave cart and checkout freight display to it.
6. Update `backend/README.md` and `.env.example` with `SETTINGS_KEY`, the roles and backups.
7. Run `npm run build` in `frontend/`. Take the screenshots the owner asked for:
   - Desktop: Dashboard, Orders, Expanded Order, Inventory, Add Stock dialog, Add Product, Settings.
   - Mobile: Dashboard, Orders, Inventory, Add Product, Settings.
8. **Final report to the owner:**
   - Preview URL, modified files, migrations and the tests actually run.
   - Remaining configuration: SMTP credentials, `SETTINGS_KEY` in production, GSTIN/HSN/GST rates (never invent them), the missing Inventory and Add Product reference images, and the restart of the 4310 and 5173 servers.
   - Commit on `dev`.

## 5. Key facts (so you don't have to rediscover them)
- **Money:** stored as integer paise. **Time zone:** Asia/Kolkata. **Order numbers:** `HWK-000001`, from the counter `order-seq`.
- **Order stages:** PENDING, CONFIRMED, PROCESSING and PACKED show as **In Progress**; SHIPPED shows as **Dispatched**; then DELIVERED and CANCELLED. Allowed moves: PENDING → CONFIRMED/PROCESSING/CANCELLED; CONFIRMED → PROCESSING/PACKED/SHIPPED/CANCELLED; PROCESSING → PACKED/SHIPPED/CANCELLED; PACKED → SHIPPED/CANCELLED; SHIPPED → DELIVERED.
- **Stock:** reserved when the order is placed, deducted once at dispatch (`stockDeductedAt`), released on cancel. Old orders have `stockMode = DEDUCTED`.
- **Login cookies:** `sb_sid` is the customer, `sb_aid` is the admin (path `/api/admin`). Non-GET requests are origin-checked. Permissions are enforced on the backend with `requireAdmin(perm)`.
- **Admin URLs:** `/admin/dashboard`, `/admin/orders` (`?tab,q,range,payment,sort,page,size,open`), `/admin/orders/invoices`, `/admin/orders/customers`, `/admin/inventory`, `/admin/inventory/products[/new|/:id]`, `/admin/inventory/categories`, `/admin/settings/<tab>`.
- **The owner's hard rules:**
  - Never show fake revenue, orders, stock or SMTP status.
  - Never invent GSTIN, HSN or tax rates.
  - Never silently change paid orders or issued invoices.
  - Never return the SMTP password to the browser.
  - No public admin registration; protect the last owner.
  - Keep `/#/login/ADMIN` with email and password.
  - Do not use the reference screenshots as page backgrounds.
  - Do not copy the sample names or numbers in the reference images.

## 6. Stay in your lane (the customer session runs in parallel)
- **The customer session owns:** `backend/src/checkout.js`, `backend/src/payment/`, `backend/src/routes/checkout.js`, the customer pages in `frontend/src/` (navigation avatar and location, cart, checkout, account, orders and tracking pages), and the `customer_checkout` migration.
- **You own:** `frontend/src/admin/**` and the `backend/src/routes/admin*.js` files.
- **Shared files** (`schema.prisma`, `orders.js`, `invoice.js`, `mail.js`, `server.js`, `shop.js`): read before editing, make small edits, and never revert the other session's changes.
- **Only one session at a time** should run `prisma migrate`. If you need a schema change, run `git pull`/`git status` first and check that `prisma/migrations` has no migration you don't recognise.
- Commit often with clear messages so the other session can see your changes.

---

# Appendix A: the owner's original functional brief (verbatim)

Act as a senior full-stack e-commerce developer and database architect.
Upgrade the existing HAWK administrator panel into a complete, centralized e-commerce management system.
Inspect the existing frontend, backend, database, authentication, APIs and administrator functionality before making changes.
Reuse the existing working functionality instead of unnecessarily rebuilding the entire application.
The customer-facing website design, authentication pages, product photography and scroll animations are already approved. Do not redesign them.
1. Administrator navigation
Organize the administrator panel into four primary tabs:

* Dashboard
* Orders
* Inventory
* Settings

Move existing product and category management into Inventory.
Move administrator users, email logs, activity logs and business configuration into Settings.
Integrate invoice management into Orders.
Integrate sales reports into Dashboard.
Preserve existing functionality while reorganizing the navigation.
Keep the existing administrator login endpoint:
/#/login/ADMIN
Administrator login must remain email and password based. Customer login must remain email OTP based.
2. Dashboard
Create a comprehensive business overview using actual database information.
Display four primary KPI cards:

* Active Orders
* Orders This Month
* Revenue This Month
* Total Products

Active Orders should count confirmed orders that are in progress or dispatched but not yet delivered or cancelled.
Orders This Month should count orders placed during the current calendar month.
Revenue This Month should represent successfully collected payments during the current calendar month, less applicable refunds.
Total Products should count non-archived products.
Use the Asia/Kolkata business timezone and INR currency formatting.
Additional dashboard information:

* Total lifetime revenue.
* Today's orders.
* Orders awaiting dispatch.
* Delivered orders.
* Low-stock products.
* Out-of-stock products.
* Total customers.
* Recent orders.
* Best-selling products.
* Sales by product category.
* Revenue trend chart.
* Order status distribution.

Provide date filters:

* Today
* Last 7 days
* Last 30 days
* This month
* Last month
* Custom date range

All statistics must come from the real database.
Do not display fake revenue, orders or sales data.
When no orders exist, show properly designed zero-value cards and meaningful empty states.
3. Orders page
Rebuild the existing Orders page into a professional order management interface.
Use an expandable order table inspired by the attached reference image.
Include the following columns:

* Order ID
* Customer Name
* Order Date
* Product Quantity
* Product Subtotal
* Freight Charges
* Tax
* Grand Total
* Payment Status
* Order Status
* Invoice
* Expand Arrow

Each order must have a unique, searchable order number.
Example format: HWK-000001.
Include search by order ID, customer name, email and mobile number.
Provide status tabs:

* All Orders
* In Progress
* Dispatched
* Delivered
* Cancelled

Retain additional pending or payment-related states internally where required.
Add date filters, payment filters, sorting, pagination and CSV export.
4. Expandable order details
When the administrator clicks the dropdown arrow or an appropriate area of an order row, expand the order details directly underneath that row.
Do not require the administrator to open a separate page simply to see the ordered products.
The expanded area must show a detailed product table containing:

* Product thumbnail.
* Product name.
* SKU.
* Selected size or capacity.
* Selected colour or variant.
* Quantity ordered.
* Price per piece.
* Product subtotal.

For example:
Kraft Paper Container, 500ml
Quantity: 500 pieces
Price per piece: ₹4.50
Subtotal: ₹2,250
Round Gold Cake Base, 8 inches
Quantity: 200 pieces
Price per piece: ₹6.00
Subtotal: ₹1,200
These are illustrative values only. Use actual order data.
Below the product list, display:

* Total pieces ordered.
* Product subtotal.
* Discount, if applicable.
* Freight charges.
* Tax breakdown.
* Grand total.
* Amount paid.
* Outstanding amount.

Also display customer information:

* Full name.
* Email.
* Mobile number.
* Company name, if provided.
* Shipping address.
* Billing address.
* GSTIN, if provided.
* Customer notes.
* Order timeline.

Allow the administrator to collapse the expanded row.
5. Freight charges
Add a dedicated freight charges column to the Orders table.
Freight charges must be stored separately from product prices.
Allow configurable freight calculation through Settings.
Support:

* Fixed freight charges.
* Free shipping.
* Free shipping above a configured order value.
* Manually calculated freight for bulk orders.

Allow administrators to enter or revise freight charges before the order total is finalized and paid.
Whenever freight changes, recalculate the applicable order totals and notify the customer where necessary.
Do not silently modify paid orders or issued invoices.
For adjustments after payment, use a documented adjustment, refund or additional payment workflow.
6. Order status management
Provide a status dropdown for every eligible order.
Primary statuses:

* In Progress
* Dispatched
* Delivered
* Cancelled

Use clear status colours:

* In Progress: amber.
* Dispatched: blue.
* Delivered: green.
* Cancelled: red.

When an order is marked Dispatched, allow the administrator to enter:

* Courier company.
* Tracking number.
* Tracking URL.
* Dispatch date.
* Expected delivery date.

Record every status change with the date, time and administrator identity.
Automatically update the customer-facing My Orders page.
Send appropriate email notifications when email services are configured.
Prevent invalid order status transitions and accidental duplicate inventory deductions.
7. Invoice management
At the end of every order row, include an invoice action menu.
Available actions:

* Preview Invoice
* Generate Invoice
* Download PDF
* Send Invoice
* Resend Invoice

Generate professional HAWK-branded PDF invoices using actual order data.
Include product names, quantities, per-piece prices, freight charges, taxes, customer details and grand total.
Use business information configured in Settings.
Do not invent GSTIN, HSN codes or tax rates.
Store issued invoices permanently with unique invoice numbers.
When Send Invoice is selected, display a confirmation modal showing the customer email address.
Attach the PDF invoice and send it using the configured SMTP service.
Record the sending timestamp and delivery attempt result.
Show success only after the email provider accepts the message.
8. Inventory page
Create a unified Inventory and Product Management page.
Include summary cards:

* Total Products
* Available Products
* Low Stock
* Out of Stock

Provide the following controls:

* Search products.
* Filter by category.
* Filter by stock status.
* Filter by availability.
* Add Product button.
* Export Inventory button.

Display an inventory table with:

* Product image.
* Product name.
* Category.
* SKU.
* Size or capacity.
* Price per piece.
* Minimum order quantity.
* Maximum order quantity.
* Available stock.
* Reserved stock.
* Availability toggle.
* Edit button.
* Add Stock button.
* More actions menu.

Allow administrators to manage stock independently for each product variant.
9. Stock management
When Add Stock is clicked, open a professional modal or side drawer.
Include:

* Product name and variant.
* Current physical stock.
* Reserved stock.
* Available stock.
* Quantity to add or remove.
* Reason for adjustment.
* Updated stock preview.
* Save button.

Maintain a complete inventory movement history.
Allow administrators to:

* Add stock.
* Remove stock.
* Record damaged stock.
* Correct stock quantities.
* Set low-stock thresholds.
* Make products temporarily unavailable.
* Restore product availability.

When a product is made unavailable, prevent new purchases immediately.
Display an appropriate Unavailable or Out of Stock message on the customer-facing website.
Do not delete existing order history.
Prevent overselling using server-side stock validation and database transactions.
10. Add new product
When the administrator clicks Add Product, open a comprehensive product creation page or full-size drawer.
Organize the form into logical sections.
Basic information

* Product name.
* Product category.
* Product slug.
* SKU.
* Short description.
* Full description.
* Material.
* Colour.
* Product specifications.
* Features.
* Recommended usage.

Product photographs

* Upload multiple photographs.
* Drag-and-drop upload.
* Image preview.
* Select primary product image.
* Reorder images.
* Remove images.
* Alternative text.

Validate uploaded file types and sizes.
Optimize photographs for web delivery.
Sizes and variants
Support multiple sizes, colours and capacities within one product.
Examples of relevant variant attributes:

* Diameter in inches.
* Length and width.
* Thickness.
* Capacity in ml.
* Gold or black finish.
* With handle or without handle.
* Lid configuration.

Allow different attributes depending on the product category.
Each variant must support its own SKU, images, price, minimum quantity, maximum quantity and stock.
Pricing and quantities

* Price per piece.
* Minimum order quantity.
* Maximum order quantity.
* Quantity increment.
* Optional wholesale pricing tiers.
* Tax configuration.
* HSN code, where applicable.

Inventory

* Initial stock quantity.
* Low-stock threshold.
* Stock tracking.
* Product availability.

Website visibility

* Draft or Published.
* Featured product.
* Best seller designation.
* Product display order.
* SEO title.
* SEO description.

Final actions

* Preview Product
* Save as Draft
* Save & Publish
* Cancel

Validate all required fields before saving.
11. Live website updates
All administrator changes must update the actual customer-facing website dynamically.
When an administrator:

* Adds a product.
* Changes a per-piece price.
* Changes minimum or maximum quantities.
* Uploads a product image.
* Changes product descriptions.
* Adds stock.
* Changes product availability.
* Publishes or unpublishes a product.

The updated data must be saved to the backend database and reflected in the customer-facing catalogue without manually editing source code or rebuilding the frontend.
Invalidate relevant API caches after successful updates.
Ensure product details, search, filters, catalogue cards and checkout all use the same authoritative database.
Do not maintain duplicate hardcoded product information.
Preserve the existing approved hero animation artwork.
12. Settings page
Organize Settings into the following sub-tabs:

* General
* Branding & Theme
* Email & SMTP
* Shipping & Freight
* Invoice Settings
* Admin Users
* Activity Logs

13. General settings
Allow administrators to update:

* Business name.
* Contact email.
* Phone number.
* WhatsApp number.
* Business address.
* GSTIN.
* Customer support details.
* Social media links.

Save settings in the database and reflect them in the appropriate customer-facing website areas.
14. Branding and theme settings
Allow administrators to:

* Upload or replace the website logo.
* Upload or replace the favicon.
* Preview the current logo.
* Configure the primary brand colour.
* Configure secondary colours.
* Configure accent colours.
* Configure background colours.
* Configure button colours.
* Preview theme changes.
* Save and apply the theme.
* Restore the default HAWK theme.

Use centralized CSS design tokens.
Theme changes must not break existing website layouts, product photography, scroll animations or accessibility.
Do not recolour product images or video frames.
Validate colour contrast before publishing theme changes.
Keep the current forest-green HAWK theme as the default.
15. Email and SMTP settings
Create a complete email configuration interface.
Include:

* SMTP host.
* SMTP port.
* Encryption type.
* SMTP username.
* SMTP password or app password.
* Sender name.
* Sender email.
* Reply-to email.
* Enable or disable email service.

Provide:

* Save Configuration.
* Test Connection.
* Send Test Email.
* Connection status.
* Last successful test.
* Email delivery logs.

Support customer OTP emails, order confirmations, dispatch notifications, invoices and administrator order notifications.
Encrypt stored SMTP credentials using a server-side encryption key.
Never return saved SMTP passwords to the browser.
Mask secret fields after saving.
Restrict configuration changes to authorized administrator roles.
Never simulate successful email delivery.
16. Shipping and freight settings
Allow administrators to configure:

* Default freight charge.
* Free shipping threshold.
* Manual freight mode.
* Supported shipping locations.
* Courier options.
* Estimated delivery information.

Display applicable freight charges clearly before customers finalize their purchases.
17. Invoice settings
Allow configuration of:

* Business logo.
* Registered business name.
* Business address.
* GSTIN.
* Invoice number prefix.
* Invoice terms.
* Bank details, where required.
* Invoice footer.
* Authorized signature, optional.

Provide a PDF invoice preview.
Changes should apply to future invoices without silently modifying previously issued invoices.
18. Administrator users
Create a complete administrator user management interface.
Display:

* Name.
* Email.
* Role.
* Account status.
* Last login.
* Date added.
* Actions.

Allow the owner to:

* Add administrator users.
* Assign roles.
* Edit permissions.
* Disable administrator accounts.
* Reset administrator access.
* Revoke active sessions.

Support roles such as:

* Owner: Full access.
* Manager: Orders and inventory.
* Inventory Manager: Products and stock.
* Order Manager: Orders, dispatch and invoices.

Enforce permissions on the backend, not merely by hiding interface elements.
Prevent accidental removal or disabling of the last active owner.
Do not allow public administrator registration.
Use secure invitations or temporary credentials with mandatory password changes.
Never expose administrator passwords.
19. Security and data integrity
Preserve existing customer email OTP authentication and administrator password authentication.
Implement:

* Server-side authorization.
* Role-based permissions.
* Secure password hashing.
* Secure sessions.
* Rate limiting.
* Input validation.
* Secure image uploads.
* Database transactions.
* Admin activity logging.
* Audit history.
* Database backups.

Preserve historical order prices and issued invoices when products are edited.
Do not expose private customer information or SMTP credentials through public APIs.
20. UI implementation restriction
Do not finalize a new visual design yet.
Build or improve the underlying functionality, database models, API endpoints and reusable interface components.
Keep the current admin panel usable while implementing these changes.
A separate approved UI design reference and visual implementation prompt will be provided afterward.
21. Testing and deliverables
Test all workflows using the actual application and database.
Verify:

* Dashboard statistics are accurate.
* Order rows expand correctly.
* Product quantities and prices are correct.
* Freight calculations are correct.
* Order status changes persist.
* Inventory changes persist.
* Product availability updates on the customer website.
* New products appear after publishing.
* Price changes appear immediately.
* Product images upload correctly.
* Theme changes work.
* SMTP configuration and test emails work when credentials are provided.
* Administrator permissions are enforced.
* Invoice generation and sending work.
* Data persists after server restarts.

Do not create fake production orders or revenue figures.
Use isolated test data where necessary.
Provide the updated local preview URL, modified files, database migrations, completed functionality, test results and remaining configuration requirements.
Implement the changes directly in the existing project. Do not simply provide instructions or code examples.


# Appendix B: the owner's admin design brief (verbatim)

All five attached HAWK administrator UI designs are officially approved.
The functional administrator system has been implemented in the previous phase. Now redesign the administrator interface to match the approved reference images as closely as possible.
1. Strict design requirements
Treat the attached images as final design references, not general inspiration.
Recreate their visual appearance, including:

* Premium dark forest-green sidebar.
* Warm ivory workspace background.
* Elegant serif headings.
* Clean sans-serif interface typography.
* Rounded white and cream panels.
* Subtle borders and shadows.
* Professional line icons.
* Realistic HAWK product thumbnails.
* Consistent spacing and alignment.
* Restrained gold accents.
* Clear status indicators.

Remove the existing generic navy-blue administrator design.
Use the actual HAWK logo and existing product assets.
Do not use complete reference screenshots as backgrounds. Recreate every interface element using functional components.
2. Consistent administrator layout
Create a shared administrator layout across all pages.
Include:

* Fixed desktop sidebar.
* HAWK logo.
* Navigation icons.
* Active navigation highlighting.
* Pending order count.
* Global search.
* Notification bell.
* Administrator profile dropdown.
* View Website option.
* Logout option.

Use four primary navigation tabs:

1. Dashboard
2. Orders
3. Inventory
4. Settings

Although the reference images show Products separately, place Products and Categories inside Inventory as sub-tabs.
Maintain consistent sidebar dimensions, typography, colours and spacing across every page.
Use subtle HAWK product photography at the bottom of the desktop sidebar, as shown in the references, without interfering with navigation.
3. Dashboard design
Follow admin-dashboard.png.
Recreate:

* Welcome Back, Admin heading.
* Premium HAWK product composition in the header.
* Four primary statistic cards.
* Active Orders.
* Orders This Month.
* Revenue This Month.
* Total Products.
* Revenue and Orders Overview chart.
* Order Status donut chart.
* Recent Orders table.
* Low Stock Products panel.
* Date range filters.

All charts, statistics and percentage changes must use actual database information.
Do not copy the sample values from the reference images.
When no orders exist, display zero values and professional empty states.
4. Orders design
Follow admin-orders.png.
Create a professional expandable order table.
Include:

* Search bar.
* Date range selector.
* Order status filters.
* Payment filters.
* Export CSV button.
* Order status tabs.
* Order ID.
* Customer name and email.
* Order date.
* Order total.
* Freight charges.
* Payment status.
* Order status.
* Invoice actions.
* Expand and collapse arrow.

When an order is expanded, highlight the selected row using a subtle sage-green background.
Display the expanded content directly beneath the selected row.
Divide the expanded desktop content into three areas:
Left: Ordered products with images, size, quantity, price per piece and subtotal.
Centre: Customer details, contact information and delivery address.
Right: Order summary, freight charges, taxes, total amount, payment information and invoice actions.
Include Download Invoice, Send Invoice and Print actions.
Provide an interactive order status dropdown with In Progress, Dispatched, Delivered and Cancelled options.
Use smooth, subtle expansion animations without shifting unrelated content unnecessarily.
5. Inventory design
Follow admin-inventory.png.
Recreate:

* Inventory Management heading.
* Total Products card.
* In Stock card.
* Low Stock card.
* Unavailable card.
* Search and category filters.
* Add Product button.
* Product selection checkboxes.
* Bulk stock actions.
* Product thumbnails.
* SKU and variant information.
* Stock quantity.
* Stock status.
* Availability toggle.
* Price per piece.
* Add Stock action.
* Edit action.
* More actions menu.
* Pagination.

Create the Add Stock interface as a modal or right-side drawer matching the reference.
Include confirmation dialogs for making products unavailable and other important actions.
Display professional success and error toast notifications.
The modal, confirmation dialog and toast examples shown together in the reference must appear only when triggered, not permanently on the page.
6. Product management and Add Product design
Follow admin-products.png.
Place product management inside the Inventory section.
Create a professional Add Product page with the following tabs:

* Basic Details
* Variants & Pricing
* Inventory & Shipping
* Specifications
* Preview

Recreate the reference layout, including:

* Product information fields.
* Drag-and-drop image uploader.
* Image thumbnails.
* Primary image selection.
* Product description editor.
* Size and capacity selectors.
* Variant management table.
* SKU fields.
* Per-piece pricing.
* Minimum and maximum order quantities.
* Stock quantities.
* Availability settings.
* Shipping information.
* Live storefront product preview.

Include Cancel, Save Draft and Save & Publish buttons.
Use actual backend data and APIs.
Publishing a product must update the customer-facing website without manually modifying source code.
7. Settings design
Follow admin-settings.png.
Create a professional settings interface with organized sub-tabs:

* General
* Brand
* Appearance
* Email / SMTP
* Shipping & Freight
* Invoice Settings
* Admin Users
* Activity Logs

Recreate the approved visual appearance of:
Brand Settings:

* Logo upload area.
* Current logo preview.
* Favicon upload.

Appearance Settings:

* Primary colour picker.
* Accent colour picker.
* Background colour picker.
* Typography options.
* Button style options.
* Live theme preview.
* Restore default theme.

Email / SMTP:

* SMTP host.
* Port.
* Encryption.
* Username.
* Password or app password.
* Sender name.
* Sender email.
* Test Connection button.
* Send Test Email button.
* Actual connection status.

Admin Users:

* Administrator name.
* Email.
* Role.
* Account status.
* Last login.
* Add Admin User button.
* Edit and account management actions.

Include Save Changes, Reset and unsaved-change indicators.
Do not display fake SMTP connection success.
Never expose saved SMTP passwords or administrator credentials.
8. Mobile administrator design
Mobile usability is mandatory.
Create a dedicated responsive administrator interface rather than shrinking the desktop layout.
On mobile:

* Replace the fixed sidebar with a collapsible navigation drawer.
* Use a compact top navigation bar.
* Keep the HAWK logo visible.
* Display dashboard statistic cards in a two-column grid.
* Stack charts vertically.
* Convert wide order tables into compact expandable order cards.
* Display order ID, customer, amount, freight and status prominently.
* Allow users to expand each order to see all purchased products.
* Stack customer details and order summaries vertically.
* Keep invoice actions easily accessible.
* Convert inventory rows into compact product cards where necessary.
* Keep stock quantities, availability toggles and Add Stock actions visible.
* Use full-screen or bottom-sheet dialogs for stock adjustments.
* Stack Add Product form fields vertically.
* Make image uploads easy to use from mobile phones.
* Make settings tabs horizontally scrollable or use a compact selector.
* Use touch targets of at least 44px.
* Prevent horizontal page overflow.
* Avoid tiny text and cramped controls.

Test at 320px, 360px, 390px, 430px, 768px, 1024px, 1440px and 1920px widths.
9. Interactions and animations
Use subtle, professional transitions:

* Sidebar navigation transitions.
* Button hover effects.
* Expandable order rows.
* Modal entrances.
* Stock availability toggles.
* Toast notifications.
* Chart loading transitions.
* Skeleton loading states.

Do not add excessive animations or unnecessary decorative effects.
The administrator interface must prioritize speed, clarity and usability.
10. Preserve functionality
This is primarily a UI redesign phase.
Do not break or replace working:

* Database models.
* Backend APIs.
* Administrator authentication.
* Customer OTP authentication.
* Order management.
* Inventory calculations.
* Product management.
* Invoice generation.
* SMTP configuration.
* Administrator permissions.
* Dynamic storefront updates.

Preserve the exact administrator login route:
/#/login/ADMIN
Do not modify the approved customer-facing homepage, scroll animations, login pages or signup pages.
11. Real data only
The approved design references contain illustrative data.
Do not hardcode their customer names, order numbers, prices, revenue figures, stock quantities or email connection statuses.
Every displayed value must come from the actual application database or relevant backend service.
12. Final visual testing
Implement the redesign directly in the existing project.
Run the website and capture actual screenshots of:

* Desktop Dashboard.
* Desktop Orders.
* Expanded Order.
* Desktop Inventory.
* Add Stock dialog.
* Add Product form.
* Settings.
* Mobile Dashboard.
* Mobile Orders.
* Mobile Inventory.
* Mobile Add Product.
* Mobile Settings.

Compare the desktop screenshots against the approved design references.
Correct differences in layout, colours, typography, spacing and component appearance.
Test all existing functionality after the redesign.
Do not consider the task complete until both desktop and mobile interfaces are visually polished and functionally correct.
Provide the updated administrator preview URL, screenshots, modified files, testing results and any unresolved issues.
All five approved references must follow one unified HAWK administrator design system.
