import { writeFile } from "node:fs/promises";
import path from "node:path";
import { generateFacturePointagePdfBuffer } from "@/lib/pdf/pointage-server";
import type { FacturePointageLigne } from "@/lib/pdf/pointage-generator";

const MOIS = [
  "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
  "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre",
];

function dateLabel(d: Date): string {
  return `${String(d.getDate()).padStart(2, "0")} ${MOIS[d.getMonth()]} ${d.getFullYear()}`;
}

async function stressTest(nbJours: number, label: string) {
  const prixPetit = 35_000;
  const prixGrand = 60_000;
  const start = new Date(2026, 10, 1);
  const lignes: FacturePointageLigne[] = [];
  let totalPetits = 0;
  let totalGrands = 0;

  for (let i = 0; i < nbJours; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const nbPetits = 8 + (i % 6);
    const nbGrands = 5 + (i % 4);
    totalPetits += nbPetits;
    totalGrands += nbGrands;
    lignes.push({
      dateLabel: dateLabel(d),
      nbPetits,
      nbGrands,
      nbChargements: 0,
      tonnage: 0,
      montant: nbPetits * prixPetit + nbGrands * prixGrand,
    });
  }

  const totalHt = totalPetits * prixPetit + totalGrands * prixGrand;
  const tauxTva = 18;
  const totalTva = Math.round((totalHt * tauxTva) / 100);
  const totalTtc = totalHt + totalTva;

  const buf = await generateFacturePointagePdfBuffer({
    numeroFacture: `GSP-STRESS-${nbJours}J`,
    societeNom: "Transport TPC",
    societeAdresse: "Dakar, Sénégal",
    periodeDebutLabel: dateLabel(start),
    periodeFinLabel: dateLabel(lignes[lignes.length - 1] ? new Date(start.getTime() + (nbJours - 1) * 86400000) : start),
    dateFacture: new Date().toISOString().slice(0, 10),
    modeFacturation: "ROTATION",
    prixPetitCamion: prixPetit,
    prixGrandCamion: prixGrand,
    totalPetits,
    totalGrands,
    totalChargements: 0,
    totalTonnage: 0,
    lignes,
    totalHt,
    totalTva,
    totalTtc,
    tvaApplicable: true,
    tauxTva,
  });

  const out = path.join(process.cwd(), `stress-facture-${label}.pdf`);
  await writeFile(out, buf);
  console.log(`✓ ${label}: ${nbJours} lignes → ${out} (${(buf.length / 1024).toFixed(1)} KB)`);
}

async function main() {
  await stressTest(31, "1-mois");
  await stressTest(92, "1-trimestre");
  await stressTest(183, "1-semestre");
  await stressTest(366, "1-an");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
