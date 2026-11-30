-- CreateTable
CREATE TABLE "SponsorshipResource" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "path" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "inquiriesEnabled" BOOLEAN NOT NULL DEFAULT true,
    "ctaHeadline" TEXT,
    "ctaDescription" TEXT,
    "ctaButton" TEXT,
    "periodType" TEXT NOT NULL DEFAULT 'year_round',
    "seasonStart" TEXT,
    "seasonEnd" TEXT,
    "theme" TEXT NOT NULL DEFAULT 'light',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SponsorshipResource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SponsorshipLevel" (
    "id" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "displayStyle" TEXT NOT NULL DEFAULT 'supporting',
    "publicLabel" TEXT,
    "maxSponsors" INTEGER NOT NULL DEFAULT 1,
    "priceCents" INTEGER,
    "pricingNote" TEXT,
    "showDescription" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SponsorshipLevel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sponsor" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "businessId" TEXT,
    "logoUrl" TEXT,
    "logoAlt" TEXT,
    "description" TEXT,
    "linkUrl" TEXT,
    "contactName" TEXT,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "internalNotes" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sponsor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SponsorshipAgreement" (
    "id" TEXT NOT NULL,
    "sponsorId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "levelId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "termType" TEXT NOT NULL DEFAULT 'custom',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "seasonYear" INTEGER,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "descriptionOverride" TEXT,
    "linkOverride" TEXT,
    "priceCents" INTEGER NOT NULL DEFAULT 0,
    "paymentStatus" TEXT NOT NULL DEFAULT 'unpaid',
    "paymentMethod" TEXT,
    "paymentProvider" TEXT NOT NULL DEFAULT 'manual',
    "externalPaymentRef" TEXT,
    "notes" TEXT,
    "renewedFromId" TEXT,
    "expiryNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SponsorshipAgreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SponsorshipPayment" (
    "id" TEXT NOT NULL,
    "agreementId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'manual',
    "reference" TEXT,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SponsorshipPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SponsorshipBenefit" (
    "id" TEXT NOT NULL,
    "agreementId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "promised" INTEGER NOT NULL DEFAULT 1,
    "completed" INTEGER NOT NULL DEFAULT 0,
    "dueDate" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SponsorshipBenefit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SponsorshipInquiry" (
    "id" TEXT NOT NULL,
    "resourceId" TEXT,
    "levelId" TEXT,
    "businessName" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "website" TEXT,
    "message" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "source" TEXT NOT NULL DEFAULT 'form',
    "followUpAt" TIMESTAMP(3),
    "notes" TEXT,
    "sponsorId" TEXT,
    "agreementId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SponsorshipInquiry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SponsorshipInquiryActivity" (
    "id" TEXT NOT NULL,
    "inquiryId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SponsorshipInquiryActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SponsorshipStat" (
    "id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "resourceKey" TEXT NOT NULL,
    "agreementId" TEXT,
    "agreementKey" TEXT NOT NULL DEFAULT '',
    "pageViews" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SponsorshipStat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SponsorshipVisit" (
    "day" DATE NOT NULL,
    "resourceKey" TEXT NOT NULL,
    "visitorHash" TEXT NOT NULL,

    CONSTRAINT "SponsorshipVisit_pkey" PRIMARY KEY ("day","resourceKey","visitorHash")
);

-- CreateIndex
CREATE UNIQUE INDEX "SponsorshipResource_key_key" ON "SponsorshipResource"("key");

-- CreateIndex
CREATE INDEX "Sponsor_name_idx" ON "Sponsor"("name");

-- CreateIndex
CREATE INDEX "SponsorshipAgreement_resourceId_status_idx" ON "SponsorshipAgreement"("resourceId", "status");

-- CreateIndex
CREATE INDEX "SponsorshipAgreement_endsAt_idx" ON "SponsorshipAgreement"("endsAt");

-- CreateIndex
CREATE INDEX "SponsorshipInquiry_status_createdAt_idx" ON "SponsorshipInquiry"("status", "createdAt");

-- CreateIndex
CREATE INDEX "SponsorshipInquiry_followUpAt_idx" ON "SponsorshipInquiry"("followUpAt");

-- CreateIndex
CREATE INDEX "SponsorshipStat_agreementId_day_idx" ON "SponsorshipStat"("agreementId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "SponsorshipStat_day_resourceKey_agreementKey_key" ON "SponsorshipStat"("day", "resourceKey", "agreementKey");

-- AddForeignKey
ALTER TABLE "SponsorshipLevel" ADD CONSTRAINT "SponsorshipLevel_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "SponsorshipResource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sponsor" ADD CONSTRAINT "Sponsor_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorshipAgreement" ADD CONSTRAINT "SponsorshipAgreement_sponsorId_fkey" FOREIGN KEY ("sponsorId") REFERENCES "Sponsor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorshipAgreement" ADD CONSTRAINT "SponsorshipAgreement_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "SponsorshipResource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorshipAgreement" ADD CONSTRAINT "SponsorshipAgreement_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "SponsorshipLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorshipAgreement" ADD CONSTRAINT "SponsorshipAgreement_renewedFromId_fkey" FOREIGN KEY ("renewedFromId") REFERENCES "SponsorshipAgreement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorshipPayment" ADD CONSTRAINT "SponsorshipPayment_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "SponsorshipAgreement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorshipBenefit" ADD CONSTRAINT "SponsorshipBenefit_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "SponsorshipAgreement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorshipInquiry" ADD CONSTRAINT "SponsorshipInquiry_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "SponsorshipResource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorshipInquiry" ADD CONSTRAINT "SponsorshipInquiry_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "SponsorshipLevel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorshipInquiry" ADD CONSTRAINT "SponsorshipInquiry_sponsorId_fkey" FOREIGN KEY ("sponsorId") REFERENCES "Sponsor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorshipInquiryActivity" ADD CONSTRAINT "SponsorshipInquiryActivity_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "SponsorshipInquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorshipStat" ADD CONSTRAINT "SponsorshipStat_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "SponsorshipAgreement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
