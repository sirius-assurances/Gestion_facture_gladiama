import { beforeEach, describe, expect, it, vi } from "vitest";

// Every exported Server Action must refuse to touch the database when there
// is no authenticated Supabase session. This is the app's only access
// control layer (see app/actions/billing.ts:requireUser), so a regression
// here means any unauthenticated caller gets full read/write access.

const getUser = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser } }),
}));

// lib/auth/allowed-users.ts (now called from requireUser) touches
// prisma.appUser. We whitelist that one surface and throw on anything
// else — so "leaks" past the auth guard still fail loudly.
const appUserFindUnique = vi.fn().mockResolvedValue(null);
const appUserCount = vi.fn().mockResolvedValue(1); // "in effect"
vi.mock("@/lib/prisma", () => ({
  prisma: new Proxy(
    { appUser: { findUnique: appUserFindUnique, count: appUserCount } } as Record<string, unknown>,
    {
      get(target, key) {
        if (key in target) return (target as Record<string, unknown>)[key as string];
        throw new Error(`prisma.${String(key)} should not be reached when access is refused`);
      },
    },
  ),
}));

beforeEach(() => {
  getUser.mockReset();
  getUser.mockResolvedValue({ data: { user: null }, error: null });
});

describe("billing Server Actions without an authenticated session", () => {
  it("getClients rejects", async () => {
    const { getClients } = await import("@/app/actions/billing");
    await expect(getClients()).rejects.toThrow("Authentification requise.");
  });

  it("getInvoices rejects", async () => {
    const { getInvoices } = await import("@/app/actions/billing");
    await expect(getInvoices()).rejects.toThrow("Authentification requise.");
  });

  it("createClient rejects", async () => {
    const { createClient } = await import("@/app/actions/billing");
    await expect(
      createClient({ name: "Test", location: "Dakar", defaultUnitPrice: 600, hasTva: false }),
    ).rejects.toThrow("Authentification requise.");
  });

  it("updateClient rejects", async () => {
    const { updateClient } = await import("@/app/actions/billing");
    await expect(
      updateClient({ id: "abc", name: "Test", location: "Dakar", defaultUnitPrice: 600, hasTva: false }),
    ).rejects.toThrow("Authentification requise.");
  });

  it("removeClient rejects", async () => {
    const { removeClient } = await import("@/app/actions/billing");
    await expect(removeClient("abc")).rejects.toThrow("Authentification requise.");
  });

  it("createInvoice rejects", async () => {
    const { createInvoice } = await import("@/app/actions/billing");
    await expect(
      createInvoice({
        client: "Test",
        periodStart: "2026-09-01",
        periodEnd: "2026-09-17",
        designation: "Fourniture",
        quantity: 100,
        unitPrice: 600,
        hasTva: false,
        totalHt: 60000,
        totalTva: 0,
        totalTtc: 60000,
        status: "Brouillon",
      }),
    ).rejects.toThrow("Authentification requise.");
  });

  it("updateInvoice rejects", async () => {
    const { updateInvoice } = await import("@/app/actions/billing");
    await expect(
      updateInvoice({
        id: "inv-1",
        number: "N°1",
        client: "Test",
        date: "17 Septembre 2026",
        periodStart: "2026-09-01",
        periodEnd: "2026-09-17",
        designation: "Fourniture",
        quantity: 100,
        unitPrice: 600,
        hasTva: false,
        totalHt: 60000,
        totalTva: 0,
        totalTtc: 60000,
        status: "Brouillon",
        createdAt: "2026-09-17T00:00:00.000Z",
      }),
    ).rejects.toThrow("Authentification requise.");
  });

  it("updateInvoiceStatus rejects", async () => {
    const { updateInvoiceStatus } = await import("@/app/actions/billing");
    await expect(updateInvoiceStatus("N°1", "Envoyée")).rejects.toThrow("Authentification requise.");
  });

  it("removeInvoice rejects", async () => {
    const { removeInvoice } = await import("@/app/actions/billing");
    await expect(removeInvoice("N°1")).rejects.toThrow("Authentification requise.");
  });

  it("generateAndStoreInvoicePdf rejects", async () => {
    const { generateAndStoreInvoicePdf } = await import("@/app/actions/billing");
    await expect(generateAndStoreInvoicePdf("inv-1")).rejects.toThrow("Authentification requise.");
  });

  it("setNextInvoiceNumber rejects", async () => {
    const { setNextInvoiceNumber } = await import("@/app/actions/billing");
    await expect(setNextInvoiceNumber(36)).rejects.toThrow("Authentification requise.");
  });

  it("getInvoiceEmailDraft rejects", async () => {
    const { getInvoiceEmailDraft } = await import("@/app/actions/billing");
    await expect(getInvoiceEmailDraft("inv-1")).rejects.toThrow("Authentification requise.");
  });

  // The one action that reaches outside the app entirely: an unauthenticated
  // caller must never be able to make it send mail.
  it("sendInvoiceEmail rejects", async () => {
    const { sendInvoiceEmail } = await import("@/app/actions/billing");
    await expect(
      sendInvoiceEmail({
        invoiceId: "inv-1",
        accountId: "default",
        to: "client@exemple.com",
        subject: "Facture",
        body: "Bonjour",
        markAsSent: false,
      }),
    ).rejects.toThrow("temporairement désactivé");
  });

  it("getInvoicePdfUrl rejects", async () => {
    const { getInvoicePdfUrl } = await import("@/app/actions/billing");
    await expect(getInvoicePdfUrl("inv-1")).rejects.toThrow("Authentification requise.");
  });
});

// A pointeur (field tap role) now has a login — they must still be unable
// to reach any invoice action. Without this guard (previously only
// isUserEmailAllowed), a pointeur could type /invoices in the browser or
// call the Server Action and read/mutate invoices.
describe("billing Server Actions with a pointeur session", () => {
  beforeEach(() => {
    getUser.mockResolvedValue({
      data: { user: { email: "p1@example.com", app_metadata: { role: "pointeur" } } },
      error: null,
    });
    appUserFindUnique.mockResolvedValue({ email: "p1@example.com", actif: true });
  });

  it("getClients refuses a pointeur", async () => {
    const { getClients } = await import("@/app/actions/billing");
    await expect(getClients()).rejects.toThrow("Accès non autorisé.");
  });

  it("getInvoices refuses a pointeur", async () => {
    const { getInvoices } = await import("@/app/actions/billing");
    await expect(getInvoices()).rejects.toThrow("Accès non autorisé.");
  });

  it("updateInvoiceStatus refuses a pointeur — can't mark a facture Payée", async () => {
    const { updateInvoiceStatus } = await import("@/app/actions/billing");
    await expect(updateInvoiceStatus("N°1", "Payée")).rejects.toThrow("Accès non autorisé.");
  });

  it("removeInvoice refuses a pointeur — can't delete an invoice", async () => {
    const { removeInvoice } = await import("@/app/actions/billing");
    await expect(removeInvoice("N°1")).rejects.toThrow("Accès non autorisé.");
  });
});
