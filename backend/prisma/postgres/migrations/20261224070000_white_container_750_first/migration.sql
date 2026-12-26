-- Owner, 24 Dec 2026: 750 ml opens with the photo in which the container fills the picture.
UPDATE "ProductImage" SET "sortOrder" = CASE "url" WHEN 'hw-white-wide-2' THEN 6 ELSE 7 END
WHERE "url" IN ('hw-white-wide-1', 'hw-white-wide-2') AND "productId" = (SELECT "id" FROM "Product" WHERE "slug" = 'white-paper-container');
