-- Homepage "Featured Local Businesses" control (additive; existing listings default to "auto").
ALTER TABLE "Business" ADD COLUMN "homepageFeature" TEXT NOT NULL DEFAULT 'auto';
