"use server";

import { z } from "zod";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/roles";
import { createClient as createSupabaseServerClient } from "@/lib/supabase/server";

// ============================================================
// Gestion des comptes & rôles — DG uniquement.
//
// Avant ceci, créer un compte pointeur demandait trois étapes manuelles
// hors de l'app : créer le compte dans le dashboard Supabase, lancer
// scripts/set-user-role.ts pour poser le rôle, puis l'ajouter dans
// Suivi > Pointeurs (nom, prénom, carrière). createAppUser fait les trois
// en un seul geste pour dg/pointeur — Suivi > Pointeurs reste disponible
// séparément pour compléter ou corriger le profil d'un compte qui existe
// déjà (créé avant cette page, ou dont le profil a échoué à la création).
// ============================================================

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

type AdminApiUser = { id: string; email?: string; app_metadata?: Record<string, unknown> };

/**
 * Plain fetch against the Admin REST API rather than @supabase/supabase-js —
 * same rationale as scripts/set-user-role.ts: the SDK's client eagerly
 * opens a realtime WebSocket this never needs.
 *
 * Supabase's raw response body carries internal details (error codes, SQL
 * fragments) we don't want leaking to the browser. We log the detail on
 * the server and throw a generic French message to the caller.
 */
async function adminFetch(path: string, init?: RequestInit) {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    throw new Error(
      "La création de comptes n'est pas configurée sur ce déploiement (SUPABASE_SERVICE_ROLE_KEY manquante).",
    );
  }
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      apikey: SERVICE_ROLE_KEY,
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error(`[users] Supabase Admin API ${init?.method ?? "GET"} ${path} → ${response.status}: ${body || response.statusText}`);
    throw new Error("L'opération a échoué côté Supabase. Réessayez ou consultez les journaux.");
  }
  return response.status === 204 ? null : response.json();
}

async function findSupabaseUserByEmail(email: string): Promise<AdminApiUser | undefined> {
  // Paginates through every account rather than relying on a server-side
  // email filter — same approach as scripts/set-user-role.ts, fine for a
  // single-company account list.
  for (let page = 1; page <= 50; page++) {
    const result: { users: AdminApiUser[] } = await adminFetch(`/users?page=${page}&per_page=200`);
    const match = result.users.find((candidate) => candidate.email?.toLowerCase() === email.toLowerCase());
    if (match) return match;
    if (result.users.length < 200) break;
  }
  return undefined;
}

function generateTemporaryPassword() {
  // ~12 URL-safe characters — enough entropy for a password the DG hands
  // off once; there is no self-service "change password" flow yet (see
  // app/(pointage)/pointage/profil), so this is also the password the
  // person keeps using unless the DG resets it again.
  return randomBytes(9).toString("base64url");
}

async function currentUserEmail(): Promise<string | undefined> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.email ?? undefined;
}

/**
 * Appends a tamper-evident row to the audit trail. Hash-chained: each
 * row's `hash` covers its own fields plus the previous row's `hash`, so
 * deleting or rewriting a row in the middle breaks the chain and is
 * detectable. Never stores a password or token — only who did what, to
 * whom, with the before/after of role and actif.
 *
 * The write uses the same connection as the triggering action, so if the
 * action rolls back later in the same transaction (not the current case,
 * but it will be once writes are wrapped), the audit row rolls back too.
 */
async function auditLog(
  action:
    | "create"
    | "adopt"
    | "role_change"
    | "deactivate"
    | "reactivate"
    | "password_reset"
    | "delete",
  target: { id?: string; email: string; role?: string; actif?: boolean },
  before?: { role?: string; actif?: boolean },
) {
  try {
    const actor = (await currentUserEmail()) ?? "unknown";
    const prev = await prisma.userAuditEvent.findFirst({ orderBy: { createdAt: "desc" }, select: { hash: true } });
    const prevHash = prev?.hash ?? "GENESIS";
    const payload = JSON.stringify({ action, actor, target, before, prevHash, at: new Date().toISOString() });
    const { createHash } = await import("node:crypto");
    const hash = createHash("sha256").update(payload).digest("hex");
    await prisma.userAuditEvent.create({
      data: { action, actorEmail: actor, targetEmail: target.email, targetRole: target.role ?? null, targetActif: target.actif ?? null, beforeRole: before?.role ?? null, beforeActif: before?.actif ?? null, prevHash, hash },
    });
  } catch (err) {
    // Audit failure must not silently discard the business action, but it
    // must be visible — logs are the fallback until we wrap both writes
    // in a shared transaction.
    console.error("[users] audit log failed:", err);
  }
}

