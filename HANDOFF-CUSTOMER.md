# HANDOFF 2 of 2: Customer shop, cart, checkout and account (HAWK)

> **For the new Claude session.** The previous session hit the usage limit early in this task. Read this whole file, then `D:/project1/CLAUDE.md` and `D:/project1/storefront/CLAUDE.md` (project rules: mobile first, genuine photos only, never invent business data, test in a real browser before saying it is done). Then continue from **section 4, "What is left"**. The backend is written. The customer pages are not started.
>
> **Another session is working in the same folder at the same time** on the admin panel (`HANDOFF-ADMIN.md`). Stay in your lane (section 6).

Paste this as the first message of the new session (opened in `D:\project1\storefront`):

```
Read HANDOFF-CUSTOMER.md in this folder, then D:/project1/CLAUDE.md and storefront/CLAUDE.md.
Continue the customer-side work from section 4 "What is left", phase by phase.
Do not touch the admin files listed in section 6.
```

---

## 1. The task in one paragraph

Build the full customer side of the HAWK website inside the existing React app:
- **Navigation:** location picker, wishlist, cart count, Request a Quote, and a letter avatar with a dropdown.
- **Addresses:** a saved-address manager.
- **Cart:** a fly-to-cart animation and a full `#/cart` page.
- **Checkout:** three pages, Address → Payment (UPI QR) → Order Confirmed.
- **Account:** My Profile, My Orders, Order Details and Order Tracking.

Use real backend data only. Live bank or UPI payment is **not** connected in this phase. Use the payment provider interface plus a test provider that works only in development. The full original brief from the owner is at the bottom of this file (Appendix A).

Approved design image (saved in the project): `assets/design-references/customer-checkout/customer-reference.webp`. It shows desktop and mobile versions of the three checkout stages, the nav bar with "Deliver to Office, Noida", the cart badge, the "D" avatar, and the add-to-cart animation. The names, addresses, prices and order numbers in it are **illustrative only**. Do not copy them.

Don't change: the homepage, the hero, the scroll animations, the product catalogue, the approved login/signup pages, customer email-OTP login, admin password login, or the admin panel.

## 2. How to run it

- Owner's servers: API `npm run dev --prefix storefront/backend` on **4310**, website `npm run dev --prefix storefront/frontend` on **5173**. Both are in `D:/project1/.claude/launch.json` as `storefront-api` and `storefront`.
- To test without touching the owner's data, use the isolated copy on `backend/prisma/test.db` with the API on 4311 and the website on 5174. The commands are in `launch.json` as `admin-api-test` and `admin-site-test`. The admin session uses those same two servers, so if they are already running, reuse them rather than starting second copies.
- Checkout needs a logged-in customer. Customer login is the email code at `#/login`. If SMTP isn't configured, see how `backend/src/otp.js` handles development codes. Do not weaken it.
- Test payments: set `PAYMENT_PROVIDER=test` in `backend/.env` (development only; production refuses it). Then `POST /api/payments/test/:ref/simulate` sends a signed "payment received" event. Never print or commit `backend/.env`.
- The owner's API on 4310 was running **old code** and must be restarted to pick up the migrations. If Prisma says `EPERM ... query_engine-windows.dll.node`, that running API is locking the file. Ask the owner to stop it.

## 3. What is already done (commits `3a1a683` and `11b7bec` on branch `dev`)

- **Checkpoint:** commit `3a1a683`, plus a database backup at `D:/project1/backups/storefront-dev-db-before-customer-checkout-2026-12-18.db`.
- **Migration `20261217220826_customer_checkout`, applied to dev.db:**
  - Customer profile gains `company` and `gstin`.
  - Address gains type (Home/Office/Warehouse/Other), alternate mobile, landmark and country.
  - The email-code table supports changing the email address.
  - New tables: **checkout sessions**, **payment sessions** and **payment events**.
  - Orders gain the payment reference and the delivery estimate.
