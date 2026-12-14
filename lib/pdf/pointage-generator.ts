import jsPDF from "jspdf";
import { numberToFrenchWords } from "@/lib/pdf/number-to-words";
import { formatCfa, formatGroupedNumber } from "@/lib/format";
import { COMPANY } from "@/lib/company";
import { INVOICE_IMAGE_FILES, type InvoiceImages } from "@/lib/pdf/generator";

export type FacturePointageLigne = {
  dateLabel: string;
  nbPetits: number;
  nbGrands: number;
  nbChargements: number;
  tonnage: number;
  montant: number;
};

export type FacturePointagePdfData = {
  numeroFacture: string;
  societeNom: string;
  societeAdresse?: string;
  periodeDebutLabel: string;
  periodeFinLabel: string;
  dateFacture: string;
  modeFacturation: "ROTATION" | "TONNAGE";
  prixPetitCamion?: number;
  prixGrandCamion?: number;
  prixTonne?: number;
  tonnageParChargement?: number;
  totalPetits: number;
  totalGrands: number;
  totalChargements: number;
  totalTonnage: number;
  lignes: FacturePointageLigne[];
  totalHt: number;
  totalTva: number;
  totalTtc: number;
  tvaApplicable: boolean;
  tauxTva: number;
};

const colors = {
  red: [211, 47, 47] as [number, number, number],
  navy: [27, 42, 74] as [number, number, number],
  orange: [232, 113, 43] as [number, number, number],
  yellow: [255, 215, 0] as [number, number, number],
};

const PAGE_TOP = 15;
const PAGE_BOTTOM = 270;
const TABLE_LEFT = 20;
const TABLE_WIDTH = 170;
const ROW_HEIGHT = 8;

function drawHeader(doc: jsPDF, header: string | null) {
  if (header) {
    doc.addImage(header, "PNG", 20, PAGE_TOP, 170, 26.7);
  } else {
    doc.setTextColor(...colors.orange);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(25);
    doc.text("GLADIAMA", 20, 32);
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(11);
    doc.text("SUARL", 76, 32);
  }
  doc.setDrawColor(...colors.navy);
  doc.setLineWidth(1.2);
  doc.line(20, 47, 190, 47);
}

