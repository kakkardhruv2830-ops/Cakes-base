-- Owner, 25 Dec 2026: HSN codes by product type. Only blank codes are filled; a code typed in admin is kept.
-- Orders and invoices already issued keep what they were issued with.
UPDATE "Product" SET "hsnCode" = CASE c."slug" WHEN 'cake-bases' THEN '44111200' WHEN 'pastry-bases' THEN '44111200' WHEN 'paper-containers' THEN '48236900' WHEN 'drum-boards' THEN '48239090' END, "updatedAt" = now()
FROM "Category" c WHERE c."id" = "Product"."categoryId" AND "Product"."hsnCode" = '' AND c."slug" IN ('cake-bases', 'pastry-bases', 'paper-containers', 'drum-boards');
