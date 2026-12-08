// ============================================
// GymMaster — Set types
// ============================================
//
// A set is a working set (regular or pushed to failure), a warm-up set or a drop set.
// - Failure: a working set pushed to muscular failure; it counts in sets,
//   volume, records, maxes and progression, and can be followed by drop sets.
// - Warm-up: it is logged and shown, but stays out of everything else:
//   volume, set counts, records, maxes, progression. Before, it inflated
//   the volume and moved "last time" (set 1 was the one at
//   40 kg).
// - Drop: right after a working set, at a lower weight and with no rest. It
//   is work done and counts in the volume, but it is not a set of its own: it
//   stays out of counts, records, maxes and progression.

import { ErroreValidazione } from './errori.js';
import { t } from '../i18n/index.js';
import { pesoPerVolume } from './carico.js';

const TIPI_SERIE = ['LAVORO', 'CEDIMENTO', 'RISCALDAMENTO', 'DROP'];

/** Prisma filter: the working sets (counts, records, maxes, progression) */
export const SOLO_LAVORO = { tipo: { in: ['LAVORO', 'CEDIMENTO'] } };

/** A working set? Without a type (test rows, old data) it is */
export const diLavoro = serie => ['LAVORO', 'CEDIMENTO'].includes(serie.tipo ?? 'LAVORO');

/**
 * The reps of a set that count in the volume: the reps done on each side
 * (`perLato`: lunges, one-arm rows) count twice, as both sides were worked
 */
export const ripetizioniPerVolume = s => (s.repEffettive || 0) * (s.perLato ? 2 : 1);

/** The volume (kg × reps) of the completed sets, warm-up excluded */
export const volumeDi = (serie, pesoCorporeoUtente = null) => serie
  .filter(s => s.completato !== false && s.tipo !== 'RISCALDAMENTO')
  .reduce((somma, s) => somma + pesoPerVolume(s, pesoCorporeoUtente) * ripetizioniPerVolume(s), 0);

/**
 * The type sent by the client; missing means LAVORO. `dove` starts the error
 * message: a prefix the caller has already translated ("Serie 3: ")
 */
export function leggiTipo(valore, dove = '') {
  if (valore == null) return 'LAVORO';
  if (!TIPI_SERIE.includes(valore)) throw new ErroreValidazione(dove + t('tipiSerie.tipoNonValido'));
  return valore;
}

const posto = s => (s.tipo === 'RISCALDAMENTO' ? [0, s.serieNumero, 0] : [1, s.serieNumero, s.tipo === 'DROP' ? 1 : 0]);

/**
 * Order in which to show the sets of an exercise: first the warm-up,
 * then each working set followed by its drop sets; on a tie, in the order
 * they arrived (id).
 */
export function ordineSerie(a, b) {
  const [pa, pb] = [posto(a), posto(b)];
  for (let i = 0; i < pa.length; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return (a.id ?? 0) - (b.id ?? 0);
}
