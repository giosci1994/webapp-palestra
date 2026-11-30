-- Add optional body circumference columns (in centimeters) to body composition measurements
ALTER TABLE "misurazioni_corporee"
  ADD COLUMN "collo_cm" DOUBLE PRECISION,
  ADD COLUMN "spalle_cm" DOUBLE PRECISION,
  ADD COLUMN "petto_cm" DOUBLE PRECISION,
  ADD COLUMN "vita_cm" DOUBLE PRECISION,
  ADD COLUMN "fianchi_cm" DOUBLE PRECISION,
  ADD COLUMN "braccio_sx_cm" DOUBLE PRECISION,
  ADD COLUMN "braccio_dx_cm" DOUBLE PRECISION,
  ADD COLUMN "coscia_sx_cm" DOUBLE PRECISION,
  ADD COLUMN "coscia_dx_cm" DOUBLE PRECISION,
  ADD COLUMN "polpaccio_cm" DOUBLE PRECISION;