- **`backend/src/payment/providers.js`:** one provider interface (create session, reference, QR, expiry, status, webhook verification). With no provider configured, nothing can be paid. `PAYMENT_PROVIDER=test` enables the test provider, which is refused in production.
- **`backend/src/checkout.js` and `backend/src/routes/checkout.js` (mounted in `server.js`):**
  - `POST /api/checkout` starts a checkout from the whole cart or from one Buy Now item. Buy Now leaves the cart alone.
  - `GET /api/checkout/:id`.
  - `POST /api/checkout/:id/address` re-checks prices, stock, delivery area and freight on the server, and stores a fixed price snapshot.
  - `POST /api/checkout/:id/back` returns to the address stage and cancels any open payment request.
  - `POST /api/checkout/:id/payment` creates a payment request for the exact amount, valid for 15 minutes.
  - `GET /api/checkout/payment/:ref` returns the status. The page polls this. There is no "I have paid" button.
  - `POST /api/checkout/payment/:ref/cancel`.
  - Provider webhook handler, and the test-only `POST /api/payments/test/:ref/simulate`.
  - An order is created **only after a verified payment, exactly once**, even if the notice arrives twice or late. Stock is reserved, the bought items leave the cart, an invoice is issued only when the business GSTIN is set, and the confirmation email is logged honestly.
- **Not done yet:** none of this new backend has been run or tested.

## 4. What is left (the owner's phase order)

0. **Test the new checkout backend first.** Start the API on test.db with `PAYMENT_PROVIDER=test`, then run through it with curl or a script:
   - start a checkout, choose an address, then pay;
   - send the simulate event **twice** and check that exactly one order exists, stock dropped once, and the order shows in admin Orders;
   - check that unpaid checkouts never show as orders;
   - check that another customer cannot read the checkout, payment, order or invoice (expect 404 or 403).

   Fix bugs before building pages.
1. **Phase 1, navigation:** right side in this order: location, wishlist, cart with count, Request a Quote, profile. The profile is an outline person icon that goes to `#/login` when logged out. When logged in it is a green circle with the first letter of the email, opening a dropdown with name, email, My Profile, My Orders, My Cart and Logout; it closes on an outside click or Esc. Logout must keep the cart. On mobile, Request a Quote moves into the menu.
2. **Phase 2, location and saved addresses:** the nav shows "Select Location" or "Deliver to / Office, Jaipur" using real data. The manager is a modal on desktop and a bottom sheet on mobile, with list, select, add, edit, remove and set-default. Form fields are in brief section 5. Validate Indian mobile numbers and PIN codes. Do **not** invent city/state lookups if there is no reliable service. A guest who tries to save is sent to login and returned afterwards.
3. **Phase 3, fly-to-cart animation and the `#/cart` page:** the animation runs 600–900 ms with the real thumbnail, only after the backend accepts the item. The cart enforces min, max, increment and stock; shows per-piece price × quantity; and has the order summary, "Calculated after address selection" for freight, and an empty state.
4. **Phase 4, `#/account/profile` and account navigation:** a sidebar on desktop, tabs on mobile. Changing the email needs a code sent to the new address. There are no password settings.
5. **Phase 5, checkout pages:** `#/checkout/address`, `#/checkout/payment` and `#/checkout/confirmation/:orderId`, with the 3-step progress bar (Address → Payment → Order Confirmed) matching the reference image. Buy Now goes through login and back to checkout with the same product and quantity.
6. **Phase 6, payment page:** QR area, amount, reference, status (pending, failed, expired, success) and order summary. With no provider configured it shows **"Payment service is not configured yet."**, and a clearly labelled non-payable placeholder QR is allowed. Test Mode must be visibly labelled. When the payment is verified, it goes automatically to the confirmation page.
7. **Phase 7, confirmation, admin and invoice:**
   - The Order Confirmed page has copy-order-ID, Track Order, Download Invoice and Continue Shopping.
   - Refreshing it must not duplicate anything.
   - The order appears in admin Orders.
   - The invoice and email "sent" status are shown only when they are real.
8. **Phase 8, orders pages:**
   - `#/account/orders`: search, status and date filters, cards, and Buy Again at **current** prices.
   - `#/account/orders/:orderId`: historical prices.
   - `#/account/orders/:orderId/track`: a 4-stage timeline that reflects the admin's status, and courier details only when the admin entered them.
9. **Phase 9, testing:**
   - The 20 tests in brief section 28.
   - Widths 320, 360, 375, 390, 414, 430, 768, 1024, 1440 and 1920; no horizontal overflow; no console errors.
   - Screenshots and the final report: routes, migrations, modified files, test results, and the configuration still needed.

**Settings still needed from the owner** (say so in the report; never fake them):
- Freight is "quoted by our team" by default, and while that is the setting checkout refuses online payment. The owner must set a fixed or free freight rule in Admin → Settings → Shipping.
- GSTIN, before invoices can be issued.
- SMTP details, before emails can be sent.
- A real UPI or bank provider, which is a later phase.

