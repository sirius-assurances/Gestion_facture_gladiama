-- Add an optional free-text reference field to Invoice so a specific
-- project, market or contract reference can be noted per-invoice,
-- independently of the client-level projectName.
ALTER TABLE facturation."Invoice" ADD COLUMN "reference" TEXT;
