"use server";

import { z } from "zod";
import { cookies, headers } from "next/headers";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/app/generated/prisma/client";
import { createClient as createSupabaseServerClient } from "@/lib/supabase/server";
import { isUserEmailAllowed } from "@/lib/auth/allowed-users";
import { getUserRole, requireRole, type UserRole } from "@/lib/auth/roles";
import { formatFrenchDate } from "@/lib/format";
import { seedPointageData } from "@/lib/seed-pointage";
import { generateFacturePointagePdfBuffer } from "@/lib/pdf/pointage-server";
import { COMPANY } from "@/lib/company";
import { generatePointageMonthlyReportPdfBuffer } from "@/lib/pdf/pointage-monthly-report-server";
import type { PointageMonthlyReportData, PointageMonthlyReportSociete } from "@/lib/pdf/pointage-monthly-report";

const TEMPS_MIN_ENTRE_ROTATIONS_MS = 15 * 60 * 1000;
const DEVICE_COOKIE = "pointage_device_id";
/** Self-service undo window — long enough to catch a mis-tap, short enough
 * that it can't be used to erase a rotation after the fact. */
const FENETRE_ANNULATION_MS = 30 * 1000;

async function requireUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Error("Authentification requise.");
  if (!(await isUserEmailAllowed(user.email))) throw new Error("Authentification requise.");
  return user;
}

/**
 * The Pointeur row for the signed-in user. Both pointeurs and the DG need
 * one — it's where the carrière assignment, device binding and rotation
 * authorship live. A Supabase-allowed account with no matching row (e.g. the
 * DG hasn't been added via /suivi/pointeurs yet) is a setup gap, not a
 * silent fallback.
 */
async function getPointeurFromSession() {
  const user = await requireUser();
  const pointeur = await prisma.pointeur.findUnique({ where: { email: user.email! } });
  if (!pointeur) {
    throw new Error(
      "Aucun profil pointeur/DG trouvé pour ce compte. Demandez au DG de vous ajouter dans Suivi > Pointeurs.",
    );
  }
  if (!pointeur.actif) throw new Error("Ce profil a été désactivé.");
  return pointeur;
}

/**
 * Extracts a coarse "device family" from a User-Agent string — just enough
 * to tell Android, iPhone, iPad, Windows, macOS and Linux apart. Two UAs
 * from the same physical device share a family even across browser updates;
 * a cookie transplanted to a different device type does not.
 */
function deviceFamily(ua: string): string {
  const lower = ua.toLowerCase();
  if (lower.includes("iphone")) return "iphone";
  if (lower.includes("ipad")) return "ipad";
  if (lower.includes("android")) return "android";
  if (lower.includes("windows")) return "windows";
  if (lower.includes("macintosh") || lower.includes("mac os")) return "mac";
  if (lower.includes("linux")) return "linux";
  return "other";
}

async function getOrCreateDeviceId(): Promise<{ deviceId: string; deviceInfo: string }> {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const deviceInfo = headerStore.get("user-agent")?.slice(0, 300) ?? "inconnu";
  let deviceId = cookieStore.get(DEVICE_COOKIE)?.value;
  if (!deviceId) {
    deviceId = randomUUID();
    cookieStore.set(DEVICE_COOKIE, deviceId, {
      maxAge: 60 * 60 * 24 * 365 * 5,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
    });
  }
  return { deviceId, deviceInfo };
}

