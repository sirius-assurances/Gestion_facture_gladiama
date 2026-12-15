-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "pointage";

-- CreateEnum
CREATE TYPE "pointage"."ModeFacturation" AS ENUM ('ROTATION', 'TONNAGE');
CREATE TYPE "pointage"."RoleUtilisateur" AS ENUM ('POINTEUR', 'DG');
CREATE TYPE "pointage"."StatutRotation" AS ENUM ('VALIDE', 'CONTESTE', 'ANNULE');
CREATE TYPE "pointage"."StatutFacturePointage" AS ENUM ('BROUILLON', 'VALIDEE', 'ENVOYEE', 'PAYEE');
CREATE TYPE "pointage"."TypeCamion" AS ENUM ('PETIT', 'GRAND');

-- CreateTable: societes
CREATE TABLE "pointage"."societes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nom" TEXT NOT NULL,
    "mode_facturation" "pointage"."ModeFacturation" NOT NULL,
    "prix_petit_camion" DECIMAL(15,2),
    "prix_grand_camion" DECIMAL(15,2),
    "prix_tonne" DECIMAL(15,2),
    "tonnage_par_chargement" DECIMAL(10,2),
    "tva_applicable" BOOLEAN NOT NULL DEFAULT false,
    "taux_tva" DECIMAL(5,2) NOT NULL DEFAULT 18,
    "telephone" TEXT,
    "email" TEXT,
    "adresse" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "societes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "societes_nom_key" ON "pointage"."societes"("nom");

-- CreateTable: camions
CREATE TABLE "pointage"."camions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "matricule" TEXT NOT NULL,
    "type" "pointage"."TypeCamion" NOT NULL DEFAULT 'PETIT',
    "societe_id" UUID NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "camions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "camions_matricule_societe_id_key" ON "pointage"."camions"("matricule", "societe_id");
CREATE INDEX "camions_societe_id_idx" ON "pointage"."camions"("societe_id");
CREATE INDEX "camions_matricule_idx" ON "pointage"."camions"("matricule");

-- CreateTable: carrieres
CREATE TABLE "pointage"."carrieres" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nom" TEXT NOT NULL,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "rayon_gps" INTEGER NOT NULL DEFAULT 500,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "carrieres_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "carrieres_nom_key" ON "pointage"."carrieres"("nom");

-- CreateTable: pointeurs
CREATE TABLE "pointage"."pointeurs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nom" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "telephone" TEXT,
    "email" TEXT NOT NULL,
    "role" "pointage"."RoleUtilisateur" NOT NULL DEFAULT 'POINTEUR',
    "carriere_id" UUID,
    "device_id" TEXT,
    "device_info" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pointeurs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pointeurs_email_key" ON "pointage"."pointeurs"("email");
CREATE INDEX "pointeurs_carriere_id_idx" ON "pointage"."pointeurs"("carriere_id");

-- CreateTable: rotations
CREATE TABLE "pointage"."rotations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "camion_id" UUID NOT NULL,
    "carriere_id" UUID NOT NULL,
    "pointeur_id" UUID NOT NULL,
    "societe_id" UUID NOT NULL,
    "facture_id" UUID,
    "date_rotation" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "numero_rotation" INTEGER NOT NULL,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "device_id" TEXT,
    "statut" "pointage"."StatutRotation" NOT NULL DEFAULT 'VALIDE',
    "motif_contestation" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rotations_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "rotations_societe_id_date_rotation_idx" ON "pointage"."rotations"("societe_id", "date_rotation");
CREATE INDEX "rotations_camion_id_date_rotation_idx" ON "pointage"."rotations"("camion_id", "date_rotation");
CREATE INDEX "rotations_carriere_id_date_rotation_idx" ON "pointage"."rotations"("carriere_id", "date_rotation");
CREATE INDEX "rotations_pointeur_id_date_rotation_idx" ON "pointage"."rotations"("pointeur_id", "date_rotation");
CREATE INDEX "rotations_facture_id_idx" ON "pointage"."rotations"("facture_id");
CREATE INDEX "rotations_date_rotation_idx" ON "pointage"."rotations"("date_rotation");

-- CreateTable: factures_pointage
CREATE TABLE "pointage"."factures_pointage" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "numero_facture" TEXT NOT NULL,
    "societe_id" UUID NOT NULL,
    "periode_debut" TIMESTAMP(3) NOT NULL,
    "periode_fin" TIMESTAMP(3) NOT NULL,
    "mode_facturation" "pointage"."ModeFacturation" NOT NULL,
    "total_petits" INTEGER NOT NULL DEFAULT 0,
    "total_grands" INTEGER NOT NULL DEFAULT 0,
    "total_chargements" INTEGER NOT NULL DEFAULT 0,
    "total_tonnage" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_ht" DECIMAL(15,2) NOT NULL,
    "total_tva" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_ttc" DECIMAL(15,2) NOT NULL,
    "prix_petit_camion" DECIMAL(15,2),
    "prix_grand_camion" DECIMAL(15,2),
    "prix_tonne" DECIMAL(15,2),
    "statut" "pointage"."StatutFacturePointage" NOT NULL DEFAULT 'BROUILLON',
    "pdf_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by_email" TEXT,
    CONSTRAINT "factures_pointage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "factures_pointage_numero_facture_key" ON "pointage"."factures_pointage"("numero_facture");
