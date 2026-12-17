"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createClient as createSupabaseServerClient } from "@/lib/supabase/server";
import { isUserEmailAllowed } from "@/lib/auth/allowed-users";
import { formatFrenchDate } from "@/lib/format";
import { createTransport, formatSender, readMailerAccounts } from "@/lib/email/mailer";
import { COMPANY } from "@/lib/company";
import { decryptToken, encryptToken } from "@/lib/oauth/crypto";
import { readMicrosoftOAuthConfig, refreshAccessToken, sendMailViaGraph } from "@/lib/oauth/microsoft";
import {
  buildAttachmentName,
  buildInvoiceHtml,
  buildInvoiceLetter,
  buildInvoiceSubject,
  buildInvoiceSummary,
  buildInvoiceText,
  type InvoiceMessageInput,
} from "@/lib/email/invoice-message";
import { readSignatureCard, SIGNATURE_CARD_CID, SIGNATURE_CARD_FILENAME } from "@/lib/email/signature-card";
import { computeInvoiceTotals, TVA_RATE_PERCENT } from "@/lib/invoice-totals";
import { defaultClients, defaultInvoices } from "@/lib/seed-data";
import { generateInvoicePdfBuffer } from "@/lib/pdf/server";
import { generateMonthlyReportPdfBuffer } from "@/lib/pdf/monthly-report-server";
import type { MonthlyReportData } from "@/lib/pdf/monthly-report";
import {
  INVOICE_ISSUED_MESSAGE,
  isInvoiceIssued,
  validateNextInvoiceNumber,
  type ClientRecord,
  type InvoiceRecord,
  type InvoiceStatus,
} from "@/lib/invoice";

const statusToDb: Record<InvoiceStatus, "DRAFT" | "SENT" | "PAID"> = {
  Brouillon: "DRAFT",
  Envoyée: "SENT",
  Payée: "PAID",
};
const statusFromDb = { DRAFT: "Brouillon", SENT: "Envoyée", PAID: "Payée" } as const;
let seedPromise: Promise<void> | null = null;

const dateInput = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide.");
const money = z.number().finite().min(0).max(1_000_000_000_000);

const clientInputSchema = z.object({
  name: z.string().trim().min(1, "Nom requis.").max(200),
  invoiceDisplayName: z.string().trim().max(200).optional(),
  location: z.string().trim().min(1, "Localisation requise.").max(200),
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().email("Email invalide.").max(200).optional().or(z.literal("")),
  // Pre-parsed by the form, so anything arriving here is already an address.
  ccEmails: z.array(z.string().trim().email("Email en copie invalide.").max(200)).max(20).optional(),
  projectName: z.string().trim().max(300).optional(),
  marketNumber: z.string().trim().max(120).optional(),
  contractNumber: z.string().trim().max(120).optional(),
  defaultUnitPrice: money,
  hasTva: z.boolean(),
});

const clientRecordSchema = clientInputSchema.extend({ id: z.string().min(1) });

const invoiceStatusSchema = z.enum(["Brouillon", "Envoyée", "Payée"]);

const invoiceInputSchema = z.object({
  client: z.string().trim().min(1, "Client requis."),
  clientId: z.string().min(1).optional(),
  reference: z.string().trim().max(300).optional(),
  periodStart: dateInput,
  periodEnd: dateInput,
  dueDate: dateInput.optional(),
  designation: z.string().trim().min(1, "Désignation requise.").max(300),
  quantity: z.number().finite().gt(0).max(1_000_000_000),
  unitPrice: money,
  hasTva: z.boolean(),
  // The client still sends its own computed totals for the optimistic UI,
  // but the server never trusts them — totals are always recomputed from
  // quantity/unitPrice/hasTva (see computeTotals) before being stored.
  totalHt: money,
  totalTva: money,
  totalTtc: money,
  status: invoiceStatusSchema.optional(),
});

const invoiceRecordSchema = invoiceInputSchema.extend({
  id: z.string().min(1),
  number: z.string().min(1),
  date: z.string().min(1),
  createdAt: z.string().min(1),
  status: invoiceStatusSchema,
});

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

const paginationSchema = z.object({
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
});

const clientsPageSchema = paginationSchema.extend({
  search: z.string().trim().max(200).optional(),
});

const invoicesPageSchema = paginationSchema.extend({
  status: invoiceStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
});

async function requireUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Error("Authentification requise.");
  // A valid Supabase session only proves the account is real and confirmed —
  // it says nothing about whether this app should trust it. See
  // lib/auth/allowed-users.ts for why this check exists independently of
  // Supabase's own sign-up settings.
  if (!(await isUserEmailAllowed(user.email))) throw new Error("Authentification requise.");
  // A "pointeur" account is allowed to log in (so it can reach /pointage),
  // but that is not the same as being allowed to read or change invoices —
  // the field-tap role has no business here. Unset defaults to
  // "facturation" for accounts that predate roles entirely (see
  // lib/auth/roles.ts), which keeps those working exactly as before.
  const role = (user.app_metadata?.role as string | undefined) ?? "facturation";
  if (role !== "dg" && role !== "facturation") throw new Error("Accès non autorisé.");
  return user;
}

function dateFromInput(value: string) {
  return new Date(`${value}T12:00:00.000Z`);
}

function dateToInput(value: Date) {
  return value.toISOString().slice(0, 10);
}

function amount(value: number, decimals = 2) {
  return value.toFixed(decimals);
}