function startOfDay(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

function decimal(value: unknown): number {
  return value === null || value === undefined ? 0 : Number(value);
}

/** Haversine distance in metres between two (lat, lng) points. */
function haversineMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ============================================================
// Sociétés
// ============================================================

const societeInputSchema = z.object({
  nom: z.string().trim().min(1, "Nom requis.").max(100),
  modeFacturation: z.enum(["ROTATION", "TONNAGE"]),
  prixPetitCamion: z.number().min(0).max(1_000_000_000).optional(),
  prixGrandCamion: z.number().min(0).max(1_000_000_000).optional(),
  prixTonne: z.number().min(0).max(1_000_000_000).optional(),
  tonnageParChargement: z.number().min(0).max(1_000).optional(),
  tvaApplicable: z.boolean(),
  tauxTva: z.number().min(0).max(100).optional(),
  telephone: z.string().trim().max(30).optional(),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  adresse: z.string().trim().max(300).optional(),
});

/**
 * One-off: inserts the known sociétés/camions/carrières from
 * lib/seed-pointage.ts if they aren't already there. Safe to click more than
 * once — it skips whatever already exists instead of duplicating it.
 */
export async function lancerSeedPointage() {
  await requireRole(["dg"]);
  await seedPointageData(prisma);
}

export async function listSocietes() {
  await requireRole(["dg"]);
  const societes = await prisma.societe.findMany({ orderBy: { nom: "asc" } });
  return societes.map((societe) => ({
    id: societe.id,
    nom: societe.nom,
    modeFacturation: societe.modeFacturation,
    prixPetitCamion: societe.prixPetitCamion ? decimal(societe.prixPetitCamion) : undefined,
    prixGrandCamion: societe.prixGrandCamion ? decimal(societe.prixGrandCamion) : undefined,
    prixTonne: societe.prixTonne ? decimal(societe.prixTonne) : undefined,
    tonnageParChargement: societe.tonnageParChargement ? decimal(societe.tonnageParChargement) : undefined,
    tvaApplicable: societe.tvaApplicable,
    tauxTva: decimal(societe.tauxTva),
    telephone: societe.telephone ?? undefined,
    email: societe.email ?? undefined,
    adresse: societe.adresse ?? undefined,
    actif: societe.actif,
    tokenTransparence: societe.tokenTransparence ?? undefined,
  }));
}

export async function createSociete(input: z.infer<typeof societeInputSchema>) {
  await requireRole(["dg"]);
  const data = societeInputSchema.parse(input);
  await prisma.societe.create({
    data: { ...data, email: data.email || undefined },
  });
}

export async function updateSociete(id: string, input: z.infer<typeof societeInputSchema>) {
  await requireRole(["dg"]);
  const data = societeInputSchema.parse(input);
  await prisma.societe.update({
    where: { id: z.string().min(1).parse(id) },
    data: { ...data, email: data.email || undefined },
  });
}

export async function setSocieteActive(id: string, actif: boolean) {
  await requireRole(["dg"]);
  await prisma.societe.update({ where: { id: z.string().min(1).parse(id) }, data: { actif } });
}

// ============================================================
// Camions
// ============================================================

const camionInputSchema = z.object({
  matricule: z.string().trim().min(1, "Matricule requis.").max(20),
  type: z.enum(["PETIT", "GRAND"]),
  societeId: z.string().min(1, "Société requise."),
});

export async function listCamions(societeId?: string) {
  await requireRole(["dg"]);
  const camions = await prisma.camion.findMany({
    where: societeId ? { societeId } : undefined,
    include: { societe: { select: { nom: true } } },
    orderBy: [{ societe: { nom: "asc" } }, { matricule: "asc" }],
  });
  return camions.map((camion) => ({
    id: camion.id,
    matricule: camion.matricule,
    type: camion.type,
    societeId: camion.societeId,
    societeNom: camion.societe.nom,
    actif: camion.actif,
  }));
}

export async function createCamion(input: z.infer<typeof camionInputSchema>) {
  await requireRole(["dg"]);
  const data = camionInputSchema.parse(input);
  const existing = await prisma.camion.findUnique({
    where: { matricule_societeId: { matricule: data.matricule, societeId: data.societeId } },
  });
  if (existing) throw new Error("Ce matricule est déjà enregistré pour cette société.");
  await prisma.camion.create({ data });
}

export async function setCamionActive(id: string, actif: boolean) {
  await requireRole(["dg"]);
  await prisma.camion.update({ where: { id: z.string().min(1).parse(id) }, data: { actif } });
}

// ============================================================
// Carrières
// ============================================================

const carriereInputSchema = z.object({
  nom: z.string().trim().min(1, "Nom requis.").max(100),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  rayonGps: z.number().int().min(10).max(50_000).optional(),
});

export async function listCarrieres() {
  await requireRole(["dg"]);
  const carrieres = await prisma.carriere.findMany({ orderBy: { nom: "asc" } });
  return carrieres.map((carriere) => ({
    id: carriere.id,
    nom: carriere.nom,
    latitude: carriere.latitude ? decimal(carriere.latitude) : undefined,
    longitude: carriere.longitude ? decimal(carriere.longitude) : undefined,
    rayonGps: carriere.rayonGps,
    actif: carriere.actif,
  }));
}

export async function createCarriere(input: z.infer<typeof carriereInputSchema>) {
  await requireRole(["dg"]);
  const data = carriereInputSchema.parse(input);
  await prisma.carriere.create({ data });
}

export async function updateCarriere(id: string, input: z.infer<typeof carriereInputSchema>) {
  await requireRole(["dg"]);
  const data = carriereInputSchema.parse(input);
  await prisma.carriere.update({ where: { id: z.string().min(1).parse(id) }, data });
}

export async function setCarriereActive(id: string, actif: boolean) {
  await requireRole(["dg"]);
  await prisma.carriere.update({ where: { id: z.string().min(1).parse(id) }, data: { actif } });
}

// ============================================================
// Pointeurs
// ============================================================

const pointeurInputSchema = z.object({
  nom: z.string().trim().min(1, "Nom requis.").max(100),
  prenom: z.string().trim().min(1, "Prénom requis.").max(100),
  telephone: z.string().trim().max(30).optional(),
  // Normalised to lowercase so Pointeur.email matches auth.users.email
  // (which Supabase stores lower-case) — otherwise getPointeurFromSession
  // would fail to find the profile for a login created with mixed case.
  email: z.string().trim().toLowerCase().email("Email invalide.").max(200),
  role: z.enum(["POINTEUR", "DG"]),
  carriereId: z.string().min(1).optional(),
});

export async function listPointeurs() {
  await requireRole(["dg"]);
  const pointeurs = await prisma.pointeur.findMany({
    include: { carriere: { select: { nom: true } } },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
  });
  return pointeurs.map((pointeur) => ({
    id: pointeur.id,
    nom: pointeur.nom,
    prenom: pointeur.prenom,
    telephone: pointeur.telephone ?? undefined,
    email: pointeur.email,
    role: pointeur.role,
    carriereId: pointeur.carriereId ?? undefined,
    carriereNom: pointeur.carriere?.nom,
    deviceInfo: pointeur.deviceInfo ?? undefined,
    hasDevice: Boolean(pointeur.deviceId),
    actif: pointeur.actif,
    alerteAppareilAt: pointeur.alerteAppareilAt?.toISOString(),
    alerteAppareilInfo: pointeur.alerteAppareilInfo ?? undefined,
  }));
}

/** Clears a flagged device-mismatch alert once the DG has looked into it. */
export async function accuserAlerteAppareil(id: string) {
  await requireRole(["dg"]);
  await prisma.pointeur.update({
    where: { id: z.string().min(1).parse(id) },
    data: { alerteAppareilAt: null, alerteAppareilInfo: null },
  });
}

export async function createPointeur(input: z.infer<typeof pointeurInputSchema>) {
  await requireRole(["dg"]);
  const data = pointeurInputSchema.parse(input);
  const existing = await prisma.pointeur.findUnique({ where: { email: data.email } });
  if (existing) throw new Error("Un pointeur existe déjà avec cet email.");
  await prisma.pointeur.create({ data });
}

export async function updatePointeur(id: string, input: z.infer<typeof pointeurInputSchema>) {
  await requireRole(["dg"]);
  const data = pointeurInputSchema.parse(input);
  await prisma.pointeur.update({ where: { id: z.string().min(1).parse(id) }, data });
}

export async function setPointeurActive(id: string, actif: boolean) {
  await requireRole(["dg"]);
  await prisma.pointeur.update({ where: { id: z.string().min(1).parse(id) }, data: { actif } });
}

/**
 * The only way a device binding changes after the first auto-enrollment —
 * the pointeur changed phones, or the DG suspects the binding was taken by
 * someone else. Clearing it lets the next rotation attempt re-bind to
 * whatever device makes it.
 */
export async function reinitialiserAppareilPointeur(id: string) {
  await requireRole(["dg"]);
  await prisma.pointeur.update({
    where: { id: z.string().min(1).parse(id) },
    data: { deviceId: null, deviceInfo: null },
  });
}

// ============================================================
// Rotations — saisie pointeur + contrôle DG
// ============================================================

const rotationInputSchema = z.object({
  camionId: z.string().min(1, "Camion requis."),
  carriereId: z.string().min(1).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  /** Tap time captured on the device (ms epoch). Lets a rotation queued
   * offline be dated and gap-checked at the moment it was actually tapped,
   * not when the device finally reconnects. Trusted only within a sane
   * window (see enregistrerRotation). */
  clientTimestamp: z.number().int().positive().optional(),
  /** Idempotency key generated on the device (the offline queue's local id,
   * or a fresh UUID for an online tap). Guarantees that a rotation re-sent
   * after a lost response — a dropped reply, a tab closed mid-sync — is
   * recorded once, not twice. */
  clientRequestId: z.string().uuid().optional(),
});

/** Max clock skew tolerated on a client-supplied tap time (5 min ahead). */
const CLIENT_TIME_SKEW_MS = 5 * 60 * 1000;
/** Oldest a queued rotation may be and still keep its tap time (48 h). */
const CLIENT_TIME_MAX_AGE_MS = 48 * 60 * 60 * 1000;

export async function enregistrerRotation(input: z.infer<typeof rotationInputSchema>) {
  const data = rotationInputSchema.parse(input);
  const pointeur = await getPointeurFromSession();
  const { deviceId, deviceInfo } = await getOrCreateDeviceId();

  // Idempotent replay: a request we've already recorded returns the same
  // rotation instead of creating a second one. Checked up front as a fast
  // path; a concurrent duplicate is still caught by the unique constraint
  // inside the transaction below.
  if (data.clientRequestId) {
    const existing = await prisma.rotation.findUnique({
      where: { clientRequestId: data.clientRequestId },
      select: { id: true, numeroRotation: true },
    });
    if (existing) return { id: existing.id, numeroRotation: existing.numeroRotation };
  }

  // A device mismatch means someone is attempting to pointer from a second
  // phone on this account. Flag it on the Pointeur row before rejecting, so
  // the DG sees it on their next dashboard visit instead of only hearing
  // about it if the real pointeur happens to mention it.
  async function flagSuspiciousDevice() {
    await prisma.pointeur.update({
      where: { id: pointeur.id },
      data: { alerteAppareilAt: new Date(), alerteAppareilInfo: deviceInfo },
    });
  }

  if (pointeur.deviceId && pointeur.deviceId !== deviceId) {
    await flagSuspiciousDevice();
    throw new Error("Appareil non autorisé pour ce compte. Contactez le DG pour réinitialiser l'appareil.");
  }

  // Even when the cookie matches, reject if the request comes from a
  // completely different device type than the one originally enrolled —
  // a sign that the cookie was exported/transplanted rather than used
  // on the same physical device.
  if (pointeur.deviceId && pointeur.deviceInfo) {
    const enrolledFamily = deviceFamily(pointeur.deviceInfo);
    const currentFamily = deviceFamily(deviceInfo);
    if (enrolledFamily !== "other" && currentFamily !== "other" && enrolledFamily !== currentFamily) {
      await flagSuspiciousDevice();
      throw new Error("Appareil non autorisé pour ce compte. Contactez le DG pour réinitialiser l'appareil.");
    }
  }

  // A pointeur may only pointer for the carrière assigned to them. Letting an
  // unassigned pointeur pick any carriereId would also let them pick a carrière
  // with no GPS coordinates configured, which skips proximity checks entirely.
  // The DG has no fixed carrière and chooses per-rotation (trusted role).
  if (pointeur.role === "POINTEUR" && !pointeur.carriereId) {
    throw new Error("Aucune carrière affectée à votre compte. Contactez le DG.");
  }
  const carriereId = pointeur.carriereId ?? data.carriereId;
  if (!carriereId) throw new Error("Carrière requise.");
  if (pointeur.carriereId && data.carriereId && data.carriereId !== pointeur.carriereId) {
    throw new Error("Vous ne pouvez pointer que pour votre carrière affectée.");
  }

  const [camion, carriere] = await Promise.all([
    prisma.camion.findUnique({ where: { id: data.camionId } }),
    prisma.carriere.findUnique({ where: { id: carriereId } }),
  ]);
  if (!camion || !camion.actif) throw new Error("Camion introuvable ou désactivé.");
  if (!carriere || !carriere.actif) throw new Error("Carrière introuvable ou désactivée.");

  // When the carrière has GPS coordinates configured, enforce proximity:
  // the pointeur must share their location and be within the allowed radius.
  if (carriere && carriere.latitude !== null && carriere.longitude !== null && carriere.rayonGps) {
    if (data.latitude == null || data.longitude == null) {
      throw new Error("Position GPS requise. Activez la géolocalisation sur votre appareil.");
    }
    const distance = haversineMetres(
      Number(carriere.latitude),
      Number(carriere.longitude),
      data.latitude,
      data.longitude,
    );
    if (distance > carriere.rayonGps) {
      throw new Error(
        `Vous êtes trop loin de la carrière (${Math.round(distance)} m, rayon autorisé : ${carriere.rayonGps} m).`,
      );
    }
  }

  // Effective rotation time: the device's tap time if it's within a sane
  // window, otherwise the server's receive time. This is what makes an
  // offline rotation bill on the day it was tapped, not the day it synced.
  const now = Date.now();
  const tap = data.clientTimestamp;
  const effectiveMs =
    tap && tap <= now + CLIENT_TIME_SKEW_MS && tap >= now - CLIENT_TIME_MAX_AGE_MS ? tap : now;
  const effectiveTime = new Date(effectiveMs);

  const jourDebut = startOfDay(effectiveTime);
  const jourFin = new Date(jourDebut);
  jourFin.setDate(jourDebut.getDate() + 1);

  // Serialize the gap check, day count and insert per camion. Without this,
  // a double-tap or two pointeurs hitting the same truck at once both pass
  // the gap check and both insert — two VALIDE rotations sharing a numéro,
  // and two billed rotations for one real trip.
  let rotation: { id: string; numeroRotation: number };
  try {
    rotation = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${camion.id}))`;

      // Reject a rotation within 15 min of an existing one for this camion, in
      // either direction — so two offline rotations tapped far apart but synced
      // together (possibly out of order) don't falsely collide.
      const conflit = await tx.rotation.findFirst({
        where: {
          camionId: camion.id,
          statut: "VALIDE",
          dateRotation: {
            gt: new Date(effectiveMs - TEMPS_MIN_ENTRE_ROTATIONS_MS),
            lt: new Date(effectiveMs + TEMPS_MIN_ENTRE_ROTATIONS_MS),
          },
        },
        orderBy: { dateRotation: "desc" },
      });
      if (conflit) {
        const ecart = Math.abs(effectiveMs - conflit.dateRotation.getTime());
        const minutesRestantes = Math.max(1, Math.ceil((TEMPS_MIN_ENTRE_ROTATIONS_MS - ecart) / 60_000));
        throw new Error(`Rotation trop rapprochée pour ce camion. Laissez ${minutesRestantes} min entre deux passages.`);
      }

      const nbRotationsJour = await tx.rotation.count({
        where: { camionId: camion.id, dateRotation: { gte: jourDebut, lt: jourFin }, statut: "VALIDE" },
      });

      const created = await tx.rotation.create({
        data: {
          camionId: camion.id,
          carriereId,
          pointeurId: pointeur.id,
          societeId: camion.societeId,
          dateRotation: effectiveTime,
          numeroRotation: nbRotationsJour + 1,
          latitude: data.latitude,
          longitude: data.longitude,
          deviceId,
          clientRequestId: data.clientRequestId,
        },
        select: { id: true, numeroRotation: true },
      });
      return created;
    });
  } catch (err) {
    // Lost the race to an identical request (same idempotency key committed
    // concurrently): return that rotation rather than surfacing a DB error.
    if (data.clientRequestId && err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const existing = await prisma.rotation.findUnique({
        where: { clientRequestId: data.clientRequestId },
        select: { id: true, numeroRotation: true },
      });
      if (existing) return { id: existing.id, numeroRotation: existing.numeroRotation };
    }
    throw err;
  }

  // First use for this pointeur binds the device automatically — no extra
  // onboarding step. Only a mismatch on a later call is rejected above.
  if (!pointeur.deviceId) {
    await prisma.pointeur.update({ where: { id: pointeur.id }, data: { deviceId, deviceInfo } });
  }

  return { id: rotation.id, numeroRotation: rotation.numeroRotation };
}

export async function getRotationFormOptions() {
  const pointeur = await getPointeurFromSession();
  const today = startOfDay(new Date());
  // Tout en parallèle — le 4ᵉ lookup "nom de la carrière fixe" vivait
  // après le Promise.all avant, ce qui ajoutait un aller-retour Postgres
  // pour chaque ouverture de l'écran de pointage (critique sur 2G/3G
  // en carrière).
  const [camions, carrieres, rotationsAujourdhui, carriereFixeRow] = await Promise.all([
    prisma.camion.findMany({
      where: { actif: true },
      include: { societe: { select: { nom: true, actif: true } } },
      orderBy: { matricule: "asc" },
    }),
    pointeur.carriereId ? Promise.resolve([]) : prisma.carriere.findMany({ where: { actif: true }, orderBy: { nom: "asc" } }),
    // Last pointage today per camion, across all pointeurs — shown on the
    // camion card so a pointeur can spot "this truck already passed 10 min
    // ago" before tapping it again by mistake.
    prisma.rotation.findMany({
      where: { dateRotation: { gte: today }, statut: "VALIDE" },
      select: { camionId: true, dateRotation: true },
      orderBy: { dateRotation: "desc" },
    }),
    pointeur.carriereId
      ? prisma.carriere.findUnique({ where: { id: pointeur.carriereId }, select: { nom: true } })
      : Promise.resolve(null),
  ]);

  const dernierPassage = new Map<string, string>();
  for (const rotation of rotationsAujourdhui) {
    if (!dernierPassage.has(rotation.camionId)) {
      dernierPassage.set(
        rotation.camionId,
        rotation.dateRotation.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      );
    }
  }

  return {
    pointeurNom: `${pointeur.prenom} ${pointeur.nom}`,
    carriereFixe: carriereFixeRow?.nom,
    carriereId: pointeur.carriereId ?? undefined,
    carrieres: carrieres.map((carriere) => ({ id: carriere.id, nom: carriere.nom })),
    camions: camions
      .filter((camion) => camion.societe.actif)
      .map((camion) => ({
        id: camion.id,
        matricule: camion.matricule,
        type: camion.type,
        societeNom: camion.societe.nom,
        dernierPassage: dernierPassage.get(camion.id),
      })),
  };
}

/**
 * Self-service undo for a mis-tap. Narrower than the DG's contester/annuler
 * flow on purpose: only the rotation's own author, only their own most
 * recent rotation, only within FENETRE_ANNULATION_MS, and only if it hasn't
 * already been billed. Past that window it's immutable to the pointeur —
 * any later correction goes through the DG.
 */
export async function annulerMaRotation(rotationId: string) {
  const id = z.string().min(1).parse(rotationId);
  const pointeur = await getPointeurFromSession();

  const rotation = await prisma.rotation.findUnique({ where: { id } });
  if (!rotation || rotation.pointeurId !== pointeur.id) {
    throw new Error("Rotation introuvable.");
  }
  if (rotation.statut !== "VALIDE" || rotation.factureId) {
    throw new Error("Cette rotation ne peut plus être annulée. Contactez le DG.");
  }
  const ecart = Date.now() - rotation.createdAt.getTime();
  if (ecart > FENETRE_ANNULATION_MS) {
    throw new Error("Délai d'annulation dépassé. Contactez le DG pour corriger cette rotation.");
  }

  await prisma.rotation.delete({ where: { id } });
}

export async function getMonProfil() {
  const pointeur = await getPointeurFromSession();
  const today = startOfDay(new Date());
  const dow = today.getDay();
  const lundi = new Date(today);
  lundi.setDate(today.getDate() - ((dow + 6) % 7));

  const [carriere, rotationsSemaine, dg] = await Promise.all([
    pointeur.carriereId ? prisma.carriere.findUnique({ where: { id: pointeur.carriereId } }) : null,
    prisma.rotation.findMany({
      where: { pointeurId: pointeur.id, dateRotation: { gte: lundi }, statut: "VALIDE" },
      select: { camion: { select: { type: true } } },
    }),
    prisma.pointeur.findFirst({ where: { role: "DG", actif: true }, select: { telephone: true, email: true } }),
  ]);

  return {
    nom: pointeur.nom,
    prenom: pointeur.prenom,
    email: pointeur.email,
    telephone: pointeur.telephone ?? undefined,
    role: pointeur.role,
    carriereNom: carriere?.nom,
    hasDevice: Boolean(pointeur.deviceId),
    deviceInfo: pointeur.deviceInfo ?? undefined,
    semaine: {
      total: rotationsSemaine.length,
      petits: rotationsSemaine.filter((r) => r.camion.type === "PETIT").length,
      grands: rotationsSemaine.filter((r) => r.camion.type === "GRAND").length,
    },
    dgTelephone: dg?.telephone ?? undefined,
    dgEmail: dg?.email ?? undefined,
  };
}

export async function getMesRotationsAujourdhui() {
  const pointeur = await getPointeurFromSession();
  const today = startOfDay(new Date());
  const rotations = await prisma.rotation.findMany({
    where: { pointeurId: pointeur.id, dateRotation: { gte: today } },
    include: { camion: true, societe: { select: { nom: true } }, carriere: { select: { nom: true } } },
    orderBy: { dateRotation: "desc" },
  });
  return rotations.map((rotation) => ({
    id: rotation.id,
    matricule: rotation.camion.matricule,
    type: rotation.camion.type,
    societeNom: rotation.societe.nom,
    carriereNom: rotation.carriere.nom,
    numeroRotation: rotation.numeroRotation,
    heure: rotation.dateRotation.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
    statut: rotation.statut,
  }));
}

export async function getMesRotationsPeriode(params: { dateDebut: string; dateFin: string }) {
  const pointeur = await getPointeurFromSession();
  const debut = startOfDay(new Date(params.dateDebut + "T00:00:00"));
  const fin = new Date(params.dateFin + "T23:59:59.999");
  const rotations = await prisma.rotation.findMany({
    where: { pointeurId: pointeur.id, dateRotation: { gte: debut, lte: fin } },
    include: { camion: true, societe: { select: { nom: true } }, carriere: { select: { nom: true } } },
    orderBy: { dateRotation: "desc" },
  });

  const parJour = new Map<string, { date: string; petits: number; grands: number; total: number }>();
  for (const r of rotations) {
    const dateKey = r.dateRotation.toISOString().slice(0, 10);
    const day = parJour.get(dateKey) ?? { date: dateKey, petits: 0, grands: 0, total: 0 };
    if (r.camion.type === "PETIT") day.petits++;
    else day.grands++;
    day.total++;
    parJour.set(dateKey, day);
  }

  return {
    total: rotations.length,
    petits: rotations.filter((r) => r.camion.type === "PETIT").length,
    grands: rotations.filter((r) => r.camion.type === "GRAND").length,
    valides: rotations.filter((r) => r.statut === "VALIDE").length,
    parJour: [...parJour.values()].sort((a, b) => a.date.localeCompare(b.date)),
    rotations: rotations.map((rotation) => ({
      id: rotation.id,
      matricule: rotation.camion.matricule,
      type: rotation.camion.type,
      societeNom: rotation.societe.nom,
      carriereNom: rotation.carriere.nom,
      numeroRotation: rotation.numeroRotation,
      heure: rotation.dateRotation.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      date: rotation.dateRotation.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }),
      statut: rotation.statut,
      motifContestation: rotation.motifContestation ?? undefined,
    })),
  };
}

const listRotationsSchema = z.object({
  societeId: z.string().min(1).optional(),
  carriereId: z.string().min(1).optional(),
  statut: z.enum(["VALIDE", "CONTESTE", "ANNULE"]).optional(),
  dateDebut: z.string().min(1).optional(),
  dateFin: z.string().min(1).optional(),
  nonFacturees: z.boolean().optional(),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(200).optional(),
});

export async function listRotations(input: z.infer<typeof listRotationsSchema> = {}) {
  await requireRole(["dg"]);
  const filters = listRotationsSchema.parse(input);
  const page = filters.page ?? 1;
  const pageSize = filters.pageSize ?? 50;

  const where = {
    societeId: filters.societeId,
    carriereId: filters.carriereId,
    statut: filters.statut,
    factureId: filters.nonFacturees ? null : undefined,
    dateRotation: {
      gte: filters.dateDebut ? new Date(`${filters.dateDebut}T00:00:00`) : undefined,
      lte: filters.dateFin ? new Date(`${filters.dateFin}T23:59:59`) : undefined,
    },
  };

  const [rotations, total] = await Promise.all([
    prisma.rotation.findMany({
      where,
      include: { camion: true, societe: { select: { nom: true } }, carriere: { select: { nom: true } }, pointeur: { select: { nom: true, prenom: true } } },
      orderBy: { dateRotation: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.rotation.count({ where }),
  ]);

  return {
    total,
    rotations: rotations.map((rotation) => ({
      id: rotation.id,
      matricule: rotation.camion.matricule,
      type: rotation.camion.type,
      societeNom: rotation.societe.nom,
      carriereNom: rotation.carriere.nom,
      pointeurNom: `${rotation.pointeur.prenom} ${rotation.pointeur.nom}`,
      numeroRotation: rotation.numeroRotation,
      date: rotation.dateRotation.toISOString(),
      statut: rotation.statut,
      motifContestation: rotation.motifContestation ?? undefined,
      factureId: rotation.factureId ?? undefined,
    })),
  };
}

const exportRotationsSchema = z.object({
  societeId: z.string().min(1).optional(),
  carriereId: z.string().min(1).optional(),
  statut: z.enum(["VALIDE", "CONTESTE", "ANNULE"]).optional(),
  dateDebut: z.string().min(1).optional(),
  dateFin: z.string().min(1).optional(),
  nonFacturees: z.boolean().optional(),
});

export async function exportRotationsCsv(input: z.infer<typeof exportRotationsSchema> = {}) {
  await requireRole(["dg"]);
  const filters = exportRotationsSchema.parse(input);

  const where = {
    societeId: filters.societeId,
    carriereId: filters.carriereId,
    statut: filters.statut,
    factureId: filters.nonFacturees ? null : undefined,
    dateRotation: {
      gte: filters.dateDebut ? new Date(`${filters.dateDebut}T00:00:00`) : undefined,
      lte: filters.dateFin ? new Date(`${filters.dateFin}T23:59:59`) : undefined,
    },
  };

  const rotations = await prisma.rotation.findMany({
    where,
    include: {
      camion: true,
      societe: { select: { nom: true } },
      carriere: { select: { nom: true } },
      pointeur: { select: { nom: true, prenom: true } },
    },
    orderBy: { dateRotation: "asc" },
  });

  const header = "Date;Heure;Société;Carrière;Camion;Type;Pointeur;N° rotation;Statut;Motif contestation;Facturé";
  const rows = rotations.map((r) => {
    const d = r.dateRotation;
    return [
      d.toISOString().slice(0, 10),
      d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      r.societe.nom,
      r.carriere.nom,
      r.camion.matricule,
      r.camion.type,
      `${r.pointeur.prenom} ${r.pointeur.nom}`,
      r.numeroRotation,
      r.statut,
      r.motifContestation ?? "",
      r.factureId ? "Oui" : "Non",
    ].join(";");
  });

  return [header, ...rows].join("\n");
}

/**
 * A rotation attached to a facture can only be touched while that facture is
 * still a BROUILLON. Once it's VALIDEE/ENVOYEE/PAYEE the amounts are locked in,
 * so changing the rotation's status would silently desync the issued facture
 * from the rotations it billed. Correcting such a rotation means voiding or
 * regenerating the facture first.
 */
async function assertRotationModifiable(rotationId: string) {
  const rotation = await prisma.rotation.findUnique({
    where: { id: rotationId },
    include: { facture: { select: { statut: true, numeroFacture: true } } },
  });
  if (!rotation) throw new Error("Rotation introuvable.");
  if (rotation.factureId && rotation.facture && rotation.facture.statut !== "BROUILLON") {
    throw new Error(
      `Rotation rattachée à la facture ${rotation.facture.numeroFacture} (${rotation.facture.statut}). Reprenez la facture en brouillon avant de la corriger.`,
    );
  }
  return rotation;
}

export async function contesterRotation(id: string, motif: string) {
  await requireRole(["dg"]);
  const rotationId = z.string().min(1).parse(id);
  await assertRotationModifiable(rotationId);
  await prisma.rotation.update({
    where: { id: rotationId },
    data: { statut: "CONTESTE", motifContestation: z.string().trim().min(1, "Motif requis.").max(500).parse(motif) },
  });
}

export async function annulerRotation(id: string, motif: string) {
  await requireRole(["dg"]);
  const rotationId = z.string().min(1).parse(id);
  await assertRotationModifiable(rotationId);
  await prisma.rotation.update({
    where: { id: rotationId },
    data: { statut: "ANNULE", motifContestation: z.string().trim().min(1, "Motif requis.").max(500).parse(motif) },
  });
}

export async function revaliderRotation(id: string) {
  await requireRole(["dg"]);
  const rotationId = z.string().min(1).parse(id);
  await assertRotationModifiable(rotationId);
  await prisma.rotation.update({
    where: { id: rotationId },
    data: { statut: "VALIDE", motifContestation: null },
  });
}

// ============================================================
// Dashboard DG
// ============================================================

const dashboardFilterSchema = z.object({
  date: z.string().min(1).optional(),
  dateDebut: z.string().min(1).optional(),
  dateFin: z.string().min(1).optional(),
  carriereId: z.string().min(1).optional(),
}).optional();

export async function getPointageDashboard(filters?: z.infer<typeof dashboardFilterSchema>) {
  await requireRole(["dg"]);
  const parsed = dashboardFilterSchema.parse(filters);

  let dateFrom: Date;
  let dateTo: Date;

  if (parsed?.dateDebut && parsed?.dateFin) {
    dateFrom = startOfDay(new Date(parsed.dateDebut));
    dateTo = new Date(startOfDay(new Date(parsed.dateFin)));
    dateTo.setDate(dateTo.getDate() + 1);
  } else {
    const targetDate = parsed?.date ? startOfDay(new Date(parsed.date)) : startOfDay(new Date());
    dateFrom = targetDate;
    dateTo = new Date(targetDate);
    dateTo.setDate(dateTo.getDate() + 1);
  }

  const rotationWhere = {
    dateRotation: { gte: dateFrom, lt: dateTo },
    statut: "VALIDE" as const,
    ...(parsed?.carriereId ? { carriereId: parsed.carriereId } : {}),
  };

  // Avant ce refactor : `findMany` sans limite avec 4 jointures sur TOUTE
  // la période (jusqu'à un mois en vue "Mois"), rafraîchi toutes les 60 s
  // + à chaque Realtime, juste pour compter petits/grands par société. Avec
  // 20 pointeurs × 10 rotations/j × 30 j = 6 000 lignes jointes à chaque
  // tick. On garde un findMany borné à 15 pour "Dernières rotations"
  // (petit affichage), et on compte par groupBy côté SQL pour tout le reste.
  const [
    comptesSocietePetits,
    comptesSocieteGrands,
    societes,
    facturesEnAttente,
    pointeursActifs,
    topCamionsRaw,
    pointeursAlertes,
    dernieresRotationsRaw,
    totalRotationsAgg,
  ] = await Promise.all([
    prisma.rotation.groupBy({
      by: ["societeId"],
      where: { ...rotationWhere, camion: { type: "PETIT" } },
      _count: { _all: true },
    }),
    prisma.rotation.groupBy({
      by: ["societeId"],
      where: { ...rotationWhere, camion: { type: "GRAND" } },
      _count: { _all: true },
    }),
    prisma.societe.findMany({ where: { actif: true } }),
    prisma.rotation.groupBy({
      by: ["societeId"],
      where: { statut: "VALIDE", factureId: null },
      _count: { _all: true },
    }),
    prisma.rotation.groupBy({
      by: ["pointeurId"],
      where: rotationWhere,
      _count: { _all: true },
    }),
    prisma.rotation.groupBy({
      by: ["camionId"],
      where: rotationWhere,
      _count: { _all: true },
      orderBy: { _count: { camionId: "desc" } },
      take: 5,
    }),
    prisma.pointeur.findMany({
      where: { alerteAppareilAt: { not: null } },
      select: { id: true, nom: true, prenom: true, alerteAppareilAt: true, alerteAppareilInfo: true },
      orderBy: { alerteAppareilAt: "desc" },
    }),
    prisma.rotation.findMany({
      where: rotationWhere,
      select: {
        id: true,
        dateRotation: true,
        camion: { select: { matricule: true } },
        societe: { select: { nom: true } },
        carriere: { select: { nom: true } },
        pointeur: { select: { nom: true, prenom: true } },
      },
      orderBy: { dateRotation: "desc" },
      take: 15,
    }),
    prisma.rotation.aggregate({
      where: rotationWhere,
      _count: { _all: true },
    }),
  ]);

  const petitsMap = new Map(comptesSocietePetits.map((row) => [row.societeId, row._count._all]));
  const grandsMap = new Map(comptesSocieteGrands.map((row) => [row.societeId, row._count._all]));

  let chiffreAffaires = 0;
  const detailSocietes = societes.map((societe) => {
    const petits = petitsMap.get(societe.id) ?? 0;
    const grands = grandsMap.get(societe.id) ?? 0;
    const chargements = petits + grands;
    const prixPetit = Number(societe.prixPetitCamion ?? 0);
    const prixGrand = Number(societe.prixGrandCamion ?? 0);
    const montantPetits = petits * prixPetit;
    const montantGrands = grands * prixGrand;
    const montant = montantPetits + montantGrands;
    chiffreAffaires += montant;
    return {
      societeId: societe.id,
      nom: societe.nom,
      petits,
      grands,
      chargements,
      prixPetit,
      prixGrand,
      montantPetits,
      montantGrands,
      montant,
      rotationsNonFacturees: facturesEnAttente.find((e) => e.societeId === societe.id)?._count._all ?? 0,
    };
  });

  // Résolution des noms de pointeurs/camions — en une seule paire d'allers-
  // retours parallèles, plutôt que séquentiellement.
  const pointeurIds = pointeursActifs.map((p) => p.pointeurId);
  const camionIds = topCamionsRaw.map((c) => c.camionId);
  const [pointeurRecords, camionRecords] = await Promise.all([
    pointeurIds.length > 0
      ? prisma.pointeur.findMany({ where: { id: { in: pointeurIds } }, select: { id: true, nom: true, prenom: true } })
      : Promise.resolve([]),
    camionIds.length > 0
      ? prisma.camion.findMany({ where: { id: { in: camionIds } }, select: { id: true, matricule: true, type: true } })
      : Promise.resolve([]),
  ]);
  const pointeurMap = new Map(pointeurRecords.map((p) => [p.id, p]));
  const activitePointeurs = pointeursActifs
    .map((p) => {
      const rec = pointeurMap.get(p.pointeurId);
      return { nom: rec ? `${rec.prenom} ${rec.nom}` : "—", rotations: p._count._all };
    })
    .sort((a, b) => b.rotations - a.rotations);

  const camionMap = new Map(camionRecords.map((c) => [c.id, c]));
  const topCamions = topCamionsRaw.map((c) => {
    const rec = camionMap.get(c.camionId);
    return { matricule: rec?.matricule ?? "—", type: rec?.type ?? "PETIT", rotations: c._count._all };
  });

  // Total non facturé (across all time, not just this period)
  const totalNonFacturees = facturesEnAttente.reduce((s, e) => s + e._count._all, 0);
  let montantNonFacture = 0;
  for (const s of detailSocietes) {
    const nf = facturesEnAttente.find((e) => e.societeId === s.societeId)?._count._all ?? 0;
    if (nf > 0 && s.chargements > 0) {
      const ratioP = s.petits / s.chargements;
      const ratioG = s.grands / s.chargements;
      montantNonFacture += nf * (ratioP * s.prixPetit + ratioG * s.prixGrand);
    }
  }

  return {
    dateDebut: dateFrom.toISOString().slice(0, 10),
    dateFin: new Date(dateTo.getTime() - 86400000).toISOString().slice(0, 10),
    totalChargements: totalRotationsAgg._count._all,
    chiffreAffaires,
    parSociete: detailSocietes,
    alertesAppareil: pointeursAlertes.map((p) => ({
      id: p.id,
      nom: `${p.prenom} ${p.nom}`,
      heure: p.alerteAppareilAt!.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }),
      deviceInfo: p.alerteAppareilInfo ?? undefined,
    })),
    dernieresRotations: dernieresRotationsRaw.map((rotation) => ({
      id: rotation.id,
      matricule: rotation.camion.matricule,
      societeNom: rotation.societe.nom,
      carriereNom: rotation.carriere.nom,
      pointeurNom: `${rotation.pointeur.prenom} ${rotation.pointeur.nom}`,
      heure: rotation.dateRotation.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
    })),
    activitePointeurs,
    topCamions,
    totalNonFacturees,
    montantNonFacture: Math.round(montantNonFacture),
  };
}

// ============================================================
// Factures pointage
// ============================================================

const genererFactureSchema = z.object({
  societeId: z.string().min(1, "Société requise."),
  periodeDebut: z.string().min(1),
  periodeFin: z.string().min(1),
});

/**
 * One line per calendar day covered, derived from VALIDE rotations in the
 * period that aren't attached to an earlier facture yet — a rotation is
 * billed exactly once, by construction, not by a date-range check someone
 * could get wrong on a later invoice covering an overlapping period.
 */
export async function genererFacturePointage(input: z.infer<typeof genererFactureSchema>) {
  await requireRole(["dg"]);
  const user = await requireUser();
  const data = genererFactureSchema.parse(input);

  const societe = await prisma.societe.findUnique({ where: { id: data.societeId } });
  if (!societe || !societe.actif) throw new Error("Société introuvable ou désactivée.");

  const periodeDebut = new Date(`${data.periodeDebut}T00:00:00`);
  const periodeFin = new Date(`${data.periodeFin}T23:59:59`);
  if (periodeFin < periodeDebut) throw new Error("La période est invalide.");

  const rotations = await prisma.rotation.findMany({
    where: {
      societeId: societe.id,
      statut: "VALIDE",
      factureId: null,
      dateRotation: { gte: periodeDebut, lte: periodeFin },
    },
    include: { camion: true },
    orderBy: { dateRotation: "asc" },
  });
  if (rotations.length === 0) throw new Error("Aucune rotation non facturée sur cette période pour cette société.");

  const parJour = new Map<string, { nbPetits: number; nbGrands: number; nbChargements: number }>();
  for (const rotation of rotations) {
    const jour = rotation.dateRotation.toISOString().slice(0, 10);
    const entry = parJour.get(jour) ?? { nbPetits: 0, nbGrands: 0, nbChargements: 0 };
    entry.nbChargements += 1;
    if (rotation.camion.type === "PETIT") entry.nbPetits += 1;
    else entry.nbGrands += 1;
    parJour.set(jour, entry);
  }

  const prixPetit = decimal(societe.prixPetitCamion);
  const prixGrand = decimal(societe.prixGrandCamion);
  const prixTonne = decimal(societe.prixTonne);
  const tonnageParChargement = decimal(societe.tonnageParChargement);
  const tauxTva = decimal(societe.tauxTva);

  let totalPetits = 0;
  let totalGrands = 0;
  let totalChargements = 0;
  let totalTonnage = 0;
  let totalHt = 0;

  const detailsJour = [...parJour.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([jour, counts]) => {
      totalPetits += counts.nbPetits;
      totalGrands += counts.nbGrands;
      totalChargements += counts.nbChargements;

      let montant: number;
      let tonnage = 0;
      if (societe.modeFacturation === "ROTATION") {
        montant = counts.nbPetits * prixPetit + counts.nbGrands * prixGrand;
      } else {
        tonnage = counts.nbChargements * tonnageParChargement;
        montant = tonnage * prixTonne;
      }
      totalTonnage += tonnage;
      totalHt += montant;

      return { date: new Date(`${jour}T00:00:00`), nbPetits: counts.nbPetits, nbGrands: counts.nbGrands, nbChargements: counts.nbChargements, tonnage, montant };
    });

  const totalTva = societe.tvaApplicable ? totalHt * (tauxTva / 100) : 0;
  const totalTtc = totalHt + totalTva;

  const facture = await prisma.$transaction(async (transaction) => {
    const [{ nextval }] = await transaction.$queryRaw<{ nextval: bigint }[]>`
      SELECT nextval('pointage.facture_pointage_number_seq') AS nextval
    `;
    const created = await transaction.facturePointage.create({
      data: {
        numeroFacture: `N°${nextval}`,
        societeId: societe.id,
        periodeDebut,
        periodeFin,
        modeFacturation: societe.modeFacturation,
        totalPetits,
        totalGrands,
        totalChargements,
        totalTonnage,
        totalHt,
        totalTva,
        totalTtc,
        prixPetitCamion: societe.prixPetitCamion,
        prixGrandCamion: societe.prixGrandCamion,
        prixTonne: societe.prixTonne,
        createdByEmail: user.email,
        detailsJour: { create: detailsJour },
      },
    });

    await transaction.rotation.updateMany({
      where: { id: { in: rotations.map((rotation) => rotation.id) } },
      data: { factureId: created.id },
    });

    return created;
  });

  return facture.id;
}

const pointageMonthlyReportSchema = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
});

/**
 * Base64-encoded PDF summarizing every société's validated rotations for the
 * given month — a bird's-eye view the DG can't get from the per-société
 * factures pointage, which only cover whichever period was invoiced and
 * exclude rotations already attached to an earlier facture.
 */
export async function generatePointageMonthlyReportPdf(input: { year: number; month: number }) {
  await requireRole(["dg"]);
  const { year, month } = pointageMonthlyReportSchema.parse(input);

  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 1);

  const rotations = await prisma.rotation.findMany({
    where: { statut: "VALIDE", dateRotation: { gte: start, lt: end } },
    include: { camion: true, societe: true },
    orderBy: { dateRotation: "asc" },
  });

  const parSociete = new Map<string, { societe: (typeof rotations)[number]["societe"]; nbPetits: number; nbGrands: number; nbChargements: number }>();
  for (const rotation of rotations) {
    const entry = parSociete.get(rotation.societeId) ?? { societe: rotation.societe, nbPetits: 0, nbGrands: 0, nbChargements: 0 };
    entry.nbChargements += 1;
    if (rotation.camion.type === "PETIT") entry.nbPetits += 1;
    else entry.nbGrands += 1;
    parSociete.set(rotation.societeId, entry);
  }

  const totals = { nbPetits: 0, nbGrands: 0, nbChargements: 0, tonnage: 0, totalHt: 0, totalTva: 0, totalTtc: 0 };

  const societes: PointageMonthlyReportSociete[] = [...parSociete.values()]
    .map(({ societe, nbPetits, nbGrands, nbChargements }) => {
      const prixPetit = decimal(societe.prixPetitCamion);
      const prixGrand = decimal(societe.prixGrandCamion);
      const prixTonne = decimal(societe.prixTonne);
      const tonnageParChargement = decimal(societe.tonnageParChargement);
      const tauxTva = decimal(societe.tauxTva);

      let totalHt: number;
      let tonnage = 0;
      if (societe.modeFacturation === "ROTATION") {
        totalHt = nbPetits * prixPetit + nbGrands * prixGrand;
      } else {
        tonnage = nbChargements * tonnageParChargement;
        totalHt = tonnage * prixTonne;
      }
      const totalTva = societe.tvaApplicable ? totalHt * (tauxTva / 100) : 0;
      const totalTtc = totalHt + totalTva;

      totals.nbPetits += nbPetits;
      totals.nbGrands += nbGrands;
      totals.nbChargements += nbChargements;
      totals.tonnage += tonnage;
      totals.totalHt += totalHt;
      totals.totalTva += totalTva;
      totals.totalTtc += totalTtc;

      return {
        societeNom: societe.nom,
        modeFacturation: societe.modeFacturation,
        nbPetits,
        nbGrands,
        nbChargements,
        tonnage,
        totalHt,
        totalTva,
        totalTtc,
      };
    })
    .sort((a, b) => b.totalTtc - a.totalTtc);

  const monthName = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" })
    .format(start)
    .replace(/(^|\s)([a-z])/g, (_, prefix: string, letter: string) => `${prefix}${letter.toUpperCase()}`);

  const data: PointageMonthlyReportData = {
    periodLabel: monthName,
    generatedAt: new Date(),
    societes,
    totals,
  };

  const pdf = await generatePointageMonthlyReportPdfBuffer(data);
  return { base64: pdf.toString("base64"), fileName: `Rapport-Pointage-${year}-${String(month).padStart(2, "0")}.pdf` };
}

const listFacturesSchema = z.object({
  societeId: z.string().min(1).optional(),
  statut: z.enum(["BROUILLON", "VALIDEE", "ENVOYEE", "PAYEE"]).optional(),
});

export async function listFacturesPointage(input: z.infer<typeof listFacturesSchema> = {}) {
  await requireRole(["dg"]);
  const filters = listFacturesSchema.parse(input);
  const factures = await prisma.facturePointage.findMany({
    where: { societeId: filters.societeId, statut: filters.statut },
    include: { societe: { select: { nom: true, email: true, telephone: true } } },
    orderBy: { createdAt: "desc" },
  });
  return factures.map((facture) => ({
    id: facture.id,
    numeroFacture: facture.numeroFacture,
    societeNom: facture.societe.nom,
    societeEmail: facture.societe.email,
    societeTelephone: facture.societe.telephone,
    periodeDebut: facture.periodeDebut.toISOString().slice(0, 10),
    periodeFin: facture.periodeFin.toISOString().slice(0, 10),
    totalTtc: decimal(facture.totalTtc),
    statut: facture.statut,
    hasStoredPdf: Boolean(facture.pdfUrl),
  }));
}

export async function getFacturePointagePdfData(id: string) {
  await requireRole(["dg"]);
  const facture = await prisma.facturePointage.findUnique({
    where: { id: z.string().min(1).parse(id) },
    include: {
      societe: { select: { nom: true, adresse: true, tonnageParChargement: true } },
      detailsJour: { orderBy: { date: "asc" } },
    },
  });
  if (!facture) throw new Error("Facture introuvable.");

  return {
    numeroFacture: facture.numeroFacture,
    societeNom: facture.societe.nom,
    societeAdresse: facture.societe.adresse ?? undefined,
    periodeDebutLabel: formatFrenchDate(facture.periodeDebut),
    periodeFinLabel: formatFrenchDate(facture.periodeFin),
    dateFacture: facture.createdAt.toISOString(),
    modeFacturation: facture.modeFacturation,
    prixPetitCamion: facture.prixPetitCamion ? decimal(facture.prixPetitCamion) : undefined,
    prixGrandCamion: facture.prixGrandCamion ? decimal(facture.prixGrandCamion) : undefined,
    prixTonne: facture.prixTonne ? decimal(facture.prixTonne) : undefined,
    tonnageParChargement: facture.societe.tonnageParChargement ? decimal(facture.societe.tonnageParChargement) : undefined,
    totalPetits: facture.totalPetits,
    totalGrands: facture.totalGrands,
    totalChargements: facture.totalChargements,
    totalTonnage: decimal(facture.totalTonnage),
    lignes: facture.detailsJour.map((jour) => ({
      dateLabel: formatFrenchDate(jour.date),
      nbPetits: jour.nbPetits,
      nbGrands: jour.nbGrands,
      nbChargements: jour.nbChargements,
      tonnage: decimal(jour.tonnage),
      montant: decimal(jour.montant),
    })),
    totalHt: decimal(facture.totalHt),
    totalTva: decimal(facture.totalTva),
    totalTtc: decimal(facture.totalTtc),
    tvaApplicable: decimal(facture.totalTva) > 0,
    tauxTva: facture.totalTva && facture.totalHt ? Math.round((decimal(facture.totalTva) / decimal(facture.totalHt)) * 100) : 18,
  };
}

const FACTURE_STATUT_ORDRE = ["BROUILLON", "VALIDEE", "ENVOYEE", "PAYEE"] as const;
type FactureStatut = (typeof FACTURE_STATUT_ORDRE)[number];

export async function setFacturePointageStatut(id: string, statut: FactureStatut) {
  await requireRole(["dg"]);
  const factureId = z.string().min(1).parse(id);
  const cible = z.enum(FACTURE_STATUT_ORDRE).parse(statut);

  const facture = await prisma.facturePointage.findUnique({
    where: { id: factureId },
    select: { statut: true },
  });
  if (!facture) throw new Error("Facture introuvable.");

  // Forward-only lifecycle: BROUILLON → VALIDEE → ENVOYEE → PAYEE. A paid
  // facture can't quietly drop back to draft, which would unlock its billed
  // rotations and let the recorded revenue be rewritten after the fact.
  const actuel = FACTURE_STATUT_ORDRE.indexOf(facture.statut as FactureStatut);
  const suivant = FACTURE_STATUT_ORDRE.indexOf(cible);
  if (suivant < actuel) {
    throw new Error("Une facture ne peut pas revenir à un statut antérieur.");
  }
  if (suivant === actuel) return;

  await prisma.facturePointage.update({ where: { id: factureId }, data: { statut: cible } });
}

// ============================================================
// PDF archival — mirrors the billing module's storeInvoicePdf pattern
// ============================================================

const PDF_BUCKET = "invoices";

function pointagePdfPath(numeroFacture: string, societeNom: string) {
  const safe = (s: string) => s.replace(/[^a-z0-9]/gi, "-");
  return `pointage/Facture_${safe(numeroFacture)}_${safe(societeNom)}.pdf`;
}

export async function generateAndStoreFacturePointagePdf(factureId: string) {
  await requireRole(["dg"]);
  const id = z.string().min(1).parse(factureId);

  const pdfData = await getFacturePointagePdfData(id);
  const bytes = await generateFacturePointagePdfBuffer(pdfData);

  const supabase = await createSupabaseServerClient();
  const path = pointagePdfPath(pdfData.numeroFacture, pdfData.societeNom);
  const { error } = await supabase.storage
    .from(PDF_BUCKET)
    .upload(path, bytes, { contentType: "application/pdf", upsert: true });
  if (error) throw new Error(`Échec de l'enregistrement du PDF : ${error.message}`);

  await prisma.facturePointage.update({ where: { id }, data: { pdfUrl: path } });
  return path;
}

