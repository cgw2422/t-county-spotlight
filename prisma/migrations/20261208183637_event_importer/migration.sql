-- CreateEnum
CREATE TYPE "EventImportMethod" AS ENUM ('CSV', 'JSON', 'API');

-- CreateEnum
CREATE TYPE "EventImportItemStatus" AS ENUM ('PENDING', 'APPROVED', 'MERGED', 'REJECTED');

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "importedAt" TIMESTAMP(3),
ADD COLUMN     "lastVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "officialUrl" TEXT,
ADD COLUMN     "postalCode" TEXT,
ADD COLUMN     "sourceUrl" TEXT;

-- CreateTable
CREATE TABLE "EventImportApiKey" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "createdById" TEXT,
    "lastUsedAt" TIMESTAMP(3),
    "lastUsedIp" TEXT,
    "requestCount" INTEGER NOT NULL DEFAULT 0,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventImportApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventImportBatch" (
    "id" TEXT NOT NULL,
    "method" "EventImportMethod" NOT NULL,
    "sourceName" TEXT,
    "sourceInfo" JSONB,
    "apiKeyId" TEXT,
    "createdById" TEXT,
    "idempotencyKey" TEXT,
    "requestHash" TEXT,
    "response" JSONB,
    "submitted" INTEGER NOT NULL DEFAULT 0,
    "imported" INTEGER NOT NULL DEFAULT 0,
    "duplicates" INTEGER NOT NULL DEFAULT 0,
    "invalid" INTEGER NOT NULL DEFAULT 0,
    "needsReview" INTEGER NOT NULL DEFAULT 0,
    "errors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventImportItem" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "externalId" TEXT,
    "raw" JSONB NOT NULL,
    "data" JSONB NOT NULL,
    "title" TEXT NOT NULL,
    "startAt" TIMESTAMP(3),
    "city" TEXT,
    "outsideCounty" BOOLEAN NOT NULL DEFAULT false,
    "categoryId" TEXT,
    "sourceUrl" TEXT,
    "flag" TEXT NOT NULL,
    "errors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "warnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "duplicate" JSONB,
    "duplicateEventId" TEXT,
    "duplicateItemId" TEXT,
    "status" "EventImportItemStatus" NOT NULL DEFAULT 'PENDING',
    "eventId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventImportItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventImportApiKey_prefix_key" ON "EventImportApiKey"("prefix");

-- CreateIndex
CREATE UNIQUE INDEX "EventImportApiKey_keyHash_key" ON "EventImportApiKey"("keyHash");

-- CreateIndex
CREATE INDEX "EventImportBatch_createdAt_idx" ON "EventImportBatch"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EventImportBatch_apiKeyId_idempotencyKey_key" ON "EventImportBatch"("apiKeyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "EventImportItem_status_flag_idx" ON "EventImportItem"("status", "flag");

-- CreateIndex
CREATE INDEX "EventImportItem_batchId_idx" ON "EventImportItem"("batchId");

-- CreateIndex
CREATE INDEX "EventImportItem_externalId_idx" ON "EventImportItem"("externalId");

-- CreateIndex
CREATE INDEX "EventImportItem_sourceUrl_idx" ON "EventImportItem"("sourceUrl");

-- CreateIndex
CREATE INDEX "Event_sourceUrl_idx" ON "Event"("sourceUrl");

-- AddForeignKey
ALTER TABLE "EventImportApiKey" ADD CONSTRAINT "EventImportApiKey_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventImportBatch" ADD CONSTRAINT "EventImportBatch_apiKeyId_fkey" FOREIGN KEY ("apiKeyId") REFERENCES "EventImportApiKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventImportBatch" ADD CONSTRAINT "EventImportBatch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventImportItem" ADD CONSTRAINT "EventImportItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "EventImportBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventImportItem" ADD CONSTRAINT "EventImportItem_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventImportItem" ADD CONSTRAINT "EventImportItem_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
