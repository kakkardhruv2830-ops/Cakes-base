-- Owner, 24 Dec 2026: the lid photo is not shown for 750 ml. It was shared by all sizes; now 250, 350 and 500 ml each have it.
INSERT INTO "ProductImage" ("productId", "url", "colourKey", "sizeLabel", "caption", "alt", "fill", "sortOrder")
SELECT i."productId", i."url", i."colourKey", v.size, i."caption", i."alt", i."fill", v.pos
FROM "ProductImage" i, (VALUES ('250 ml', 10), ('350 ml', 11), ('500 ml', 12)) AS v(size, pos)
WHERE i."url" = 'hw-white-tall-lid' AND i."sizeLabel" = '';
DELETE FROM "ProductImage" WHERE "url" = 'hw-white-tall-lid' AND "sizeLabel" = '';
