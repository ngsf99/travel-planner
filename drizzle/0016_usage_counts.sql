CREATE TABLE "api_usage" (
	"day" text NOT NULL,
	"key" text NOT NULL,
	"scope" text DEFAULT '' NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "api_usage_day_key_scope_pk" PRIMARY KEY("day","key","scope")
);