## 5. Key facts
- **Frontend:** React 19 + Vite. Source is in `frontend/src/`, with hash routing in `src/store.jsx`, the API helper in `src/api.js`, and catalogue data in `src/data.js`. Keep the class names and IDs that `styles.css` uses. Design tokens are in `styles.css :root`: `--g:#184735` forest green, DM Serif Display for headings, Plus Jakarta Sans for text.
- **Backend:** Express 5 + Prisma + SQLite. Money is integer paise. The customer cookie is `sb_sid`. Never trust prices sent from the browser.
- **The owner's hard rules:**
  - No fake payment success.
  - No "I have paid" or "Confirm payment" button.
  - No browser `alert()`.
  - Use only HAWK's products: cake bases, pastry bases, drum boards, kraft and white paper containers with lids.
  - Prices stay marked SAMPLE until the owner supplies real ones.
  - Don't load the homepage animation frames on checkout or account pages.
  - Respect reduced motion for the new animations.

## 6. Stay in your lane (the admin session runs in parallel)
- **The admin session owns:** `frontend/src/admin/**` and `backend/src/routes/admin*.js`. It also plans small catalogue hookups: `/api/site` theme and contact details, "Unavailable" products, and variant prices in `data.js`. Check `git log` before editing `data.js`.
- **You own:** `backend/src/checkout.js`, `backend/src/payment/`, `backend/src/routes/checkout.js`, and the new customer pages and components.
- **Shared files** (`schema.prisma`, `orders.js`, `invoice.js`, `mail.js`, `server.js`, `shop.js`, `styles.css`): read before editing, make small edits, and never revert the other session's changes.
- **Only one session at a time** should run `prisma migrate`. Check `prisma/migrations` for new migrations first.
- Commit often on `dev` with clear messages.

---

# Appendix A: the owner's original brief (verbatim)

Act as a senior full-stack e-commerce developer, UI/UX designer and application architect.
Implement the complete customer-side shopping, account management, address management, cart, checkout and order tracking experience for the existing HAWK e-commerce website.
All attached UI reference designs are approved. Recreate them as closely as possible while maintaining the existing website's design language.
Implement the functionality directly in the existing project, not as a separate demonstration website.
1. Preserve the existing website
Before making changes, inspect the complete existing project, backend, database, APIs and authentication system.
Create a Git checkpoint or backup.
Strictly preserve:

* Existing homepage.
* Hero section and product imagery.
* Scroll-controlled animations.
* Existing video frames and animation assets.
* Product catalogue.
* Product categories.
* Approved login and signup designs.
* Customer email OTP authentication.
* Administrator password authentication.
* Administrator dashboard and its functionality.
* Existing HAWK branding.

Do not redesign the homepage based on the attached checkout reference images.
Only update the navigation and implement the new customer-side pages and interactions described below.
2. Design system
Follow the approved HAWK UI references.
Use:

* Premium forest-green primary colour.
* Warm ivory and white backgrounds.
* Elegant serif headings with selective italic styling.
* Existing sans-serif typography.
* Subtle borders and shadows.
* Rounded buttons and cards.
* Professional line icons.
* Realistic product thumbnails.
* Clean and balanced spacing.

Avoid:

* Excessive gradients.
* Heavy shadows.
* Unnecessary decorations.
* Generic e-commerce templates.
* Excessive animations.
* Large empty spaces.
* Horizontal overflow.

The website should feel classy, professional and consistent throughout.
3. Navigation bar redesign
Preserve the existing navigation height, HAWK logo and main navigation links:

* Home
* Range
* Best Sellers
* Logo Printing
* Bulk Orders

Reorganize the right-side navigation controls in this order:

1. Location icon and selected delivery location.
2. Wishlist icon.
3. Cart icon with item count.
4. Request a Quote button.
5. Customer profile icon.

The customer profile icon must be at the extreme right of the navigation bar.
Before customer login
Display a simple outlined person icon.
When clicked, redirect to:
/#/login
After customer login
Replace the person icon with a circular forest-green avatar containing the uppercase first letter of the customer's registered email address.
For example, an email beginning with d should display D.
When clicked, open an elegant dropdown containing:

* Customer name.
* Registered email address.
* My Profile.
* My Orders.
* My Cart.
* Logout.

Use appropriate icons for each option.
Close the dropdown when clicking outside it or pressing Escape.
Logout must securely terminate the customer session and update the navigation immediately.
Do not remove the customer's shopping cart unnecessarily during logout.
4. Location and address management
Add a location pin icon to the navigation bar.
When the customer has no selected address, display:
Select Location
When an address is selected, display:
Deliver to
Selected address label or city
For example:
Deliver to
Office, Jaipur
Use actual customer address information, not hardcoded locations.
When clicked, open a premium address management modal on desktop and a bottom sheet or full-screen interface on mobile.
Allow customers to:

