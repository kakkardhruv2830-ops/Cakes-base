-- The brand is now PAPYRON (owner, 24 Dec 2026). Saved settings only: past orders, invoices and emails keep their text.
UPDATE "Setting" SET "value" = regexp_replace("value", '("brand"\s*:\s*")HAWK', '\1PAPYRON', 'i') WHERE "key" = 'business';
UPDATE "Setting" SET "value" = regexp_replace("value", '("invoicePrefix"\s*:\s*")HAWK"', '\1PAP"', 'i') WHERE "key" = 'orders';
UPDATE "Setting" SET "value" = regexp_replace("value", '("prefix"\s*:\s*")HAWK"', '\1PAP"', 'i') WHERE "key" = 'invoice';
UPDATE "Setting" SET "value" = regexp_replace("value", '("fromName"\s*:\s*")HAWK"', '\1PAPYRON"', 'i') WHERE "key" = 'smtp';
