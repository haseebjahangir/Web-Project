-- A provider can withdraw everything that is left ("All gone") before anyone
-- reserved it, which brings quantityTotal to 0. Allow that.
ALTER TABLE "FoodListing" DROP CONSTRAINT "listing_quantities_non_negative";
ALTER TABLE "FoodListing"
  ADD CONSTRAINT "listing_quantities_non_negative" CHECK (
    "quantityAvailable" >= 0 AND "quantityReserved" >= 0 AND
    "quantityCollected" >= 0 AND "quantityExpired" >= 0 AND "quantityTotal" >= 0
  );