* View saved addresses.
* Select a delivery address.
* Add a new address.
* Edit an existing address.
* Remove an address.
* Set an address as default.

If a guest attempts to save an address permanently, redirect them to customer login and restore their intended action after authentication.
5. Add new address form
Include the following fields:

* Full name.
* Mobile number.
* Alternate mobile number, optional.
* Company name, optional.
* Flat, house or building number.
* Street or area.
* Landmark, optional.
* PIN code.
* City.
* State.
* Country.
* Address type: Home, Office, Warehouse or Other.
* Set as default address checkbox.

Include GSTIN and separate billing details where applicable for business customers.
Validate all required fields.
Validate Indian mobile numbers and PIN codes when India is selected.
Allow automatic city and state suggestions based on PIN code if a reliable service is configured.
Do not invent location data if the service is unavailable.
Store addresses securely in the customer database.
Customers must only be able to access their own addresses.
Deleting an address must not change historical order delivery addresses.
6. Add to Cart animation
Implement a premium flying-product animation throughout the customer website.
Whenever the customer successfully adds a product to the cart:

1. Identify the actual product thumbnail.
2. Create a temporary visual clone of that thumbnail.
3. Make the thumbnail lift slightly from its original position.
4. Animate it along a smooth curved path towards the navigation cart icon.
5. Gradually reduce its size.
6. Fade the thumbnail into the cart icon.
7. Apply a subtle bounce or pulse to the cart icon.
8. Update the cart item count.
9. Display a small branded success notification.

The animation should take approximately 600–900 milliseconds.
Use GSAP if already installed, or an efficient CSS/Web Animations API implementation.
The animation must:

* Use the actual selected product image.
* Work on desktop and mobile.
* Target the actual visible cart icon.
* Work correctly at different scroll positions.
* Support repeated Add to Cart actions.
* Avoid layout shifts.
* Avoid blocking customer interactions.
* Clean up temporary animation elements.
* Respect prefers-reduced-motion.

Do not play the success animation if the backend rejects the cart update.
Do not modify the existing homepage scroll animations.
7. Shopping Cart page
Create a dedicated full-page shopping cart at:
/#/cart
Follow the approved shopping cart UI reference.
Desktop layout:

* Left side: Shopping cart products.
* Right side: Order summary.

Each product should display:

* Product image.
* Product name.
* Selected size or capacity.
* Selected colour or variant.
* SKU, where appropriate.
* Price per piece.
* Quantity controls.
* Product subtotal.
* Remove product action.
* Move to Wishlist action.

Quantity controls must follow the administrator-configured:

* Minimum order quantity.
* Maximum order quantity.
* Quantity increment.
* Available stock.

Display the total number of pieces clearly.
Use per-piece pricing for all packaging products.
Product subtotal = Price per piece × Quantity.
The order summary should include:

* Items subtotal.
* Discount, if applicable.
* Delivery or freight charges.
* Applicable taxes.
* Order total.
* Estimated delivery information, if available.
* Proceed to Checkout button.
* Continue Shopping link.

If delivery charges depend on the address, display Calculated after address selection instead of inventing a freight amount.
If a product becomes unavailable or its price changes, inform the customer before checkout.
Create a professional empty cart state with an Explore Products button.
8. Buy Now functionality
When a customer clicks Buy Now:

* Preserve the selected product.
* Preserve its size or capacity.
* Preserve its selected variant.
* Preserve its quantity.
* Validate current product price and stock.
* Open the dedicated checkout page.

Do not open checkout inside a small popup or modal.
If the customer is not logged in:

1. Preserve the intended purchase.
2. Redirect to the customer login page.
3. Complete email OTP authentication.
4. Return the customer directly to checkout.
5. Restore the selected product and quantity.

Buy Now should create a checkout for the selected product without deleting unrelated items already saved in the shopping cart.
Proceed to Checkout from the cart should use all eligible selected cart items.
9. Three-stage checkout system
Create three separate full-page checkout stages.
Use routes compatible with the existing hash-based routing system:
/#/checkout/address
/#/checkout/payment
/#/checkout/confirmation/:orderId
Every checkout stage must display a consistent progress indicator:
Address → Payment → Order Confirmed
Use icons:

* Address: Location pin.
* Payment: QR code or payment icon.
* Order Confirmed: Package with checkmark.

