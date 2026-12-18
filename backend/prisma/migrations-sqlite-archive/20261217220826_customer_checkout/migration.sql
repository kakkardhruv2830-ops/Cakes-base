-- AlterTable
ALTER TABLE "OtpChallenge" ADD COLUMN "userId" INTEGER;

-- CreateTable
CREATE TABLE "CheckoutSession" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "publicId" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "items" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'ADDRESS',
    "addressId" INTEGER,
    "shipping" TEXT NOT NULL DEFAULT '',
    "billing" TEXT NOT NULL DEFAULT '',
    "gstin" TEXT NOT NULL DEFAULT '',
    "subtotalPaise" INTEGER NOT NULL DEFAULT 0,
    "shippingPaise" INTEGER NOT NULL DEFAULT 0,
    "discountPaise" INTEGER NOT NULL DEFAULT 0,
    "taxPaise" INTEGER NOT NULL DEFAULT 0,
    "taxAddedPaise" INTEGER NOT NULL DEFAULT 0,
    "totalPaise" INTEGER NOT NULL DEFAULT 0,
    "freightPending" BOOLEAN NOT NULL DEFAULT false,
    "deliveryEstimate" TEXT NOT NULL DEFAULT '',
    "orderId" INTEGER,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CheckoutSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CheckoutSession_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PaymentSession" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "reference" TEXT NOT NULL,
    "checkoutId" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "providerRef" TEXT NOT NULL DEFAULT '',
    "providerPaymentId" TEXT NOT NULL DEFAULT '',
    "qrPayload" TEXT NOT NULL DEFAULT '',
    "upiIntent" TEXT NOT NULL DEFAULT '',
    "failureReason" TEXT NOT NULL DEFAULT '',
    "expiresAt" DATETIME NOT NULL,
    "paidAt" DATETIME,
    "orderId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PaymentSession_checkoutId_fkey" FOREIGN KEY ("checkoutId") REFERENCES "CheckoutSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PaymentEvent" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "provider" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "paymentSessionId" INTEGER,
    "type" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "amountPaise" INTEGER,
    "currency" TEXT NOT NULL DEFAULT '',
    "payload" TEXT NOT NULL DEFAULT '',
    "result" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentEvent_paymentSessionId_fkey" FOREIGN KEY ("paymentSessionId") REFERENCES "PaymentSession" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Address" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "company" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL,
    "altPhone" TEXT NOT NULL DEFAULT '',
    "type" TEXT NOT NULL DEFAULT 'OTHER',
    "line1" TEXT NOT NULL,
    "line2" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "landmark" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT 'India',
    "gstin" TEXT NOT NULL DEFAULT '',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Address_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Address" ("city", "company", "createdAt", "gstin", "id", "isDefault", "label", "line1", "line2", "name", "phone", "pincode", "state", "updatedAt", "userId") SELECT "city", "company", "createdAt", "gstin", "id", "isDefault", "label", "line1", "line2", "name", "phone", "pincode", "state", "updatedAt", "userId" FROM "Address";
