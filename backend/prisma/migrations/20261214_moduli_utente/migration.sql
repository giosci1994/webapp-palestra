-- Disabled app modules chosen by the user in Profile (JSON array of module keys; null = all enabled, aligned with gamification_attiva).

-- AlterTable
ALTER TABLE "utenti" ADD COLUMN "moduli_spenti" TEXT;

-- Align existing accounts that had turned off gamification
UPDATE "utenti" SET "moduli_spenti" = '["classifiche"]' WHERE "gamification_attiva" = false;
