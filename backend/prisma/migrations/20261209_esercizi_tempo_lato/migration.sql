-- Timed exercises (plank) and reps per side (lunges). Nothing changes for the
-- data already there: every exercise stays "by reps", not per side.

-- CreateEnum
CREATE TYPE "MisuraSerie" AS ENUM ('RIPETIZIONI', 'TEMPO');

-- AlterTable
ALTER TABLE "esercizi_scheda" ADD COLUMN "misura" "MisuraSerie" NOT NULL DEFAULT 'RIPETIZIONI',
ADD COLUMN "secondi_target" TEXT,
ADD COLUMN "per_lato" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "log_serie" ADD COLUMN "secondi_effettivi" INTEGER,
ADD COLUMN "per_lato" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "record_personali" ADD COLUMN "secondi_max" INTEGER;