CREATE INDEX "factures_pointage_societe_id_idx" ON "pointage"."factures_pointage"("societe_id");
CREATE INDEX "factures_pointage_periode_idx" ON "pointage"."factures_pointage"("periode_debut", "periode_fin");

-- CreateTable: details_jour_facture
CREATE TABLE "pointage"."details_jour_facture" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "facture_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "nb_petits" INTEGER NOT NULL DEFAULT 0,
    "nb_grands" INTEGER NOT NULL DEFAULT 0,
    "nb_chargements" INTEGER NOT NULL DEFAULT 0,
    "tonnage" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "montant" DECIMAL(15,2) NOT NULL,
    CONSTRAINT "details_jour_facture_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "details_jour_facture_facture_id_date_key" ON "pointage"."details_jour_facture"("facture_id", "date");

-- Foreign Keys
ALTER TABLE "pointage"."camions" ADD CONSTRAINT "camions_societe_id_fkey"
    FOREIGN KEY ("societe_id") REFERENCES "pointage"."societes"("id") ON DELETE CASCADE;

ALTER TABLE "pointage"."pointeurs" ADD CONSTRAINT "pointeurs_carriere_id_fkey"
    FOREIGN KEY ("carriere_id") REFERENCES "pointage"."carrieres"("id") ON DELETE SET NULL;

ALTER TABLE "pointage"."rotations" ADD CONSTRAINT "rotations_camion_id_fkey"
    FOREIGN KEY ("camion_id") REFERENCES "pointage"."camions"("id");
ALTER TABLE "pointage"."rotations" ADD CONSTRAINT "rotations_carriere_id_fkey"
    FOREIGN KEY ("carriere_id") REFERENCES "pointage"."carrieres"("id");
ALTER TABLE "pointage"."rotations" ADD CONSTRAINT "rotations_pointeur_id_fkey"
    FOREIGN KEY ("pointeur_id") REFERENCES "pointage"."pointeurs"("id");
ALTER TABLE "pointage"."rotations" ADD CONSTRAINT "rotations_societe_id_fkey"
    FOREIGN KEY ("societe_id") REFERENCES "pointage"."societes"("id");
ALTER TABLE "pointage"."rotations" ADD CONSTRAINT "rotations_facture_id_fkey"
    FOREIGN KEY ("facture_id") REFERENCES "pointage"."factures_pointage"("id");

ALTER TABLE "pointage"."factures_pointage" ADD CONSTRAINT "factures_pointage_societe_id_fkey"
    FOREIGN KEY ("societe_id") REFERENCES "pointage"."societes"("id");

ALTER TABLE "pointage"."details_jour_facture" ADD CONSTRAINT "details_jour_facture_facture_id_fkey"
    FOREIGN KEY ("facture_id") REFERENCES "pointage"."factures_pointage"("id") ON DELETE CASCADE;

-- Séquence dédiée pour les numéros de facture pointage (même mécanisme que
-- facturation.invoice_number_seq : nextval() dans la transaction de création,
-- setval(..., false) pour relire "last_value" sans consommer un numéro).
CREATE SEQUENCE "pointage"."facture_pointage_number_seq" START 1;

-- Contrainte anti-triche : temps minimum entre 2 rotations du même camion (15 min).
-- Implémentée côté applicatif (Server Action) car les CHECK constraints ne
-- peuvent pas faire de sous-requêtes. Voir app/actions/pointage.ts.

-- Grants explicites pour facturation_app (le rôle Postgres avec lequel
-- l'application se connecte via DATABASE_URL). Les migrations 0007/0008 ont
-- montré que les privilèges de base de ce rôle ne couvrent pas automatiquement
-- les nouveaux objets (schéma, tables, séquence) — sans ceci, la moindre
-- requête Prisma sur ce schéma échoue en prod avec "permission denied",
-- découvert après coup plutôt qu'au moment du déploiement de cette migration.
GRANT USAGE ON SCHEMA "pointage" TO facturation_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "pointage" TO facturation_app;
GRANT USAGE, SELECT, UPDATE ON SEQUENCE "pointage"."facture_pointage_number_seq" TO facturation_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA "pointage" GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO facturation_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA "pointage" GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO facturation_app;
