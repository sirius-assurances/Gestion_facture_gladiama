import { createClient as createSupabaseServerClient } from "@/lib/supabase/server";

export type UserRole = "dg" | "pointeur" | "facturation";

/**
 * The role lives in Supabase's own app_metadata (set via the Admin API —
 * see scripts/set-user-role.ts), separate from lib/auth/allowed-users.ts'
 * allowlist. The allowlist decides who can log in at all; this decides
 * which space (facturation / pointage pointeur / pointage DG) they land in.
 * Unset defaults to "facturation" so the existing users (who predate this
 * module) keep working exactly as before.
 */
export async function getUserRole(): Promise<UserRole | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  return (user.app_metadata?.role as UserRole | undefined) ?? "facturation";
}

export async function requireRole(allowedRoles: UserRole[]): Promise<UserRole> {
  const role = await getUserRole();
  if (!role || !allowedRoles.includes(role)) throw new Error("Accès non autorisé.");
  return role;
}
