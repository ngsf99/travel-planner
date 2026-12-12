CREATE TABLE "place_videos" (
	"place_id" text NOT NULL,
	"language" text NOT NULL,
	"videos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "place_videos_place_id_language_pk" PRIMARY KEY("place_id","language")
);
--> statement-breakpoint
ALTER TABLE "place_videos" ADD CONSTRAINT "place_videos_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE cascade ON UPDATE no action;