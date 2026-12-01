-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "advertisingInterest" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "advertisingInterestUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "advertisingInterestUpdatedById" TEXT;
