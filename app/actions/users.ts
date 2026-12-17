"use server";

import { z } from "zod";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/roles";
import { createClient as createSupabaseServerClient } from "@/lib/supabase/server";
import { createPointeur } from "@/app/actions/pointage";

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
    throw new Error(`Supabase (${response.status}) : ${body || response.statusText}`);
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
  // 12 URL-safe characters — enough entropy for a password the DG hands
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

const roleSchema = z.enum(["dg", "pointeur", "facturation"]);
const emailSchema = z.string().trim().toLowerCase().email("Email invalide.").max(200);
const idSchema = z.string().min(1);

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

export async function createAppUser(input: {
  email: string;
  role: "dg" | "pointeur" | "facturation";
  password?: string;
  // For role "dg" / "pointeur" only — creates the pointage profile (see
  // app/actions/pointage.ts createPointeur) in the same step, carrière
  // included, instead of a second manual visit to Suivi > Pointeurs.
  nom?: string;
  prenom?: string;
  carriereId?: string;
}) {
  await requireRole(["dg"]);
  const email = emailSchema.parse(input.email);
  const role = roleSchema.parse(input.role);
  if (input.password !== undefined && input.password.trim().length > 0 && input.password.trim().length < 8) {
    throw new Error("Le mot de passe doit faire au moins 8 caractères.");
  }
  if (role !== "facturation" && (!input.nom?.trim() || !input.prenom?.trim())) {
    throw new Error("Nom et prénom requis pour un compte DG ou pointeur.");
  }

  const existingRow = await prisma.appUser.findUnique({ where: { email } });
  if (existingRow) throw new Error("Un compte existe déjà avec cet email.");

  const explicitPassword = input.password?.trim() || undefined;

  // The account may already exist in Supabase Auth (e.g. one of the
  // original accounts, created by hand before this table existed) — adopt
  // it instead of failing, so every account can be brought under this
  // table the same way. Its password is left untouched unless the DG
  // explicitly typed one: silently rotating a working account's password
  // just because it wasn't in this table yet would lock that person out
  // with no warning.
  const existingAuth = await findSupabaseUserByEmail(email);
  let supabaseUserId: string;
  let temporaryPassword: string | undefined;

  if (existingAuth) {
    const body: Record<string, unknown> = { app_metadata: { ...existingAuth.app_metadata, role } };
    if (explicitPassword) body.password = explicitPassword;
    await adminFetch(`/users/${existingAuth.id}`, { method: "PUT", body: JSON.stringify(body) });
    supabaseUserId = existingAuth.id;
  } else {
    const password = explicitPassword ?? generateTemporaryPassword();
    const created: AdminApiUser = await adminFetch(`/users`, {
      method: "POST",
      body: JSON.stringify({ email, password, email_confirm: true, app_metadata: { role } }),
    });
    supabaseUserId = created.id;
    if (!explicitPassword) temporaryPassword = password;
  }

  await prisma.appUser.create({ data: { email, role, actif: true, supabaseUserId } });

  if (role === "facturation") return { email, role, temporaryPassword };

  // The login account exists and works at this point regardless of what
  // happens below — only the pointage profile (carrière assignment
  // included) remains. Surface a failure here distinctly so the DG knows
  // to finish it in Suivi > Pointeurs rather than assuming nothing worked.
  try {
    await createPointeur({
      nom: input.nom!.trim(),
      prenom: input.prenom!.trim(),
      email,
      role: role === "dg" ? "DG" : "POINTEUR",
      carriereId: input.carriereId || undefined,
    });
  } catch (err) {
    return {
      email,
      role,
      temporaryPassword,
      profileError:
        (err instanceof Error ? err.message : "Erreur inconnue.") +
        " — le compte de connexion a bien été créé, complétez le profil dans Suivi > Pointeurs.",
    };
  }

  return { email, role, temporaryPassword };
}

export async function setAppUserRole(id: string, role: "dg" | "pointeur" | "facturation") {
  await requireRole(["dg"]);
  const parsedRole = roleSchema.parse(role);
  const row = await prisma.appUser.findUnique({ where: { id: idSchema.parse(id) } });
  if (!row) throw new Error("Compte introuvable.");

  if (row.supabaseUserId) {
    const current: AdminApiUser = await adminFetch(`/users/${row.supabaseUserId}`);
    await adminFetch(`/users/${row.supabaseUserId}`, {
      method: "PUT",
      body: JSON.stringify({ app_metadata: { ...current.app_metadata, role: parsedRole } }),
    });
  }
  await prisma.appUser.update({ where: { id: row.id }, data: { role: parsedRole } });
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
  }

  // Two independent layers, so deactivating actually disconnects rather
  // than just hiding the account: lib/auth/allowed-users.ts rejects this
  // email on the person's very next request (proxy.ts re-checks it on
  // every navigation) — but their already-issued token could otherwise
  // still refresh for up to an hour. Banning at Supabase too closes that
  // gap; `ban_duration: "none"` lifts it again on reactivation.
  if (row.supabaseUserId) {
    await adminFetch(`/users/${row.supabaseUserId}`, {
      method: "PUT",
      body: JSON.stringify({ ban_duration: actif ? "none" : "876000h" }),
    });
  }

  await prisma.appUser.update({ where: { id: row.id }, data: { actif } });
}

/**
 * Permanently removes the login — the Supabase Auth account (if any) and
 * this table's row. Deliberately leaves the pointage profile (pointage.
 * Pointeur, see Suivi > Pointeurs) untouched: that profile carries the
 * carrière assignment and every rotation this person recorded, which
 * stays meaningful (and attributable) even once they can no longer log
 * in — deactivate it there separately if it should stop being usable too.
 */
export async function deleteAppUser(id: string) {
  await requireRole(["dg"]);
  const row = await prisma.appUser.findUnique({ where: { id: idSchema.parse(id) } });
  if (!row) throw new Error("Compte introuvable.");

  const email = await currentUserEmail();
  if (email && email.toLowerCase() === row.email) {
    throw new Error("Vous ne pouvez pas supprimer votre propre compte.");
  }

  if (row.supabaseUserId) {
    await adminFetch(`/users/${row.supabaseUserId}`, { method: "DELETE" });
  }
  await prisma.appUser.delete({ where: { id: row.id } });
}

export async function resetAppUserPassword(id: string) {
  await requireRole(["dg"]);
  const row = await prisma.appUser.findUnique({ where: { id: idSchema.parse(id) } });
  if (!row?.supabaseUserId) throw new Error("Compte introuvable ou jamais lié à un compte de connexion.");

  const password = generateTemporaryPassword();
  await adminFetch(`/users/${row.supabaseUserId}`, { method: "PUT", body: JSON.stringify({ password }) });
  return { temporaryPassword: password };
}
