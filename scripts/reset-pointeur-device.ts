import "dotenv/config";
import { prisma } from "../lib/prisma";

const email = process.argv[2] ?? "pointeur-test@gmail.com";

async function main() {
  const updated = await prisma.pointeur.update({
    where: { email },
    data: { deviceId: null, deviceInfo: null, alerteAppareilAt: null, alerteAppareilInfo: null },
  });
  console.log("Appareil réinitialisé pour", updated.prenom, updated.nom, `(${email})`);
}

main()
  .catch((e) => {
    console.error("ERREUR:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
