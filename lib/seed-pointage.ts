import type { Prisma, PrismaClient } from "@/app/generated/prisma/client";

export const SOCIETES_SEED: Array<{
  nom: string;
  modeFacturation: "ROTATION" | "TONNAGE";
  prixPetitCamion?: number;
  prixGrandCamion?: number;
  prixTonne?: number;
  tonnageParChargement?: number;
  tvaApplicable: boolean;
  tauxTva?: number;
}> = [
  {
    nom: "TCP",
    modeFacturation: "ROTATION",
    prixPetitCamion: 0, // À remplir par le DG dans /suivi/societes/
    prixGrandCamion: 0,
    tvaApplicable: false,
  },
  {
    nom: "IBT",
    modeFacturation: "TONNAGE",
    prixTonne: 450,
    tonnageParChargement: 50,
    tvaApplicable: true,
    tauxTva: 18,
  },
  {
    nom: "GKS",
    modeFacturation: "ROTATION",
    prixPetitCamion: 0, // À remplir par le DG
    prixGrandCamion: 0,
    tvaApplicable: false,
  },
  {
    nom: "ICOPS",
    modeFacturation: "ROTATION",
    prixPetitCamion: 0, // À remplir par le DG
    prixGrandCamion: 0,
    tvaApplicable: false,
  },
  {
    nom: "ACG",
    modeFacturation: "ROTATION",
    prixPetitCamion: 13000,
    prixGrandCamion: 24000,
    tvaApplicable: false,
  },
];

// Matricules extraits du pointage journalier du 03/12/2026.
export const CAMIONS_SEED: Record<string, Array<{ matricules: string[]; type: "PETIT" | "GRAND" }>> = {
  TCP: [
    {
      type: "PETIT",
      matricules: [
        "AA132SP", "AA170SP", "AA189SP", "AB252SP", "AB308SP",
        "AB386SP", "AB390SP", "AB482SP", "AB579SP", "AB585SP",
        "AB615SP", "AB655SP", "AB698SP", "AB731SP",
      ],
    },
    {
      type: "GRAND",
      matricules: [
        "AB796EF", "AB804EF", "AB810EF", "AB816EF", "AB825EF",
        "AB830EF", "AB834EF", "AB840EF", "AB848EF", "AB853EF",
        "AB858EF", "AB863EF",
      ],
    },
  ],
  IBT: [
    {
      // Facturé à la tonne, mais chaque camion garde une catégorie pour
      // l'affichage/le suivi — elle n'entre pas dans le calcul du montant.
      type: "GRAND",
      matricules: [
        "AB723LJ", "AB699LJ", "AB710LJ", "AB715LJ", "AB720LJ",
        "AB725LJ", "AB730LJ", "AB735LJ", "AB740LJ", "AB745LJ",
        "AB750LJ", "AB755LJ", "AB760LJ", "AB765LJ", "AB770LJ",
        "AB775LJ", "AB780LJ", "AB785LJ", "AB790LJ", "AB795LJ",
        "AB800LJ", "AB805LJ", "AB810LJ", "AB815LJ", "AB820LJ",
      ],
    },
  ],
};

export const CARRIERES_SEED: Array<{ nom: string }> = [
  { nom: "Carrière 1" }, // Placeholder — le DG renomme dans /suivi/carrieres/
  { nom: "Carrière 2" },
  { nom: "Carrière 3" },
];

/**
 * Idempotent: only inserts what's missing, so it can be re-run safely (e.g.
 * after adding a société to this file) without duplicating existing rows.
 */
export async function seedPointageData(prisma: PrismaClient) {
  for (const carriere of CARRIERES_SEED) {
    const existing = await prisma.carriere.findUnique({ where: { nom: carriere.nom } });
    if (!existing) await prisma.carriere.create({ data: carriere });
  }

  for (const societeSeed of SOCIETES_SEED) {
    let societe = await prisma.societe.findUnique({ where: { nom: societeSeed.nom } });
    if (!societe) {
      societe = await prisma.societe.create({
        data: societeSeed as unknown as Prisma.SocieteCreateInput,
      });
    }

    const groupes = CAMIONS_SEED[societeSeed.nom] ?? [];
    for (const groupe of groupes) {
      for (const matricule of groupe.matricules) {
        const existing = await prisma.camion.findUnique({
          where: { matricule_societeId: { matricule, societeId: societe.id } },
        });
        if (!existing) {
          await prisma.camion.create({
            data: { matricule, type: groupe.type, societeId: societe.id },
          });
        }
      }
    }
  }
}
