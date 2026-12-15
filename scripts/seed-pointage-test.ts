import "dotenv/config";
import { prisma } from "../lib/prisma";

async function main() {
  const pointeurEmail = "pointeur-test@gmail.com";
  const dgEmail = "dialloimamsaid@gmail.com";

  const carriere =
    (await prisma.carriere.findFirst({ where: { nom: "Carrière Thiès" } })) ??
    (await prisma.carriere.create({
      data: { nom: "Carrière Thiès", actif: true },
    }));
  console.log("Carrière:", carriere.nom);

  const societe =
    (await prisma.societe.findFirst({ where: { nom: "GRANUSEN SASU" } })) ??
    (await prisma.societe.create({
      data: {
        nom: "GRANUSEN SASU",
        modeFacturation: "ROTATION",
        prixPetitCamion: 150000,
        prixGrandCamion: 250000,
        tvaApplicable: false,
        actif: true,
      },
    }));
  console.log("Société:", societe.nom);

  const camions = [
    { matricule: "DK-1001-AA", type: "PETIT" as const },
    { matricule: "DK-1002-AB", type: "PETIT" as const },
    { matricule: "DK-2001-BA", type: "GRAND" as const },
    { matricule: "DK-2002-BB", type: "GRAND" as const },
  ];
  for (const c of camions) {
    await prisma.camion.upsert({
      where: { matricule_societeId: { matricule: c.matricule, societeId: societe.id } },
      update: { actif: true },
      create: { ...c, societeId: societe.id, actif: true },
    });
  }
  console.log(`${camions.length} camions prêts`);

  const pointeur = await prisma.pointeur.upsert({
    where: { email: pointeurEmail },
    update: { carriereId: carriere.id, actif: true },
    create: {
      nom: "Test",
      prenom: "Pointeur",
      email: pointeurEmail,
      role: "POINTEUR",
      carriereId: carriere.id,
      actif: true,
    },
  });
  console.log("Pointeur:", pointeur.prenom, pointeur.nom, "→", carriere.nom);

  const dg = await prisma.pointeur.upsert({
    where: { email: dgEmail },
    update: { role: "DG", carriereId: null, actif: true },
    create: {
      nom: "Diallo",
      prenom: "Imam Said",
      email: dgEmail,
      role: "DG",
      carriereId: null,
      actif: true,
    },
  });
  console.log("DG:", dg.prenom, dg.nom);

  console.log("\n✓ Seed terminé");
}

main()
  .catch((e) => {
    console.error("ERREUR:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