export async function getFacturePointagePdfUrl(factureId: string) {
  await requireRole(["dg"]);
  const id = z.string().min(1).parse(factureId);
  const facture = await prisma.facturePointage.findUnique({ where: { id } });
  if (!facture?.pdfUrl) return null;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.storage.from(PDF_BUCKET).createSignedUrl(facture.pdfUrl, 60);
  return error ? null : data.signedUrl;
}

export async function getCurrentUserRole(): Promise<UserRole | null> {
  return getUserRole();
}

export async function getCurrentUserName(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return "Utilisateur";
  const meta = user.user_metadata ?? {};
  if (meta.full_name) return meta.full_name as string;
  if (meta.name) return meta.name as string;
  const pointeur = await prisma.pointeur.findUnique({ where: { email: user.email! }, select: { prenom: true, nom: true } });
  if (pointeur) return `${pointeur.prenom} ${pointeur.nom}`;
  return user.email?.split("@")[0] ?? "Utilisateur";
}

// ============================================================
// Transparence — lecture seule pour les sociétés, sans auth
// ============================================================

export async function getTransparenceData(token: string) {
  const parsed = z.string().uuid().parse(token);
  const societe = await prisma.societe.findUnique({ where: { tokenTransparence: parsed } });
  if (!societe) throw new Error("Lien invalide ou expiré.");

  const rotations = await prisma.rotation.findMany({
    where: { societeId: societe.id, statut: "VALIDE" },
    include: { camion: true, carriere: { select: { nom: true } } },
    orderBy: { dateRotation: "desc" },
    take: 500,
  });

  return {
    societeNom: societe.nom,
    rotations: rotations.map((r) => ({
      date: r.dateRotation.toISOString().slice(0, 10),
      heure: r.dateRotation.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      matricule: r.camion.matricule,
      type: r.camion.type,
      carriereNom: r.carriere.nom,
      numeroRotation: r.numeroRotation,
    })),
  };
}

