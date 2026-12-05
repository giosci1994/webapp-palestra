-- CreateTable
CREATE TABLE "condivisioni_schede" (
    "id" SERIAL NOT NULL,
    "scheda_id" INTEGER NOT NULL,
    "token_hash" TEXT NOT NULL,
    "creato_il" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "scade_il" TIMESTAMP(3) NOT NULL,
    "revocato_il" TIMESTAMP(3),

    CONSTRAINT "condivisioni_schede_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "condivisioni_schede_token_hash_key" ON "condivisioni_schede"("token_hash");

-- AddForeignKey
ALTER TABLE "condivisioni_schede" ADD CONSTRAINT "condivisioni_schede_scheda_id_fkey" FOREIGN KEY ("scheda_id") REFERENCES "schede_allenamento"("id") ON DELETE CASCADE ON UPDATE CASCADE;
