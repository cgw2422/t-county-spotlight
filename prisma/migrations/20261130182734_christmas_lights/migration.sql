-- AlterEnum
ALTER TYPE "SavedType" ADD VALUE 'LIGHT_DISPLAY';

-- CreateTable
CREATE TABLE "LightDisplay" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "community" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "pinManual" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT NOT NULL,
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "hours" TEXT,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "admission" TEXT NOT NULL DEFAULT 'free',
    "admissionDetails" TEXT,
    "radioFrequency" TEXT,
    "website" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "season" INTEGER NOT NULL,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "origin" TEXT NOT NULL DEFAULT 'admin',
    "submitterEmail" TEXT,
    "relationship" TEXT NOT NULL DEFAULT 'admin',
    "permissionStatus" TEXT NOT NULL DEFAULT 'unverified',
    "verifiedAt" TIMESTAMP(3),
    "verifiedSeason" INTEGER,
    "adminNotes" TEXT,
    "rejectionReason" TEXT,
    "loveCount" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LightDisplay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LightLove" (
    "id" TEXT NOT NULL,
    "displayId" TEXT NOT NULL,
    "voterKey" TEXT NOT NULL,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LightLove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LightTour" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'My Tour',
    "stopIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LightTour_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LightSponsor" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "logoUrl" TEXT,
    "url" TEXT,
    "tier" TEXT NOT NULL DEFAULT 'supporting',
    "position" TEXT NOT NULL DEFAULT 'footer',
    "tagline" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "season" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LightSponsor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LightReport" (
    "id" TEXT NOT NULL,
    "displayId" TEXT,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "email" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LightReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LightDisplay_slug_key" ON "LightDisplay"("slug");

-- CreateIndex
CREATE INDEX "LightDisplay_status_season_idx" ON "LightDisplay"("status", "season");

-- CreateIndex
CREATE INDEX "LightDisplay_community_idx" ON "LightDisplay"("community");

-- CreateIndex
CREATE INDEX "LightDisplay_category_idx" ON "LightDisplay"("category");

-- CreateIndex
CREATE INDEX "LightLove_createdAt_idx" ON "LightLove"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LightLove_displayId_voterKey_key" ON "LightLove"("displayId", "voterKey");

-- CreateIndex
CREATE UNIQUE INDEX "LightTour_userId_season_key" ON "LightTour"("userId", "season");

-- CreateIndex
CREATE INDEX "LightReport_status_createdAt_idx" ON "LightReport"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "LightLove" ADD CONSTRAINT "LightLove_displayId_fkey" FOREIGN KEY ("displayId") REFERENCES "LightDisplay"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LightTour" ADD CONSTRAINT "LightTour_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LightReport" ADD CONSTRAINT "LightReport_displayId_fkey" FOREIGN KEY ("displayId") REFERENCES "LightDisplay"("id") ON DELETE SET NULL ON UPDATE CASCADE;
