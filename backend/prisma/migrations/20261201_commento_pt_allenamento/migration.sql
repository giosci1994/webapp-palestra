-- CreateTable
CREATE TABLE "commenti_pt" (
    "id" SERIAL NOT NULL,
    "sessione_id" INTEGER NOT NULL,
    "autore_id" INTEGER NOT NULL,
    "testo" TEXT NOT NULL,
    "creato_il" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "aggiornato_il" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "commenti_pt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "commenti_pt_sessione_id_key" ON "commenti_pt"("sessione_id");

-- AddForeignKey
ALTER TABLE "commenti_pt" ADD CONSTRAINT "commenti_pt_sessione_id_fkey" FOREIGN KEY ("sessione_id") REFERENCES "sessioni_allenamento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commenti_pt" ADD CONSTRAINT "commenti_pt_autore_id_fkey" FOREIGN KEY ("autore_id") REFERENCES "utenti"("id") ON DELETE CASCADE ON UPDATE CASCADE;