export async function regenererTokenTransparence(societeId: string) {
  await requireRole(["dg"]);
  const id = z.string().min(1).parse(societeId);
  const updated = await prisma.societe.update({
    where: { id },
    data: { tokenTransparence: randomUUID() },
  });
  return updated.tokenTransparence;
}

// ============================================================
// Email — envoi facture pointage
// ============================================================

import { readMailerAccounts, createTransport, formatSender } from "@/lib/email/mailer";
import { readSignatureCard, SIGNATURE_CARD_CID, SIGNATURE_CARD_FILENAME } from "@/lib/email/signature-card";
import { decryptToken, encryptToken } from "@/lib/oauth/crypto";
import { readMicrosoftOAuthConfig, refreshAccessToken, sendMailViaGraph } from "@/lib/oauth/microsoft";
import {
  buildPointageSubject,
  buildPointageLetter,
  buildPointageSummary,
  buildPointageText,
  buildPointageHtml,
  buildPointageAttachmentName,
  type PointageMessageInput,
} from "@/lib/email/pointage-message";
import { parseRecipients } from "@/lib/email/invoice-message";

export type PointageEmailDraft = {
  accounts: { id: string; label: string }[];
  to: string;
  cc: string;
  subject: string;
  body: string;
  summary: Array<[string, string]>;
  attachmentName: string;
  configured: boolean;
  missing: string[];
};

