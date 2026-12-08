-- Progression rules per plan exercise: double (empty, as before), linear,
-- triple (with its most sets) or timed. Nothing changes for the data already there.

-- CreateEnum
CREATE TYPE "RegolaProgressione" AS ENUM ('DOPPIA', 'LINEARE', 'TRIPLA', 'TEMPO');

-- AlterTable
ALTER TABLE "esercizi_scheda" ADD COLUMN "regola_progressione" "RegolaProgressione",
ADD COLUMN "serie_max" INTEGER;
