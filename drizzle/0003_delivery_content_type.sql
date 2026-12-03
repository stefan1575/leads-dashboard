-- Each delivery keeps the Content-Type it came with, so a recording can be copied from its delivery.
ALTER TABLE "deliveries" ADD COLUMN "content_type" text;