The active stage should use a forest-green filled circle.
Completed stages should display green checkmarks.
Upcoming stages should display muted outlined icons.
Connect the stages using thin progress lines.
The progress indicator must remain clearly visible on mobile and desktop.
Prevent customers from skipping required checkout stages.
10. Checkout Stage 1 — Delivery Address
Recreate the approved delivery address design.
Include:

* Checkout heading.
* Back navigation.
* Three-stage progress indicator.
* Delivery Address heading.
* Saved address cards.
* Radio button selection.
* Default address indicator.
* Edit address action.
* Remove address action.
* Add New Address button.
* Continue to Payment button.

Each address card should display the customer name, address label, full address and mobile number.
Highlight the selected address using a subtle sage-green background and green border.
Allow the customer to add or edit an address without losing their checkout selections.
Before continuing:

* Validate the selected address.
* Check delivery eligibility.
* Calculate applicable freight charges.
* Revalidate product prices.
* Revalidate stock.
* Calculate the final payable amount.
* Calculate estimated delivery dates if shipping rules are configured.

If no delivery estimate is available, display that it will be confirmed after order processing.
On desktop, include a compact order summary beside the address selection area.
On mobile, stack the address cards vertically and keep the Continue to Payment button easily accessible.
11. Checkout Stage 2 — Payment
Recreate the approved QR payment design.
The payment page should contain:

* Checkout heading.
* Three-stage progress indicator.
* Payment heading.
* Dynamic UPI QR payment area.
* Payable amount.
* Payment reference.
* Payment status.
* Order summary.
* Estimated delivery date or delivery window.

Desktop layout:
Left side:

* QR payment card.
* Payment instructions.
* Payment status indicator.

Right side:

* Ordered products.
* Product thumbnails.
* Selected variants.
* Quantities.
* Individual product prices.
* Complete order summary.
* Estimated delivery information.

Mobile layout:

* Progress indicator at the top.
* QR payment area immediately below.
* Pay with UPI App option when supported.
* Payment status indicator.
* Product summary.
* Price breakdown.
* Estimated delivery information.

12. Amazon-style payment summary
Display a clear, professional price breakdown.
Items: ₹X,XXX.XX
Delivery: ₹XXX.XX
Discount: -₹XXX.XX, if applicable
Tax: ₹XXX.XX, if applicable
Order Total: ₹X,XXX.XX
Make the Order Total visually prominent.
Use actual backend-calculated values.
Do not trust prices submitted by the frontend.
Avoid displaying duplicate taxes if product prices are already tax-inclusive.
13. Payment integration — prepare now, activate later
IMPORTANT:
Actual bank integration, payment gateway credentials and live dynamic UPI QR payments will be configured in a later phase.
For this phase, implement the complete payment page UI and prepare the backend payment architecture.
Create a reusable payment provider interface supporting:

* Payment session creation.
* Unique payment reference generation.
* Dynamic QR generation through a future provider.
* Payment expiration.
* Payment status retrieval.
* Webhook verification.
* Payment reconciliation.
* Successful payment handling.
* Failed payment handling.
* Duplicate payment protection.

Prepare the database models and API endpoints required for future integration.
Do not connect a real bank account yet.
Do not require me to purchase a payment gateway subscription now.
Do not generate a real payment QR using invented bank information.
Until a real payment provider is configured, clearly display:
Payment service is not configured yet.
The QR design may contain a visibly labelled, non-payable placeholder for visual development.
Do not display fake payment success in production.
For local development only, create an isolated test payment provider that can simulate verified payment events.
The test provider must be:

* Explicitly enabled through development environment configuration.
* Clearly labelled as Test Mode.
* Disabled in production.
* Inaccessible to ordinary production customers.

This allows us to test the complete checkout and order confirmation workflow before connecting the actual bank or payment gateway.
14. Future automatic payment confirmation
Prepare the following workflow for later activation:

1. Customer reaches the payment page.
2. Backend creates a unique payment session.
3. Payment provider generates a dynamic QR for the exact payable amount.
4. Customer scans the QR using a supported UPI application.
5. Customer completes payment.
6. Payment provider sends a verified server-side payment notification.
7. Backend verifies the payment amount, currency, reference and payment status.
8. Backend confirms the order exactly once.
9. Inventory is updated correctly.
10. The customer payment page receives the verified payment status.
11. Customer is automatically redirected to the Order Confirmed page.

