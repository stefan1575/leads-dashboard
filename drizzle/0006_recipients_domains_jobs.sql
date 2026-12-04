CREATE TABLE "domains" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" integer NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"owner" text DEFAULT '' NOT NULL,
	"dns" text DEFAULT '' NOT NULL,
	"mail" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "global_recipients_off" (
	"client_id" integer NOT NULL,
	"recipient_id" integer NOT NULL,
	CONSTRAINT "global_recipients_off_client_id_recipient_id_pk" PRIMARY KEY("client_id","recipient_id")
);
--> statement-breakpoint
CREATE TABLE "jobs_systems" (
	"client_id" integer PRIMARY KEY NOT NULL,
	"system" text DEFAULT '' NOT NULL,
	"access" text DEFAULT '' NOT NULL,
	"key" text,
	"key_set_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "recipients" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" integer,
	"name" text NOT NULL,
	"channel" text NOT NULL,
	"address" text NOT NULL,
	"kinds" text[] NOT NULL,
	"on" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "setup_history" ALTER COLUMN "client_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "setup_history" ADD COLUMN "item" text;--> statement-breakpoint
ALTER TABLE "domains" ADD CONSTRAINT "domains_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "global_recipients_off" ADD CONSTRAINT "global_recipients_off_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "global_recipients_off" ADD CONSTRAINT "global_recipients_off_recipient_id_recipients_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."recipients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs_systems" ADD CONSTRAINT "jobs_systems_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipients" ADD CONSTRAINT "recipients_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "domains_client_name" ON "domains" USING btree ("client_id","name");