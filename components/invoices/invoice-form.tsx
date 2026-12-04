"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, FileText, Mail, MessageCircle, Save } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { createInvoice, getClients, getNextInvoiceNumber, setNextInvoiceNumber } from "@/app/actions/billing";
import type { ClientRecord } from "@/lib/invoice";
import { computeInvoiceTotals, TVA_RATE_PERCENT } from "@/lib/invoice-totals";
import { formatCfa, formatFrenchDate } from "@/lib/format";
import { downloadInvoicePdf, generateInvoiceDocument, type InvoicePdfData } from "@/lib/pdf/generator";
import { openEmailFallback, openWhatsAppFallback, sharePDF } from "@/lib/share";

export default function InvoiceForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [clientName, setClientName] = useState("");
  const [quantity, setQuantity] = useState(4050);
  const [unitPrice, setUnitPrice] = useState(600);
  const [hasTva, setHasTva] = useState(false);
  const [designation, setDesignation] = useState("Fourniture latérite crue");
  const [periodStart, setPeriodStart] = useState("2026-09-01");
  const [periodEnd, setPeriodEnd] = useState("2026-09-17");
  const [dueDate, setDueDate] = useState("2026-10-17");
  const [saving, setSaving] = useState(false);
  const [shareNotice, setShareNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [nextNumber, setNextNumber] = useState("");
  const [numberInput, setNumberInput] = useState("");
  const [numberError, setNumberError] = useState("");
  const [numberSaving, setNumberSaving] = useState(false);

  useEffect(() => {
    async function loadForm() {
      const [storedClients, upcomingNumber] = await Promise.all([getClients(), getNextInvoiceNumber()]);
      setClients(storedClients);
      setNextNumber(upcomingNumber);
      setNumberInput(upcomingNumber.replace(/\D/g, ""));
      const preferredClientId = searchParams.get("client");
      const initialClient = storedClients.find((client) => client.id === preferredClientId) ?? storedClients[0];

      if (initialClient) {
        setClientName(initialClient.name);
        setUnitPrice(initialClient.defaultUnitPrice);
        setHasTva(initialClient.hasTva);
      }
    }
    void loadForm();
    // Mount-only: searchParams can get a new identity from Next.js without the
    // "client" query actually changing, and re-running this would silently
    // overwrite whichever client the user has since picked from the dropdown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totals = useMemo(
    () => computeInvoiceTotals(quantity, unitPrice, hasTva),
    [hasTva, quantity, unitPrice],
  );

  function handleClientChange(name: string) {
    const client = clients.find((item) => item.name === name);
    setClientName(name);
    if (client) {
      setUnitPrice(client.defaultUnitPrice);
      setHasTva(client.hasTva);
    }
  }

  async function confirmNumberEdit() {
    const parsed = Number(numberInput);
    if (!Number.isInteger(parsed) || parsed < 1) {
      setNumberError("Entrez un numéro entier positif.");
      return;
    }
    // Nothing changed: the field still shows today's prediction — no point
    // round-tripping to the server to "set" it to what it already is.
    if (`N°${parsed}` === nextNumber) return;

    setNumberSaving(true);
    setNumberError("");
    try {
      // Only moves where the *next* invoice created will start counting from
      // — never an existing invoice's number, which stays fixed once saved.
      const updated = await setNextInvoiceNumber(parsed);
      setNextNumber(updated);
      setNumberInput(updated.replace(/\D/g, ""));
    } catch (error) {
      setNumberError(error instanceof Error ? error.message : "Impossible de modifier le numéro.");
    } finally {
      setNumberSaving(false);
    }
  }

  function getPdfData(): InvoicePdfData {
    const client = clients.find((item) => item.name === clientName);
    return {
      invoiceNumber: nextNumber,
      clientName: client?.invoiceDisplayName || clientName,
      clientLocation: client?.location ?? "Dakar, Sénégal",
      projectName: client?.projectName,
      marketNumber: client?.marketNumber,
      contractNumber: client?.contractNumber,
      periodStart: formatFrenchDate(periodStart),
      periodEnd: formatFrenchDate(periodEnd),
      designation,
      quantity,
      unitPrice,
      hasTva,
      totalHt: totals.totalHt,
      totalTva: totals.totalTva,
      totalTtc: totals.totalTtc,
    };
  }

  async function handleSave() {
    const invoice = {
      client: clientName,
      clientId: clients.find((client) => client.name === clientName)?.id,
      periodStart,
      periodEnd,
      dueDate,
      designation,
      quantity,
      unitPrice,
      hasTva,
      totalHt: totals.totalHt,
      totalTva: totals.totalTva,
      totalTtc: totals.totalTtc,
      status: "Brouillon" as const,
    };
    setActionError("");
    setSaving(true);
    try {
      await createInvoice(invoice);
    } catch {
      setActionError("Impossible d'enregistrer cette facture. Vérifiez les champs et réessayez.");
      setSaving(false);
      return;
    }
    // Straight to the Brouillons list rather than leaving the sender on a now
    // half-stale form: afficher/envoyer the invoice they just saved is the
    // very next thing they do.
    router.push("/invoices?status=Brouillon");
  }

  async function handleDownload() {
    setActionError("");
    try {
      await downloadInvoicePdf(getPdfData());
    } catch {
      setActionError("Impossible de générer le PDF de cette facture.");
    }
  }

  async function handleShare(channel: "whatsapp" | "email") {
    setActionError("");
    const data = getPdfData();
    const client = clients.find((item) => item.name === clientName);
    const invoiceNumber = data.invoiceNumber;
    const fileName = `Facture_${invoiceNumber.replace(/[^a-z0-9]/gi, "_")}_${data.clientName.replace(/\s+/g, "_")}.pdf`;
    const totalFormatted = formatCfa(totals.totalTtc);
    let doc;
    try {
      doc = await generateInvoiceDocument(data);
    } catch {
      setActionError("Impossible de générer le PDF à partager.");
      return;
    }
    const result = await sharePDF(doc.output("blob"), fileName, clientName, invoiceNumber, totalFormatted, data.periodStart, data.periodEnd);
    if (result.success || result.method === "cancelled") return;
    doc.save(fileName);
    if (channel === "whatsapp") openWhatsAppFallback(fileName, clientName, invoiceNumber, totalFormatted, client?.phone);
    else openEmailFallback(fileName, clientName, invoiceNumber, totalFormatted, data.periodStart, data.periodEnd, client?.email);
    setShareNotice("PDF téléchargé. Attachez-le dans votre conversation.");
    window.setTimeout(() => setShareNotice(""), 5000);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
      <section className="rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5 sm:p-7">
        <div className="mb-7 flex items-center justify-between border-b border-[#e4e3dd] pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#9ba1a7]">Étape 1</p>
            <h2 className="mt-1 font-[var(--font-space-grotesk)] text-xl font-bold">Client et période</h2>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#fff1df] text-sm font-bold text-[#e8712b]">1</span>
        </div>

        <div className="space-y-5">
          {/* Most of the time this just confirms the predicted number, but
              it's where to type the real one when invoices were already
              issued outside the app (paper, a previous tool) and numbering
              here needs to pick up where those left off. Only the *next*
              number moves — an invoice already saved keeps the one it was
              given, which stays fixed once assigned (lib/invoice.ts,
              isInvoiceIssued). */}
          <label className="block">
            <span className="mb-2 block text-sm font-semibold">Numéro de facture</span>
            <div className="flex items-center gap-2">
              <span className="relative flex flex-1 items-center gap-1.5 rounded-xl border border-[#d9d8d1] bg-white px-4 py-3 focus-within:border-[#e8712b]">
                <span className="text-sm font-semibold text-[#9ba1a7]">N°</span>
                <input
                  className="w-full bg-transparent text-sm outline-none"
                  inputMode="numeric"
                  onChange={(event) => setNumberInput(event.target.value.replace(/\D/g, ""))}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void confirmNumberEdit();
                  }}
                  value={numberInput}
                />
              </span>
              <button
                className="shrink-0 rounded-xl border border-[#d9d8d1] bg-white px-4 py-3 text-sm font-semibold text-[#172238] hover:border-[#e8712b] disabled:cursor-not-allowed disabled:opacity-40"
                disabled={numberSaving || !numberInput || `N°${numberInput}` === nextNumber}
                onClick={confirmNumberEdit}
                type="button"
              >
                {numberSaving ? "…" : "Valider"}
              </button>
            </div>
            {numberError && <p className="mt-2 text-xs text-[#c13a3a]">{numberError}</p>}
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold">Client</span>
            <span className="relative block">
              <select className="w-full appearance-none rounded-xl border border-[#d9d8d1] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#e8712b]" value={clientName} onChange={(event) => handleClientChange(event.target.value)}>
                {clients.map((client) => (
                  <option key={client.id}>{client.name}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-4 top-3.5 text-[#6f7885]" size={18} />
            </span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-sm font-semibold">Début de période</span>
              <input className="w-full rounded-xl border border-[#d9d8d1] bg-white px-4 py-3 text-sm outline-none focus:border-[#e8712b]" type="date" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} />
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-semibold">Fin de période</span>
              <input className="w-full rounded-xl border border-[#d9d8d1] bg-white px-4 py-3 text-sm outline-none focus:border-[#e8712b]" type="date" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} />
            </label>

            <label className="block sm:col-span-2">
              <span className="mb-2 block text-sm font-semibold">Échéance de paiement</span>
              <input className="w-full rounded-xl border border-[#d9d8d1] bg-white px-4 py-3 text-sm outline-none focus:border-[#e8712b]" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
              <span className="mt-2 block text-xs text-[#6f7885]">Cette date alimente les alertes de paiement en retard.</span>
            </label>
          </div>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold">Désignation</span>
            <input className="w-full rounded-xl border border-[#d9d8d1] bg-white px-4 py-3 text-sm outline-none focus:border-[#e8712b]" value={designation} onChange={(event) => setDesignation(event.target.value)} />
          </label>
        </div>

        <div className="mb-7 mt-10 flex items-center justify-between border-b border-[#e4e3dd] pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#9ba1a7]">Étape 2</p>
            <h2 className="mt-1 font-[var(--font-space-grotesk)] text-xl font-bold">Détails de la fourniture</h2>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#fff1df] text-sm font-bold text-[#e8712b]">2</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto]">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold">Quantité <span className="font-normal text-[#6f7885]">(m³)</span></span>
            <input className="w-full rounded-xl border border-[#d9d8d1] bg-white px-4 py-3 text-sm outline-none focus:border-[#e8712b]" min="0" type="number" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold">Prix unitaire <span className="font-normal text-[#6f7885]">(FCFA)</span></span>
            <input className="w-full rounded-xl border border-[#d9d8d1] bg-white px-4 py-3 text-sm outline-none focus:border-[#e8712b]" min="0" type="number" value={unitPrice} onChange={(event) => setUnitPrice(Number(event.target.value))} />
          </label>

          <div>
            <span className="mb-2 block text-sm font-semibold">Unité</span>
            <div className="rounded-xl border border-[#d9d8d1] bg-[#f5f4f0] px-4 py-3 text-sm text-[#6f7885]">m³</div>
          </div>
        </div>

        <label className="mt-7 flex cursor-pointer items-center justify-between rounded-xl border border-[#e4e3dd] bg-white p-4">
          <span>
            <span className="block text-sm font-semibold">Appliquer la TVA</span>
            <span className="mt-1 block text-xs text-[#6f7885]">TVA applicable au taux de {TVA_RATE_PERCENT}%</span>
          </span>
          <input checked={hasTva} className="h-5 w-5 accent-[#e8712b]" type="checkbox" onChange={(event) => setHasTva(event.target.checked)} />
        </label>

        <button
          className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#172238] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#263957] disabled:cursor-not-allowed disabled:opacity-60"
          disabled={saving}
          type="button"
          onClick={handleSave}
        >
          {saving ? (
            <>
              <Check size={18} /> Enregistrement…
            </>
          ) : (
            <>
              <Save size={18} /> Enregistrer le brouillon
            </>
          )}
        </button>
      </section>

      <aside className="h-fit rounded-2xl bg-[#172238] p-5 text-white sm:p-7 lg:sticky lg:top-8">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8712b]/15 text-[#e8712b]">
            <FileText size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-[0.15em] text-white/50">Aperçu total</p>
            <p className="font-[var(--font-space-grotesk)] text-lg font-bold">Facture {nextNumber || "…"}</p>
          </div>
        </div>

        <div className="space-y-4 border-b border-white/10 pb-6 text-sm">
          <div className="flex justify-between text-white/65">
            <span>Client</span>
            <span className="font-semibold text-white">{clientName}</span>
          </div>
          <div className="flex justify-between text-white/65">
            <span>Fourniture</span>
            <span className="font-semibold text-white">{quantity.toLocaleString("fr-FR")} m³</span>
          </div>
          <div className="flex justify-between text-white/65">
            <span>Prix unitaire</span>
            <span className="font-semibold text-white">{formatCfa(unitPrice)}</span>
          </div>
        </div>

        <div className="space-y-3 py-6 text-sm">
          <div className="flex justify-between text-white/65">
            <span>Total HT</span>
            <span className="font-semibold text-white">{formatCfa(totals.totalHt)}</span>
          </div>
          {hasTva && (
            <div className="flex justify-between text-white/65">
              <span>TVA ({TVA_RATE_PERCENT}%)</span>
              <span className="font-semibold text-white">{formatCfa(totals.totalTva)}</span>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-[#e8712b] p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/70">Total TTC</p>
          <p className="mt-2 font-[var(--font-space-grotesk)] text-2xl font-bold">{formatCfa(totals.totalTtc)}</p>
        </div>

        <div className="mt-5 grid gap-2">
          <button className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#e8712b] px-5 py-3 text-sm font-semibold text-white hover:bg-[#d86322]" type="button" onClick={handleDownload}>
            <FileText size={17} /> Télécharger PDF
          </button>
          <button className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1db954]" type="button" onClick={() => handleShare("whatsapp")}>
            <MessageCircle size={17} /> WhatsApp
          </button>
          <button className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/20 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10" type="button" onClick={() => handleShare("email")}>
            <Mail size={17} /> Email
          </button>
        </div>

        {shareNotice && <p className="mt-4 rounded-lg bg-white/10 px-3 py-2 text-center text-xs text-white/80">{shareNotice}</p>}
        {actionError && (
          <p className="mt-4 rounded-lg bg-[#c13a3a]/20 px-3 py-2 text-center text-xs font-semibold text-[#ffd9d9]">{actionError}</p>
        )}
        <p className="mt-6 text-center text-xs leading-5 text-white/45">Le numéro de facture sera attribué automatiquement à l&apos;enregistrement.</p>
      </aside>
    </div>
  );
}