DROP TABLE "Address";
ALTER TABLE "new_Address" RENAME TO "Address";
CREATE TABLE "new_Order" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "number" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "paymentMethod" TEXT NOT NULL,
    "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
    "subtotalPaise" INTEGER NOT NULL,
    "shippingPaise" INTEGER NOT NULL DEFAULT 0,
    "discountPaise" INTEGER NOT NULL DEFAULT 0,
    "taxPaise" INTEGER NOT NULL DEFAULT 0,
    "taxAddedPaise" INTEGER NOT NULL DEFAULT 0,
    "freightStatus" TEXT NOT NULL DEFAULT 'FINAL',
    "freightNote" TEXT NOT NULL DEFAULT '',
    "customerName" TEXT NOT NULL DEFAULT '',
    "customerPhone" TEXT NOT NULL DEFAULT '',
    "customerCompany" TEXT NOT NULL DEFAULT '',
    "dispatchedAt" DATETIME,
    "expectedDeliveryAt" DATETIME,
    "deliveredAt" DATETIME,
    "cancelledAt" DATETIME,
    "stockMode" TEXT NOT NULL DEFAULT 'RESERVED',
    "stockDeductedAt" DATETIME,
    "totalPaise" INTEGER NOT NULL,
    "containsSample" BOOLEAN NOT NULL DEFAULT false,
    "email" TEXT NOT NULL,
    "shippingAddress" TEXT NOT NULL,
    "billingAddress" TEXT NOT NULL,
    "customerGstin" TEXT NOT NULL DEFAULT '',
    "customerNote" TEXT NOT NULL DEFAULT '',
    "idempotencyKey" TEXT NOT NULL,
    "trackingCarrier" TEXT NOT NULL DEFAULT '',
    "trackingNumber" TEXT NOT NULL DEFAULT '',
    "trackingUrl" TEXT NOT NULL DEFAULT '',
    "stockReleasedAt" DATETIME,
    "placedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deliveryEstimate" TEXT NOT NULL DEFAULT '',
    "paymentReference" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Order" ("billingAddress", "cancelledAt", "containsSample", "customerCompany", "customerGstin", "customerName", "customerNote", "customerPhone", "deliveredAt", "discountPaise", "dispatchedAt", "email", "expectedDeliveryAt", "freightNote", "freightStatus", "id", "idempotencyKey", "number", "paymentMethod", "paymentStatus", "placedAt", "shippingAddress", "shippingPaise", "status", "stockDeductedAt", "stockMode", "stockReleasedAt", "subtotalPaise", "taxAddedPaise", "taxPaise", "totalPaise", "trackingCarrier", "trackingNumber", "trackingUrl", "updatedAt", "userId") SELECT "billingAddress", "cancelledAt", "containsSample", "customerCompany", "customerGstin", "customerName", "customerNote", "customerPhone", "deliveredAt", "discountPaise", "dispatchedAt", "email", "expectedDeliveryAt", "freightNote", "freightStatus", "id", "idempotencyKey", "number", "paymentMethod", "paymentStatus", "placedAt", "shippingAddress", "shippingPaise", "status", "stockDeductedAt", "stockMode", "stockReleasedAt", "subtotalPaise", "taxAddedPaise", "taxPaise", "totalPaise", "trackingCarrier", "trackingNumber", "trackingUrl", "updatedAt", "userId" FROM "Order";
DROP TABLE "Order";
ALTER TABLE "new_Order" RENAME TO "Order";
CREATE UNIQUE INDEX "Order_number_key" ON "Order"("number");
CREATE UNIQUE INDEX "Order_idempotencyKey_key" ON "Order"("idempotencyKey");
CREATE INDEX "Order_placedAt_idx" ON "Order"("placedAt");
CREATE TABLE "new_User" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT,
    "name" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "role" TEXT NOT NULL DEFAULT 'CUSTOMER',
    "emailVerifiedAt" DATETIME,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "failedLogins" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" DATETIME,
    "lastLoginAt" DATETIME,
    "termsAcceptedAt" DATETIME,
    "company" TEXT NOT NULL DEFAULT '',
    "gstin" TEXT NOT NULL DEFAULT '',
    "permissions" TEXT NOT NULL DEFAULT '',
    "invitedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_User" ("createdAt", "disabled", "email", "emailVerifiedAt", "failedLogins", "id", "invitedById", "lastLoginAt", "lockedUntil", "mustChangePassword", "name", "passwordHash", "permissions", "phone", "role", "termsAcceptedAt", "updatedAt") SELECT "createdAt", "disabled", "email", "emailVerifiedAt", "failedLogins", "id", "invitedById", "lastLoginAt", "lockedUntil", "mustChangePassword", "name", "passwordHash", "permissions", "phone", "role", "termsAcceptedAt", "updatedAt" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutSession_publicId_key" ON "CheckoutSession"("publicId");

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutSession_orderId_key" ON "CheckoutSession"("orderId");

-- CreateIndex
CREATE INDEX "CheckoutSession_userId_createdAt_idx" ON "CheckoutSession"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentSession_reference_key" ON "PaymentSession"("reference");

-- CreateIndex
CREATE INDEX "PaymentSession_checkoutId_idx" ON "PaymentSession"("checkoutId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentEvent_provider_eventId_key" ON "PaymentEvent"("provider", "eventId");