function drawFooter(doc: jsPDF, footer: string | null) {
  if (footer) {
    doc.addImage(footer, "PNG", 20, 278, 170, 9);
  } else {
    doc.setFillColor(...colors.navy);
    doc.rect(20, 278, 170, 12, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.text(`${COMPANY.address} - Tél: ${COMPANY.phone}`, 105, 284, { align: "center" });
    doc.text(`N.I.N.E.A : ${COMPANY.ninea} - RC N° ${COMPANY.rc}`, 105, 288, { align: "center" });
  }
}

function formatFrenchDateLong(dateStr: string): string {
  const months = [
    "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
    "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre",
  ];
  const d = new Date(dateStr.includes("T") ? dateStr : `${dateStr}T12:00:00`);
  return `${String(d.getDate()).padStart(2, "0")} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

/** Pure computation on a jsPDF document — mirrors renderInvoice in generator.ts. */
export function renderFacturePointage(data: FacturePointagePdfData, images: InvoiceImages) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  drawHeader(doc, images.header);

  // ── Date line ──
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.text(`Dakar le, ${formatFrenchDateLong(data.dateFacture)}`, 190, 55, { align: "right" });

  // ── Client name + address ──
  doc.setFont("times", "bolditalic");
  doc.setFontSize(16);
  doc.text(data.societeNom.toUpperCase(), 190, 65, { align: "right" });
  if (data.societeAdresse) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(data.societeAdresse.toUpperCase(), 190, 71, { align: "right" });
  }

  // ── Objet ──
  const objetY = 80;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.text("OBJET :", 20, objetY);
  const objetWidth = doc.getTextWidth("OBJET :");
  doc.line(20, objetY + 1, 20 + objetWidth, objetY + 1);
  doc.setFont("helvetica", "normal");
  const subject = ` Facture ${data.numeroFacture} ${data.societeNom} Période de livraison : du ${data.periodeDebutLabel} au ${data.periodeFinLabel}`;
  doc.text(doc.splitTextToSize(subject, 170 - objetWidth), 20 + objetWidth, objetY);

  // ════════════════════════════════════════════════════════════
  // SUMMARY TABLE — Désignation | Quantité | Prix Unitaire | Total (FCFA)
  // ════════════════════════════════════════════════════════════
  const summaryWidths = [70, 30, 35, 35];
  const summaryHeaders = ["Désignation", "Quantité", "Prix Unitaire", "Total (FCFA)"];
  let y = objetY + 13;

  // Header row
  const cols = [TABLE_LEFT];
  summaryWidths.forEach((w) => cols.push(cols[cols.length - 1] + w));

  doc.setFillColor(...colors.yellow);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.3);
  doc.rect(TABLE_LEFT, y, TABLE_WIDTH, ROW_HEIGHT, "FD");
  summaryHeaders.forEach((label, i) => {
    const cx = (cols[i] + cols[i + 1]) / 2;
    doc.setTextColor(...colors.red);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(label, cx, y + ROW_HEIGHT - 2.5, { align: "center" });
    if (i > 0) doc.line(cols[i], y, cols[i], y + ROW_HEIGHT);
  });
  y += ROW_HEIGHT;

  // Summary data rows
  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);

  if (data.modeFacturation === "TONNAGE") {
    const tpc = data.tonnageParChargement ?? 50;
    const designation = `Latérite livrée (${formatGroupedNumber(data.totalChargements)} chargements de ${formatGroupedNumber(tpc)} t)`;
    const quantite = `${formatGroupedNumber(data.totalTonnage)} t`;
    const prixUnit = `${formatGroupedNumber(data.prixTonne ?? 0)} F CFA/t`;
    drawSummaryRow(doc, cols, y, designation, quantite, prixUnit, formatGroupedNumber(data.totalHt));
    y += ROW_HEIGHT;
  } else {
    if (data.totalPetits > 0 && data.prixPetitCamion) {
      const designation = `Rotations petits camions (${formatGroupedNumber(data.totalPetits)} rotations)`;
      const totalPetits = data.totalPetits * data.prixPetitCamion;
      drawSummaryRow(doc, cols, y, designation, String(data.totalPetits), `${formatGroupedNumber(data.prixPetitCamion)} F CFA`, formatGroupedNumber(totalPetits));
      y += ROW_HEIGHT;
    }
    if (data.totalGrands > 0 && data.prixGrandCamion) {
      const designation = `Rotations grands camions (${formatGroupedNumber(data.totalGrands)} rotations)`;
      const totalGrands = data.totalGrands * data.prixGrandCamion;
      drawSummaryRow(doc, cols, y, designation, String(data.totalGrands), `${formatGroupedNumber(data.prixGrandCamion)} F CFA`, formatGroupedNumber(totalGrands));
      y += ROW_HEIGHT;
    }
  }

  // TVA row
  if (data.tvaApplicable) {
    doc.setFont("helvetica", "bold");
    doc.rect(TABLE_LEFT, y, TABLE_WIDTH, ROW_HEIGHT, "D");
    cols.slice(1, -1).forEach((c) => doc.line(c, y, c, y + ROW_HEIGHT));
    doc.text(`TVA ${data.tauxTva}%`, (cols[0] + cols[1]) / 2, y + ROW_HEIGHT - 2.5, { align: "center" });
    doc.text(formatGroupedNumber(data.totalTva), cols[4] - 3, y + ROW_HEIGHT - 2.5, { align: "right" });
    y += ROW_HEIGHT;
  }

  // TTC row
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.rect(TABLE_LEFT, y, TABLE_WIDTH, ROW_HEIGHT, "D");
  cols.slice(1, -1).forEach((c) => doc.line(c, y, c, y + ROW_HEIGHT));
  doc.text("TTC", (cols[0] + cols[1]) / 2, y + ROW_HEIGHT - 2.5, { align: "center" });
  doc.text(`${formatGroupedNumber(data.totalTtc)} FCFA`, cols[4] - 3, y + ROW_HEIGHT - 2.5, { align: "right" });
  y += ROW_HEIGHT;

  // ── Amount in words ──
  y += 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  const amountWords = numberToFrenchWords(data.totalTtc);
  const amountLine = `« Soit Un Total De ${amountWords} Francs CFA (${formatGroupedNumber(data.totalTtc)} FCFA). »`;
  const lines = doc.splitTextToSize(amountLine, 170);
  doc.text(lines, 20, y);
  y += lines.length * 5 + 4;

  // ════════════════════════════════════════════════════════════
  // DETAIL TABLE — Détail des chargements / rotations
  // ════════════════════════════════════════════════════════════
  if (y + ROW_HEIGHT * 4 > PAGE_BOTTOM) {
    drawFooter(doc, images.footer);
    doc.addPage();
    drawHeader(doc, images.header);
    y = 55;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...colors.navy);
  const detailTitle = data.modeFacturation === "TONNAGE" ? "Détail des chargements" : "Détail des rotations";
  doc.text(detailTitle, 20, y);
  y += 5;

  // Detail table header
  let detailCols: number[];
  if (data.modeFacturation === "TONNAGE") {
    const dw = [55, 55, 60];
    detailCols = [TABLE_LEFT];
    dw.forEach((w) => detailCols.push(detailCols[detailCols.length - 1] + w));
    drawDetailHeader(doc, detailCols, y, ["Date", "Chargements", "Tonnage (t)"]);
  } else {
    const dw = [55, 40, 40, 35];
    detailCols = [TABLE_LEFT];
    dw.forEach((w) => detailCols.push(detailCols[detailCols.length - 1] + w));
    drawDetailHeader(doc, detailCols, y, ["Date", "Petits camions", "Grands camions", "Total"]);
  }
  y += ROW_HEIGHT;

  // Detail rows
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(0, 0, 0);

  let totalDetailChargements = 0;
  let totalDetailTonnage = 0;
  let totalDetailPetits = 0;
  let totalDetailGrands = 0;
  let totalDetailRotations = 0;

  for (const ligne of data.lignes) {
    if (y + ROW_HEIGHT > PAGE_BOTTOM) {
      drawFooter(doc, images.footer);
      doc.addPage();
      drawHeader(doc, images.header);
      y = 55;
      if (data.modeFacturation === "TONNAGE") {
        drawDetailHeader(doc, detailCols, y, ["Date", "Chargements", "Tonnage (t)"]);
      } else {
        drawDetailHeader(doc, detailCols, y, ["Date", "Petits camions", "Grands camions", "Total"]);
      }
      y += ROW_HEIGHT;
    }

    doc.setFillColor(255, 255, 255);
    doc.rect(TABLE_LEFT, y, TABLE_WIDTH, ROW_HEIGHT, "FD");
    detailCols.slice(1, -1).forEach((c) => doc.line(c, y, c, y + ROW_HEIGHT));
    const cellY = y + ROW_HEIGHT - 2.5;

    if (data.modeFacturation === "TONNAGE") {
      doc.text(ligne.dateLabel, (detailCols[0] + detailCols[1]) / 2, cellY, { align: "center" });
      doc.text(String(ligne.nbChargements), (detailCols[1] + detailCols[2]) / 2, cellY, { align: "center" });
      doc.text(`${formatGroupedNumber(ligne.tonnage)} t`, (detailCols[2] + detailCols[3]) / 2, cellY, { align: "center" });
      totalDetailChargements += ligne.nbChargements;
      totalDetailTonnage += ligne.tonnage;
    } else {
      doc.text(ligne.dateLabel, (detailCols[0] + detailCols[1]) / 2, cellY, { align: "center" });
      doc.text(String(ligne.nbPetits), (detailCols[1] + detailCols[2]) / 2, cellY, { align: "center" });
      doc.text(String(ligne.nbGrands), (detailCols[2] + detailCols[3]) / 2, cellY, { align: "center" });
      doc.text(String(ligne.nbPetits + ligne.nbGrands), (detailCols[3] + detailCols[4]) / 2, cellY, { align: "center" });
      totalDetailPetits += ligne.nbPetits;
      totalDetailGrands += ligne.nbGrands;
      totalDetailRotations += ligne.nbPetits + ligne.nbGrands;
    }
    y += ROW_HEIGHT;
  }

  // Detail TOTAL row
  if (y + ROW_HEIGHT > PAGE_BOTTOM) {
    drawFooter(doc, images.footer);
    doc.addPage();
    drawHeader(doc, images.header);
    y = 55;
  }

  doc.setFont("helvetica", "bold");
  doc.setFillColor(240, 240, 235);
  doc.rect(TABLE_LEFT, y, TABLE_WIDTH, ROW_HEIGHT, "FD");
  detailCols.slice(1, -1).forEach((c) => doc.line(c, y, c, y + ROW_HEIGHT));
  const totalCellY = y + ROW_HEIGHT - 2.5;

  if (data.modeFacturation === "TONNAGE") {
    doc.text("TOTAL", (detailCols[0] + detailCols[1]) / 2, totalCellY, { align: "center" });
    doc.text(String(totalDetailChargements), (detailCols[1] + detailCols[2]) / 2, totalCellY, { align: "center" });
    doc.text(`${formatGroupedNumber(totalDetailTonnage)} t`, (detailCols[2] + detailCols[3]) / 2, totalCellY, { align: "center" });
  } else {
    doc.text("TOTAL", (detailCols[0] + detailCols[1]) / 2, totalCellY, { align: "center" });
    doc.text(String(totalDetailPetits), (detailCols[1] + detailCols[2]) / 2, totalCellY, { align: "center" });
    doc.text(String(totalDetailGrands), (detailCols[2] + detailCols[3]) / 2, totalCellY, { align: "center" });
    doc.text(String(totalDetailRotations), (detailCols[3] + detailCols[4]) / 2, totalCellY, { align: "center" });
  }
  y += ROW_HEIGHT;

  // ── Base de calcul note ──
  y += 4;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(8);
  doc.setTextColor(100, 100, 100);
  if (data.modeFacturation === "TONNAGE") {
    const tpc = data.tonnageParChargement ?? 50;
    doc.text(
      `Base de calcul : 1 chargement = ${formatGroupedNumber(tpc)} t • Prix unitaire : ${formatGroupedNumber(data.prixTonne ?? 0)} F CFA/t`,
      20,
      y,
    );
  } else {
    const parts: string[] = [];
    if (data.prixPetitCamion) parts.push(`Petit camion : ${formatGroupedNumber(data.prixPetitCamion)} F CFA/rotation`);
    if (data.prixGrandCamion) parts.push(`Grand camion : ${formatGroupedNumber(data.prixGrandCamion)} F CFA/rotation`);
    doc.text(`Base de calcul : ${parts.join(" • ")}`, 20, y);
  }

  // ── Signature ──
  y += 10;
  const signatureY = Math.min(255, Math.max(y, 230));
  doc.setTextColor(...colors.red);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("LE DIRECTEUR GENERAL", 190, signatureY, { align: "right" });
  const signatureWidth = doc.getTextWidth("LE DIRECTEUR GENERAL");
  doc.line(190 - signatureWidth, signatureY + 1, 190, signatureY + 1);
  if (images.stamp) doc.addImage(images.stamp, "PNG", 142, signatureY + 6, 40, 21.2);

  drawFooter(doc, images.footer);

  return doc;
}

function drawSummaryRow(doc: jsPDF, cols: number[], y: number, designation: string, quantite: string, prixUnit: string, total: string) {
  doc.setDrawColor(0, 0, 0);
  doc.rect(TABLE_LEFT, y, TABLE_WIDTH, ROW_HEIGHT, "D");
  cols.slice(1, -1).forEach((c) => doc.line(c, y, c, y + ROW_HEIGHT));
  const cellY = y + ROW_HEIGHT - 2.5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(designation, cols[0] + 2, cellY);
  doc.setFontSize(9);
  doc.text(quantite, (cols[1] + cols[2]) / 2, cellY, { align: "center" });
  doc.text(prixUnit, (cols[2] + cols[3]) / 2, cellY, { align: "center" });
  doc.text(total, cols[4] - 3, cellY, { align: "right" });
}

function drawDetailHeader(doc: jsPDF, cols: number[], y: number, headers: string[]) {
  doc.setFillColor(...colors.yellow);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.3);
  doc.rect(TABLE_LEFT, y, TABLE_WIDTH, ROW_HEIGHT, "FD");
  headers.forEach((label, i) => {
    const cx = (cols[i] + cols[i + 1]) / 2;
    doc.setTextColor(...colors.red);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(label, cx, y + ROW_HEIGHT - 2.5, { align: "center" });
    if (i > 0) doc.line(cols[i], y, cols[i], y + ROW_HEIGHT);
  });
}

async function loadImage(path: string): Promise<string | null> {
  try {
    const response = await fetch(path);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Browser entry point: pulls the assets over HTTP, then draws. */
export async function generateFacturePointageDocument(data: FacturePointagePdfData) {
  const [header, stamp, footer] = await Promise.all([
    loadImage(`/images/${INVOICE_IMAGE_FILES.header}`),
    loadImage(`/images/${INVOICE_IMAGE_FILES.stamp}`),
    loadImage(`/images/${INVOICE_IMAGE_FILES.footer}`),
  ]);
  return renderFacturePointage(data, { header, stamp, footer });
}

export async function downloadFacturePointagePdf(data: FacturePointagePdfData) {
  const doc = await generateFacturePointageDocument(data);
  const fileName = `Facture_${data.numeroFacture.replace(/[^a-z0-9]/gi, "_")}_${data.societeNom.replace(/\s+/g, "_")}.pdf`;
  doc.save(fileName);
}