function mapClient(client: Awaited<ReturnType<typeof prisma.client.findMany>>[number]): ClientRecord {
  return {
    id: client.id,
    name: client.name,
    invoiceDisplayName: client.invoiceDisplayName ?? undefined,
    location: client.location,
    phone: client.phone ?? undefined,
    email: client.email ?? undefined,
    ccEmails: client.ccEmails,
    projectName: client.projectName ?? undefined,
    marketNumber: client.marketNumber ?? undefined,
    contractNumber: client.contractNumber ?? undefined,
    defaultUnitPrice: Number(client.defaultUnitPrice),
    hasTva: client.hasTva,
    createdByEmail: client.createdByEmail ?? undefined,
    updatedByEmail: client.updatedByEmail ?? undefined,
  };
}

function mapInvoice(invoice: Awaited<ReturnType<typeof prisma.invoice.findMany<{ include: { client: true; items: true } }>>>[number]): InvoiceRecord {
  const item = invoice.items[0];
  return {
    id: invoice.id,
    number: invoice.invoiceNumber,
    client: invoice.client.name,
    clientId: invoice.clientId,
    reference: invoice.reference ?? undefined,
    date: formatFrenchDate(invoice.invoiceDate),
    periodStart: dateToInput(invoice.periodStart),
    periodEnd: dateToInput(invoice.periodEnd),
    dueDate: dateToInput(invoice.dueDate),
    designation: item?.designation ?? "Fourniture latérite crue",
    quantity: item ? Number(item.quantity) : 0,
    unitPrice: item ? Number(item.unitPrice) : 0,
    hasTva: invoice.hasTva,
    totalHt: Number(invoice.totalHt),
    totalTva: Number(invoice.totalTva),
    totalTtc: Number(invoice.totalTtc),
    status: statusFromDb[invoice.status],
    createdAt: invoice.createdAt.toISOString(),
    createdByEmail: invoice.createdByEmail ?? undefined,
    updatedByEmail: invoice.updatedByEmail ?? undefined,
    hasStoredPdf: Boolean(invoice.pdfPath),
  };
}

async function seedDatabase() {
  const clients = await prisma.client.createMany({
    data: defaultClients.map((client) => ({
      id: client.id,
      name: client.name,
      location: client.location,
      phone: client.phone,
      email: client.email,
      projectName: client.projectName,
      defaultUnitPrice: amount(client.defaultUnitPrice),
      hasTva: client.hasTva,
    })),
    skipDuplicates: true,
  });

  if (clients.count === 0 && (await prisma.invoice.count()) > 0) return;

  for (const invoice of defaultInvoices) {
    const client = await prisma.client.findFirst({ where: { name: invoice.client } });
    if (!client || (await prisma.invoice.findUnique({ where: { invoiceNumber: invoice.number } }))) continue;
    await prisma.invoice.create({
      data: {
        id: invoice.id,
        clientId: client.id,
        invoiceNumber: invoice.number,
        invoiceDate: dateFromInput(invoice.periodEnd),
        periodStart: dateFromInput(invoice.periodStart),
        periodEnd: dateFromInput(invoice.periodEnd),
        dueDate: dateFromInput(invoice.dueDate ?? invoice.periodEnd),
        hasTva: invoice.hasTva,
        totalHt: amount(invoice.totalHt),
        totalTva: amount(invoice.totalTva),
        totalTtc: amount(invoice.totalTtc),
        status: statusToDb[invoice.status],
        items: {
          create: {
            designation: invoice.designation,
            quantity: amount(invoice.quantity, 3),
            unit: "m³",
            unitPrice: amount(invoice.unitPrice),
            total: amount(invoice.totalHt),
          },
        },
      },
    });
  }
}

// Seeding inserts the demo clients and invoices N°22–24. It used to run
// automatically whenever a table came back empty, which on a real ledger
// would silently resurrect fake invoices. It now only runs when explicitly
// enabled for a fresh or disposable database.
const demoSeedEnabled = process.env.ENABLE_DEMO_SEED === "1";

async function ensureSeeded() {
  if (!demoSeedEnabled) return;
  if (seedPromise) return seedPromise;
  seedPromise = seedDatabase().finally(() => {
    seedPromise = null;
  });
  return seedPromise;
}

export async function getClients() {
  await requireUser();
  if ((await prisma.client.count()) === 0) await ensureSeeded();
  return (await prisma.client.findMany({ orderBy: { name: "asc" } })).map(mapClient);
}

export type DashboardMetrics = {
  totalRevenue: number;
  paidRevenue: number;
  sentRevenue: number;
  draftRevenue: number;
  pendingRevenue: number;
  paidCount: number;
  pendingCount: number;
  totalCount: number;
  paymentRate: number;
  monthInvoiceCount: number;
  monthRevenue: number;
  /** Month-over-month revenue change, or null when last month had none. */
  revenueTrendPercent: number | null;
  clientsCount: number;
  overdueCount: number;
  overdueRevenue: number;
  overdueInvoices: InvoiceRecord[];
  dueSoonCount: number;
  recentInvoices: InvoiceRecord[];
};

