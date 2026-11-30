-- CreateEnum
CREATE TYPE "TipoCarico" AS ENUM ('NORMALE', 'CORPO_LIBERO', 'ASSISTITO');

-- AlterTable
ALTER TABLE "esercizi" ADD COLUMN "tipo_carico" "TipoCarico" NOT NULL DEFAULT 'NORMALE';

-- Classify known catalogue and curated exercises (idempotent; cardio stays NORMALE)
UPDATE "esercizi" AS e
SET "tipo_carico" = classi."tipo"
FROM (
  SELECT
    ex."id",
    CASE
      WHEN COALESCE(ex."gruppo_muscolare_primario", '') IN ('Cardio', 'Cardiovascolare')
        OR COALESCE(a."categoria"::text, '') = 'CARDIO'
        OR (COALESCE(ex."nome", '') || ' ' || COALESCE(ex."nome_it", '')) ~* '(^|[^[:alpha:]])(tapis|cyclette|ellittic[[:alpha:]]*|vogatore|treadmill|elliptical|rowing machine|air bike|stepper)([^[:alpha:]]|$)'
        THEN 'NORMALE'::"TipoCarico"
      WHEN (COALESCE(ex."nome", '') || ' ' || COALESCE(ex."nome_it", '')) ~* '(^|[^[:alpha:]])assistit[oaie]?([^[:alpha:]]|$)'
        OR (
          (COALESCE(ex."nome", '') || ' ' || COALESCE(ex."nome_it", '')) ~* '(^|[^[:alpha:]])assisted([^[:alpha:]]|$)'
          AND (COALESCE(ex."nome", '') || ' ' || COALESCE(ex."nome_it", '')) !~* '(^|[^[:alpha:]])(hand|wall|plate)[[:space:]]+assisted([^[:alpha:]]|$)'
        )
        THEN 'ASSISTITO'::"TipoCarico"
      WHEN ex."classification" = 'Calisthenics'
        OR a."nome" IN ('Sbarra per Trazioni', 'Parallele (Dip Station)', 'Anelli Ginnici', 'Corda da Arrampicata', 'Suspension Trainer (TRX)')
        OR (
          COALESCE(a."categoria"::text, '') NOT IN ('MACCHINE', 'CAVI')
          AND COALESCE(a."nome", '') NOT IN (
            'Kettlebell', 'Manubri (Set)', 'Bilanciere Olimpico', 'Bilanciere EZ',
            'Trap Bar (Hex Bar)', 'Cavo Singolo Regolabile', 'Landmine', 'Clubbell',
            'Macebell', 'Sandbag', 'Sandbag Pesante', 'Bulgarian Bag',
            'Disco (Peso)', 'Slitta (Sled)'
          )
          AND (COALESCE(ex."nome", '') || ' ' || COALESCE(ex."nome_it", '')) ~* '(^|[^[:alpha:]])(bodyweight|corpo libero|trazioni|pull[- ]?up|chin[- ]?up|dips?|piegamenti|push[- ]?up|muscle[- ]?up|plank|burpees?|sit[- ]?ups?)([^[:alpha:]]|$)'
        )
        THEN 'CORPO_LIBERO'::"TipoCarico"
      ELSE 'NORMALE'::"TipoCarico"
    END AS "tipo"
  FROM "esercizi" AS ex
  LEFT JOIN "attrezzature" AS a ON a."id" = ex."attrezzatura_richiesta_id"
) AS classi
WHERE e."id" = classi."id"
  AND e."tipo_carico" IS DISTINCT FROM classi."tipo";
