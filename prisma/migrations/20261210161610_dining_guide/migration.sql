-- AlterTable
ALTER TABLE "Promotion" ADD COLUMN     "adultPurchaseNote" TEXT,
ADD COLUMN     "adultPurchaseRequired" BOOLEAN,
ADD COLUMN     "daysOfWeek" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "diningCategory" TEXT,
ADD COLUMN     "endTime" TEXT,
ADD COLUMN     "excludedDates" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "holidayExclusions" TEXT,
ADD COLUMN     "isFree" BOOLEAN,
ADD COLUMN     "kidsPerAdult" INTEGER,
ADD COLUMN     "lastVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "maxAge" INTEGER,
ADD COLUMN     "minAge" INTEGER,
ADD COLUMN     "priceText" TEXT,
ADD COLUMN     "recurring" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reverifyDays" INTEGER,
ADD COLUMN     "serviceRestriction" TEXT,
ADD COLUMN     "sourceType" TEXT,
ADD COLUMN     "sourceUrl" TEXT,
ADD COLUMN     "startTime" TEXT,
ADD COLUMN     "verificationMethod" TEXT,
ADD COLUMN     "verificationStatus" TEXT NOT NULL DEFAULT 'unverified';

-- CreateTable
CREATE TABLE "DiningProfile" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "cuisines" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "restaurantType" TEXT,
    "priceLevel" INTEGER,
    "meals" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "dineIn" BOOLEAN,
    "takeout" BOOLEAN,
    "delivery" BOOLEAN,
    "outdoorSeating" BOOLEAN,
    "familyFriendly" BOOLEAN,
    "dateNight" BOOLEAN,
    "quickBite" BOOLEAN,
    "locallyOwned" BOOLEAN,
    "chainName" TEXT,
    "summary" TEXT,
    "popularItems" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "schedule" JSONB,
    "hoursSource" TEXT,
    "hoursVerifiedAt" TIMESTAMP(3),
    "operatingStatus" TEXT NOT NULL DEFAULT 'unknown',
    "closureNote" TEXT,
    "reopensOn" TEXT,
    "pickerEligible" BOOLEAN NOT NULL DEFAULT true,
    "pickerNote" TEXT,
    "countyCheck" TEXT NOT NULL DEFAULT 'unknown',
    "countyCheckNote" TEXT,
    "sources" JSONB,
    "verificationStatus" TEXT NOT NULL DEFAULT 'unverified',
    "lastVerifiedAt" TIMESTAMP(3),
    "conflicts" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiningProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiningImportRun" (
    "id" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "label" TEXT,
    "params" JSONB,
    "estimatedCostCents" INTEGER,
    "actualCostCents" INTEGER,
    "apifyRunId" TEXT,
    "apifyDatasetId" TEXT,
    "fileName" TEXT,
    "error" TEXT,
    "totalFound" INTEGER NOT NULL DEFAULT 0,
    "staged" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "log" JSONB,
    "createdById" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiningImportRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiningImportCandidate" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "matchType" TEXT NOT NULL DEFAULT 'new',
    "businessId" TEXT,
    "matchReason" TEXT,
    "name" TEXT NOT NULL,
    "community" TEXT,
    "googlePlaceId" TEXT,
    "data" JSONB NOT NULL,
    "rating" DOUBLE PRECISION,
    "reviewCount" INTEGER,
    "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "conflicts" JSONB,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiningImportCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiningSubmission" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "businessId" TEXT,
    "restaurantName" TEXT,
    "community" TEXT,
    "details" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "name" TEXT,
    "email" TEXT,
    "userId" TEXT,
    "origin" TEXT NOT NULL DEFAULT 'public',
    "status" TEXT NOT NULL DEFAULT 'open',
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "staffNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiningSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiningReport" (
    "id" TEXT NOT NULL,
    "promotionId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "email" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiningReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DiningProfile_businessId_key" ON "DiningProfile"("businessId");

-- CreateIndex
CREATE INDEX "DiningProfile_operatingStatus_pickerEligible_idx" ON "DiningProfile"("operatingStatus", "pickerEligible");

-- CreateIndex
CREATE INDEX "DiningImportRun_status_createdAt_idx" ON "DiningImportRun"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DiningImportCandidate_status_createdAt_idx" ON "DiningImportCandidate"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DiningImportCandidate_googlePlaceId_idx" ON "DiningImportCandidate"("googlePlaceId");

-- CreateIndex
CREATE INDEX "DiningSubmission_status_createdAt_idx" ON "DiningSubmission"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DiningReport_status_createdAt_idx" ON "DiningReport"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Promotion_diningCategory_status_idx" ON "Promotion"("diningCategory", "status");

-- AddForeignKey
ALTER TABLE "DiningProfile" ADD CONSTRAINT "DiningProfile_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiningImportCandidate" ADD CONSTRAINT "DiningImportCandidate_runId_fkey" FOREIGN KEY ("runId") REFERENCES "DiningImportRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiningImportCandidate" ADD CONSTRAINT "DiningImportCandidate_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiningSubmission" ADD CONSTRAINT "DiningSubmission_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiningReport" ADD CONSTRAINT "DiningReport_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "Promotion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
