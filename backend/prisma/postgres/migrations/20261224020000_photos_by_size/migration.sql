-- A photo can belong to one size: it is shown while that size is chosen.
ALTER TABLE "ProductImage" ADD COLUMN "sizeLabel" TEXT NOT NULL DEFAULT '';

-- White paper container (owner, 24 Dec 2026): two photos for each size, then two shared by all sizes.
-- Runs only while the photos of the previous step are still there; admin changes are left alone.
INSERT INTO "ProductImage" ("productId", "url", "colourKey", "sizeLabel", "caption", "sortOrder")
SELECT p."id", v.url, 'white', v.size, v.caption, v.pos
FROM "Product" p, (VALUES
  ('hw-white-low-1', '250 ml', 'White container with its transparent lid', 0),
  ('hw-white-low-2', '250 ml', 'Low round white container', 1),
  ('hw-white-tall-1', '350 ml', 'Tall white container', 2),
  ('hw-white-tall-2', '350 ml', 'Tall white container with its transparent lid', 3),
  ('hw-white-medium-1', '500 ml', 'Round white container with its transparent lid', 4),
  ('hw-white-medium-2', '500 ml', 'Round white container, inside view', 5),
  ('hw-white-wide-1', '750 ml', 'Wide white container with its transparent lid', 6),
  ('hw-white-wide-2', '750 ml', 'Wide white container with the lid on', 7)
) AS v(url, size, caption, pos)
WHERE p."slug" = 'white-paper-container' AND EXISTS (SELECT 1 FROM "ProductImage" i WHERE i."productId" = p."id" AND i."url" = 'hw-white-wide-lid');
DELETE FROM "ProductImage" WHERE "url" IN ('hw-white-wide-lid', 'hw-white-round-lid');
