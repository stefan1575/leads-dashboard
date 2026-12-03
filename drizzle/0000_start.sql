CREATE TABLE "deliveries" (
	"id" serial PRIMARY KEY NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"channel" text NOT NULL,
	"request" text NOT NULL,
	"http_status" integer,
	"signature" text,
	"body" "bytea" NOT NULL,
	"content_type" text,
	"accepted" boolean NOT NULL,
	"refusal" text
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"company_id" text NOT NULL,
	"tracking_number" text NOT NULL,
	"source" text NOT NULL,
	"contact_number" text NOT NULL,
	"contact_name" text,
	"direction" text NOT NULL,
	"status" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"duration_seconds" integer,
	"has_recording" boolean NOT NULL,
	"body" text,
	"delivery_id" integer NOT NULL,
	"channel" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recordings" (
	"call_id" text PRIMARY KEY NOT NULL,
	"delivery_id" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_delivery_id_deliveries_id_fk" FOREIGN KEY ("delivery_id") REFERENCES "public"."deliveries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_delivery_id_deliveries_id_fk" FOREIGN KEY ("delivery_id") REFERENCES "public"."deliveries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deliveries_received_at" ON "deliveries" USING btree ("received_at");--> statement-breakpoint
CREATE INDEX "messages_occurred_at" ON "messages" USING btree ("occurred_at");