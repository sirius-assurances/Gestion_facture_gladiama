import { beforeEach, describe, expect, it, vi } from "vitest";

// Same principle as billing.test.ts: every exported Server Action must refuse
// to touch the database when no authenticated Supabase session exists, or
// when the user's role is insufficient. requireUser() and requireRole() are
// the access-control layer for the entire pointage module.
//
// requireUser() throws "Authentification requise." (allowlist layer).
// requireRole() throws "Accès non autorisé." (role layer — getUserRole()
// returns null when no session, then requireRole rejects).
// getPointeurFromSession() calls requireUser() first, so same message.

const getUser = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser } }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: new Proxy(
    {},
    {
      get() {
        throw new Error("prisma should not be called without an authenticated user");
      },
    },
  ),
}));

// pointage.ts imports cookies() and headers() from next/headers for device
// binding — they must exist so the module can load, but no action should
// reach them without passing auth first.
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
  headers: async () => ({ get: () => null }),
}));

beforeEach(() => {
  getUser.mockReset();
  getUser.mockResolvedValue({ data: { user: null }, error: null });
});

// ── Actions guarded by requireRole(["dg"]) ──────────────────────
// listSocietes/listCamions/listCarrieres were tightened from requireUser()
// to requireRole(["dg"]): they expose cross-société prices, GPS coordinates
// and transparency tokens, which no pointeur/facturation account may read.

