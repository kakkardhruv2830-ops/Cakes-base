// The policy texts, for the policy pages in the shop and for search engines (pages.js).
// Owner's rules (23 Dec 2026): damaged, wrong or missing items reported within 7 days of delivery; cancel within 24 hours if not
// dispatched (items with logo or text printing can never be cancelled); delivery in 3 (Delhi NCR), 4 (nearby states) or 7 working days (rest of India) from the
// day of the order, 2 more with printing (1 Jan 2027; the numbers come from Admin → Settings → Shipping); approved
// refunds sent in 5–7 working days. Change the text only when the owner changes a rule, and keep the privacy text true to what the site stores.
export const LEGAL = { terms: "Terms & Conditions", privacy: "Privacy Policy", refunds: "Refund & Cancellation Policy", shipping: "Shipping & Delivery Policy" };
const UPDATED = "23 December 2026", CHANGED = { shipping: "1 January 2027" }, NAME = "Shree Balaji Agro Industries";
const wd = n => `${n} working ${n === 1 ? "day" : "days"}`;
const BODY = {
terms: c => `<p>These terms apply when you use this website or buy from it. The website is run by ${NAME}, which sells under the PAPYRON brand (“PAPYRON”, “we”, “us”). By creating an account or placing an order you agree to these terms.</p>
<h2>1. Your account</h2>
<ul>
  <li>You sign in with a one-time code sent to your email. Keep your email account secure and do not share the code with anyone.</li>
  <li>Give us correct contact, delivery and GST details, and keep them up to date.</li>
  <li>You must be able to enter into a contract under Indian law. If you order for a business, you confirm that you are allowed to do so.</li>
</ul>
<h2>2. Products</h2>
<p>We sell paper and board products for bakeries and food businesses. Photos show our own products. Colours can look slightly different on your screen.</p>
<h2>3. Prices and GST</h2>
<ul>
  <li>Prices are in Indian rupees. Product prices include GST unless the page says otherwise.</li>
  <li>Prices marked “Free delivery” are the full price for your pincode: no delivery charge is added at checkout. Prices can differ from one area to another. If delivery is not free for an item, the page says that it is quoted separately.</li>
  <li>We may change prices at any time. A change does not affect an order you have already placed.</li>
  <li>If a price or product detail is clearly wrong, we will contact you before going ahead. You can then accept the correct details or cancel for a full refund.</li>
</ul>
<h2>4. Orders</h2>
<p>Your order is placed when the website shows you an order number. If we cannot supply an item, we will tell you and refund anything you have paid for it.</p>
<h2>5. Payment</h2>
<p>You can pay by the methods shown at checkout. Online payments are handled by a bank or payment service provider, and their terms also apply. We never ask for your card PIN, UPI PIN or a payment OTP.</p>
<h2>6. Custom printing</h2>
<ul>
  <li>You must own the logo, artwork or text you send us, or have permission to use it. You are responsible for any claim that it belongs to someone else.</li>
  <li>You allow us to use your artwork to prepare and print your order.</li>
  <li>Check the preview carefully before you confirm it. We print what you confirm. Small differences in print colour and position from the preview are normal.</li>
  <li>We may refuse artwork that is unlawful or offensive, or that cannot be printed.</li>
</ul>
<h2>7. Delivery, cancellation and refunds</h2>
<p>See our <a href="/legal/shipping">Shipping &amp; Delivery Policy</a> and <a href="/legal/refunds">Refund &amp; Cancellation Policy</a>. They are part of these terms.</p>
<h2>8. Using the website</h2>
<p>Do not misuse the website, try to break its security, or place false orders. We may block an account that does. The PAPYRON name and logo and the photos and text on this website belong to us and may not be copied without our permission.</p>
<h2>9. Our responsibility</h2>
<p>We are responsible for supplying the products you ordered. We are not responsible for delays or losses caused by events outside our reasonable control. Nothing in these terms takes away rights you have under Indian consumer law.</p>
<h2>10. Law and disputes</h2>
<p>Please contact us first, so we can try to put things right. These terms follow the laws of India. Disputes go to the courts at Sonipat, Haryana, unless consumer law lets you go elsewhere.</p>
<h2>11. Changes</h2>
<p>We may update these terms. The version on this page when you place an order applies to that order.</p>`,
privacy: c => `<p>This policy explains what personal information ${NAME} (PAPYRON) collects on this website, why, and what choices you have.</p>
<h2>1. What we collect</h2>
<ul>
  <li><b>Account details:</b> your name, email address and phone number.</li>
  <li><b>Delivery and billing details:</b> names, addresses, phone numbers and, if you give them, your company name and GSTIN.</li>
  <li><b>Orders:</b> what you bought, amounts, payment method and status, payment reference, invoices and delivery updates.</li>
  <li><b>Custom printing:</b> the logos, files and text you send us, and the designs you make.</li>
  <li><b>Messages:</b> support requests and enquiries you send us.</li>
  <li><b>Technical details:</b> your IP address and browser type when you sign in, used to keep accounts safe.</li>
</ul>
<p>We do not store card numbers, card PINs, UPI PINs or bank passwords. You enter those only with your bank, UPI app or payment service provider.</p>
<h2>2. Why we use it</h2>
<ul>
  <li>To sign you in, take and deliver your orders, and send order emails and invoices.</li>
  <li>To print your artwork.</li>
  <li>To answer your questions and handle refunds.</li>
  <li>To prevent fraud and misuse.</li>
  <li>To keep the tax and business records the law requires.</li>
</ul>
<h2>3. Who we share it with</h2>
<p>We do not sell your personal information. We share only what is needed with:</p>
<ul>
  <li>transport and courier companies, to deliver your order;</li>
  <li>banks and payment service providers, to take payments and make refunds;</li>
  <li>the companies that host our website and send our emails;</li>
  <li>government authorities, when the law requires it.</li>
</ul>
<p>We also send the pincode you enter to India Post’s pincode service to find your area. Only the pincode is sent, not your name or address.</p>
<h2>4. Cookies and browser storage</h2>
<p>We use one cookie to keep you signed in, for up to 30 days. Your browser also stores your cart, delivery pincode and unfinished designs so they are there when you come back. ${c.ga ? "We do not use advertising cookies." : "We do not use advertising or tracking cookies."} A payment provider may use its own cookies on its payment page.</p>
${c.ga ? `<p>Only if you allow it, Google Analytics counts visits with its own cookies. Google then receives the pages and products you look at, what you add to the cart, and the goods and amount of a paid order, together with technical data such as your browser and approximate area. We do not send it your name, address, email, phone number, pincode or order number. You can change your answer at any time: <button type="button" class="ga-again" data-ga-ask>Choose again</button></p>
` : ""}<h2>5. How long we keep it</h2>
<p>We keep your information while you have an account and for as long as we need it for the purposes above. We keep order and invoice records for as long as tax and other laws require.</p>
<h2>6. How we protect it</h2>
<p>Only authorised staff can see customer information in our system, and login codes are never stored as readable text. No system is completely secure, so please tell us at once if you think someone has used your account.</p>
<h2>7. Your choices</h2>
<p>You can see and change your profile and saved addresses in your account. You can also ask us for a copy of your information, ask us to correct or delete it, or withdraw your consent. Email ${c.mail} from the address on your account. We may have to keep some records, such as invoices, where the law requires it.</p>
<h2>8. Children</h2>
<p>This website is for businesses and adults. We do not knowingly collect information from anyone under 18.</p>
<h2>9. Complaints and changes</h2>
<p>For any privacy question or complaint, use the contact details below. If we change this policy, we will put the new version and its date on this page.</p>`,
refunds: c => `<p>This policy covers orders placed on this website with ${NAME} (PAPYRON).</p>
<div class="lgl-key">
  <div><b>24 hours</b><span>to cancel, if not yet dispatched (not for logo orders)</span></div>
  <div><b>7 days</b><span>after delivery to report a problem</span></div>
  <div><b>5–7 working days</b><span>to send an approved refund</span></div>
</div>
<h2>1. Cancelling an order</h2>
<ul>
  <li>You can cancel within 24 hours of placing the order, if it has not been dispatched.</li>
  <li><b>Items ordered with your logo or text cannot be cancelled</b> once the order is placed, because they are made only for you.</li>
  <li>To cancel, call ${c.tel} or email ${c.mail} with your order number.</li>
  <li>If you cancel in time, we refund everything you paid for the order.</li>
  <li>If we have to cancel your order, we refund everything you paid.</li>
</ul>
<h2>2. Damaged, wrong or missing items</h2>
<p>Tell us within 7 days of delivery if items arrive damaged or faulty, are not what you ordered, or are missing.</p>
<ol>
  <li>Email ${c.mail} with your order number, a short description and clear photos of the items and the packing. You can also use Contact Support on the order’s tracking page and send the photos by email.</li>
  <li>Keep the items and packing until we reply. We will tell you if we need them back.</li>
  <li>Once we have checked and approved the claim, we will replace the affected items or refund you for them.</li>
</ol>
<h2>3. What we cannot take back</h2>
<ul>
  <li>Items that are not damaged, faulty or wrong, for example if you ordered the wrong size or changed your mind.</li>
  <li>Items printed with your logo or text, unless they are damaged, faulty or different from the design you confirmed.</li>
  <li>Items that have been used, or problems reported more than 7 days after delivery.</li>
</ul>
<h2>4. How refunds are paid</h2>
<ul>
  <li>We send approved refunds within 5–7 working days of approval. Your bank may take a little longer to show the money.</li>
  <li>Online payments are refunded to the payment method you used.</li>
  <li>If you paid cash on delivery, we refund to a bank account or UPI ID in your name.</li>
</ul>
<p>This policy does not take away any rights you have under Indian consumer law.</p>`,
shipping: c => `<p>This policy covers orders placed on this website with ${NAME} (PAPYRON).</p>
<div class="lgl-key">
  <div><b>All over India</b><span>where we deliver</span></div>
  <div><b>${wd(c.days.NCR)}</b><span>to Delhi NCR</span></div>
  <div><b>${wd(c.days.NORTH)}</b><span>to nearby states</span></div>
  <div><b>${wd(c.days.REST)}</b><span>to the rest of India</span></div>
</div>
<h2>1. Where we deliver</h2>
<p>We deliver to addresses all over India. We do not take orders for delivery outside India on this website.</p>
<h2>2. Delivery time</h2>
<p>We show you the delivery date for your pincode before you order. It is counted in working days from the day you order:</p>
<ul>
  <li>Delhi NCR: ${wd(c.days.NCR)}.</li>
  <li>Haryana, Punjab, Rajasthan, Uttar Pradesh, Himachal Pradesh, and Jammu and Kashmir, outside Delhi NCR: ${wd(c.days.NORTH)}.</li>
  <li>Rest of India: ${wd(c.days.REST)}.</li>${c.days.LOGO ? `
  <li>Orders with logo or text printing need ${c.days.LOGO} more working ${c.days.LOGO === 1 ? "day" : "days"}. If only some products in an order are printed, the whole order comes on the later date.</li>` : ""}
</ul>
<p>Sundays are not counted. Public holidays, weather, strikes, transport problems and remote locations can cause delays. If your order will be late, we will let you know.</p>
<h2>3. Delivery charges</h2>
<ul>
  <li>Enter your pincode to see prices for your area. Delivery is free on every price marked “Free delivery”: the price shown is the full price and no delivery charge is added at checkout. Prices can differ from one area to another.</li>
  <li>For some products and areas the page says that delivery is quoted separately. We then confirm the delivery charge with you before we dispatch the order.</li>
</ul>
<h2>4. Tracking your order</h2>
<p>We email you when your order’s status changes. You can also follow it in My Orders after signing in.</p>
<h2>5. Receiving your order</h2>
<ul>
  <li>Please give a complete address and a phone number that works. Check them before you order, and call us quickly if something is wrong.</li>
  <li>Check the parcels when they arrive. If anything is damaged, wrong or missing, take photos and tell us within 7 days. See our <a href="/legal/refunds">Refund &amp; Cancellation Policy</a>.</li>
  <li>If a delivery fails because the address is wrong or nobody is available, we will contact you to arrange it again.</li>
</ul>`,
};
/* c: { mail, tel, address } as ready-made HTML, and days: the delivery days of the shipping settings */
export const legalHtml = (id, c) => `<p class="lgl-up">Last updated: ${id === "privacy" && c.ga ? "1 January 2027" : CHANGED[id] || UPDATED}</p>\n${BODY[id](c)}\n<div class="lgl-ct"><h2>Contact and complaints</h2><p><b>${NAME}</b><br>${c.address}</p><p>Phone: ${c.tel}<br>Email: ${c.mail}</p></div>`;
