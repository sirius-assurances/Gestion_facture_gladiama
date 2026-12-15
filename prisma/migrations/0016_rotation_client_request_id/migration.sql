-- Idempotency key for rotations. A rotation re-sent after a lost response
-- (dropped reply, tab closed mid-sync, offline requeue of a request that had
-- actually reached the server) carries the same client_request_id, so the
-- unique index makes the second insert collapse onto the first instead of
-- billing the same trip twice. Existing rows stay NULL; Postgres treats NULLs
-- as distinct, so the unique index allows any number of them.
ALTER TABLE pointage."rotations" ADD COLUMN "client_request_id" UUID;
CREATE UNIQUE INDEX "rotations_client_request_id_key" ON pointage."rotations"("client_request_id");