describe("pointage actions: unauthenticated → requireRole() rejects", () => {
  it("listSocietes rejects", async () => {
    const { listSocietes } = await import("@/app/actions/pointage");
    await expect(listSocietes()).rejects.toThrow("Accès non autorisé.");
  });

  it("listCamions rejects", async () => {
    const { listCamions } = await import("@/app/actions/pointage");
    await expect(listCamions()).rejects.toThrow("Accès non autorisé.");
  });

  it("listCarrieres rejects", async () => {
    const { listCarrieres } = await import("@/app/actions/pointage");
    await expect(listCarrieres()).rejects.toThrow("Accès non autorisé.");
  });

  it("generatePointageMonthlyReportPdf rejects", async () => {
    const { generatePointageMonthlyReportPdf } = await import("@/app/actions/pointage");
    await expect(generatePointageMonthlyReportPdf({ year: 2026, month: 12 })).rejects.toThrow("Accès non autorisé.");
  });

  it("lancerSeedPointage rejects", async () => {
    const { lancerSeedPointage } = await import("@/app/actions/pointage");
    await expect(lancerSeedPointage()).rejects.toThrow("Accès non autorisé.");
  });

  it("createSociete rejects", async () => {
    const { createSociete } = await import("@/app/actions/pointage");
    await expect(
      createSociete({ nom: "Test", modeFacturation: "ROTATION", tvaApplicable: false }),
    ).rejects.toThrow("Accès non autorisé.");
  });

  it("updateSociete rejects", async () => {
    const { updateSociete } = await import("@/app/actions/pointage");
    await expect(
      updateSociete("abc", { nom: "Test", modeFacturation: "ROTATION", tvaApplicable: false }),
    ).rejects.toThrow("Accès non autorisé.");
  });

  it("setSocieteActive rejects", async () => {
    const { setSocieteActive } = await import("@/app/actions/pointage");
    await expect(setSocieteActive("abc", false)).rejects.toThrow("Accès non autorisé.");
  });

  it("createCamion rejects", async () => {
    const { createCamion } = await import("@/app/actions/pointage");
    await expect(
      createCamion({ matricule: "DK-1234-AB", type: "PETIT", societeId: "abc" }),
    ).rejects.toThrow("Accès non autorisé.");
  });

  it("setCamionActive rejects", async () => {
    const { setCamionActive } = await import("@/app/actions/pointage");
    await expect(setCamionActive("abc", false)).rejects.toThrow("Accès non autorisé.");
  });

  it("createCarriere rejects", async () => {
    const { createCarriere } = await import("@/app/actions/pointage");
    await expect(createCarriere({ nom: "Carrière test" })).rejects.toThrow("Accès non autorisé.");
  });

  it("updateCarriere rejects", async () => {
    const { updateCarriere } = await import("@/app/actions/pointage");
    await expect(updateCarriere("abc", { nom: "Carrière test" })).rejects.toThrow("Accès non autorisé.");
  });

  it("setCarriereActive rejects", async () => {
    const { setCarriereActive } = await import("@/app/actions/pointage");
    await expect(setCarriereActive("abc", false)).rejects.toThrow("Accès non autorisé.");
  });

  it("listPointeurs rejects", async () => {
    const { listPointeurs } = await import("@/app/actions/pointage");
    await expect(listPointeurs()).rejects.toThrow("Accès non autorisé.");
  });

  it("createPointeur rejects", async () => {
    const { createPointeur } = await import("@/app/actions/pointage");
    await expect(
      createPointeur({ nom: "Diallo", prenom: "Mamadou", email: "test@example.com", role: "POINTEUR" }),
    ).rejects.toThrow("Accès non autorisé.");
  });

  it("updatePointeur rejects", async () => {
    const { updatePointeur } = await import("@/app/actions/pointage");
    await expect(
      updatePointeur("abc", { nom: "Diallo", prenom: "Mamadou", email: "test@example.com", role: "POINTEUR" }),
    ).rejects.toThrow("Accès non autorisé.");
  });

  it("setPointeurActive rejects", async () => {
    const { setPointeurActive } = await import("@/app/actions/pointage");
    await expect(setPointeurActive("abc", false)).rejects.toThrow("Accès non autorisé.");
  });

  it("reinitialiserAppareilPointeur rejects", async () => {
    const { reinitialiserAppareilPointeur } = await import("@/app/actions/pointage");
    await expect(reinitialiserAppareilPointeur("abc")).rejects.toThrow("Accès non autorisé.");
  });

  it("listRotations rejects", async () => {
    const { listRotations } = await import("@/app/actions/pointage");
    await expect(listRotations()).rejects.toThrow("Accès non autorisé.");
  });

  it("contesterRotation rejects", async () => {
    const { contesterRotation } = await import("@/app/actions/pointage");
    await expect(contesterRotation("abc", "doublon")).rejects.toThrow("Accès non autorisé.");
  });

  it("annulerRotation rejects", async () => {
    const { annulerRotation } = await import("@/app/actions/pointage");
    await expect(annulerRotation("abc", "erreur")).rejects.toThrow("Accès non autorisé.");
  });

  it("revaliderRotation rejects", async () => {
    const { revaliderRotation } = await import("@/app/actions/pointage");
    await expect(revaliderRotation("abc")).rejects.toThrow("Accès non autorisé.");
  });

  it("getPointageDashboard rejects", async () => {
    const { getPointageDashboard } = await import("@/app/actions/pointage");
    await expect(getPointageDashboard()).rejects.toThrow("Accès non autorisé.");
  });

  it("genererFacturePointage rejects", async () => {
    const { genererFacturePointage } = await import("@/app/actions/pointage");
    await expect(
      genererFacturePointage({ societeId: "abc", periodeDebut: "2026-12-01", periodeFin: "2026-12-05" }),
    ).rejects.toThrow("Accès non autorisé.");
  });

  it("listFacturesPointage rejects", async () => {
    const { listFacturesPointage } = await import("@/app/actions/pointage");
    await expect(listFacturesPointage()).rejects.toThrow("Accès non autorisé.");
  });

  it("getFacturePointagePdfData rejects", async () => {
    const { getFacturePointagePdfData } = await import("@/app/actions/pointage");
    await expect(getFacturePointagePdfData("abc")).rejects.toThrow("Accès non autorisé.");
  });

  it("setFacturePointageStatut rejects", async () => {
    const { setFacturePointageStatut } = await import("@/app/actions/pointage");
    await expect(setFacturePointageStatut("abc", "VALIDEE")).rejects.toThrow("Accès non autorisé.");
  });

  it("exportRotationsCsv rejects", async () => {
    const { exportRotationsCsv } = await import("@/app/actions/pointage");
    await expect(exportRotationsCsv()).rejects.toThrow("Accès non autorisé.");
  });

  it("generateAndStoreFacturePointagePdf rejects", async () => {
    const { generateAndStoreFacturePointagePdf } = await import("@/app/actions/pointage");
    await expect(generateAndStoreFacturePointagePdf("abc")).rejects.toThrow("Accès non autorisé.");
  });

  it("getFacturePointagePdfUrl rejects", async () => {
    const { getFacturePointagePdfUrl } = await import("@/app/actions/pointage");
    await expect(getFacturePointagePdfUrl("abc")).rejects.toThrow("Accès non autorisé.");
  });

  it("regenererTokenTransparence rejects", async () => {
    const { regenererTokenTransparence } = await import("@/app/actions/pointage");
    await expect(regenererTokenTransparence("abc")).rejects.toThrow("Accès non autorisé.");
  });
});

// ── Actions guarded by getPointeurFromSession() ─────────────────

describe("pointage actions: unauthenticated → getPointeurFromSession() rejects", () => {
  it("enregistrerRotation rejects", async () => {
    const { enregistrerRotation } = await import("@/app/actions/pointage");
    await expect(enregistrerRotation({ camionId: "abc" })).rejects.toThrow("Authentification requise.");
  });

  it("getRotationFormOptions rejects", async () => {
    const { getRotationFormOptions } = await import("@/app/actions/pointage");
    await expect(getRotationFormOptions()).rejects.toThrow("Authentification requise.");
  });

  it("getMesRotationsAujourdhui rejects", async () => {
    const { getMesRotationsAujourdhui } = await import("@/app/actions/pointage");
    await expect(getMesRotationsAujourdhui()).rejects.toThrow("Authentification requise.");
  });
});