function oauthAccountId(id: string) {
  return `oauth:${id}`;
}

function pointageMessageInput(
  facture: {
    numeroFacture: string;
    modeFacturation: string;
    totalPetits: number;
    totalGrands: number;
    totalChargements: number;
    totalTonnage: Prisma.Decimal;
    totalHt: Prisma.Decimal;
    totalTva: Prisma.Decimal;
    totalTtc: Prisma.Decimal;
    prixPetitCamion: Prisma.Decimal | null;
    prixGrandCamion: Prisma.Decimal | null;
    prixTonne: Prisma.Decimal | null;
    periodeDebut: Date;
    periodeFin: Date;
  },
  societeNom: string,
  tauxTva: number,
): PointageMessageInput {
  const totalTva = decimal(facture.totalTva);
  return {
    numeroFacture: facture.numeroFacture,
    societeNom,
    periodeDebut: formatFrenchDate(facture.periodeDebut),
    periodeFin: formatFrenchDate(facture.periodeFin),
    modeFacturation: facture.modeFacturation as "ROTATION" | "TONNAGE",
    totalPetits: facture.totalPetits,
    totalGrands: facture.totalGrands,
    totalChargements: facture.totalChargements,
    totalTonnage: decimal(facture.totalTonnage),
    totalHt: decimal(facture.totalHt),
    totalTva,
    totalTtc: decimal(facture.totalTtc),
    tvaApplicable: totalTva > 0,
    tauxTva,
    prixPetitCamion: facture.prixPetitCamion ? decimal(facture.prixPetitCamion) : undefined,
    prixGrandCamion: facture.prixGrandCamion ? decimal(facture.prixGrandCamion) : undefined,
    prixTonne: facture.prixTonne ? decimal(facture.prixTonne) : undefined,
  };
}

