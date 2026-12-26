-- Payments can be made on the provider's own page (Cashfree checkout): keep what opens it.
ALTER TABLE "PaymentSession" ADD COLUMN "pageToken" TEXT NOT NULL DEFAULT '';