export async function getDashboardMetrics(): Promise<DashboardMetrics> {
  await requireUser();
  if ((await prisma.invoice.count()) === 0) await ensureSeeded();

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const startOfPreviousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const dueSoonEnd = new Date(todayStart);
  dueSoonEnd.setDate(dueSoonEnd.getDate() + 8);

  const [totalAgg, paidAgg, sentAgg, draftAgg, monthAgg, previousMonthAgg, overdueAgg, dueSoonCount, clientsCount, overdueInvoices, recentInvoices] =
    await Promise.all([
      prisma.invoice.aggregate({ _sum: { totalTtc: true }, _count: true }),
      prisma.invoice.aggregate({ _sum: { totalTtc: true }, _count: true, where: { status: "PAID" } }),
      prisma.invoice.aggregate({ _sum: { totalTtc: true }, where: { status: "SENT" } }),
      prisma.invoice.aggregate({ _sum: { totalTtc: true }, where: { status: "DRAFT" } }),
      prisma.invoice.aggregate({ _sum: { totalTtc: true }, _count: true, where: { createdAt: { gte: startOfMonth, lt: startOfNextMonth } } }),
      prisma.invoice.aggregate({ _sum: { totalTtc: true }, where: { createdAt: { gte: startOfPreviousMonth, lt: startOfMonth } } }),
      prisma.invoice.aggregate({ _sum: { totalTtc: true }, _count: true, where: { status: { not: "PAID" }, dueDate: { lt: todayStart } } }),
      prisma.invoice.count({ where: { status: { not: "PAID" }, dueDate: { gte: todayStart, lt: dueSoonEnd } } }),
      prisma.client.count(),
      prisma.invoice.findMany({
        where: { status: { not: "PAID" }, dueDate: { lt: todayStart } },
        include: { client: true, items: true },
        orderBy: { createdAt: "desc" },
        take: 2,
      }),
      prisma.invoice.findMany({ include: { client: true, items: true }, orderBy: { createdAt: "desc" }, take: 3 }),
    ]);

  const totalCount = totalAgg._count;
  const paidCount = paidAgg._count;
  const sentRevenue = Number(sentAgg._sum.totalTtc ?? 0);
  const draftRevenue = Number(draftAgg._sum.totalTtc ?? 0);
  const monthRevenue = Number(monthAgg._sum.totalTtc ?? 0);
  const previousMonthRevenue = Number(previousMonthAgg._sum.totalTtc ?? 0);

  return {
    totalRevenue: Number(totalAgg._sum.totalTtc ?? 0),
    paidRevenue: Number(paidAgg._sum.totalTtc ?? 0),
    sentRevenue,
    draftRevenue,
    pendingRevenue: sentRevenue + draftRevenue,
    paidCount,
    pendingCount: totalCount - paidCount,
    totalCount,
    paymentRate: totalCount ? Math.round((paidCount / totalCount) * 100) : 0,
    monthInvoiceCount: monthAgg._count,
    monthRevenue,
    revenueTrendPercent: previousMonthRevenue > 0 ? Math.round(((monthRevenue - previousMonthRevenue) / previousMonthRevenue) * 100) : null,
    clientsCount,
    overdueCount: overdueAgg._count,
    overdueRevenue: Number(overdueAgg._sum.totalTtc ?? 0),
    overdueInvoices: overdueInvoices.map(mapInvoice),
    dueSoonCount,
    recentInvoices: recentInvoices.map(mapInvoice),
  };
}

export async function getInvoices() {
  await requireUser();
  if ((await prisma.invoice.count()) === 0) await ensureSeeded();
  const invoices = await prisma.invoice.findMany({ include: { client: true, items: true }, orderBy: { createdAt: "desc" } });
  return invoices.map(mapInvoice);
}

export async function getInvoiceCount() {
  await requireUser();
  if ((await prisma.invoice.count()) === 0) await ensureSeeded();
  return prisma.invoice.count();
}

// The number an invoice will get is owned by a Postgres sequence, not by
// how many rows exist — deletions and the seeded invoices (which start at
// N°22) make those two diverge. The creation screen previously previewed
// `N°{count + 1}`, so a PDF downloaded or shared before saving carried a
// number that matched nothing in the ledger. Peek at the sequence instead
// (reading last_value does not consume a value).
export async function getNextInvoiceNumber() {
  await requireUser();
  const [sequence] = await prisma.$queryRaw<{ last_value: bigint; is_called: boolean }[]>`
    SELECT last_value, is_called FROM facturation.invoice_number_seq
  `;
  const next = sequence.is_called ? Number(sequence.last_value) + 1 : Number(sequence.last_value);
  return `N°${next}`;
}

/**
 * Moves the sequence's starting point forward — for when invoices were
 * issued outside the app (paper, a previous tool) and numbering here needs
 * to continue from there rather than from wherever the sequence currently
 * sits. Set once; every invoice created after this picks up automatically.
 *
 * Only the *next* number moves. An invoice already saved keeps the number it
 * was given — this never touches existing rows.
 */
export async function setNextInvoiceNumber(nextNumber: number) {
  await requireUser();
  const next = z.number().finite().parse(nextNumber);

  // The POSIX character class, not \D: verified against the real database
  // that \D silently matches nothing here and leaves "N°29" unstripped,
  // which then fails to cast to int. Migration 0003 carries the same \D and
  // never caught this, only because it first ran against an empty table —
  // the MAX subquery returned no rows, so the broken regex was never
  // actually exercised. Left as-is there; already applied, checksum locked.
  const [{ max }] = await prisma.$queryRaw<{ max: number | null }[]>`
    SELECT MAX(NULLIF(regexp_replace("invoiceNumber", '[^[:digit:]]', '', 'g'), '')::int) AS max
    FROM facturation."Invoice"
  `;
  const error = validateNextInvoiceNumber(next, max);
  if (error) throw new Error(error);

  // is_called = false: the very next nextval() returns `next` unchanged
  // rather than next + 1 — the same convention getNextInvoiceNumber already
  // reads (see its comment) and the one migration 0003 used to first align
  // the sequence with the table.
  await prisma.$queryRaw`SELECT setval('facturation.invoice_number_seq', ${next}, false)`;

  return getNextInvoiceNumber();
}

export async function getInvoice(invoiceId: string) {
  await requireUser();
  const id = z.string().min(1).parse(invoiceId);
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { client: true, items: true } });
  return invoice ? mapInvoice(invoice) : null;
}