Use secure status polling, server-sent events or another suitable mechanism to update the customer interface.
Do not add a customer-facing Continue button, Confirm Payment button or I Have Paid button.
The customer must not be able to mark their own payment as successful.
Provide a Cancel Payment or Back option where appropriate, without risking duplicate payments.
Support payment pending, failed, expired and successful states.
Handle late payment notifications and interrupted browser sessions safely.
15. Checkout Stage 3 — Order Confirmed
Recreate the approved Order Confirmed design.
Display:

* Completed three-stage progress indicator.
* Premium package illustration with green checkmark.
* Order Confirmed heading.
* Confirmation message.
* Unique order ID.
* Copy order ID button.
* Payment status.
* Amount paid.
* Estimated delivery date.
* Delivery address.
* Ordered product summary.
* Invoice status.
* Track Order button.
* Download Invoice button.
* Continue Shopping button.

Example confirmation message:
Thank you for your order. We've received your payment and your order has been placed successfully.
Only display this message after the backend has verified successful payment or an explicitly enabled local test payment.
Use a subtle checkmark animation.
Do not use excessive confetti or distracting effects.
Refreshing the confirmation page must not create another order, deduct inventory again or send duplicate confirmation emails.
Customers must only be able to view their own order confirmations.
16. Automatic administrator order synchronization
Connect the checkout system to the existing administrator Orders page.
When a payment is successfully verified:

* Confirm the customer order.
* Assign a unique order ID.
* Save all ordered products.
* Save product images or appropriate historical references.
* Save selected variants and capacities.
* Save quantities.
* Save per-piece prices.
* Save product subtotals.
* Save freight charges.
* Save taxes.
* Save the grand total.
* Save payment reference and status.
* Save customer contact information.
* Save shipping and billing address snapshots.
* Save order creation date and time.
* Update inventory according to the existing stock reservation policy.

The confirmed order must automatically appear in the administrator Orders section.
The administrator must be able to expand the order row and view every ordered product and all related information.
Update the administrator dashboard statistics using actual order and payment information.
Keep unpaid or abandoned checkout sessions separate from confirmed paid orders.
Do not count unpaid orders as collected revenue.
Use database transactions and idempotent processing to prevent duplicate orders and stock deductions.
17. Invoice generation and customer email
Reuse the existing administrator invoice generation system.
After successful payment verification:

1. Generate the HAWK-branded PDF invoice when legally and operationally appropriate.
2. Associate the invoice with the confirmed order.
3. Save the invoice record.
4. Send an order confirmation email to the customer's registered email address.
5. Attach the PDF invoice if issued.
6. Record the email sending result.
7. Make the issued invoice available in the customer's account.

The confirmation email should contain:

* HAWK logo.
* Customer name.
* Order confirmation message.
* Order ID.
* Ordered products.
* Product quantities.
* Per-piece prices.
* Freight charges.
* Applicable taxes.
* Total amount paid.
* Shipping address.
* Estimated delivery information.
* Track Order link.
* PDF invoice attachment, if issued.

Use the SMTP service configured in the administrator Settings section.
If SMTP is not configured or sending fails, retain the confirmed order and record the email as pending or failed.
Do not display Invoice Sent unless the email provider has accepted the message.
Allow the administrator to retry sending the invoice.
Never expose SMTP credentials in customer-facing code.
18. My Profile page
Create a dedicated customer account page at:
/#/account/profile
Follow the approved My Profile reference.
Include:

* Circular customer avatar.
* Customer name.
* Verified email address.
* Mobile number.
* Company name, optional.
* GSTIN, optional.
* Account creation date.
* Edit Profile button.
* Saved Addresses section.
* Add Address button.
* Default address indicator.
* Edit and remove address actions.

Allow customers to update their name, mobile number and business information.
Changing the registered email address must require verification of the new email address using OTP and appropriate account security checks.
Do not add customer password settings because customer authentication is passwordless.
19. My Orders page
Create a dedicated page at:
/#/account/orders
Follow the approved My Orders UI reference.
Include:

* My Orders heading.
* Search by order ID.
* Order status filters.
* Date filters.
* Order history.

Order status filters:

* All Orders.
* In Progress.
* Dispatched.
* Delivered.
* Cancelled.

Each order card should display:

* Order ID.
* Order date.
* Order status.
* Payment status.
* Product thumbnails.
* Product names.
* Selected sizes or capacities.
* Total quantity.
* Total order amount.
* Estimated delivery date.
* View Details button.
* Track Order button.
* Download Invoice button.
* Buy Again button.

