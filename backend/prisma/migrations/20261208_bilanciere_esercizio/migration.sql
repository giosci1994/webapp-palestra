-- CreateTable
CREATE TABLE "bilancieri_esercizi" (
    "utente_id" INTEGER NOT NULL,
    "esercizio_id" INTEGER NOT NULL,
    "tipo" TEXT NOT NULL,
    "peso" DOUBLE PRECISION NOT NULL,
    "aggiornato_il" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bilancieri_esercizi_pkey" PRIMARY KEY ("utente_id","esercizio_id")
);

-- CreateIndex
CREATE INDEX "bilancieri_esercizi_esercizio_id_idx" ON "bilancieri_esercizi"("esercizio_id");

-- AddForeignKey
ALTER TABLE "bilancieri_esercizi" ADD CONSTRAINT "bilancieri_esercizi_utente_id_fkey" FOREIGN KEY ("utente_id") REFERENCES "utenti"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bilancieri_esercizi" ADD CONSTRAINT "bilancieri_esercizi_esercizio_id_fkey" FOREIGN KEY ("esercizio_id") REFERENCES "esercizi"("id") ON DELETE CASCADE ON UPDATE CASCADE;
