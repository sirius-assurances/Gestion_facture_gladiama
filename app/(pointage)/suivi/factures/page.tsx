"use client";

import { useEffect, useState } from "react";
import { Archive, Download, Eye, FileText, Mail, MessageCircle, Table } from "lucide-react";
import { generateAndStoreFacturePointagePdf, generatePointageMonthlyReportPdf, genererFacturePointage, getFacturePointagePdfData, getFacturePointagePdfUrl, listFacturesPointage, listSocietes, setFacturePointageStatut } from "@/app/actions/pointage";
import { downloadFacturePointagePdf, type FacturePointagePdfData } from "@/lib/pdf/pointage-generator";
import BackLink from "@/components/layout/back-link";
import { formatCfa } from "@/lib/format";
import { sharePDF, openWhatsAppFallback } from "@/lib/share";
import PointageEmailDialog from "@/components/pointage/email-dialog";

type Facture = Awaited<ReturnType<typeof listFacturesPointage>>[number];
type Societe = Awaited<ReturnType<typeof listSocietes>>[number];

const inputClass = "w-full rounded-lg border border-[#d9d8d1] bg-white px-3 py-2 text-sm outline-none focus:border-[#e8712b]";

const statutLabels: Record<Facture["statut"], string> = {
  BROUILLON: "Brouillon",
  VALIDEE: "Validée",
  ENVOYEE: "Envoyée",
  PAYEE: "Payée",
};

const statutStyles: Record<Facture["statut"], string> = {
  BROUILLON: "bg-[#eceef1] text-[#67717c]",
  VALIDEE: "bg-[#fff1df] text-[#a95b16]",
  ENVOYEE: "bg-[#fff1df] text-[#a95b16]",
  PAYEE: "bg-[#e5f4ed] text-[#21744d]",
};