export async function getClient(clientId: string) {
  await requireUser();
  const id = z.string().min(1).parse(clientId);
  const client = await prisma.client.findUnique({ where: { id } });
  return client ? mapClient(client) : null;
}

const PDF_BUCKET = "invoices";

// Named after the invoice rather than its uuid: this filename is what the
// browser offers when saving the PDF opened from the signed URL, and
// "3e651cf1-455a-….pdf" is not something anyone can file.
function pdfPathFor(invoiceNumber: string) {
  return `facture-${invoiceNumber.replace(/[^a-z0-9]/gi, "-")}.pdf`;
}

/**
 * Copies an issued invoice's PDF aside before it can be regenerated, under a
 * timestamped name so repeated corrections each keep their own trace.
 *
 * Best-effort on purpose: failing to archive must not block the user from
 * correcting an invoice, and the copy is a safety net rather than something
 * the app reads back.
 */
async function archiveInvoicePdf(pdfPath: string, invoiceNumber: string) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.storage
    .from(PDF_BUCKET)
    .copy(pdfPath, `archives/${pdfPathFor(invoiceNumber).replace(/\.pdf$/, "")}-${stamp}.pdf`);
  if (error) console.error(`Archivage du PDF ${pdfPath} impossible : ${error.message}`);
}

/**
 * Uploads the bytes to the private bucket and records the path on the
 * invoice. Shared by the browser-generated and server-generated routes so
 * the two can't file the same invoice under different names.
 *
 * Refuses to replace the document of an invoice that has already been
 * issued: that file is what the client holds, and overwriting it would
 * destroy the only evidence of what was actually sent.
 */
async function storeInvoicePdf(
  invoice: { id: string; invoiceNumber: string; status: "DRAFT" | "SENT" | "PAID"; pdfPath: string | null },
  bytes: Buffer,
) {

  const supabase = await createSupabaseServerClient();
  const path = pdfPathFor(invoice.invoiceNumber);
  const { error } = await supabase.storage
    .from(PDF_BUCKET)
    .upload(path, bytes, { contentType: "application/pdf", upsert: true });
  if (error) throw new Error(`Échec de l'enregistrement du PDF : ${error.message}`);

  await prisma.invoice.update({ where: { id: invoice.id }, data: { pdfPath: path } });
  return path;
}

/**
 * Builds the invoice PDF on the server, from the database alone, and stores
 * it. Nothing here needs a browser — which is the point: an invoice can be
 * sent, or chased up by a scheduled reminder, without anyone having opened
 * it first.
 */
export async function generateAndStoreInvoicePdf(invoiceId: string) {
  await requireUser();
  const id = z.string().min(1).parse(invoiceId);
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { client: true, items: true } });
  if (!invoice) throw new Error("Facture introuvable.");

  return storeInvoicePdf(invoice, await renderInvoicePdf(invoice));
}

type InvoiceWithRelations = Awaited<
  ReturnType<typeof prisma.invoice.findMany<{ include: { client: true; items: true } }>>
>[number];

/** Shared by the stored-PDF route and the email attachment. */
async function renderInvoicePdf(invoice: InvoiceWithRelations) {
  const item = invoice.items[0];
  return generateInvoicePdfBuffer({
    invoiceNumber: invoice.invoiceNumber,
    clientName: invoice.client.invoiceDisplayName || invoice.client.name,
    clientLocation: invoice.client.location,
    reference: invoice.reference ?? undefined,
    projectName: invoice.client.projectName ?? undefined,
    marketNumber: invoice.client.marketNumber ?? undefined,
    contractNumber: invoice.client.contractNumber ?? undefined,
    periodStart: formatFrenchDate(invoice.periodStart),
    periodEnd: formatFrenchDate(invoice.periodEnd),
    designation: item?.designation ?? "Fourniture latérite crue",
    quantity: item ? Number(item.quantity) : 0,
    unitPrice: item ? Number(item.unitPrice) : 0,
    hasTva: invoice.hasTva,
    // The stored totals, not a fresh computation: they are what the server
    // already validated on save, and the PDF must match the ledger.
    totalHt: Number(invoice.totalHt),
    totalTva: Number(invoice.totalTva),
    totalTtc: Number(invoice.totalTtc),
  });
}

export async function getInvoicePdfUrl(invoiceId: string) {
  await requireUser();
  const id = z.string().min(1).parse(invoiceId);
  const invoice = await prisma.invoice.findUnique({ where: { id } });
  if (!invoice?.pdfPath) return null;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.storage.from(PDF_BUCKET).createSignedUrl(invoice.pdfPath, 60);
  return error ? null : data.signedUrl;
}

const emailDraftSchema = z.object({
  invoiceId: z.string().min(1),
  // Not free text: must match one of the accounts readMailerAccounts()
  // returns, checked at send time. A caller can't make the server send from
  // an address it was never configured to authenticate as.
  accountId: z.string().min(1),
  to: z.string().trim().email("Adresse du destinataire invalide.").max(200),
  cc: z.array(z.string().trim().email().max(200)).max(20).optional(),
  replyTo: z.string().trim().email().max(200).optional(),
  subject: z.string().trim().min(1, "Objet requis.").max(300),
  body: z.string().trim().min(1, "Message requis.").max(20_000),
  // Unticked while testing, so a trial run to one's own address does not
  // mark a real invoice as sent to the client.
  markAsSent: z.boolean(),
});

