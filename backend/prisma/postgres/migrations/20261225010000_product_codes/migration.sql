-- Product codes approved by the owner, 25 Dec 2026 (same rules as src/productCode.js). Sizes and colours outside the list keep their old code.
-- Drum boards sold as a mixed pack use the white code (owner); if a white board of that size exists, only that one gets it.
-- Orders and invoices already placed keep the code they were placed with. A code another item already uses is skipped, so this can never stop a deploy.
UPDATE "ProductVariant" v SET "sku" = n."code", "updatedAt" = now()
FROM (
  SELECT x."id", CASE
    WHEN p."slug" IN ('square-cake-base', 'round-cake-base', 'cake-base-with-thumb') AND x."sizeLabel" ~ '^\d{1,2}"$' AND x."colourKey" IN ('gold', 'white', 'black')
      THEN 'CB' || lpad(rtrim(x."sizeLabel", '"'), 2, '0') || CASE p."slug" WHEN 'square-cake-base' THEN 'SQ' WHEN 'round-cake-base' THEN 'RD' ELSE 'TH' END || CASE x."colourKey" WHEN 'gold' THEN 'GG' WHEN 'white' THEN 'WH' ELSE 'BK' END
    WHEN p."slug" = 'cake-drum-board' AND x."sizeLabel" ~ '^\d{2} ?cm$' AND x."colourKey" IN ('white', 'gold', 'silver', 'rosegold', 'mixed')
      AND NOT (x."colourKey" = 'mixed' AND EXISTS (SELECT 1 FROM "ProductVariant" w WHERE w."productId" = x."productId" AND w."sizeLabel" = x."sizeLabel" AND w."colourKey" = 'white'))
      THEN 'DB' || left(x."sizeLabel", 2) || CASE x."colourKey" WHEN 'gold' THEN 'GD' WHEN 'silver' THEN 'SL' WHEN 'rosegold' THEN 'RG' ELSE 'WH' END || 'RD'
    WHEN p."slug" IN ('square-pastry-base', 'round-pastry-base', 'rectangle-pastry-base', 'triangle-pastry-base') AND x."sizeLabel" = 'One size' AND x."colourKey" IN ('gold', 'white', 'black')
      THEN 'PB' || CASE p."slug" WHEN 'square-pastry-base' THEN 'SQ' WHEN 'round-pastry-base' THEN 'RD' WHEN 'rectangle-pastry-base' THEN 'RT' ELSE 'TR' END || CASE x."colourKey" WHEN 'gold' THEN 'GM' WHEN 'white' THEN 'WH' ELSE 'BK' END
    WHEN x."sizeLabel" ~ '^\d{3,4} ?ml$' AND ((p."slug" = 'white-paper-container' AND x."colourKey" = 'white') OR (p."slug" = 'kraft-paper-container' AND x."colourKey" = 'kraft'))
      THEN 'PC' || rtrim(x."sizeLabel", ' ml') || CASE x."colourKey" WHEN 'white' THEN 'WH' ELSE 'KR' END
  END AS "code"
  FROM "ProductVariant" x JOIN "Product" p ON p."id" = x."productId"
) n
WHERE n."id" = v."id" AND n."code" IS NOT NULL AND v."sku" <> n."code" AND NOT EXISTS (SELECT 1 FROM "ProductVariant" o WHERE o."sku" = n."code");
