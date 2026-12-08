// ============================================
// GymMaster — Timed sets
// ============================================
//
// An exercise is measured by reps (the default) or by time held (plank, wall
// sit). A timed set stores its seconds in `secondiEffettivi` and has 0 reps;
// the weight stays optional (a weighted plank). A set with `secondiEffettivi`
// is a timed one, whatever the plan says today: it is what was logged.
//
// Its record is the longest time held at the same weight (0 without ballast),
// kept in RecordPersonale.secondiMax. Timed sets stay out of the weight
// records, which are for exercises by reps.

import { diLavoro } from './tipiSerie.js';

/** The longest a timed set can last (seconds): one hour */
export const SECONDI_MAX = 3600;

/** A timed set? (a row from the database, or a set the client sent) */
export const eATempo = serie => serie?.secondiEffettivi != null;

/** Prisma filter: the sets by reps (not timed), for weight records and maxes */
export const SOLO_RIPETIZIONI = { secondiEffettivi: null };

/** Prisma filter: the timed sets */
export const SOLO_TEMPO = { secondiEffettivi: { not: null } };

/**
 * A target time: seconds ("45") or a range of seconds ("30-60"), from 1 to
 * SECONDI_MAX, read like the reps' range (frontend utils/progressione.js
 * leggiForbice). Returns the text trimmed, or null if it is not valid.
 */
export function leggiSecondiTarget(testo) {
  if (typeof testo !== 'string') return null;
  const pulito = testo.trim();
  const m = pulito.match(/^(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?$/);
  if (!m) return null;
  const [min, max] = [Number(m[1]), Number(m[2] ?? m[1])];
  return min >= 1 && max >= 1 && min <= SECONDI_MAX && max <= SECONDI_MAX ? pulito : null;
}

/**
 * The longest time of each weight among the completed working timed sets:
 * weight → seconds. Warm-up and drop sets are not records.
 */
export function tempoMigliorePerPeso(serie) {
  const migliori = new Map();
  for (const s of serie) {
    if (!eATempo(s) || s.completato === false || !diLavoro(s)) continue;
    const peso = s.pesoEffettivo ?? 0;
    if (!(migliori.get(peso) >= s.secondiEffettivi)) migliori.set(peso, s.secondiEffettivi);
  }
  return migliori;
}
