-- Add a unique, shareable read-only token to each société so they can view
-- their own rotations without a Supabase account.

ALTER TABLE "pointage"."societes"
  ADD COLUMN "token_transparence" UUID DEFAULT gen_random_uuid();

-- Back-fill existing rows so none start with NULL
UPDATE "pointage"."societes"
  SET "token_transparence" = gen_random_uuid()
  WHERE "token_transparence" IS NULL;

CREATE UNIQUE INDEX "societes_token_transparence_key"
  ON "pointage"."societes" ("token_transparence");
