-- Owner, 24 Dec 2026: the flat gold triangle goes, a real photo becomes the triangle's gold picture,
-- and the white rectangle pastry base gets its two boards from the same photo (four are shown per colour).
UPDATE "ProductImage" SET "sortOrder" = 0 WHERE "url" = 'hw-ptri-gold-photo-1';
DELETE FROM "ProductImage" WHERE "url" = 'hw-ptri-gold';
UPDATE "ProductImage" SET "sortOrder" = 103 WHERE "url" = 'hw-prect-white';
INSERT INTO "ProductImage" ("productId", "url", "colourKey", "caption", "sortOrder")
SELECT p."id", v.url, 'white', v.caption, v.pos
FROM "Product" p, (VALUES
  ('hw-prect-white-photo-1', 'White rectangle pastry base, photo 1', 98),
  ('hw-prect-white-photo-2', 'White rectangle pastry base, photo 2', 99)
) AS v(url, caption, pos)
WHERE p."slug" = 'rectangle-pastry-base' AND NOT EXISTS (SELECT 1 FROM "ProductImage" i WHERE i."productId" = p."id" AND i."url" = v.url);
