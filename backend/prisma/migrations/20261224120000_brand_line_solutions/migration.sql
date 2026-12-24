-- Owner, 24 Dec 2026: the brand line is "Bakery & Food Packaging Solutions". Only the old default text is changed.
UPDATE "Setting" SET "value" = jsonb_set("value"::jsonb, '{brand}', '"PAPYRON Bakery & Food Packaging Solutions"')::text, "updatedAt" = now()
WHERE "key" = 'business' AND "value"::jsonb->>'brand' = 'PAPYRON Bakery & Food Packaging';
