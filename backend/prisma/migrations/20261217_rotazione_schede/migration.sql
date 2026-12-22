-- Rotations: plans done in a fixed order (A, B, C, then A again), and the last
-- "skip this one". New tables only: nothing that exists changes.

-- CreateTable
CREATE TABLE "rotazioni" (
    "id" SERIAL NOT NULL,
    "utente_id" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "attiva" BOOLEAN NOT NULL DEFAULT false,
    "creata_da_id" INTEGER,
    "saltata_scheda_id" INTEGER,
    "saltata_il" TIMESTAMP(3),
    "creato_il" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rotazioni_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rotazioni_schede" (
    "rotazione_id" INTEGER NOT NULL,
    "scheda_id" INTEGER NOT NULL,
    "ordine" INTEGER NOT NULL,

    CONSTRAINT "rotazioni_schede_pkey" PRIMARY KEY ("rotazione_id","scheda_id")
);

-- CreateIndex
CREATE INDEX "rotazioni_utente_id_idx" ON "rotazioni"("utente_id");

-- CreateIndex
CREATE INDEX "rotazioni_schede_scheda_id_idx" ON "rotazioni_schede"("scheda_id");

-- AddForeignKey
ALTER TABLE "rotazioni" ADD CONSTRAINT "rotazioni_utente_id_fkey" FOREIGN KEY ("utente_id") REFERENCES "utenti"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rotazioni" ADD CONSTRAINT "rotazioni_creata_da_id_fkey" FOREIGN KEY ("creata_da_id") REFERENCES "utenti"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rotazioni" ADD CONSTRAINT "rotazioni_saltata_scheda_id_fkey" FOREIGN KEY ("saltata_scheda_id") REFERENCES "schede_allenamento"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rotazioni_schede" ADD CONSTRAINT "rotazioni_schede_rotazione_id_fkey" FOREIGN KEY ("rotazione_id") REFERENCES "rotazioni"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rotazioni_schede" ADD CONSTRAINT "rotazioni_schede_scheda_id_fkey" FOREIGN KEY ("scheda_id") REFERENCES "schede_allenamento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

