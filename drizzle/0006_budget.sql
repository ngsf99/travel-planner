CREATE TABLE "cost_parses" (
	"destination" text NOT NULL,
	"text" text NOT NULL,
	"parsed" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cost_parses_destination_text_pk" PRIMARY KEY("destination","text")
);
--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "budget_amount" double precision;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "budget_currency" text;