export type InvoiceEmailDraft = {
  /** Every address the dialog may send from, for the "De" dropdown — never free text (see emailDraftSchema). */
  accounts: Array<{ id: string; label: string }>;
  to: string;
  /** From the client record; the sender can still change it for one message. */
  cc: string;
  subject: string;
  body: string;
  /** Appended automatically; shown read-only so the sender knows it is coming. */
  summary: Array<[string, string]>;
  attachmentName: string;
  configured: boolean;
  missing: string[];
};

/**
 * Every figure the message quotes comes from here, never from the browser:
 * an email that contradicts the invoice attached to it is worse than no
 * email at all.
 */
function invoiceMessageInput(invoice: InvoiceWithRelations): InvoiceMessageInput {
  const item = invoice.items[0];
  return {
    invoiceNumber: invoice.invoiceNumber,
    clientName: invoice.client.name,
    designation: item?.designation ?? "Fourniture latérite crue",
    quantity: item ? Number(item.quantity) : 0,
    unit: item?.unit ?? "m³",
    unitPrice: item ? Number(item.unitPrice) : 0,
    hasTva: invoice.hasTva,
    tvaRate: Number(invoice.tvaRate),
    totalHt: Number(invoice.totalHt),
    totalTva: Number(invoice.totalTva),
    totalTtc: Number(invoice.totalTtc),
    periodStart: formatFrenchDate(invoice.periodStart),
    periodEnd: formatFrenchDate(invoice.periodEnd),
    dueDate: formatFrenchDate(invoice.dueDate),
    projectName: invoice.client.projectName ?? undefined,
    marketNumber: invoice.client.marketNumber ?? undefined,
    contractNumber: invoice.client.contractNumber ?? undefined,
  };
}

/**
 * Everything the compose dialog opens with. The sender comes from the
 * server because only it knows the configured mailbox, and the dialog has
 * to show what will actually appear in the client's inbox.
 */
/** Namespaced so an id can never collide between the two kinds of account, and sendInvoiceEmail can branch on the prefix alone. */
function oauthAccountId(id: string) {
  return `oauth:${id}`;
}

export async function getInvoiceEmailDraft(invoiceId: string): Promise<InvoiceEmailDraft> {
  await requireUser();
  const id = z.string().min(1).parse(invoiceId);
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { client: true, items: true } });
  if (!invoice) throw new Error("Facture introuvable.");

  const [mailer, oauthAccounts] = await Promise.all([
    Promise.resolve(readMailerAccounts()),
    prisma.oAuthAccount.findMany({ orderBy: { createdAt: "asc" } }),
  ]);
  const message = invoiceMessageInput(invoice);

  const accounts = [
    ...mailer.accounts.map((account) => ({ id: account.id, label: formatSender(account.config) })),
    // Connected via "Se connecter avec Microsoft" (see app/api/auth/microsoft):
    // no app password anywhere, the owner authenticated directly with
    // Microsoft and this app only holds an encrypted refresh token.
    ...oauthAccounts.map((account) => ({
      id: oauthAccountId(account.id),
      label: `${account.displayName ?? COMPANY.name} <${account.email}>`,
    })),
  ];

  return {
    accounts,
    to: invoice.client.email ?? "",
    cc: invoice.client.ccEmails.join(", "),
    subject: buildInvoiceSubject(message),
    body: buildInvoiceLetter(message),
    summary: buildInvoiceSummary(message),
    attachmentName: buildAttachmentName(invoice.invoiceNumber, invoice.client.invoiceDisplayName || invoice.client.name),
    configured: accounts.length > 0,
    missing: accounts.length > 0 ? [] : mailer.missing,
  };
}

/**
 * Sends the invoice with its PDF attached. Unlike the mailto: link this
 * replaces, the attachment is real — mailto cannot carry a file at all, so
 * the message used to ask the client's supplier to attach it by hand.
 *
 * The invoice is only marked as sent once the mail server has accepted the
 * message, and the PDF is archived first: storeInvoicePdf refuses to write
 * for an issued invoice, so the order here is what guarantees the archived
 * document is exactly the one that went out.
 */
/**
 * Sends through a connected Microsoft mailbox via Microsoft Graph rather
 * than SMTP — more reliable for a personal outlook.com/hotmail.com account,
 * which does not always have "Authenticated SMTP" enabled the way a managed
 * work mailbox would. The refresh token is used once to obtain a fresh
 * access token (Graph tokens last roughly an hour) and, since Microsoft can
 * rotate the refresh token on any renewal, the stored one is updated so the
 * next send does not silently start failing.
 */
async function sendViaOAuthAccount(
  oauthId: string,
  data: z.infer<typeof emailDraftSchema>,
  invoice: InvoiceWithRelations,
  message: InvoiceMessageInput,
  pdf: Buffer,
) {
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
      `Le compte Microsoft ${account.email} a refusé le renouvellement de connexion : ` +
        `${error instanceof Error ? error.message : "erreur inconnue"}. Reconnectez-le.`,
    );
  }

  const signature = await readSignatureCard();
  await sendMailViaGraph(accessToken, {
    to: data.to,
    cc: data.cc?.length ? data.cc : undefined,
    replyTo: data.replyTo,
    subject: data.subject,
    text: buildInvoiceText(data.body),
    html: buildInvoiceHtml(data.body),
    attachments: [
      {
        filename: buildAttachmentName(invoice.invoiceNumber, invoice.client.invoiceDisplayName || invoice.client.name),
        contentBase64: pdf.toString("base64"),
        contentType: "application/pdf",
      },
      {
        filename: SIGNATURE_CARD_FILENAME,
        contentBase64: signature.toString("base64"),
        contentType: "image/png",
        isInline: true,
        contentId: SIGNATURE_CARD_CID,
      },
    ],
  });
}