Buy Again must use current product prices, current stock availability and current quantity restrictions.
Do not reuse historical prices for new purchases.
If no orders exist, display a professional empty state and Explore Products button.
20. Order Details page
Create a dedicated order details route:
/#/account/orders/:orderId
Display:

* Order number.
* Order date.
* Current order status.
* Payment status.
* Product list.
* Product images.
* Selected variants.
* Quantity of each product.
* Historical price per piece.
* Individual product subtotals.
* Freight charges.
* Tax breakdown.
* Grand total.
* Payment reference.
* Shipping address.
* Billing address.
* Estimated delivery.
* Download Invoice button.
* Track Order button.
* Contact Support option.

Use saved historical order information.
Product price changes made by administrators must never change existing order details.
21. Order Tracking page
Create a dedicated tracking page at:
/#/account/orders/:orderId/track
Follow the approved Order Tracking UI reference.
Display a professional tracking timeline:

1. Order Confirmed.
2. In Progress.
3. Dispatched.
4. Delivered.

Each stage should contain:

* Appropriate icon.
* Status title.
* Description.
* Date and time when completed.

Highlight completed stages in forest green.
Display the current stage clearly.
Upcoming stages should appear muted.
Show:

* Order ID.
* Estimated delivery date.
* Courier company, if assigned.
* Tracking number, if assigned.
* External courier tracking link, if available.
* Shipping address.
* Ordered products.
* Contact Support option.

When the administrator changes an order status, the customer's tracking page must reflect the actual updated status.
Do not generate fake courier tracking events.
Display cancelled orders using an appropriate separate state.
22. Customer account navigation
Create consistent navigation across customer account pages.
Desktop:

* Compact account sidebar.
* Profile information.
* My Profile.
* My Orders.
* Saved Addresses.
* My Cart.
* Wishlist.
* Logout.

Mobile:

* Compact account navigation.
* Touch-friendly tabs or menu.
* No large permanent sidebar.
* Clear back navigation.

Keep the same website header wherever appropriate.
23. Mobile-first implementation
Mobile usability is the highest priority.
Create dedicated responsive layouts rather than simply shrinking desktop pages.
Mobile navigation

* Compact HAWK logo.
* Hamburger menu.
* Location icon.
* Wishlist icon.
* Cart icon with count.
* Profile icon or letter avatar at the extreme right.

Move Request a Quote into the mobile menu if necessary to prevent overcrowding.
Mobile cart

* Product cards stacked vertically.
* Clearly visible product images.
* Accessible quantity controls.
* Per-piece pricing.
* Product subtotal.
* Remove action.
* Compact order summary.
* Easily accessible checkout button.

Mobile checkout

* Three separate full pages.
* Progress indicator visible on every page.
* Full-width address cards.
* Full-width primary buttons.
* Readable QR payment area.
* Same-phone UPI app payment support prepared for future integration.
* Clear payment breakdown.
* Easily accessible order confirmation actions.

Mobile account pages

* Vertically stacked profile information.
* Compact order cards.
* Readable tracking timeline.
* Easy address management.
* Accessible invoice download buttons.

Use:

* Minimum 44px touch targets.
* At least 16px font size for form inputs.
* Responsive typography.
* Flexible grids.
* Appropriate safe-area padding.
* Accessible forms.
* Smooth keyboard interactions.

Avoid:

* Horizontal page overflow.
* Cropped content.
* Half-width backgrounds.
* Fixed-height containers hiding content.
* Tiny text.
* Overlapping navigation icons.
* Excessive white space.

Test at 320px, 360px, 375px, 390px, 414px, 430px, 768px, 1024px, 1440px and 1920px widths.
24. Professional alerts and notifications
Create a consistent HAWK notification system.
Include appropriate notifications for:

* Product added to cart.
* Product removed from cart.
* Quantity updated.
* Minimum quantity required.
* Maximum quantity exceeded.
* Insufficient stock.
* Address added successfully.
* Address updated successfully.
* Address removed successfully.
* Default address updated.
* Profile updated.
* Payment pending.
* Payment failed.
* Payment expired.
* Order confirmed.
* Invoice downloaded.
* Session expired.
* Logout successful.
* Network error.

Use subtle toast notifications, inline validation and confirmation dialogs.
Do not use browser alert() popups.
All success messages must reflect actual backend results.
25. Backend and database requirements
Reuse the existing database and APIs wherever possible.
Ensure proper models and relationships for:

* Customers.
* Saved addresses.
* Shopping carts.
* Cart items.
* Checkout sessions.
* Payment sessions.
* Payment events.
* Orders.
* Order items.
* Order status history.
* Inventory reservations.
* Invoices.
* Email delivery logs.

