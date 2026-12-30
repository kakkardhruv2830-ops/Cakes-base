-- Owner, 30 Dec 2026: an email when a product falls below its own low stock limit. Remembers that it was sent, until the product is restocked.
ALTER TABLE `ProductVariant` ADD COLUMN `lowStockMailedAt` DATETIME(3) NULL;
