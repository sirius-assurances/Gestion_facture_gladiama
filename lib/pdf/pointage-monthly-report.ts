import jsPDF from "jspdf";
import { formatCfa, formatFrenchDate, formatGroupedNumber } from "@/lib/format";
import type { InvoiceImages } from "@/lib/pdf/generator";

export type PointageMonthlyReportSociete = {
  societeNom: string;
  modeFacturation: "ROTATION" | "TONNAGE";
  nbPetits: number;
  nbGrands: number;
  nbChargements: number;
  tonnage: number;
  totalHt: number;
  totalTva: number;
  totalTtc: number;
};

export type PointageMonthlyReportData = {
  periodLabel: string;
  generatedAt: Date;
  societes: PointageMonthlyReportSociete[];
  totals: {
    nbPetits: number;
    nbGrands: number;
    nbChargements: number;
    tonnage: number;
    totalHt: number;
    totalTva: number;
    totalTtc: number;
  };
};

const colors = {
  navy: [27, 42, 74] as [number, number, number],
  orange: [232, 113, 43] as [number, number, number],
  green: [33, 116, 77] as [number, number, number],
  gray: [111, 120, 133] as [number, number, number],
  altRow: [251, 250, 247] as [number, number, number],
  border: [228, 227, 221] as [number, number, number],
};

const TABLE_LEFT = 20;
const ROW_HEIGHT = 8;
const PAGE_HEIGHT = 297;
const FOOTER_RESERVED = 20;

type Column = { key: string; label: string; width: number; align?: "left" | "right" };

const columns: Column[] = [
  { key: "societeNom", label: "Société", width: 45 },
  { key: "detail", label: "Volume", width: 60 },
  { key: "totalHt", label: "HT", width: 25, align: "right" },
  { key: "totalTva", label: "TVA", width: 18, align: "right" },
  { key: "totalTtc", label: "TTC", width: 22, align: "right" },
];

function detailLabel(societe: PointageMonthlyReportSociete): string {
  if (societe.modeFacturation === "TONNAGE") {
    return `${formatGroupedNumber(societe.nbChargements)} chargements (${formatGroupedNumber(societe.tonnage)} t)`;
  }
  const parts: string[] = [];
  if (societe.nbPetits > 0) parts.push(`${formatGroupedNumber(societe.nbPetits)} petits`);
  if (societe.nbGrands > 0) parts.push(`${formatGroupedNumber(societe.nbGrands)} grands`);
  return parts.join(" / ") || "—";
}

function drawHeaderRow(doc: jsPDF, y: number) {
  doc.setFillColor(...colors.navy);
  doc.setDrawColor(...colors.navy);
  const tableWidth = columns.reduce((sum, c) => sum + c.width, 0);
  doc.rect(TABLE_LEFT, y, tableWidth, ROW_HEIGHT, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  let x = TABLE_LEFT;
  columns.forEach((col) => {
    const tx = col.align === "right" ? x + col.width - 2 : x + 2;
    doc.text(col.label, tx, y + 5.5, { align: col.align === "right" ? "right" : "left" });
    x += col.width;
  });
}

function drawDataRow(doc: jsPDF, societe: PointageMonthlyReportSociete, y: number, zebra: boolean) {
  const tableWidth = columns.reduce((sum, c) => sum + c.width, 0);
  if (zebra) {
    doc.setFillColor(...colors.altRow);
    doc.rect(TABLE_LEFT, y, tableWidth, ROW_HEIGHT, "F");
  }
  doc.setTextColor(23, 34, 56);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  let x = TABLE_LEFT;
  columns.forEach((col) => {
    let value = "";
    if (col.key === "totalHt") value = formatCfa(societe.totalHt);
    else if (col.key === "totalTva") value = formatCfa(societe.totalTva);
    else if (col.key === "totalTtc") value = formatCfa(societe.totalTtc);
    else if (col.key === "detail") value = detailLabel(societe);
    else if (col.key === "societeNom") {
      const maxWidth = col.width - 4;
      value = societe.societeNom;
      while (doc.getTextWidth(value) > maxWidth && value.length > 3) value = value.slice(0, -1);
      if (value.length < societe.societeNom.length) value = value.slice(0, -1) + "…";
    }
    const tx = col.align === "right" ? x + col.width - 2 : x + 2;
    doc.text(value, tx, y + 5.5, { align: col.align === "right" ? "right" : "left" });
    x += col.width;
  });
  doc.setDrawColor(...colors.border);
  doc.setLineWidth(0.1);
  doc.line(TABLE_LEFT, y + ROW_HEIGHT, TABLE_LEFT + tableWidth, y + ROW_HEIGHT);
}

export function renderPointageMonthlyReport(data: PointageMonthlyReportData, images: InvoiceImages) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  if (images.header) doc.addImage(images.header, "PNG", 20, 15, 170, 26.7);
  else {
    doc.setTextColor(...colors.orange);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.text("GLADIAMA SUARL", 20, 30);
  }

  doc.setDrawColor(...colors.navy);
  doc.setLineWidth(1);
  doc.line(20, 47, 190, 47);

  doc.setTextColor(...colors.navy);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("RAPPORT MENSUEL DE POINTAGE", 105, 58, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text(`${data.periodLabel} — Toutes sociétés confondues`, 105, 66, { align: "center" });

  doc.setFontSize(9);
  doc.setTextColor(...colors.gray);
  doc.text(`Généré le ${formatFrenchDate(data.generatedAt)}`, 105, 72, { align: "center" });

  // Summary cards
  let y = 82;
  const cardW = 54;
  const cardH = 20;
  const cardGap = 4;
  const cards: Array<{ label: string; value: string; color: [number, number, number] }> = [
    { label: "Total TTC", value: formatCfa(data.totals.totalTtc), color: colors.navy },
    { label: "Rotations", value: formatGroupedNumber(data.totals.nbPetits + data.totals.nbGrands), color: colors.green },
    { label: "Chargements", value: formatGroupedNumber(data.totals.nbChargements), color: colors.orange },
  ];
  cards.forEach((card, i) => {
    const x = 20 + i * (cardW + cardGap);
    doc.setFillColor(251, 250, 247);
    doc.setDrawColor(...colors.border);
    doc.setLineWidth(0.3);
    doc.rect(x, y, cardW, cardH, "FD");
    doc.setTextColor(...colors.gray);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(card.label.toUpperCase(), x + 3, y + 6);
    doc.setTextColor(...card.color);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(card.value, x + 3, y + 14);
  });

  y += cardH + 5;
  doc.setTextColor(...colors.gray);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    `${data.societes.length} société(s) actives · HT ${formatCfa(data.totals.totalHt)} · TVA ${formatCfa(data.totals.totalTva)}`,
    20,
    y,
  );

  y += 5;

  drawHeaderRow(doc, y);
  y += ROW_HEIGHT;

  data.societes.forEach((societe, idx) => {
    if (y + ROW_HEIGHT > PAGE_HEIGHT - FOOTER_RESERVED) {
      doc.addPage();
      y = 20;
      drawHeaderRow(doc, y);
      y += ROW_HEIGHT;
    }
    drawDataRow(doc, societe, y, idx % 2 === 1);
    y += ROW_HEIGHT;
  });

  if (data.societes.length === 0) {
    doc.setTextColor(...colors.gray);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(10);
    doc.text("Aucune rotation validée sur cette période.", 105, y + 10, { align: "center" });
  }

  if (images.footer) {
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.addImage(images.footer, "PNG", 20, 278, 170, 12);
    }
  }

  return doc;
}
