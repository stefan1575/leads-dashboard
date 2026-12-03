-- A delivery's body is kept as the bytes that came in, not as text decoded from them.
ALTER TABLE "deliveries" ALTER COLUMN "body" SET DATA TYPE bytea USING convert_to("body", 'UTF8');
