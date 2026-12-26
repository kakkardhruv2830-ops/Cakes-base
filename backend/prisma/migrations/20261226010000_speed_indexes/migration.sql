-- CreateIndex
CREATE INDEX `CheckoutSession_stage_expiresAt_idx` ON `CheckoutSession`(`stage`, `expiresAt`);

-- CreateIndex
CREATE INDEX `EmailLog_createdAt_idx` ON `EmailLog`(`createdAt`);

-- CreateIndex
CREATE INDEX `EmailLog_status_id_idx` ON `EmailLog`(`status`, `id`);

-- CreateIndex
CREATE INDEX `EmailLog_orderId_kind_idx` ON `EmailLog`(`orderId`, `kind`);

-- CreateIndex
CREATE INDEX `InventoryTransaction_variantId_createdAt_idx` ON `InventoryTransaction`(`variantId`, `createdAt`);

-- CreateIndex
CREATE INDEX `InventoryTransaction_orderId_reason_idx` ON `InventoryTransaction`(`orderId`, `reason`);

-- CreateIndex
CREATE INDEX `Invoice_issuedAt_idx` ON `Invoice`(`issuedAt`);

-- CreateIndex
CREATE INDEX `Order_userId_placedAt_idx` ON `Order`(`userId`, `placedAt`);

-- CreateIndex
CREATE INDEX `Order_status_placedAt_idx` ON `Order`(`status`, `placedAt`);

-- CreateIndex
CREATE INDEX `Order_paymentStatus_placedAt_idx` ON `Order`(`paymentStatus`, `placedAt`);

-- CreateIndex
CREATE INDEX `Order_freightStatus_status_idx` ON `Order`(`freightStatus`, `status`);

-- CreateIndex
CREATE INDEX `OtpChallenge_createdAt_idx` ON `OtpChallenge`(`createdAt`);

-- CreateIndex
CREATE INDEX `Payment_status_paidAt_idx` ON `Payment`(`status`, `paidAt`);

-- CreateIndex
CREATE INDEX `Payment_providerOrderId_idx` ON `Payment`(`providerOrderId`);

-- CreateIndex
CREATE INDEX `PaymentSession_status_expiresAt_idx` ON `PaymentSession`(`status`, `expiresAt`);

-- CreateIndex
CREATE INDEX `Product_status_sortOrder_idx` ON `Product`(`status`, `sortOrder`);

-- CreateIndex
CREATE INDEX `Session_expiresAt_idx` ON `Session`(`expiresAt`);

-- CreateIndex
CREATE INDEX `User_role_createdAt_idx` ON `User`(`role`, `createdAt`);

