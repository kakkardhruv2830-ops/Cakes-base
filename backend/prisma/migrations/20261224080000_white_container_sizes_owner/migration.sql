-- Owner's own order, 24 Dec 2026: 250 ml = wide, 350 ml = low, 500 ml = round, 750 ml = tall.
UPDATE "ProductImage" i SET "sizeLabel" = v.size, "sortOrder" = v.pos
FROM (VALUES
  ('hw-white-wide-1', '250 ml', 0),
  ('hw-white-wide-2', '250 ml', 1),
  ('hw-white-low-1', '350 ml', 2),
  ('hw-white-low-2', '350 ml', 3),
  ('hw-white-medium-1', '500 ml', 4),
  ('hw-white-medium-2', '500 ml', 5),
  ('hw-white-tall-1', '750 ml', 6),
  ('hw-white-tall-2', '750 ml', 7)
) AS v(url, size, pos)
WHERE i."url" = v.url AND i."productId" = (SELECT "id" FROM "Product" WHERE "slug" = 'white-paper-container');
