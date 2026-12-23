-- The weight goal with its weekly pace, and the progress photos. New columns, empty,
-- and a new table only: nothing that exists changes.

-- AlterTable
ALTER TABLE "utenti" ADD COLUMN     "peso_obiettivo_kg" DOUBLE PRECISION,
ADD COLUMN     "ritmo_settimanale_kg" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "foto_progressi" (
    "id" SERIAL NOT NULL,
    "utente_id" INTEGER NOT NULL,
    "data" DATE NOT NULL,
    "immagine" BYTEA NOT NULL,
    "miniatura" BYTEA NOT NULL,
    "nota" TEXT,
    "creato_il" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foto_progressi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "foto_progressi_utente_id_data_idx" ON "foto_progressi"("utente_id", "data");

-- AddForeignKey
ALTER TABLE "foto_progressi" ADD CONSTRAINT "foto_progressi_utente_id_fkey" FOREIGN KEY ("utente_id") REFERENCES "utenti"("id") ON DELETE CASCADE ON UPDATE CASCADE;