const roleSchema = z.enum(["dg", "pointeur", "facturation"]);
const emailSchema = z.string().trim().toLowerCase().email("Email invalide.").max(200);
const idSchema = z.string().uuid("Identifiant invalide.");

export async function listAppUsers() {
  await requireRole(["dg"]);
  const users = await prisma.appUser.findMany({ orderBy: [{ role: "asc" }, { email: "asc" }] });
  return users.map((user) => ({
    id: user.id,
    email: user.email,
    role: user.role as "dg" | "pointeur" | "facturation",
    actif: user.actif,
    createdAt: user.createdAt.toISOString(),
  }));
}

/**
 * Keeps the pointage.Pointeur profile in step with an app_users change.
 * Without this, a DG rétrogradé en pointeur garde role="DG" et carriereId=null
 * côté pointage — ce qui lui laisse pointer sur n'importe quelle carrière,
 * en sautant la vérification GPS (voir audit sécurité).
 */
async function syncPointeurProfile(
  email: string,
  patch: { role?: "DG" | "POINTEUR"; actif?: boolean; clearDevice?: boolean },
) {
  const pointeur = await prisma.pointeur.findUnique({ where: { email } });
  if (!pointeur) return;
  await prisma.pointeur.update({
    where: { id: pointeur.id },
    data: {
      ...(patch.role !== undefined ? { role: patch.role } : {}),
      ...(patch.actif !== undefined ? { actif: patch.actif } : {}),
      ...(patch.clearDevice ? { deviceId: null, deviceInfo: null, alerteAppareilAt: null, alerteAppareilInfo: null } : {}),
    },
  });
}

async function countActiveDgs(): Promise<number> {
  return prisma.appUser.count({ where: { role: "dg", actif: true } });
}

