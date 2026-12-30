-- Own texts for the preview on WhatsApp, Facebook and others. Only adds columns, so the version before this one still works.
ALTER TABLE `Product` ADD COLUMN `socialTitle` VARCHAR(255) NOT NULL DEFAULT '', ADD COLUMN `socialDescription` VARCHAR(500) NOT NULL DEFAULT '';
