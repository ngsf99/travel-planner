CREATE TABLE "trip_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"kind" text DEFAULT 'expense' NOT NULL,
	"day_number" integer,
	"label" text NOT NULL,
	"category" text DEFAULT 'other' NOT NULL,
	"amount" double precision NOT NULL,
	"currency" text NOT NULL,
	"activity_id" uuid,
	"paid_by" text NOT NULL,
	"shares" jsonb NOT NULL,
	"method" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trip_bookings" ADD COLUMN "paid_by" text;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "traveler_names" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_expenses" ADD CONSTRAINT "trip_expenses_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_expenses_trip_idx" ON "trip_expenses" USING btree ("trip_id","day_number");