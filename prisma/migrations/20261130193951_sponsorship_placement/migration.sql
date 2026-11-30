-- AlterTable
ALTER TABLE "SponsorshipResource" ADD COLUMN     "ctaPlacement" TEXT NOT NULL DEFAULT 'auto',
ADD COLUMN     "presentingPlacement" TEXT NOT NULL DEFAULT 'below_header',
ADD COLUMN     "supportingPlacement" TEXT NOT NULL DEFAULT 'bottom';