export async function createAppUser(input: {
  email: string;
  role: "dg" | "pointeur" | "facturation";
  // For role "dg" / "pointeur" only — creates the pointage profile (see
  // app/actions/pointage.ts createPointeur) in the same step, carrière
  // included, instead of a second manual visit to Suivi > Pointeurs.
  nom?: string;
  prenom?: string;
  carriereId?: string;
  // When true (and the email already exists in Supabase Auth without an
  // app_users row), overwrite that account's password with a freshly
  // generated one and return it. Default false — adoption keeps the
  // existing password so this feature can't be used to silently take
  // over a working account.
  rotatePasswordOnAdopt?: boolean;
}) {
  await requireRole(["dg"]);
  const email = emailSchema.parse(input.email);
  const role = roleSchema.parse(input.role);
  if (role !== "facturation" && (!input.nom?.trim() || !input.prenom?.trim())) {
    throw new Error("Nom et prénom requis pour un compte DG ou pointeur.");
  }

  const existingRow = await prisma.appUser.findUnique({ where: { email } });
  if (existingRow) throw new Error("Un compte existe déjà avec cet email.");

  const existingAuth = await findSupabaseUserByEmail(email);
  let supabaseUserId: string;
  let temporaryPassword: string | undefined;
  let adopted = false;

  if (existingAuth) {
    // Adoption path — the account already exists in Supabase Auth. Change
    // only the role; the password is untouched by default. The DG has to
    // tick rotatePasswordOnAdopt explicitly to rotate it, which also makes
    // this a deliberate, auditable takeover rather than a silent one.
    adopted = true;
    const body: Record<string, unknown> = { app_metadata: { ...existingAuth.app_metadata, role } };
    if (input.rotatePasswordOnAdopt) {
      temporaryPassword = generateTemporaryPassword();
      body.password = temporaryPassword;
    }
    await adminFetch(`/users/${existingAuth.id}`, { method: "PUT", body: JSON.stringify(body) });
    supabaseUserId = existingAuth.id;
  } else {
    // New account — Supabase needs a password at creation. Only the DG
    // sees it (returned here once), and there is no path that silently
    // rotates it afterwards without their click.
    temporaryPassword = generateTemporaryPassword();
    const created: AdminApiUser = await adminFetch(`/users`, {
      method: "POST",
      body: JSON.stringify({ email, password: temporaryPassword, email_confirm: true, app_metadata: { role } }),
    });
    supabaseUserId = created.id;
  }

  try {
    await prisma.appUser.create({ data: { email, role, actif: true, supabaseUserId } });
  } catch (err) {
    // If the DB write fails AFTER a brand-new Auth account was created,
    // roll back the Auth account too so we don't leave an orphan that
    // the allowlist blocks but that eats the email. Adoption path: keep
    // the account (it was already there) — only the role was changed,
    // and setting it back to whatever it was isn't worth the risk of
    // getting wrong on a flaky API. The orphan check at next login
    // through proxy.ts still blocks access.
    if (!adopted) {
      await adminFetch(`/users/${supabaseUserId}`, { method: "DELETE" }).catch(() => {});
    }
    throw err;
  }

  await auditLog(adopted ? "adopt" : "create", { email, role, actif: true });

  if (role !== "facturation") {
    try {
      // Inlined rather than calling createPointeur from pointage.ts: that
      // function would re-run requireRole(["dg"]), re-fetch Supabase, and
      // duplicate validation we already did. We also want full control
      // over the nom/prenom casing and the carrière check here.
      const existing = await prisma.pointeur.findUnique({ where: { email } });
      if (existing) {
        await prisma.pointeur.update({
          where: { id: existing.id },
          data: {
            nom: input.nom!.trim(),
            prenom: input.prenom!.trim(),
            role: role === "dg" ? "DG" : "POINTEUR",
            carriereId: input.carriereId || null,
            actif: true,
          },
        });
      } else {
        await prisma.pointeur.create({
          data: {
            nom: input.nom!.trim(),
            prenom: input.prenom!.trim(),
            email,
            role: role === "dg" ? "DG" : "POINTEUR",
            carriereId: input.carriereId || null,
          },
        });
      }
    } catch (err) {
      console.error("[users] profile creation failed after login was set up:", err);
      return {
        email,
        role,
        temporaryPassword,
        profileError:
          "Le compte de connexion a bien été créé, mais la fiche pointage n'a pas pu être complétée. Finissez-la dans Suivi > Pointeurs.",
      };
    }
  }

  return { email, role, temporaryPassword };
}

export async function setAppUserRole(id: string, role: "dg" | "pointeur" | "facturation") {
  await requireRole(["dg"]);
  const parsedRole = roleSchema.parse(role);
  const row = await prisma.appUser.findUnique({ where: { id: idSchema.parse(id) } });
  if (!row) throw new Error("Compte introuvable.");

  // Last-DG guard: a DG rétrogradant le dernier DG actif de l'app
  // verrouillerait tout le monde dehors, puisque seule une session DG peut
  // réassigner un rôle. scripts/set-user-role.ts reste la soupape, mais
  // on évite d'y tomber par un clic.
  if (row.role === "dg" && parsedRole !== "dg" && (await countActiveDgs()) <= 1) {
    throw new Error("Impossible de rétrograder le dernier DG actif.");
  }

  if (row.supabaseUserId) {
    const current: AdminApiUser = await adminFetch(`/users/${row.supabaseUserId}`);
    await adminFetch(`/users/${row.supabaseUserId}`, {
      method: "PUT",
      body: JSON.stringify({ app_metadata: { ...current.app_metadata, role: parsedRole } }),
    });
  }
  await prisma.appUser.update({ where: { id: row.id }, data: { role: parsedRole } });

  // Keep the pointage profile coherent: a DG rétrogradé en pointeur doit
  // perdre son privilège côté pointage aussi, sinon il continue à pouvoir
  // pointer sur n'importe quelle carrière (voir audit, High 4).
  if (parsedRole === "facturation") {
    await syncPointeurProfile(row.email, { actif: false });
  } else {
    await syncPointeurProfile(row.email, { role: parsedRole === "dg" ? "DG" : "POINTEUR" });
  }

  await auditLog("role_change", { id: row.id, email: row.email, role: parsedRole }, { role: row.role });
}

