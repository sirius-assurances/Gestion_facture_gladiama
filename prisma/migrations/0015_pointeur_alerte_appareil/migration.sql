-- A pointeur's device binding is meant to be stable; a mismatch means
-- someone is trying to log a rotation from a second phone. Instead of just
-- rejecting the write, we record the attempt so the DG sees it without
-- having to be told by the pointeur.
ALTER TABLE pointage."pointeurs" ADD COLUMN "alerte_appareil_at" TIMESTAMP(3);
ALTER TABLE pointage."pointeurs" ADD COLUMN "alerte_appareil_info" TEXT;
