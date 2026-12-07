-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "convertedToOrganizationId" TEXT;

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "convertedToBusinessId" TEXT,
ADD COLUMN     "photos" JSONB;

-- CreateTable
CREATE TABLE "ListingConversion" (
    "id" TEXT NOT NULL,
    "fromType" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toType" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "adminId" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListingConversion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ListingConversion_fromId_idx" ON "ListingConversion"("fromId");

-- CreateIndex
CREATE INDEX "ListingConversion_toId_idx" ON "ListingConversion"("toId");

-- CreateIndex
CREATE INDEX "ListingConversion_createdAt_idx" ON "ListingConversion"("createdAt");