export async function getPointageEmailDraft(factureId: string): Promise<PointageEmailDraft> {
  await requireRole(["dg"]);
  const id = z.string().min(1).parse(factureId);
  const facture = await prisma.facturePointage.findUnique({
    where: { id },
    include: { societe: { select: { nom: true, email: true, tauxTva: true } } },
  });
  if (!facture) throw new Error("Facture introuvable.");

  const [mailer, oauthAccounts] = await Promise.all([
    Promise.resolve(readMailerAccounts()),
    prisma.oAuthAccount.findMany({ orderBy: { createdAt: "asc" } }),
  ]);

  const message = pointageMessageInput(facture, facture.societe.nom, decimal(facture.societe.tauxTva));

  const accounts = [
    ...mailer.accounts.map((account) => ({ id: account.id, label: formatSender(account.config) })),
    ...oauthAccounts.map((account) => ({
      id: oauthAccountId(account.id),
      label: `${account.displayName ?? COMPANY.name} <${account.email}>`,
    })),
  ];

  return {
    accounts,
    to: facture.societe.email ?? "",
    cc: "",
    subject: buildPointageSubject(message),
    body: buildPointageLetter(message),
    summary: buildPointageSummary(message),
    attachmentName: buildPointageAttachmentName(facture.numeroFacture, facture.societe.nom),
    configured: accounts.length > 0,
    missing: accounts.length > 0 ? [] : mailer.missing,
  };
}

