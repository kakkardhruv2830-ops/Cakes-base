-- Owner, 24 Dec 2026: three pastry base photos go; the drum board gets a group photo and three side views
-- from the owner's Drive (no colour of their own, so they follow the one photo per colour).
DELETE FROM "ProductImage" WHERE "url" IN ('hw-prect-white', 'hw-psquare-gold-photo-1', 'hw-psquare-gold-photo-2');
INSERT INTO "ProductImage" ("productId", "url", "caption", "sortOrder")
SELECT p."id", v.url, v.caption, v.pos
FROM "Product" p, (VALUES
  ('hw-drum-colours', 'Gold, silver and rose gold drum boards', 100),
  ('hw-drum-silver-angle', 'Silver drum board, side view', 101),
  ('hw-drum-rosegold-angle', 'Rose gold drum board, side view', 102),
  ('hw-drum-gold-angle', 'Gold drum board, side view', 103)
) AS v(url, caption, pos)
WHERE p."slug" = 'cake-drum-board' AND NOT EXISTS (SELECT 1 FROM "ProductImage" i WHERE i."productId" = p."id" AND i."url" = v.url);
