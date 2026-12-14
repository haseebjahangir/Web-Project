-- Admins can clear a user's strikes; only no-shows after this time count.
ALTER TABLE "User" ADD COLUMN "strikesClearedAt" TIMESTAMPTZ(3);
