-- Backup exercises for a plan exercise (up to 3, ordered) and the planned
-- exercise a logged set replaced when done on a backup.

-- AlterTable
ALTER TABLE "log_serie" ADD COLUMN     "esercizio_previsto_id" INTEGER;

-- CreateTable
CREATE TABLE "alternative_esercizio_scheda" (
    "id" SERIAL NOT NULL,
    "esercizio_scheda_id" INTEGER NOT NULL,
    "esercizio_id" INTEGER NOT NULL,
    "ordine" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "alternative_esercizio_scheda_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "alternative_esercizio_scheda_esercizio_scheda_id_esercizio__key" ON "alternative_esercizio_scheda"("esercizio_scheda_id", "esercizio_id");

-- AddForeignKey
ALTER TABLE "alternative_esercizio_scheda" ADD CONSTRAINT "alternative_esercizio_scheda_esercizio_scheda_id_fkey" FOREIGN KEY ("esercizio_scheda_id") REFERENCES "esercizi_scheda"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alternative_esercizio_scheda" ADD CONSTRAINT "alternative_esercizio_scheda_esercizio_id_fkey" FOREIGN KEY ("esercizio_id") REFERENCES "esercizi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "log_serie" ADD CONSTRAINT "log_serie_esercizio_previsto_id_fkey" FOREIGN KEY ("esercizio_previsto_id") REFERENCES "esercizi"("id") ON DELETE SET NULL ON UPDATE CASCADE;
