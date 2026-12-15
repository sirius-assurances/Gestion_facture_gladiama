-- The login allowlist + global role, managed from Suivi > Utilisateurs
-- (see app/actions/users.ts) instead of the ALLOWED_USER_EMAILS env var
-- plus a manual Supabase Admin API call. See the AppUser model doc comment
-- in prisma/schema.prisma for how it relates to pointage.Pointeur.
CREATE TABLE "facturation"."app_users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "supabase_user_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_users_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "app_users_email_key" ON "facturation"."app_users"("email");
CREATE UNIQUE INDEX "app_users_supabase_user_id_key" ON "facturation"."app_users"("supabase_user_id");

-- New tables in the "facturation" schema are not covered by a default
-- privileges rule (unlike "pointage", see migration 0011) — facturation_app
-- (the role the app connects as) needs an explicit grant, same as
-- migration 0008 for OAuthAccount.
GRANT SELECT, INSERT, UPDATE, DELETE ON "facturation"."app_users" TO facturation_app;