const pointageEmailSchema = z.object({
  factureId: z.string().min(1),
  accountId: z.string().min(1),
  to: z.string().email(),
  cc: z.array(z.string().email()).default([]),
  replyTo: z.string().email().optional(),
  subject: z.string().min(1),
  body: z.string().min(1),
  markAsSent: z.boolean().default(true),
});

export async function sendPointageEmail(input: z.infer<typeof pointageEmailSchema>) {
  if (true as boolean) throw new Error("L'envoi d'emails est temporairement désactivé — en cours de validation avec l'équipe.");

  const user = await requireUser();
  await requireRole(["dg"]);
  const data = pointageEmailSchema.parse(input);

  const facture = await prisma.facturePointage.findUnique({
    where: { id: data.factureId },
    include: { societe: { select: { nom: true, tauxTva: true } } },
  });
  if (!facture) throw new Error("Facture introuvable.");

  const pdfData = await getFacturePointagePdfData(data.factureId);
  const pdf = await generateFacturePointagePdfBuffer(pdfData);
  const message = pointageMessageInput(facture, facture.societe.nom, decimal(facture.societe.tauxTva));
  const attachmentName = buildPointageAttachmentName(facture.numeroFacture, facture.societe.nom);

  if (data.accountId.startsWith("oauth:")) {
    const oauthId = data.accountId.slice("oauth:".length);
    const account = await prisma.oAuthAccount.findUnique({ where: { id: oauthId } });
    if (!account) throw new Error("Ce compte Microsoft n'est plus connecté. Reconnectez-le.");

    const config = readMicrosoftOAuthConfig();
    if (!config.ok) throw new Error("Connexion Microsoft non configurée côté serveur.");

    let accessToken: string;
    try {
      const storedRefreshToken = decryptToken(account.encryptedRefreshToken);
      const refreshed = await refreshAccessToken(config.config, storedRefreshToken);
      accessToken = refreshed.accessToken;
      if (refreshed.refreshToken !== storedRefreshToken) {
        await prisma.oAuthAccount.update({
          where: { id: account.id },
          data: { encryptedRefreshToken: encryptToken(refreshed.refreshToken) },
        });
      }
    } catch (error) {
      throw new Error(
        `Le compte Microsoft ${account.email} a refusé le renouvellement : ` +
          `${error instanceof Error ? error.message : "erreur inconnue"}. Reconnectez-le.`,
      );
    }

    const signature = await readSignatureCard();
    await sendMailViaGraph(accessToken, {
      to: data.to,
      cc: data.cc?.length ? data.cc : undefined,
      replyTo: data.replyTo,
      subject: data.subject,
      text: buildPointageText(data.body),
      html: buildPointageHtml(data.body),
      attachments: [
        { filename: attachmentName, contentBase64: pdf.toString("base64"), contentType: "application/pdf" },
        { filename: SIGNATURE_CARD_FILENAME, contentBase64: signature.toString("base64"), contentType: "image/png", isInline: true, contentId: SIGNATURE_CARD_CID },
      ],
    });
  } else {
    const mailer = readMailerAccounts();
    const account = mailer.accounts.find((entry) => entry.id === data.accountId);
    if (!account) throw new Error("Adresse d'expédition invalide ou plus disponible.");

    const transport = createTransport(account.config);
    try {
      await transport.sendMail({
        from: formatSender(account.config),
        to: data.to,
        cc: data.cc?.length ? data.cc : undefined,
        replyTo: data.replyTo || account.config.replyTo,
        bcc: account.config.fromEmail,
        subject: data.subject,
        text: buildPointageText(data.body),
        html: buildPointageHtml(data.body),
        attachments: [
          { filename: attachmentName, content: pdf, contentType: "application/pdf" },
          { filename: SIGNATURE_CARD_FILENAME, content: await readSignatureCard(), contentType: "image/png", cid: SIGNATURE_CARD_CID },
        ],
      });
    } catch (error) {
      throw new Error(`Envoi refusé par le serveur : ${error instanceof Error ? error.message : "erreur inconnue"}`);
    }
  }

  if (data.markAsSent && facture.statut !== "ENVOYEE" && facture.statut !== "PAYEE") {
    await prisma.facturePointage.update({
      where: { id: facture.id },
      data: { statut: "ENVOYEE" },
    });
  }

  return { sentTo: data.to, cc: data.cc ?? [] };
}
