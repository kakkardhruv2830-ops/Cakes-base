-- Owner, 24 Dec 2026: the tall white container is the 500 ml one and the round one is 350 ml (they were the other way round).
UPDATE "ProductImage" i SET "sizeLabel" = v.size, "sortOrder" = v.pos
FROM (VALUES
  ('hw-white-medium-1', '350 ml', 2),
  ('hw-white-medium-2', '350 ml', 3),
  ('hw-white-tall-1', '500 ml', 4),
  ('hw-white-tall-2', '500 ml', 5)
) AS v(url, size, pos)
WHERE i."url" = v.url AND i."productId" = (SELECT "id" FROM "Product" WHERE "slug" = 'white-paper-container');
