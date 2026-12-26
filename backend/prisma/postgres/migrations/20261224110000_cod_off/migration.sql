-- Owner, 24 Dec 2026: no cash on delivery for now. It can be switched on again in Admin > Settings.
UPDATE "Setting" SET "value" = jsonb_set("value"::jsonb, '{COD,enabled}', 'false')::text, "updatedAt" = now()
WHERE "key" = 'payments' AND "value"::jsonb ? 'COD';
