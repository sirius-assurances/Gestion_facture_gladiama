import { createClient as createSupabaseServerClient } from "@/lib/supabase/server";
import { isUserEmailAllowed } from "@/lib/auth/allowed-users";

export type UserRole = "dg" | "pointeur" | "facturation";

/**
 * The role lives in Supabase's own app_metadata (set via the Admin API —
 * see scripts/set-user-role.ts and app/actions/users.ts), separate from
 * lib/auth/allowed-users.ts' allowlist. The allowlist decides who can log
 * in at all; this decides which space (facturation / pointeur / DG) they
 * land in. Unset defaults to "facturation" so the existing users (who
 * predate this module) keep working exactly as before.
 */
export async function getUserRole(): Promise<UserRole | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  return (user.app_metadata?.role as UserRole | undefined) ?? "facturation";
}

/**
 * Enforces both the allowlist AND the role at the Server Action boundary
 * — proxy.ts also checks the allowlist on each navigation, but a JWT that
 * is still unexpired lets a disabled account hit server actions directly
 * if we rely on the proxy alone. Doing both here closes that window.
 */
export async function requireRole(allowedRoles: UserRole[]): Promise<UserRole> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Accès non autorisé.");
  if (!(await isUserEmailAllowed(user.email))) throw new Error("Accès non autorisé.");
  const role = ((user.app_metadata?.role as UserRole | undefined) ?? "facturation");
  if (!allowedRoles.includes(role)) throw new Error("Accès non autorisé.");
  return role;
}
