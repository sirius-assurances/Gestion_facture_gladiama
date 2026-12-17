import { COMPANY } from "@/lib/company";
import { formatCfa } from "@/lib/format";
import { SIGNATURE_CARD_CID } from "@/lib/email/signature-card-constants";

export type PointageMessageInput = {
  numeroFacture: string;
  societeNom: string;
  periodeDebut: string;
  periodeFin: string;
  modeFacturation: "ROTATION" | "TONNAGE";
  totalPetits: number;
  totalGrands: number;
  totalChargements: number;
  totalTonnage: number;
  totalHt: number;
  totalTva: number;
  totalTtc: number;
  tvaApplicable: boolean;
  tauxTva: number;
  prixPetitCamion?: number;
  prixGrandCamion?: number;
  prixTonne?: number;
};

export function buildPointageSubject(input: PointageMessageInput) {
  return `Facture ${input.numeroFacture} — Rotations ${input.societeNom} — ${COMPANY.name}`;
}

export function buildPointageLetter(input: PointageMessageInput) {
  return [
    "Madame, Monsieur,",
    "",
    `Nous vous prions de bien vouloir trouver ci-joint la facture ${input.numeroFacture} relative aux rotations de la période du ${input.periodeDebut} au ${input.periodeFin}.`,
    "",
    "Nous restons à votre entière disposition pour tout complément d'information.",
    "",
    "Nous vous prions d'agréer, Madame, Monsieur, l'expression de nos salutations distinguées.",
  ].join("\n");
}

export function buildPointageSummary(input: PointageMessageInput): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    ["Société", input.societeNom],
    ["Période", `du ${input.periodeDebut} au ${input.periodeFin}`],
  ];

  if (input.modeFacturation === "ROTATION") {
    if (input.totalPetits > 0) rows.push(["Petits camions", `${input.totalPetits} rotations`]);
    if (input.totalGrands > 0) rows.push(["Grands camions", `${input.totalGrands} rotations`]);
    rows.push(["Total rotations", `${input.totalPetits + input.totalGrands}`]);
  } else {
    rows.push(["Chargements", `${input.totalChargements}`]);
    rows.push(["Tonnage", `${new Intl.NumberFormat("fr-FR").format(input.totalTonnage)} t`]);
  }

  if (input.tvaApplicable) {
    rows.push(["Montant HT", formatCfa(input.totalHt)]);
    rows.push([`TVA (${input.tauxTva} %)`, formatCfa(input.totalTva)]);
  }
  rows.push(["Montant total", formatCfa(input.totalTtc)]);

  return rows;
}

const LEGAL_FOOTER = [
  `${COMPANY.name} — ${COMPANY.address}`,
  `Tél : ${COMPANY.phone} — Email : ${COMPANY.email}`,
  `N.I.N.E.A : ${COMPANY.ninea} — RC N° ${COMPANY.rc}`,
];

export function buildPointageText(letter: string) {
  return [letter.trimEnd(), "", "La facture détaillée est jointe au format PDF.", "", "—", ...LEGAL_FOOTER].join("\n");
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildPointageHtml(letter: string) {
  const navy = "#172238";
  const orange = "#e8712b";
  const line = "#e4e3dd";

  const paragraphs = letter
    .trim()
    .split(/\n{2,}/)
    .map((block) => `<p style="margin:0 0 14px;line-height:1.6;">${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");

  return `<!doctype html>
<html lang="fr"><body style="margin:0;padding:24px 12px;background:#f5f4f0;font-family:Helvetica,Arial,sans-serif;color:${navy};">
<table role="presentation" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;width:100%;background:#ffffff;border:1px solid ${line};border-radius:12px;">
  <tr><td style="padding:26px 28px 0;">
    <div style="font-size:19px;font-weight:700;letter-spacing:0.5px;color:${orange};">${escapeHtml(COMPANY.name)}</div>
    <div style="height:1px;width:52px;background:${orange};margin:10px 0 22px;"></div>
  </td></tr>
  <tr><td style="padding:0 28px 22px;font-size:14px;color:${navy};">${paragraphs}</td></tr>
  <tr><td style="padding:0 28px 22px;">
    <img alt="${escapeHtml(COMPANY.name)}" height="191" src="cid:${SIGNATURE_CARD_CID}" style="display:block;border:0;border-radius:8px;" width="300" />
  </td></tr>
  <tr><td style="padding:0 28px 22px;font-size:13px;color:#6f7885;">La facture détaillée est jointe au format PDF.</td></tr>
  <tr><td style="padding:16px 28px 22px;border-top:1px solid ${line};font-size:11px;line-height:1.6;color:#9ba1a7;">
    ${LEGAL_FOOTER.map((entry) => escapeHtml(entry)).join("<br>")}
  </td></tr>
</table>
</body></html>`;
}

export function buildPointageAttachmentName(numeroFacture: string, societeNom: string) {
  const safe = (value: string) => value.replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "");
  return `Facture_${safe(numeroFacture)}_${safe(societeNom)}.pdf`;
}
