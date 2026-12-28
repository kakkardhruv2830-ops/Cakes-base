-- Owner, 28 Dec 2026: the shop's contact email is info@papyron.co.in. Only the old default address is changed.
UPDATE `Setting` SET `value` = REPLACE(`value`, '"balajiagroinds@gmail.com"', '"info@papyron.co.in"'), `updatedAt` = NOW(3)
WHERE `key` = 'business' AND `value` LIKE '%"balajiagroinds@gmail.com"%';
