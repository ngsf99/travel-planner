CREATE TABLE "trip_bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"item_key" text NOT NULL,
	"label" text NOT NULL,
	"amount" double precision NOT NULL,
	"currency" text NOT NULL,
	"per" text NOT NULL,
	"unit" text DEFAULT 'trip' NOT NULL,
	"paid_status" text DEFAULT 'none' NOT NULL,
	"paid_amount" double precision DEFAULT 0 NOT NULL,
	"due_date" date,
	"pay_at" text,
	"method" text,
	"confirmation" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_bookings_item_unique" UNIQUE("trip_id","item_key")
);
--> statement-breakpoint
ALTER TABLE "trip_bookings" ADD CONSTRAINT "trip_bookings_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;