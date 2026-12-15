import "dotenv/config";
import { prisma } from "../lib/prisma";

async function main() {
  const email = "dialloimamsaid@gmail.com";

  // 1. Ensure at least one carrière
  let carriere = await prisma.carriere.findFirst({ where: { actif: true } });
  if (!carriere) {
    carriere = await prisma.carriere.create({
      data: { nom: "Carrière Kouroussa", actif: true },
    });
    console.log("Carrière créée:", carriere.nom);
  } else {
    console.log("Carrière existante:", carriere.nom);
  }

  // 2. Ensure at least one société with camions
  let societe = await prisma.societe.findFirst({ where: { actif: true } });
  if (!societe) {
    societe = await prisma.societe.create({
      data: {
        nom: "TCP",
        modeFacturation: "ROTATION",
        prixPetitCamion: 150000,
        prixGrandCamion: 250000,
        tvaApplicable: false,
        actif: true,
      },
    });
    console.log("Société créée:", societe.nom);

    // Add camions
    const camions = [
      { matricule: "DK-1234-AB", type: "PETIT" as const, societeId: societe.id },
      { matricule: "DK-5678-CD", type: "GRAND" as const, societeId: societe.id },
      { matricule: "DK-9012-EF", type: "PETIT" as const, societeId: societe.id },
      { matricule: "DK-3456-GH", type: "GRAND" as const, societeId: societe.id },
    ];
    for (const c of camions) {
      await prisma.camion.create({ data: c });
    }
    console.log("4 camions créés pour", societe.nom);
  } else {
    console.log("Société existante:", societe.nom);
    const nbCamions = await prisma.camion.count({ where: { societeId: societe.id } });
    console.log(`  ${nbCamions} camion(s)`);
  }

  // 3. Create or update pointeur record
  let pointeur = await prisma.pointeur.findUnique({ where: { email } });
  if (!pointeur) {
    pointeur = await prisma.pointeur.create({
      data: {
        nom: "Diallo",
        prenom: "Imam Said",
        email,
        role: "POINTEUR",
        carriereId: carriere.id,
        actif: true,
      },
    });
    console.log("Pointeur créé:", pointeur.prenom, pointeur.nom);
  } else {
    console.log("Pointeur existant:", pointeur.prenom, pointeur.nom);
  }

  console.log("\n✓ Prêt ! Connectez-vous avec :");
  console.log("  Email:    dialloimamsaid@gmail.com");
  console.log("  Password: test1234");
  console.log("  URL:      http://localhost:3000/pointage");
}

main()
  .catch((e) => {
    console.error("ERREUR:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
