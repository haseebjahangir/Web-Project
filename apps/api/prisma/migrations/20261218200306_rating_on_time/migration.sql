-- AlterTable
ALTER TABLE "FoodProvider" ADD COLUMN     "ratingOnTime" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ratingTimed" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Rating" ADD COLUMN     "onTime" BOOLEAN;