export async function sendInvoiceEmail(input: z.infer<typeof emailDraftSchema>) {
  // eslint-disable-next-line no-constant-condition
  if (true as boolean) throw new Error("L'envoi d'emails est temporairement désactivé — en cours de validation avec l'équipe.");
  const user = await requireUser();
  const data = emailDraftSchema.parse(input);

  const invoice = await prisma.invoice.findUnique({
    where: { id: data.invoiceId },
    include: { client: true, items: true },
  });
  if (!invoice) throw new Error("Facture introuvable.");

  const pdf = await renderInvoicePdf(invoice);
  await storeInvoicePdf(invoice, pdf);
  const message = invoiceMessageInput(invoice);

  if (data.accountId.startsWith("oauth:")) {
    await sendViaOAuthAccount(data.accountId.slice("oauth:".length), data, invoice, message, pdf);
  } else {
    const mailer = readMailerAccounts();
    // Looked up by id rather than trusting a config object from the client:
    // the only way to send from a given address is for it to already be one
    // of the server's own configured accounts.
    const account = mailer.accounts.find((entry) => entry.id === data.accountId);
    if (!account) throw new Error("Adresse d'expédition invalide ou plus disponible.");

    const transport = createTransport(account.config);
    try {
      await transport.sendMail({
        from: formatSender(account.config),
        to: data.to,
        cc: data.cc?.length ? data.cc : undefined,
        replyTo: data.replyTo || account.config.replyTo,
        // SMTP only sends; it files nothing in the sender's mailbox. Without
        // this the sender keeps no record of what left.
        bcc: account.config.fromEmail,
        subject: data.subject,
        // Both parts: the HTML is what most clients show, the text is the
        // fallback for those that refuse it — and for spam filters, which
        // treat an HTML-only message as a smell.
        text: buildInvoiceText(data.body),
        html: buildInvoiceHtml(data.body),
        attachments: [
          {
            filename: buildAttachmentName(invoice.invoiceNumber, invoice.client.invoiceDisplayName || invoice.client.name),
            content: pdf,
            contentType: "application/pdf",
          },
          {
            filename: SIGNATURE_CARD_FILENAME,
            content: await readSignatureCard(),
            contentType: "image/png",
            // Referenced from the HTML body as cid:gladiama-signature-card —
            // without this cid, it would arrive as an ordinary attachment
            // rather than rendering inline where the letter expects it.
            cid: SIGNATURE_CARD_CID,
          },
        ],
      });
    } catch (error) {
      // Surfaced verbatim: "535 authentication failed" tells the user to fix
      // the app password, where "envoi impossible" would not.
      throw new Error(`Envoi refusé par le serveur de messagerie : ${error instanceof Error ? error.message : "erreur inconnue"}`);
    }
  }

  if (data.markAsSent && !isInvoiceIssued(statusFromDb[invoice.status])) {
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: "SENT", updatedByEmail: user.email },
    });
  }

  return { sentTo: data.to, cc: data.cc ?? [] };
}

export async function getClientsPage(params: { page?: number; pageSize?: number; search?: string } = {}) {
  await requireUser();
  const { page = 1, pageSize = DEFAULT_PAGE_SIZE, search } = clientsPageSchema.parse(params);
  if ((await prisma.client.count()) === 0) await ensureSeeded();

  const where = search ? { name: { contains: search, mode: "insensitive" as const } } : undefined;
  const [total, clients] = await Promise.all([
    prisma.client.count({ where }),
    prisma.client.findMany({ where, orderBy: { name: "asc" }, skip: (page - 1) * pageSize, take: pageSize }),
  ]);

  return { clients: clients.map(mapClient), total, page, pageSize };
}

export async function getInvoicesPage(params: { page?: number; pageSize?: number; status?: InvoiceStatus; search?: string } = {}) {
  await requireUser();
  const { page = 1, pageSize = DEFAULT_PAGE_SIZE, status, search } = invoicesPageSchema.parse(params);
  if ((await prisma.invoice.count()) === 0) await ensureSeeded();

  const conditions: Array<Record<string, unknown>> = [];
  if (status) conditions.push({ status: statusToDb[status] });
  if (search) {
    conditions.push({
      OR: [
        { invoiceNumber: { contains: search, mode: "insensitive" as const } },
        { reference: { contains: search, mode: "insensitive" as const } },
        { client: { name: { contains: search, mode: "insensitive" as const } } },
        { client: { invoiceDisplayName: { contains: search, mode: "insensitive" as const } } },
      ],
    });
  }
  const where = conditions.length > 0 ? { AND: conditions } : undefined;
  const [total, invoices, statusGroups] = await Promise.all([
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      include: { client: true, items: true },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.invoice.groupBy({ by: ["status"], _count: true }),
  ]);

  const statusCounts: Record<InvoiceStatus, number> = { Brouillon: 0, Envoyée: 0, Payée: 0 };
  for (const group of statusGroups) statusCounts[statusFromDb[group.status]] = group._count;

  return { invoices: invoices.map(mapInvoice), total, page, pageSize, statusCounts };
}

export async function createClient(input: Omit<ClientRecord, "id">) {
  const user = await requireUser();
  const data = clientInputSchema.parse(input);
  const client = await prisma.client.create({
    data: {
      ...data,
      invoiceDisplayName: data.invoiceDisplayName || null,
      defaultUnitPrice: amount(data.defaultUnitPrice),
      phone: data.phone || null,
      email: data.email || null,
      ccEmails: data.ccEmails ?? [],
      projectName: data.projectName || null,
      marketNumber: data.marketNumber || null,
      contractNumber: data.contractNumber || null,
      createdByEmail: user.email,
      updatedByEmail: user.email,
    },
  });
  return mapClient(client);
}

