-- Read-only personal API tokens for external assistants and scripts.
-- Only the SHA-256 fingerprint and a non-secret prefix are stored.

-- CreateTable
CREATE TABLE "token_personali" (
    "id" SERIAL NOT NULL,
    "utente_id" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "prefisso" TEXT NOT NULL,
    "impronta" TEXT NOT NULL,
    "creato_il" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimo_uso" TIMESTAMP(3),

    CONSTRAINT "token_personali_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "token_personali_impronta_key" ON "token_personali"("impronta");

-- CreateIndex
CREATE INDEX "token_personali_utente_id_idx" ON "token_personali"("utente_id");

-- AddForeignKey
ALTER TABLE "token_personali" ADD CONSTRAINT "token_personali_utente_id_fkey" FOREIGN KEY ("utente_id") REFERENCES "utenti"("id") ON DELETE CASCADE ON UPDATE CASCADE;
