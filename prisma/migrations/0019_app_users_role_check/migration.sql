-- Defence in depth: the application layer already parses role with a
-- zod enum before writing, but a stray write path (SQL console, a
-- future action that forgets zod) should not be able to insert "admin"
-- or an empty string. Same spirit as the lower-case normalisation done
-- in the app: enforce it at the schema level too.
ALTER TABLE "facturation"."app_users"
  ADD CONSTRAINT "app_users_role_check" CHECK ("role" IN ('dg', 'pointeur', 'facturation'));

ALTER TABLE "facturation"."app_users"
  ADD CONSTRAINT "app_users_email_lowercase_check" CHECK ("email" = lower(btrim("email")));