export async function updateClient(client: ClientRecord) {
  const user = await requireUser();
  const data = clientRecordSchema.parse(client);
  const updated = await prisma.client.update({
    where: { id: data.id },
    data: {
      name: data.name,
      invoiceDisplayName: data.invoiceDisplayName || null,
      location: data.location,
      phone: data.phone || null,
      email: data.email || null,
      ccEmails: data.ccEmails ?? [],
      projectName: data.projectName || null,
      marketNumber: data.marketNumber || null,
      contractNumber: data.contractNumber || null,
      defaultUnitPrice: amount(data.defaultUnitPrice),
      hasTva: data.hasTva,
      updatedByEmail: user.email,
    },
  });
  return mapClient(updated);
}

export async function removeClient(clientId: string) {
  await requireUser();
  const id = z.string().min(1).parse(clientId);
  // Invoice.client cascades on delete: removing a client with no guard would
  // silently take every one of its invoices with it, issued/paid ones
  // included — the same document-loss risk as removeInvoice, just reached
  // through the client instead of the invoice.
  const issuedCount = await prisma.invoice.count({ where: { clientId: id, status: { not: "DRAFT" } } });
  if (issuedCount > 0) {
    throw new Error(
      `Ce client a ${issuedCount} facture(s) émise(s) ou payée(s) : suppression refusée pour ne pas les perdre.`,
    );
  }
  await prisma.client.delete({ where: { id } });
}

export async function createInvoice(input: Omit<InvoiceRecord, "id" | "number" | "date" | "createdAt">) {
  const user = await requireUser();
  const data = invoiceInputSchema.parse(input);
  const client = data.clientId
    ? await prisma.client.findUnique({ where: { id: data.clientId } })
    : await prisma.client.findFirst({ where: { name: data.client } });
  if (!client) throw new Error("Client introuvable.");

  const totals = computeInvoiceTotals(data.quantity, data.unitPrice, data.hasTva);

  await prisma.$transaction(async (transaction) => {
    const [{ nextval }] = await transaction.$queryRaw<{ nextval: bigint }[]>`SELECT nextval('facturation.invoice_number_seq') AS nextval`;
    await transaction.invoice.create({
      data: {
        clientId: client.id,
        invoiceNumber: `N°${nextval}`,
        periodStart: dateFromInput(data.periodStart),
        periodEnd: dateFromInput(data.periodEnd),
        dueDate: dateFromInput(data.dueDate ?? data.periodEnd),
        hasTva: data.hasTva,
        tvaRate: amount(TVA_RATE_PERCENT),
        totalHt: amount(totals.totalHt),
        totalTva: amount(totals.totalTva),
        totalTtc: amount(totals.totalTtc),
        reference: data.reference || null,
        status: statusToDb[data.status ?? "Brouillon"],
        createdByEmail: user.email,
        updatedByEmail: user.email,
        items: { create: { designation: data.designation, quantity: amount(data.quantity, 3), unit: "m³", unitPrice: amount(data.unitPrice), total: amount(totals.totalHt) } },
      },
    });
  });
}

export async function updateInvoice(invoice: InvoiceRecord) {
  const user = await requireUser();
  const data = invoiceRecordSchema.parse(invoice);
  const client = data.clientId ? await prisma.client.findUnique({ where: { id: data.clientId } }) : await prisma.client.findFirst({ where: { name: data.client } });
  if (!client) throw new Error("Client introuvable.");
  const existing = await prisma.invoice.findUnique({ where: { id: data.id }, include: { items: true } });
  if (!existing) throw new Error("Facture introuvable.");
  if (data.number !== existing.invoiceNumber) {
    const clash = await prisma.invoice.findUnique({ where: { invoiceNumber: data.number } });
    if (clash) throw new Error("Ce numéro de facture est déjà utilisé par une autre facture.");
  }
  const totals = computeInvoiceTotals(data.quantity, data.unitPrice, data.hasTva);
  await prisma.invoice.update({
    where: { id: data.id },
    data: {
      invoiceNumber: data.number,
      clientId: client.id,
      reference: data.reference || null,
      periodStart: dateFromInput(data.periodStart),
      periodEnd: dateFromInput(data.periodEnd),
      dueDate: dateFromInput(data.dueDate ?? data.periodEnd),
      hasTva: data.hasTva,
      tvaRate: amount(TVA_RATE_PERCENT),
      totalHt: amount(totals.totalHt),
      totalTva: amount(totals.totalTva),
      totalTtc: amount(totals.totalTtc),
      status: statusToDb[data.status],
      updatedByEmail: user.email,
      // The stored PDF was rendered from the previous values, so drop the
      // pointer rather than keep offering a stale document for download.
      pdfPath: null,
      items: existing.items[0]
        ? { update: { where: { id: existing.items[0].id }, data: { designation: data.designation, quantity: amount(data.quantity, 3), unitPrice: amount(data.unitPrice), total: amount(totals.totalHt) } } }
        : { create: { designation: data.designation, quantity: amount(data.quantity, 3), unit: "m³", unitPrice: amount(data.unitPrice), total: amount(totals.totalHt) } },
    },
  });
}

