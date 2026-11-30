CREATE TABLE "travel_legs" (
	"from_place_id" text NOT NULL,
	"to_place_id" text NOT NULL,
	"mode" text NOT NULL,
	"duration_seconds" integer,
	"distance_meters" integer,
	"polyline" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "travel_legs_from_place_id_to_place_id_mode_pk" PRIMARY KEY("from_place_id","to_place_id","mode")
);
--> statement-breakpoint
ALTER TABLE "travel_legs" ADD CONSTRAINT "travel_legs_from_place_id_places_id_fk" FOREIGN KEY ("from_place_id") REFERENCES "public"."places"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_legs" ADD CONSTRAINT "travel_legs_to_place_id_places_id_fk" FOREIGN KEY ("to_place_id") REFERENCES "public"."places"("id") ON DELETE cascade ON UPDATE no action;