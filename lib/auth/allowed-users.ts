import { prisma } from "@/lib/prisma";

/**
 * Supabase Auth alone only proves "this is a real, confirmed account" — it
 * says nothing about who's allowed to use this app. If public sign-up is
 * ever left enabled on the Supabase project (the default for a new
 * project), anyone who signs up and confirms their email passes
 * `auth.getUser()` and reaches every client/invoice and the director's
 * connected mailbox. This is the second, independent check: the email must
 * also be on an allowlist this app controls — either of the two below.
 *
 * Two sources, checked in order:
 *  1. ALLOWED_USER_EMAILS (env var) — a fixed, redeploy-only list. Kept as
 *     a break-glass layer that doesn't depend on the database being up.
 *  2. The app_users table (see prisma/schema.prisma, managed from
 *     Suivi > Utilisateurs / app/actions/users.ts) — lets the DG add
 *     pointeurs and other accounts from the admin UI without touching
 *     Vercel env vars or redeploying.
 *
 * Permissive only while NEITHER is "in effect": the env var is unset AND
 * app_users is still completely empty — a fresh/local setup. The moment
 * either has at least one entry, that allowlist is live and an unlisted
 * email is rejected — same rule the env var alone used to apply, now
 * extended to the table so the admin UI can't be silently toothless.
 */
export async function isUserEmailAllowed(email: string | null | undefined): Promise<boolean> {
  const raw = process.env.ALLOWED_USER_EMAILS?.trim();
  const envAllowed = raw
    ? raw.split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean)
    : null;

  if (envAllowed) {
    if (!email) return false;
    if (envAllowed.includes(email.trim().toLowerCase())) return true;
  }

  if (email) {
    const dbUser = await prisma.appUser.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (dbUser) return dbUser.actif;
  } else if (envAllowed) {
    return false;
  }

  if (envAllowed) return false; // env var configured, email just didn't match it

  // Neither source is configured — permissive only while app_users is
  // itself still empty (nothing has opted in yet anywhere).
  return (await prisma.appUser.count()) === 0;
}
