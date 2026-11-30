-- Claude transit estimates were dropped; remove them before the column goes so they never show as real routes.
DELETE FROM "travel_legs" WHERE "source" = 'estimate';--> statement-breakpoint
ALTER TABLE "travel_legs" DROP COLUMN "source";
