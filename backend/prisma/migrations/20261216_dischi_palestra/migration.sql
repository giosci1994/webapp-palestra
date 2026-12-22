-- The plates and dumbbells of each gym, in kg, set by the admin. Empty (as for
-- every gym already there) means the app's standard ones: nothing changes.

-- AlterTable
ALTER TABLE "palestre" ADD COLUMN "dischi_kg" DOUBLE PRECISION[] DEFAULT ARRAY[]::DOUBLE PRECISION[],
ADD COLUMN "manubri_kg" DOUBLE PRECISION[] DEFAULT ARRAY[]::DOUBLE PRECISION[];
