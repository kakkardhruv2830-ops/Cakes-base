-- New photos for the white paper container (owner, 24 Dec 2026): the three old ones are replaced and a fourth is added.
-- Photos changed or uploaded in the admin panel are left alone.
INSERT INTO "ProductImage" ("productId", "url", "colourKey", "caption", "alt", "fill", "sortOrder")
SELECT p."id", 'hw-white-range', 'white', 'White containers in different sizes', '', false, 102
FROM "Product" p
WHERE p."slug" = 'white-paper-container' AND EXISTS (SELECT 1 FROM "ProductImage" i WHERE i."productId" = p."id" AND i."url" = 'hw-white-closed');
UPDATE "ProductImage" SET "url" = 'hw-white-wide-lid' WHERE "url" = 'hw-white-closed';
UPDATE "ProductImage" SET "url" = 'hw-white-round-lid', "caption" = 'Round white container with transparent lid' WHERE "url" = 'hw-white-wide';
UPDATE "ProductImage" SET "url" = 'hw-white-tall-lid', "caption" = 'Tall white container with its transparent lid' WHERE "url" = 'hw-white-set';
