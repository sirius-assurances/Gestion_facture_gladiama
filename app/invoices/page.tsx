"use client";

import Link from "next/link";
import { AlertTriangle, ChevronLeft, ChevronRight, Eye, FileText, Plus, Search, Table, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { generateMonthlyReportPdf, getInvoicesPage, getMonthlyInvoicesData, removeInvoice, updateInvoiceStatus as updateInvoiceStatusInDatabase } from "@/app/actions/billing";
import {
  getInvoiceDueDate,
  isInvoiceOverdue,
  invoiceStatusMeta,
  invoiceStatusOrder,
  invoiceStatusStyles,
  type InvoiceRecord,
  type InvoiceStatus,
} from "@/lib/invoice";

const filterOptions: Array<"Toutes" | InvoiceStatus> = ["Toutes", "Brouillon", "Envoyée", "Payée"];
const PAGE_SIZE = 15;

// useSearchParams forces this below "/invoices" to opt out of static
// prerendering unless wrapped in Suspense (it reads the ?status= redirect
// target from invoice-form.tsx's save-draft redirect).
export default function InvoicesPage() {
  return (
    <Suspense>
      <InvoicesPageContent />
    </Suspense>
  );
}

function InvoicesPageContent() {
  const searchParams = useSearchParams();
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  // Lets a redirect land here already filtered — e.g. straight to Brouillon
  // after saving a new draft — via ?status=Brouillon. Read once: this filter
  // is then owned by changeFilter, same as the rest of the page's state.
  const [filter, setFilter] = useState<"Toutes" | InvoiceStatus>(() => {
    const requested = searchParams.get("status");
    return (filterOptions as string[]).includes(requested ?? "") ? (requested as InvoiceStatus) : "Toutes";
  });
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusCounts, setStatusCounts] = useState<Record<InvoiceStatus, number>>({ Brouillon: 0, Envoyée: 0, Payée: 0 });
  // Bumped after a mutation to re-run the fetch effect below without
  // calling it imperatively.
  const [reloadToken, setReloadToken] = useState(0);
  // Deleting used to happen on the first click of a bare trash icon, with
  // no way back; the row now asks for confirmation first.
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMonth, setReportMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [reportPending, setReportPending] = useState(false);
  const [reportError, setReportError] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => { setPage(1); }, [debouncedSearch]);
  // Without this the list renders "aucune facture" while it is still
  // loading, telling the user their register is empty when it isn't.
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadPage() {
      setLoading(true);
      const result = await getInvoicesPage({ page, pageSize: PAGE_SIZE, status: filter === "Toutes" ? undefined : filter, search: debouncedSearch || undefined });
      if (!active) return;
      setInvoices(result.invoices);
      setTotal(result.total);
      setStatusCounts(result.statusCounts);
      setLoading(false);
    }
    void loadPage();
    return () => {
      active = false;
    };
  }, [page, filter, reloadToken, debouncedSearch]);

  const changeFilter = (next: "Toutes" | InvoiceStatus) => {
    setFilter(next);
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const updateStatus = async (invoiceNumber: string, status: InvoiceStatus) => {
    await updateInvoiceStatusInDatabase(invoiceNumber, status);
    setReloadToken((token) => token + 1);
  };

  const statusSummary = invoiceStatusOrder.map((status) => ({ status, count: statusCounts[status] }));

  const downloadMonthlyReport = async () => {
    setReportError("");
    setReportPending(true);
    try {
      const [yearStr, monthStr] = reportMonth.split("-");
      const result = await generateMonthlyReportPdf({ year: Number(yearStr), month: Number(monthStr) });
      const bytes = Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = result.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setReportOpen(false);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : "Génération impossible.");
    } finally {
      setReportPending(false);
    }
  };

  const downloadMonthlyExcel = async () => {
    setReportError("");
    setReportPending(true);
    try {
      const [yearStr, monthStr] = reportMonth.split("-");
      const rows = await getMonthlyInvoicesData({ year: Number(yearStr), month: Number(monthStr) });
      const XLSX = await import("xlsx");
      const totals = rows.reduce(
        (acc, r) => ({ ht: acc.ht + r.totalHt, tva: acc.tva + r.totalTva, ttc: acc.ttc + r.totalTtc }),
        { ht: 0, tva: 0, ttc: 0 },
      );
      const data = [
        ["N°", "Date", "Échéance", "Client", "Référence", "Désignation", "Quantité", "P.U.", "HT", "TVA (%)", "TVA", "TTC", "Statut"],
        ...rows.map((r) => [
          r.invoiceNumber, r.invoiceDate, r.dueDate, r.clientName, r.reference, r.designation,
          r.quantity, r.unitPrice, r.totalHt, r.tvaRate, r.totalTva, r.totalTtc, r.status,
        ]),
        [],
        ["", "", "", "", "", "", "", "TOTAL", totals.ht, "", totals.tva, totals.ttc, ""],
      ];
      const ws = XLSX.utils.aoa_to_sheet(data);
      ws["!cols"] = [{ wch: 10 }, { wch: 18 }, { wch: 18 }, { wch: 30 }, { wch: 25 }, { wch: 30 }, { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 12 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Factures");
      XLSX.writeFile(wb, `Factures-${yearStr}-${monthStr.padStart(2, "0")}.xlsx`);
      setReportOpen(false);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : "Export impossible.");
    } finally {
      setReportPending(false);
    }
  };

  const removeInvoiceFromDatabase = async (invoiceNumber: string) => {
    setPendingDelete(null);
    await removeInvoice(invoiceNumber);
    // If we just removed the last invoice on this page, step back a page
    // instead of showing an empty page that still claims more exist.
    if (invoices.length === 1 && page > 1) setPage(page - 1);
    else setReloadToken((token) => token + 1);
  };

  return (
    <main className="min-h-dvh bg-[#f5f4f0] px-4 py-5 pb-24 sm:px-8 lg:px-12 lg:py-10 lg:pb-10">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 flex flex-col items-start gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#e8712b]">Registre des factures</p>
            <h1 className="font-[var(--font-space-grotesk)] text-3xl font-bold tracking-tight">Toutes les factures</h1>
            <p className="mt-2 text-sm text-[#6f7885]">Suivez vos brouillons, envois et paiements.</p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#d9d8d1] bg-white px-4 py-3 text-sm font-bold text-[#172238] hover:bg-[#fbfaf7]"
            >
              <FileText size={18} /> <span className="hidden sm:inline">Rapport mensuel</span>
            </button>
            <Link className="inline-flex items-center gap-2 rounded-xl bg-[#e8712b] px-4 py-3 text-sm font-bold text-white hover:bg-[#d86322]" href="/invoices/new">
              <Plus size={18} /> <span className="hidden sm:inline">Nouvelle facture</span>
            </Link>
          </div>
        </div>

        {(() => {
          const overdueCount = invoices.filter((inv) => isInvoiceOverdue(inv)).length;
          if (overdueCount === 0) return null;
          return (
            <div className="mb-5 flex items-center gap-3 rounded-2xl border border-[#c13a3a]/30 bg-[#c13a3a]/5 p-4">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#c13a3a]/10 text-[#c13a3a]">
                <AlertTriangle size={20} />
              </div>
              <div className="flex-1">
                <p className="text-sm font-bold text-[#c13a3a]">
                  {overdueCount} facture{overdueCount > 1 ? "s" : ""} en retard de paiement
                </p>
                <p className="text-xs text-[#6f7885]">Échéance dépassée — à relancer auprès du client.</p>
              </div>
            </div>
          );
        })()}

        <div className="mb-4 relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9ba1a7]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par numéro, client ou référence…"
            className="w-full rounded-xl border border-[#e4e3dd] bg-white py-3 pl-10 pr-10 text-sm outline-none focus:border-[#e8712b]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#6f7885] hover:text-[#172238]"
            >
              ✕
            </button>
          )}
        </div>

        <div className="mb-5 grid gap-2 sm:grid-cols-3">
          {statusSummary.map(({ status, count }) => (
            <div className={`rounded-2xl border px-4 py-3 ${invoiceStatusMeta[status].accent}`} key={status}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.12em]">{status}</span>
                <span className="text-lg font-bold">{count}</span>
              </div>
              <p className="mt-2 text-xs opacity-80">{invoiceStatusMeta[status].description}</p>
            </div>
          ))}
        </div>

        <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
          {filterOptions.map((item) => (
            <button
              className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${filter === item ? "bg-[#172238] text-white" : "border border-[#e4e3dd] bg-[#fbfaf7] text-[#6f7885]"}`}
              key={item}
              type="button"
              onClick={() => changeFilter(item)}
            >
              {item}
            </button>
          ))}
        </div>

        <section className="overflow-hidden rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7]">
          <div className="hidden grid-cols-[1fr_1.2fr_1fr_1fr_auto] gap-4 border-b border-[#e4e3dd] px-6 py-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9ba1a7] md:grid">
            <span>Facture</span>
            <span>Client</span>
            <span>Date</span>
            <span>Montant</span>
            <span>Action</span>
          </div>

          {invoices.map((invoice) => (
            <div
              className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-[#e4e3dd] px-4 py-4 last:border-0 sm:px-6 md:grid-cols-[1fr_1.2fr_1fr_1fr_auto] md:gap-4"
              key={invoice.id}
            >
              <div>
                <p className="font-semibold">{invoice.number}</p>
                <p className="text-xs text-[#6f7885] md:hidden">{invoice.date}</p>
              </div>

              <p className="text-sm font-medium">{invoice.client}</p>
              <p className="hidden text-sm text-[#6f7885] md:block">{invoice.date}</p>
              <p className="hidden text-sm font-semibold md:block">{invoice.totalTtc.toLocaleString("fr-FR")} FCFA</p>

              <div className="col-span-2 flex flex-wrap items-center justify-start gap-2 md:col-span-1 md:justify-start">
                {/* A select rather than a button that cycles to the next
                    status: the old one gave no clue what it would do and
                    offered no way back once clicked. */}
                <label className="sr-only" htmlFor={`status-${invoice.id}`}>
                  Statut de la facture {invoice.number}
                </label>
                <select
                  className={`cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold outline-none ${invoiceStatusStyles[invoice.status]}`}
                  id={`status-${invoice.id}`}
                  value={invoice.status}
                  onChange={(event) => updateStatus(invoice.number, event.target.value as InvoiceStatus)}
                >
                  {invoiceStatusOrder.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>

                {isInvoiceOverdue(invoice) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#c13a3a]/10 px-2.5 py-1 text-[11px] font-semibold text-[#c13a3a]">
                    <AlertTriangle size={11} /> En retard
                  </span>
                )}
                <span className="hidden text-[11px] text-[#6f7885] lg:block">Échéance {getInvoiceDueDate(invoice)}</span>

                {/* The visible label is short; the accessible name names the
                    invoice, since "Voir" repeats on every row. */}
                <Link
                  aria-label={`Voir la facture ${invoice.number}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e4e3dd] bg-white px-3 py-1.5 text-xs font-semibold text-[#172238] hover:border-[#d9d8d1]"
                  href={`/invoices/${invoice.id}`}
                >
                  <Eye size={14} /> Voir
                </Link>

                {pendingDelete === invoice.number ? (
                  <span className="inline-flex w-full flex-wrap items-center gap-2 rounded-xl bg-[#fff1f0] px-3 py-2 text-xs font-semibold text-[#c13a3a] sm:w-auto sm:rounded-full sm:py-1.5">
                    Supprimer définitivement&nbsp;?
                    <button className="underline" type="button" onClick={() => removeInvoiceFromDatabase(invoice.number)}>
                      Oui
                    </button>
                    <button className="text-[#6f7885] underline" type="button" onClick={() => setPendingDelete(null)}>
                      Annuler
                    </button>
                  </span>
                ) : (
                  <button
                    aria-label={`Supprimer la facture ${invoice.number}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#e4e3dd] bg-white px-3 py-1.5 text-xs font-semibold text-[#c13a3a] hover:border-[#f0d2d2]"
                    type="button"
                    onClick={() => setPendingDelete(invoice.number)}
                  >
                    <Trash2 size={14} /> Supprimer
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>

        {loading && invoices.length === 0 && (
          <div className="mt-5 rounded-2xl border border-dashed border-[#d9d8d1] bg-[#fbfaf7] p-10 text-center text-sm text-[#6f7885]">
            Chargement des factures…
          </div>
        )}

        {!loading && invoices.length === 0 && (
          <div className="mt-5 rounded-2xl border border-dashed border-[#d9d8d1] bg-[#fbfaf7] p-10 text-center text-sm text-[#6f7885]">
            {filter === "Toutes" ? "Aucune facture enregistrée pour le moment." : `Aucune facture au statut « ${filter} ».`}
          </div>
        )}

        {total > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-[#6f7885]">
            <p>
              Page {page} sur {totalPages} · {total} facture{total > 1 ? "s" : ""}
            </p>
            <div className="flex items-center gap-2">
              <button
                className="inline-flex items-center gap-1 rounded-full border border-[#e4e3dd] bg-white px-3 py-2 font-semibold text-[#172238] hover:border-[#d9d8d1] disabled:cursor-not-allowed disabled:opacity-40"
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                <ChevronLeft size={14} /> Précédent
              </button>
              <button
                className="inline-flex items-center gap-1 rounded-full border border-[#e4e3dd] bg-white px-3 py-2 font-semibold text-[#172238] hover:border-[#d9d8d1] disabled:cursor-not-allowed disabled:opacity-40"
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              >
                Suivant <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {reportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => !reportPending && setReportOpen(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8712b]/10 text-[#e8712b]">
                <FileText size={20} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#172238]">Rapport mensuel</h3>
                <p className="text-xs text-[#6f7885]">PDF récapitulatif des factures du mois</p>
              </div>
            </div>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-[#172238]">Mois</span>
              <input
                type="month"
                value={reportMonth}
                onChange={(e) => setReportMonth(e.target.value)}
                className="w-full rounded-xl border border-[#d9d8d1] bg-white px-4 py-3 text-sm outline-none focus:border-[#e8712b]"
              />
            </label>
            {reportError && (
              <p className="mt-3 rounded-lg bg-[#c13a3a]/10 px-3 py-2 text-xs font-semibold text-[#c13a3a]">{reportError}</p>
            )}
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={reportPending}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#e8712b] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d86322] disabled:opacity-50"
                onClick={downloadMonthlyReport}
              >
                <FileText size={16} /> PDF
              </button>
              <button
                type="button"
                disabled={reportPending}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1e7a3e] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166130] disabled:opacity-50"
                onClick={downloadMonthlyExcel}
              >
                <Table size={16} /> Excel
              </button>
            </div>
            <button
              type="button"
              disabled={reportPending}
              className="mt-2 w-full rounded-xl border border-[#d9d8d1] bg-white px-4 py-2 text-xs font-semibold text-[#6f7885] hover:bg-[#fbfaf7] disabled:opacity-50"
              onClick={() => setReportOpen(false)}
            >
              Annuler
            </button>
            {reportPending && (
              <p className="mt-2 text-center text-xs text-[#6f7885]">Génération en cours…</p>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