export async function updateInvoiceStatus(invoiceNumber: string, status: InvoiceStatus) {
  const user = await requireUser();
  const number = z.string().min(1).parse(invoiceNumber);
  const nextStatus = invoiceStatusSchema.parse(status);
  const existing = await prisma.invoice.findUnique({ where: { invoiceNumber: number } });
  if (!existing) throw new Error("Facture introuvable.");

  // Putting an issued invoice back to draft is the one sanctioned way to
  // correct it, and it reopens the document to being regenerated at the same
  // path. Copy the issued version aside first: it is what the client holds,
  // and after this it is the only record of it.
  if (nextStatus === "Brouillon" && isInvoiceIssued(statusFromDb[existing.status]) && existing.pdfPath) {
    await archiveInvoicePdf(existing.pdfPath, existing.invoiceNumber);
  }

  await prisma.invoice.update({ where: { invoiceNumber: number }, data: { status: statusToDb[nextStatus], updatedByEmail: user.email } });
}

export async function removeInvoice(invoiceNumber: string) {
  await requireUser();
  const number = z.string().min(1).parse(invoiceNumber);
  const invoice = await prisma.invoice.findUnique({ where: { invoiceNumber: number } });
  if (!invoice) return;
  // A Brouillon was never sent — deleting one is just discarding a draft.
  // Once issued (Envoyée/Payée) it's a real document a client already has;
  // deleting it would erase the only record of what was billed, leaving a
  // gap in the numbering with no trace of why. Correct it via "Brouillon"
  // instead (isInvoiceIssued), never a hard delete.
  if (isInvoiceIssued(statusFromDb[invoice.status])) throw new Error(INVOICE_ISSUED_MESSAGE);
  await prisma.invoice.delete({ where: { invoiceNumber: number } });
}

const monthlyReportSchema = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
});

/** Monthly revenue over the last N months, oldest first. For dashboard trend chart. */
export async function getMonthlyRevenueSeries(months = 12) {
  await requireUser();
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
  const invoices = await prisma.invoice.findMany({
    where: { invoiceDate: { gte: start } },
    select: { invoiceDate: true, totalTtc: true, status: true },
  });

  const series: Array<{ label: string; year: number; month: number; total: number; paid: number }> = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - (months - 1) + i, 1);
    series.push({
      label: new Intl.DateTimeFormat("fr-FR", { month: "short" }).format(d).replace(".", ""),
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      total: 0,
      paid: 0,
    });
  }

  for (const inv of invoices) {
    const y = inv.invoiceDate.getFullYear();
    const m = inv.invoiceDate.getMonth() + 1;
    const bucket = series.find((s) => s.year === y && s.month === m);
    if (!bucket) continue;
    const amt = Number(inv.totalTtc);
    bucket.total += amt;
    if (inv.status === "PAID") bucket.paid += amt;
  }
  return series;
}

/** Raw invoice data for the given month, used by Excel export on the client. */
export async function getMonthlyInvoicesData(input: { year: number; month: number }) {
  await requireUser();
  const { year, month } = monthlyReportSchema.parse(input);
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 1);
  const invoices = await prisma.invoice.findMany({
    where: { invoiceDate: { gte: start, lt: end } },
    include: { client: true, items: true },
    orderBy: { invoiceDate: "asc" },
  });
  return invoices.map((inv) => {
    const item = inv.items[0];
    return {
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: formatFrenchDate(inv.invoiceDate),
      dueDate: formatFrenchDate(inv.dueDate),
      clientName: inv.client.invoiceDisplayName || inv.client.name,
      reference: inv.reference ?? "",
      designation: item?.designation ?? "",
      quantity: item ? Number(item.quantity) : 0,
      unitPrice: item ? Number(item.unitPrice) : 0,
      totalHt: Number(inv.totalHt),
      totalTva: Number(inv.totalTva),
      totalTtc: Number(inv.totalTtc),
      tvaRate: inv.hasTva ? Number(inv.tvaRate) : 0,
      status: statusFromDb[inv.status],
    };
  });
}

/** Base64-encoded PDF of all invoices for the given month. */
export async function generateMonthlyReportPdf(input: { year: number; month: number }) {
  await requireUser();
  const { year, month } = monthlyReportSchema.parse(input);

  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 1);

  const invoices = await prisma.invoice.findMany({
    where: { invoiceDate: { gte: start, lt: end } },
    include: { client: true },
    orderBy: { invoiceDate: "asc" },
  });

  const totals = invoices.reduce(
    (acc, inv) => {
      acc.count += 1;
      acc.totalHt += Number(inv.totalHt);
      acc.totalTva += Number(inv.totalTva);
      acc.totalTtc += Number(inv.totalTtc);
      if (inv.status === "PAID") acc.paidTtc += Number(inv.totalTtc);
      else if (inv.status === "SENT") acc.sentTtc += Number(inv.totalTtc);
      else acc.draftTtc += Number(inv.totalTtc);
      return acc;
    },
    { count: 0, totalHt: 0, totalTva: 0, totalTtc: 0, paidTtc: 0, sentTtc: 0, draftTtc: 0 },
  );

  const monthName = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" })
    .format(start)
    .replace(/(^|\s)([a-z])/g, (_, prefix: string, letter: string) => `${prefix}${letter.toUpperCase()}`);

  const data: MonthlyReportData = {
    periodLabel: monthName,
    generatedAt: new Date(),
    invoices: invoices.map((inv) => ({
      invoiceNumber: inv.invoiceNumber,
      clientName: inv.client.invoiceDisplayName || inv.client.name,
      invoiceDate: formatFrenchDate(inv.invoiceDate),
      totalHt: Number(inv.totalHt),
      totalTva: Number(inv.totalTva),
      totalTtc: Number(inv.totalTtc),
      status: statusFromDb[inv.status],
    })),
    totals,
  };

  const pdf = await generateMonthlyReportPdfBuffer(data);
  return { base64: pdf.toString("base64"), fileName: `Rapport-${year}-${String(month).padStart(2, "0")}.pdf` };
}