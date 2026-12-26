-- CreateTable
CREATE TABLE `Photo` (
    `url` VARCHAR(500) NOT NULL,
    `hash` VARCHAR(191) NOT NULL DEFAULT '',
    `width` INTEGER NOT NULL DEFAULT 0,
    `height` INTEGER NOT NULL DEFAULT 0,
    `widths` VARCHAR(191) NOT NULL DEFAULT '',
    `avif` BOOLEAN NOT NULL DEFAULT false,
    `sourceBytes` INTEGER NOT NULL DEFAULT 0,
    `savedBytes` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL,
    `error` VARCHAR(500) NOT NULL DEFAULT '',
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Photo_hash_idx`(`hash`),
    INDEX `Photo_status_idx`(`status`),
    PRIMARY KEY (`url`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

