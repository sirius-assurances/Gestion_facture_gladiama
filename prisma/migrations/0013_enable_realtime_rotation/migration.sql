-- Enable Supabase Realtime on the rotation table so the DG dashboard
-- receives live INSERT events instead of relying solely on polling.
ALTER PUBLICATION supabase_realtime ADD TABLE pointage.rotations;
