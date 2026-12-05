-- Extend personal API tokens with read/write permissions (scoped to own fitness data) and optional expiration.

-- CreateEnum
CREATE TYPE "PermessoTokenPersonale" AS ENUM ('SOLA_LETTURA', 'LETTURA_SCRITTURA');

-- AlterTable
ALTER TABLE "token_personali"
ADD COLUMN "permessi" "PermessoTokenPersonale" NOT NULL DEFAULT 'SOLA_LETTURA',
ADD COLUMN "scade_il" TIMESTAMP(3);
