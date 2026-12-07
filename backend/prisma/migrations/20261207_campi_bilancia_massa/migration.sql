-- AlterTable
ALTER TABLE "misurazioni_corporee" ADD COLUMN     "massa_acqua_kg" DOUBLE PRECISION,
ADD COLUMN     "massa_grassa_kg" DOUBLE PRECISION,
ADD COLUMN     "massa_muscolare_pct" DOUBLE PRECISION,
ADD COLUMN     "massa_ossea_pct" DOUBLE PRECISION,
ADD COLUMN     "massa_proteica_kg" DOUBLE PRECISION,
ADD COLUMN     "muscolo_scheletrico_kg" DOUBLE PRECISION;
