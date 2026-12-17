import { prisma } from "@/lib/prisma";

/**
 * Supabase Auth alone only proves "this is a real, confirmed account" — it
 * says nothing about who's allowed to use this app. If public sign-up is
 * ever left enabled on the Supabase project (the default for a new
 * project), anyone who signs up and confirms their email passes
 * `auth.getUser()` and reaches every client/invoice and the director's
 * connected mailbox. This is the second, independent check: the email must
 * be allowed by at least one of the two sources below, AND, if it has a
 * row in the admin-managed table, that row must still be active.
 *
 * Two sources:
 *  1. ALLOWED_USER_EMAILS (env var) — a fixed, redeploy-only list. Kept
 *     as a break-glass layer that doesn't depend on the database being up.
 *  2. The app_users table (see prisma/schema.prisma, managed from
 *     Suivi > Utilisateurs / app/actions/users.ts) — lets the DG add
 *     pointeurs and other accounts from the admin UI without touching
 *     Vercel env vars or redeploying.
 *
 * Deactivating a row in app_users must *block* the login immediately —
 * even for one of the three historical accounts also present in the env
 * var. So the table is checked FIRST: a matching row with actif=false is
 * a hard "no", regardless of the env list. Only when there is no such
 * row do we fall back to the env var or the empty-bootstrap default.
 *
 * Permissive only in development, when NEITHER source is configured:
 * the env var is unset AND app_users is still empty (a fresh/local
 * setup). In production this would mean any confirmed Supabase sign-up
 * walks in with the default facturation role, so we refuse — bootstrap
 * through the env var (one entry is enough) before shipping.
 */
export async function isUserEmailAllowed(email: string | null | undefined): Promise<boolean> {
  const raw = process.env.ALLOWED_USER_EMAILS?.trim();
  const envAllowed = raw
    ? raw.split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean)
    : null;

  if (!email) return false;
  const normalized = email.trim().toLowerCase();

  // The admin-managed source wins over the env var: `actif:false` blocks
  // even an email also present in ALLOWED_USER_EMAILS. Needed so the
  // "Actif" switch in Suivi > Utilisateurs actually disconnects the
  // three original accounts that live in both sources.
  const dbUser = await prisma.appUser.findUnique({ where: { email: normalized } });
  if (dbUser) return dbUser.actif;

  if (envAllowed) return envAllowed.includes(normalized);

  // Neither source names this email. Permissive only on a fresh install
  // (both sources empty) AND outside production, so a missing env var in
  // prod cannot silently open the app to every Supabase sign-up.
  if (process.env.NODE_ENV === "production") return false;
  return (await prisma.appUser.count()) === 0;
}
