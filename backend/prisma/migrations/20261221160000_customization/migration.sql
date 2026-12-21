-- DropIndex
DROP INDEX "CartItem_cartId_slug_sizeLabel_colourKey_custom_key";

-- AlterTable
ALTER TABLE "CartItem" ADD COLUMN     "customId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "customId" TEXT,
ADD COLUMN     "customization" TEXT;

-- AlterTable
ALTER TABLE "PriceTier" ADD COLUMN     "logoPricePaise" INTEGER;

-- CreateTable
CREATE TABLE "Artwork" (
    "id" TEXT NOT NULL,
    "userId" INTEGER,
    "source" TEXT NOT NULL,
    "originalName" TEXT NOT NULL DEFAULT '',
    "ext" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'READY',
    "statusNote" TEXT NOT NULL DEFAULT '',
    "pages" INTEGER NOT NULL DEFAULT 1,
    "page" INTEGER NOT NULL DEFAULT 1,
    "widthPx" INTEGER NOT NULL DEFAULT 0,
    "heightPx" INTEGER NOT NULL DEFAULT 0,
    "approval" TEXT NOT NULL DEFAULT 'AUTO',
    "approvalNote" TEXT NOT NULL DEFAULT '',
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Artwork_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customization" (
    "id" TEXT NOT NULL,
    "userId" INTEGER,
    "productSlug" TEXT NOT NULL,
    "sizeLabel" TEXT NOT NULL,
    "colourKey" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "ink" TEXT NOT NULL,
    "artworkId" TEXT,
    "text1" TEXT NOT NULL DEFAULT '',
    "text2" TEXT NOT NULL DEFAULT '',
    "font" TEXT NOT NULL DEFAULT '',
    "bold" BOOLEAN NOT NULL DEFAULT false,
    "textCase" TEXT NOT NULL DEFAULT 'ORIGINAL',
    "printWmm" DOUBLE PRECISION NOT NULL,
    "printHmm" DOUBLE PRECISION NOT NULL,
    "position" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Customization_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Artwork_userId_idx" ON "Artwork"("userId");

-- CreateIndex
CREATE INDEX "Customization_userId_idx" ON "Customization"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CartItem_cartId_slug_sizeLabel_colourKey_custom_customId_key" ON "CartItem"("cartId", "slug", "sizeLabel", "colourKey", "custom", "customId");

-- AddForeignKey
ALTER TABLE "Customization" ADD CONSTRAINT "Customization_artworkId_fkey" FOREIGN KEY ("artworkId") REFERENCES "Artwork"("id") ON DELETE SET NULL ON UPDATE CASCADE;