export async function setAppUserActive(id: string, actif: boolean) {
  await requireRole(["dg"]);
  const row = await prisma.appUser.findUnique({ where: { id: idSchema.parse(id) } });
  if (!row) throw new Error("Compte introuvable.");

  if (!actif) {
    const email = await currentUserEmail();
    if (email && email.toLowerCase() === row.email) {
      throw new Error("Vous ne pouvez pas désactiver votre propre compte.");
    }
    if (row.role === "dg" && (await countActiveDgs()) <= 1) {
      throw new Error("Impossible de désactiver le dernier DG actif.");
    }
  }

  // DB write FIRST: even if the Supabase call that follows fails, the
  // allowlist will already block the user's next request through
  // proxy.ts. The opposite order would leave the person with a still-
  // valid allowlist row until we remembered to retry.
  await prisma.appUser.update({ where: { id: row.id }, data: { actif } });

  // Two independent layers, so deactivating actually disconnects rather
  // than just hiding the account: lib/auth/allowed-users.ts rejects this
  // email on the person's very next request — but their already-issued
  // token could otherwise still refresh for up to an hour. Banning at
  // Supabase too closes that gap; `ban_duration: "none"` lifts it on
  // reactivation.
  if (row.supabaseUserId) {
    await adminFetch(`/users/${row.supabaseUserId}`, {
      method: "PUT",
      body: JSON.stringify({ ban_duration: actif ? "none" : "876000h" }),
    });
  }

  // Also mirror into the pointage profile: a deactivated pointeur must
  // not be able to resume on a new device as soon as he's reactivated
  // without the DG re-reviewing.
  await syncPointeurProfile(row.email, { actif, clearDevice: !actif });

  await auditLog(actif ? "reactivate" : "deactivate", { id: row.id, email: row.email, actif }, { actif: row.actif });
}

/**
 * Permanently removes the login — the Supabase Auth account (if any) and
 * this table's row. The pointage profile (pointage.Pointeur) is also
 * deactivated and its device binding cleared, so a rebuilt account under
 * the same email can't silently inherit the previous device.
 * The rotations history is kept — they document real work by that person.
 */
export async function deleteAppUser(id: string) {
  await requireRole(["dg"]);
  const row = await prisma.appUser.findUnique({ where: { id: idSchema.parse(id) } });
  if (!row) throw new Error("Compte introuvable.");

  const email = await currentUserEmail();
  if (email && email.toLowerCase() === row.email) {
    throw new Error("Vous ne pouvez pas supprimer votre propre compte.");
  }
  if (row.role === "dg" && (await countActiveDgs()) <= 1) {
    throw new Error("Impossible de supprimer le dernier DG actif.");
  }

  if (row.supabaseUserId) {
    await adminFetch(`/users/${row.supabaseUserId}`, { method: "DELETE" });
  }
  await prisma.appUser.delete({ where: { id: row.id } });
  await syncPointeurProfile(row.email, { actif: false, clearDevice: true });

  await auditLog("delete", { id: row.id, email: row.email, role: row.role, actif: false }, { role: row.role, actif: row.actif });
}

export async function resetAppUserPassword(id: string) {
  await requireRole(["dg"]);
  const row = await prisma.appUser.findUnique({ where: { id: idSchema.parse(id) } });
  if (!row?.supabaseUserId) throw new Error("Compte introuvable ou jamais lié à un compte de connexion.");

  const password = generateTemporaryPassword();
  await adminFetch(`/users/${row.supabaseUserId}`, { method: "PUT", body: JSON.stringify({ password }) });
  await auditLog("password_reset", { id: row.id, email: row.email });
  return { temporaryPassword: password };
}

/** For the audit page — list the most recent events, newest first. */
export async function listUserAuditEvents(limit = 50) {
  await requireRole(["dg"]);
  const events = await prisma.userAuditEvent.findMany({
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 200),
  });
  return events.map((event) => ({
    id: event.id,
    action: event.action,
    actorEmail: event.actorEmail,
    targetEmail: event.targetEmail,
    targetRole: event.targetRole,
    beforeRole: event.beforeRole,
    targetActif: event.targetActif,
    beforeActif: event.beforeActif,
    at: event.createdAt.toISOString(),
  }));
}