export default function FacturesPage() {
  const [factures, setFactures] = useState<Facture[]>([]);
  const [societes, setSocietes] = useState<Societe[]>([]);
  const [societeId, setSocieteId] = useState("");
  const [periodeDebut, setPeriodeDebut] = useState("");
  const [periodeFin, setPeriodeFin] = useState("");
  const [error, setError] = useState("");
  const [generating, setGenerating] = useState(false);
  const [downloadingId, setDownloadingId] = useState("");
  const [archivingId, setArchivingId] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMonth, setReportMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [reportPending, setReportPending] = useState(false);
  const [reportError, setReportError] = useState("");
  const [emailFacture, setEmailFacture] = useState<Facture | null>(null);
  const [shareNotice, setShareNotice] = useState("");

  function reload() {
    listFacturesPointage().then(setFactures);
    listSocietes().then(setSocietes);
  }

  useEffect(reload, []);

  async function handleGenerer() {
    if (!societeId || !periodeDebut || !periodeFin || generating) return;
    setGenerating(true);
    setError("");
    try {
      await genererFacturePointage({ societeId, periodeDebut, periodeFin });
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de la génération.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleDownload(facture: Facture) {
    setDownloadingId(facture.id);
    try {
      const data = await getFacturePointagePdfData(facture.id);
      await downloadFacturePointagePdf(data);
    } finally {
      setDownloadingId("");
    }
  }

  async function handleArchive(facture: Facture) {
    setArchivingId(facture.id);
    try {
      await generateAndStoreFacturePointagePdf(facture.id);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'archivage.");
    } finally {
      setArchivingId("");
    }
  }

  async function handleDownloadMonthlyReport() {
    setReportError("");
    setReportPending(true);
    try {
      const [yearStr, monthStr] = reportMonth.split("-");
      const result = await generatePointageMonthlyReportPdf({ year: Number(yearStr), month: Number(monthStr) });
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
    } catch (err) {
      setReportError(err instanceof Error ? err.message : "Erreur lors de la génération du rapport.");
    } finally {
      setReportPending(false);
    }
  }

  async function handleWhatsApp(facture: Facture) {
    try {
      const pdfData: FacturePointagePdfData = await getFacturePointagePdfData(facture.id);
      const fileName = `Facture_${pdfData.numeroFacture.replace(/[^a-z0-9]/gi, "_")}_${pdfData.societeNom.replace(/\s+/g, "_")}.pdf`;
      const totalFormatted = formatCfa(pdfData.totalTtc);

      const { generateFacturePointageDocument } = await import("@/lib/pdf/pointage-generator");
      const doc = await generateFacturePointageDocument(pdfData);
      const blob = doc.output("blob");

      const result = await sharePDF(
        blob,
        fileName,
        pdfData.societeNom,
        pdfData.numeroFacture,
        totalFormatted,
        pdfData.periodeDebutLabel,
        pdfData.periodeFinLabel,
      );
      if (result.success || result.method === "cancelled") return;

      doc.save(fileName);
      openWhatsAppFallback(fileName, pdfData.societeNom, pdfData.numeroFacture, totalFormatted, facture.societeTelephone ?? undefined);
      setShareNotice("PDF téléchargé. Attachez-le dans votre conversation WhatsApp.");
      setTimeout(() => setShareNotice(""), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors du partage.");
    }
  }

  async function handleViewStoredPdf(facture: Facture) {
    const url = await getFacturePointagePdfUrl(facture.id);
    if (url) window.open(url, "_blank");
  }

  async function handleExportExcel(facture: Facture) {
    const data: FacturePointagePdfData = await getFacturePointagePdfData(facture.id);
    const XLSX = await import("xlsx");

    const summaryRows: Record<string, string | number>[] = [];
    if (data.modeFacturation === "TONNAGE") {
      summaryRows.push({
        "Désignation": `Latérite livrée (${data.totalChargements} chargements)`,
        "Quantité": `${data.totalTonnage} t`,
        "Prix Unitaire": `${data.prixTonne ?? 0} F CFA/t`,
        "Total (FCFA)": data.totalHt,
      });
    } else {
      if (data.totalPetits > 0) summaryRows.push({
        "Désignation": `Rotations petits camions`,
        "Quantité": data.totalPetits,
        "Prix Unitaire": data.prixPetitCamion ?? 0,
        "Total (FCFA)": data.totalPetits * (data.prixPetitCamion ?? 0),
      });
      if (data.totalGrands > 0) summaryRows.push({
        "Désignation": `Rotations grands camions`,
        "Quantité": data.totalGrands,
        "Prix Unitaire": data.prixGrandCamion ?? 0,
        "Total (FCFA)": data.totalGrands * (data.prixGrandCamion ?? 0),
      });
    }
    summaryRows.push({ "Désignation": "Total HT", "Total (FCFA)": data.totalHt });
    if (data.tvaApplicable) summaryRows.push({ "Désignation": `TVA ${data.tauxTva}%`, "Total (FCFA)": data.totalTva });
    summaryRows.push({ "Désignation": "Total TTC", "Total (FCFA)": data.totalTtc });

    const detailRows = data.lignes.map((l) => data.modeFacturation === "TONNAGE" ? ({
      "Date": l.dateLabel,
      "Chargements": l.nbChargements,
      "Tonnage (t)": l.tonnage,
    }) : ({
      "Date": l.dateLabel,
      "Petits camions": l.nbPetits,
      "Grands camions": l.nbGrands,
      "Total rotations": l.nbPetits + l.nbGrands,
      "Montant": l.montant,
    }));

    const wb = XLSX.utils.book_new();

    const ws1 = XLSX.utils.json_to_sheet(summaryRows);
    ws1["!cols"] = [{ wch: 40 }, { wch: 15 }, { wch: 18 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws1, "Résumé");

    const ws2 = XLSX.utils.json_to_sheet(detailRows);
    ws2["!cols"] = [{ wch: 20 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 15 }];
    XLSX.utils.book_append_sheet(wb, ws2, "Détail");

    const fileName = `Facture_${data.numeroFacture.replace(/[^a-z0-9]/gi, "_")}_${data.societeNom.replace(/\s+/g, "_")}.xlsx`;
    XLSX.writeFile(wb, fileName);
  }

  return (
    <main className="min-h-dvh bg-[#f5f4f0] px-4 py-5 sm:px-8 lg:px-12 lg:py-10">
      <BackLink className="mb-4" href="/suivi" />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[var(--font-space-grotesk)] text-2xl font-bold tracking-tight text-[#172238] sm:text-3xl">Factures pointage</h1>
        <button
          className="inline-flex items-center gap-2 rounded-xl border border-[#d9d8d1] bg-white px-4 py-2.5 text-sm font-bold text-[#172238] hover:bg-[#fbfaf7]"
          onClick={() => setReportOpen(true)}
          type="button"
        >
          <FileText size={18} /> <span>Rapport mensuel</span>
        </button>
      </div>

      <div className="mb-8 rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5">
        <p className="mb-4 text-sm font-semibold text-[#172238]">Générer une facture</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Société</span>
            <select className={inputClass} onChange={(event) => setSocieteId(event.target.value)} value={societeId}>
              <option value="">Sélectionner…</option>
              {societes.map((societe) => (
                <option key={societe.id} value={societe.id}>{societe.nom}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Du</span>
            <input className={inputClass} onChange={(event) => setPeriodeDebut(event.target.value)} type="date" value={periodeDebut} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Au</span>
            <input className={inputClass} onChange={(event) => setPeriodeFin(event.target.value)} type="date" value={periodeFin} />
          </label>
          <button
            className="rounded-xl bg-[#e8712b] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d86322] disabled:opacity-60"
            disabled={generating}
            onClick={handleGenerer}
            type="button"
          >
            {generating ? "Génération…" : "Générer la facture"}
          </button>
        </div>
        {error && <p className="mt-3 text-sm text-[#a33a3a]">{error}</p>}
        <p className="mt-3 text-xs text-[#6f7885]">
          Seules les rotations validées, non encore facturées, sur la période choisie sont incluses.
        </p>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7]">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-white/60 text-left text-xs font-semibold uppercase tracking-wide text-[#6f7885]">
            <tr>
              <th className="px-4 py-3">N°</th>
              <th className="px-4 py-3">Société</th>
              <th className="px-4 py-3">Période</th>
              <th className="px-4 py-3">Montant TTC</th>
              <th className="px-4 py-3">Statut</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e4e3dd]">
            {factures.map((facture) => (
              <tr key={facture.id}>
                <td className="px-4 py-3 font-semibold text-[#172238]">{facture.numeroFacture}</td>
                <td className="px-4 py-3">{facture.societeNom}</td>
                <td className="px-4 py-3 text-[#6f7885]">{facture.periodeDebut} → {facture.periodeFin}</td>
                <td className="px-4 py-3 font-semibold text-[#172238]">{formatCfa(facture.totalTtc)}</td>
                <td className="px-4 py-3">
                  <select
                    className={`rounded-full border-0 px-2.5 py-1 text-xs font-semibold ${statutStyles[facture.statut]}`}
                    onChange={(event) => setFacturePointageStatut(facture.id, event.target.value as Facture["statut"]).then(reload)}
                    value={facture.statut}
                  >
                    {Object.entries(statutLabels).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#e4e3dd] px-3 py-1.5 text-xs font-semibold text-[#172238] hover:border-[#d9d8d1] disabled:opacity-60"
                      disabled={downloadingId === facture.id}
                      onClick={() => handleDownload(facture)}
                      title="Télécharger le PDF"
                      type="button"
                    >
                      <Download size={13} /> PDF
                    </button>
                    <button
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#c5dbe8] bg-[#eef5fa] px-3 py-1.5 text-xs font-semibold text-[#2a6496] hover:bg-[#ddeaf4]"
                      onClick={() => handleExportExcel(facture)}
                      title="Exporter en Excel"
                      type="button"
                    >
                      <Table size={13} /> Excel
                    </button>
                    {facture.hasStoredPdf ? (
                      <button
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#bfe7d2] bg-[#f1fbf5] px-3 py-1.5 text-xs font-semibold text-[#21744d] hover:bg-[#e5f4ed]"
                        onClick={() => handleViewStoredPdf(facture)}
                        title="Ouvrir le PDF archivé"
                        type="button"
                      >
                        <Eye size={13} /> Archivé
                      </button>
                    ) : (
                      <button
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#e4e3dd] px-3 py-1.5 text-xs font-semibold text-[#6f7885] hover:border-[#d9d8d1] disabled:opacity-60"
                        disabled={archivingId === facture.id}
                        onClick={() => handleArchive(facture)}
                        title="Archiver le PDF dans le cloud"
                        type="button"
                      >
                        <Archive size={13} /> {archivingId === facture.id ? "…" : "Archiver"}
                      </button>
                    )}
                    <button
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#d9d8d1] bg-white px-3 py-1.5 text-xs font-semibold text-[#172238] hover:border-[#c5c5c5]"
                      onClick={() => setEmailFacture(facture)}
                      title="Envoyer par email"
                      type="button"
                    >
                      <Mail size={13} /> Email
                    </button>
                    <button
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1db954]"
                      onClick={() => handleWhatsApp(facture)}
                      title="Envoyer via WhatsApp"
                      type="button"
                    >
                      <MessageCircle size={13} /> WhatsApp
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {factures.length === 0 && (
          <p className="flex items-center justify-center gap-2 p-8 text-center text-sm text-[#6f7885]">
            <FileText size={16} /> Aucune facture générée.
          </p>
        )}
      </div>

      {shareNotice && (
        <div className="fixed bottom-6 left-1/2 z-40 -translate-x-1/2 rounded-xl bg-[#172238] px-5 py-3 text-sm font-semibold text-white shadow-lg">
          {shareNotice}
        </div>
      )}

      {emailFacture && (
        <PointageEmailDialog
          factureId={emailFacture.id}
          numeroFacture={emailFacture.numeroFacture}
          onClose={() => setEmailFacture(null)}
          onSent={(markedAsSent) => {
            setEmailFacture(null);
            setShareNotice(markedAsSent ? "Facture envoyée et marquée comme envoyée." : "Message envoyé.");
            setTimeout(() => setShareNotice(""), 5000);
            reload();
          }}
        />
      )}

      {reportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => !reportPending && setReportOpen(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8712b]/10 text-[#e8712b]">
                <FileText size={20} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#172238]">Rapport mensuel</h3>
                <p className="text-xs text-[#6f7885]">PDF récapitulatif des rotations du mois, toutes sociétés</p>
              </div>
            </div>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-[#172238]">Mois</span>
              <input
                className={inputClass}
                onChange={(event) => setReportMonth(event.target.value)}
                type="month"
                value={reportMonth}
              />
            </label>
            {reportError && (
              <p className="mt-3 rounded-lg bg-[#c13a3a]/10 px-3 py-2 text-xs font-semibold text-[#c13a3a]">{reportError}</p>
            )}
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <button
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#e8712b] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d86322] disabled:opacity-50"
                disabled={reportPending}
                onClick={handleDownloadMonthlyReport}
                type="button"
              >
                <FileText size={16} /> {reportPending ? "…" : "PDF"}
              </button>
              <button
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#d9d8d1] px-4 py-2.5 text-sm font-semibold text-[#172238] hover:bg-[#fbfaf7] disabled:opacity-50"
                disabled={reportPending}
                onClick={() => setReportOpen(false)}
                type="button"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
