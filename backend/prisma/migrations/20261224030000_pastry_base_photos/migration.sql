-- Owner, 24 Dec 2026: the grey-looking studio photo of the rectangle pastry base goes,
-- and the triangle, square and round pastry bases each get two photos from the owner's Drive.
DELETE FROM "ProductImage" WHERE "url" = 'hw-prect-white-photo';
INSERT INTO "ProductImage" ("productId", "url", "colourKey", "caption", "sortOrder")
SELECT p."id", v.url, 'gold', v.caption, v.pos
FROM "Product" p JOIN (VALUES
  ('triangle-pastry-base', 'hw-ptri-gold-photo-1', 'Gold triangle pastry base, photo 1', 101),
  ('triangle-pastry-base', 'hw-ptri-gold-photo-2', 'Gold triangle pastry base, photo 2', 102),
  ('square-pastry-base', 'hw-psquare-gold-photo-1', 'Gold square pastry base, photo 1', 101),
  ('square-pastry-base', 'hw-psquare-gold-photo-2', 'Gold square pastry base, photo 2', 102),
  ('round-pastry-base', 'hw-pround-gold-photo-1', 'Gold round pastry base, photo 1', 101),
  ('round-pastry-base', 'hw-pround-gold-photo-2', 'Gold round pastry base, photo 2', 102)
) AS v(slug, url, caption, pos) ON v.slug = p."slug"
WHERE NOT EXISTS (SELECT 1 FROM "ProductImage" i WHERE i."productId" = p."id" AND i."url" = v.url);
