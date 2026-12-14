-- Design decisions of 14 Dec 2026 (docs/DECISIONS.md):
--  * every listing is a free DONATION or a discounted RESCUE_DEAL
--  * recurring templates post DRAFT listings the provider confirms
--  * 3 no-shows in 30 days block reserving for 7 days
--  * a handover completes only when both sides confirm
-- Written by hand so existing rows are converted, never dropped.

-- Listing type and price
CREATE TYPE "ListingMode" AS ENUM ('DONATION', 'RESCUE_DEAL');
ALTER TABLE "FoodListing"
  ADD COLUMN "mode" "ListingMode" NOT NULL DEFAULT 'DONATION',
  ADD COLUMN "price" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "originalPrice" INTEGER,
  ADD COLUMN "windowClosed" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "rescue_deal_half_price" CHECK (
    "mode" = 'DONATION' OR ("price" > 0 AND "originalPrice" > 0 AND "price" * 2 <= "originalPrice")
  );
ALTER TABLE "SurplusSchedule"
  ADD COLUMN "mode" "ListingMode" NOT NULL DEFAULT 'DONATION',
  ADD COLUMN "price" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "originalPrice" INTEGER;

-- Drafts (posted by templates, never public until the provider publishes)
ALTER TYPE "ListingStatus" ADD VALUE 'DRAFT';

-- Categories become plain text labels so new ones need no migration
ALTER TABLE "FoodListing" ALTER COLUMN "category" TYPE TEXT USING (
  CASE "category"::text
    WHEN 'COOKED_MEAL' THEN 'Cooked meals' WHEN 'BAKERY' THEN 'Bakery'
    WHEN 'PRODUCE' THEN 'Fruit & vegetables' WHEN 'DAIRY' THEN 'Dairy'
    WHEN 'PACKAGED' THEN 'Packaged food' WHEN 'BEVERAGES' THEN 'Drinks'
    ELSE 'Other' END);
ALTER TABLE "SurplusSchedule" ALTER COLUMN "category" TYPE TEXT USING (
  CASE "category"::text
    WHEN 'COOKED_MEAL' THEN 'Cooked meals' WHEN 'BAKERY' THEN 'Bakery'
    WHEN 'PRODUCE' THEN 'Fruit & vegetables' WHEN 'DAIRY' THEN 'Dairy'
    WHEN 'PACKAGED' THEN 'Packaged food' WHEN 'BEVERAGES' THEN 'Drinks'
    ELSE 'Other' END);
DROP TYPE "FoodCategory";

-- Strike block
ALTER TABLE "User" ADD COLUMN "blockedUntil" TIMESTAMPTZ(3);

-- Handover timestamps
ALTER TABLE "Reservation"
  ADD COLUMN "confirmedAt" TIMESTAMPTZ(3),
  ADD COLUMN "collectedAt" TIMESTAMPTZ(3);

-- Report vocabulary
ALTER TYPE "ReportType" RENAME VALUE 'UNSAFE' TO 'SPOILED';
ALTER TABLE "FeedbackReport" ADD COLUMN "note" TEXT;