All customer data must persist after restarting the application.
Use server-side validation for:

* Customer identity.
* Product prices.
* Product quantities.
* Product availability.
* Stock availability.
* Address ownership.
* Order ownership.
* Invoice ownership.
* Payment status.

Never rely on frontend-only authentication or authorization.
Do not use localStorage as the authoritative database for orders, payments or customer accounts.
Use secure sessions, rate limiting, input validation and database transactions.
26. Performance and accessibility
Optimize all new pages for fast mobile loading.

* Reuse existing product images.
* Use optimized image formats.
* Lazy-load nonessential content.
* Prevent layout shifts.
* Avoid loading homepage animation frames on checkout and account pages.
* Use lightweight icons.
* Use loading skeletons where appropriate.
* Provide accessible form labels.
* Support keyboard navigation.
* Provide visible focus states.
* Respect reduced-motion preferences.

Do not introduce unnecessary large dependencies.
27. UI reference implementation rules
All attached images are approved visual references.
Recreate the interface using real HTML, CSS and functional components.
Do not use the complete reference screenshots as page backgrounds.
Do not copy illustrative customer names, addresses, email addresses, order numbers, delivery dates, stock values or prices into production.
Use actual database information.
Use only products sold by HAWK:

* Cake bases.
* Pastry bases.
* Drum boards.
* Natural kraft paper containers with transparent lids.
* White paper containers with transparent lids.

Do not introduce unrelated packaging products.
28. Testing requirements
Test the complete customer journey.
Test 1:
Guest browses the website, adds a product to the cart and sees the flying-product animation.
Test 2:
Guest clicks Buy Now, logs in using email OTP and returns to checkout with the correct product and quantity.
Test 3:
Logged-in customer sees the letter avatar and account dropdown.
Test 4:
Customer adds, edits, removes and selects saved addresses.
Test 5:
Customer updates cart quantities and receives correct pricing.
Test 6:
Customer completes the address stage and reaches the payment page.
Test 7:
Payment page displays the correct products, freight charges, taxes and final amount.
Test 8:
Unconfigured live payment services cannot accept or falsely confirm payments.
Test 9:
Using the isolated development payment provider, simulate a verified successful payment.
Test 10:
Customer automatically reaches the Order Confirmed page.
Test 11:
Confirmed test order appears in the administrator Orders section in the test environment.
Test 12:
Inventory updates exactly once.
Test 13:
Invoice is generated correctly and email delivery works if SMTP is configured.
Test 14:
Customer views the order in My Orders.
Test 15:
Administrator changes the order status and the customer tracking page updates.
Test 16:
Customer downloads their invoice.
Test 17:
Unauthorized customers cannot access another customer's addresses, orders or invoices.
Test 18:
Refreshing checkout or confirmation pages does not create duplicate orders.
Test 19:
All desktop and mobile layouts work correctly.
Test 20:
Existing homepage animations and administrator functionality remain unchanged.
29. Implementation order
Complete the work in the following sequence:
Phase 1: Navigation, customer avatar and profile dropdown.
Phase 2: Location icon and saved address management.
Phase 3: Add to Cart animation and shopping cart page.
Phase 4: My Profile and customer account navigation.
Phase 5: Three-stage checkout UI.
Phase 6: Payment integration architecture and isolated development testing.
Phase 7: Order confirmation, administrator synchronization and invoice integration.
Phase 8: My Orders, Order Details and Order Tracking.
Phase 9: Mobile responsiveness and complete regression testing.
Do not stop after creating static UI pages.
Connect all available functionality to the existing backend.
30. Final deliverables
After implementation, provide:

* Working local website URL.
* All customer page routes.
* Desktop screenshots.
* Mobile screenshots.
* Screenshots of the profile dropdown.
* Address manager screenshots.
* Add to Cart animation demonstration.
* Shopping cart screenshots.
* All three checkout stage screenshots.
* My Profile screenshots.
* My Orders screenshots.
* Order Tracking screenshots.
* Database migrations.
* List of modified files.
* Testing results.
* Remaining configuration requirements.

Clearly distinguish completed functionality from features requiring external payment or email credentials.
Do not claim that live bank payments are working.
Live dynamic QR generation and bank payment integration will be completed in a separate future phase.
PERMANENT PROJECT RULE:
All future HAWK website changes must prioritize mobile usability, preserve approved designs, use actual product data, maintain backend security and avoid breaking existing functionality.
Start implementing directly in the existing project.
