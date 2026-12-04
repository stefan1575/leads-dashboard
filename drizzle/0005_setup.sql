CREATE TABLE "number_setup" (
	"client_id" integer NOT NULL,
	"number_id" text NOT NULL,
	"shown_where" text[] DEFAULT '{}'::text[] NOT NULL,
	"rings_to" text DEFAULT '' NOT NULL,
	CONSTRAINT "number_setup_client_id_number_id_pk" PRIMARY KEY("client_id","number_id")
);
--> statement-breakpoint
CREATE TABLE "setup_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" integer NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"by" integer,
	"field" text NOT NULL,
	"number_id" text,
	"number" text,
	"before" jsonb,
	"after" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "trade" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "service_area" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "sites" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "owner_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "number_setup" ADD CONSTRAINT "number_setup_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setup_history" ADD CONSTRAINT "setup_history_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setup_history" ADD CONSTRAINT "setup_history_by_staff_id_fk" FOREIGN KEY ("by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "setup_history_client" ON "setup_history" USING btree ("client_id","at");--> statement-breakpoint
-- A client's history is kept as it was written: the database refuses to
-- change, delete or empty a row of it, whoever asks.
CREATE FUNCTION refuse_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% keeps every change as it was made: % is refused', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER setup_history_is_kept BEFORE UPDATE OR DELETE ON setup_history
  FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
--> statement-breakpoint
CREATE TRIGGER setup_history_is_not_emptied BEFORE TRUNCATE ON setup_history
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_history_change();
