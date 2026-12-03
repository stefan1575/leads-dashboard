-- Nothing received is lost: the database refuses to change or delete a stored
-- delivery or a copied recording, whoever asks.
CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is kept exactly as received: % is refused', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER deliveries_are_kept BEFORE UPDATE OR DELETE ON deliveries
  FOR EACH ROW EXECUTE FUNCTION refuse_change();
--> statement-breakpoint
CREATE TRIGGER deliveries_are_not_emptied BEFORE TRUNCATE ON deliveries
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();
--> statement-breakpoint
CREATE TRIGGER recordings_are_kept BEFORE UPDATE OR DELETE ON recordings
  FOR EACH ROW EXECUTE FUNCTION refuse_change();
--> statement-breakpoint
CREATE TRIGGER recordings_are_not_emptied BEFORE TRUNCATE ON recordings
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();
