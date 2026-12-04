CREATE TABLE "health_changes" (
	"id" serial PRIMARY KEY NOT NULL,
	"part" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"from" text,
	"to" text NOT NULL,
	"message" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "health_parts" (
	"part" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"checked_at" timestamp with time zone,
	"message" text NOT NULL,
	"since" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "health_changes_at" ON "health_changes" USING btree ("at");