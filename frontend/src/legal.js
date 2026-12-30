/* the policy pages: names and addresses (the texts are in backend/src/legalText.js) */
export const LEGAL = { terms: "Terms & Conditions", privacy: "Privacy Policy", refunds: "Refund & Cancellation Policy", shipping: "Shipping & Delivery Policy" };
export const legalId = b => (Object.hasOwn(LEGAL, b || "") ? b : "terms");
