-- Append-only hash-chained audit trail for every privileged action in
-- app/actions/users.ts (create/adopt/role_change/deactivate/reactivate/
-- delete/password_reset). See the UserAuditEvent model doc in
-- prisma/schema.prisma for the chain semantics.
CREATE TABLE "facturation"."user_audit_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "action" TEXT NOT NULL,
    "actor_email" TEXT NOT NULL,
    "target_email" TEXT NOT NULL,
    "target_role" TEXT,
    "before_role" TEXT,
    "target_actif" BOOLEAN,
    "before_actif" BOOLEAN,
    "prev_hash" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "user_audit_events_created_at_idx" ON "facturation"."user_audit_events"("created_at");

-- Grant INSERT + SELECT, but NEVER UPDATE/DELETE: the runtime role
-- (facturation_app) must be unable to rewrite or remove a past event, so
-- even an application-level compromise can only append. Admins with a
-- stronger role (postgres) can still prune for retention policy if needed.
GRANT SELECT, INSERT ON "facturation"."user_audit_events" TO facturation_app;
