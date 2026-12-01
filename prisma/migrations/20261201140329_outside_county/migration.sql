-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "outsideCounty" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "state" TEXT;

-- AlterTable
ALTER TABLE "LightDisplay" ADD COLUMN     "outsideCounty" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "state" TEXT;
