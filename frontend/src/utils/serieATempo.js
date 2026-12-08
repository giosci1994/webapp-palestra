// ============================================
// GymMaster — Timed exercises and reps per side
// ============================================
//
// An exercise in a plan is measured by reps (the default) or by time held
// (plank, wall sit): `misura` 'TEMPO' with `secondiTarget`, a number of
// seconds ("45") or a range ("30-60"), read like the reps' range
// (utils/progressione.js, leggiForbice). A timed set stores `secondiEffettivi`
// and no reps. `perLato`: the reps are counted for each side (lunges): the
// volume counts them twice (backend utils/tipiSerie.js does the same).
//
// The server's rules are in backend/src/utils/misuraSerie.js.

import { traduci } from '../i18n/index.js';
import { leggiForbice } from './progressione.js';
import { formattaCarico } from './carico.js';

/** The longest a timed set can last, in seconds (the server refuses more) */
export const SECONDI_MAX = 3600;

/** Is this plan entry, or this set, a timed one? */
export const eATempo = voce => voce?.misura === 'TEMPO' || voce?.secondiEffettivi != null;

/** The target time of a plan entry as { min, max } in seconds, or null if it has none */
export const forbiceSecondi = voce => leggiForbice(voce?.secondiTarget);

/**
 * How a timed set is run: the countdown goes to the shortest time of the
 * target (reaching it is "done well enough"), then the time keeps counting
 * upwards, shown as "over", up to the longest. The user stops it with "Done"
 * when they cannot go on, or when they reach the longest.
 *
 * @param {number} inizio - when it started, in milliseconds
 * @param {number} adesso - now, in milliseconds
 * @param {{ min: number, max: number } | null} forbice
 * @returns {{ passati: number, rimasti: number, oltre: number, raggiuntoMin: boolean, raggiuntoMax: boolean }}
 *   passati: whole seconds since the start (what "Done" saves); rimasti:
 *   seconds to the shortest time (0 once reached; with no target, 0);
 *   oltre: seconds after the shortest time
 */
export function statoCronometro(inizio, adesso, forbice = null) {
  const passati = Math.min(SECONDI_MAX, Math.max(0, Math.floor((adesso - inizio) / 1000)));
  const minimo = forbice?.min ?? 0;
  return {
    passati,
    rimasti: Math.max(0, minimo - passati),
    oltre: Math.max(0, passati - minimo),
    raggiuntoMin: forbice != null && passati >= forbice.min,
    raggiuntoMax: forbice != null && forbice.max > forbice.min && passati >= forbice.max
  };
}

/**
 * The range the countdown of a timed set runs on: the target's, or, when the
 * timed progression proposes today's seconds, those as the time to reach
 * (the longest stays the target's, or the proposal if that is higher).
 * @param {{ min: number, max: number } | null} forbice - the plan entry's target (forbiceSecondi)
 * @param {{ secondi?: number } | null} [proposta] - propostaCarico's answer
 */
export function forbiceDelCronometro(forbice, proposta = null) {
  if (!forbice || !(proposta?.secondi > 0)) return forbice;
  return { min: proposta.secondi, max: Math.max(forbice.max, proposta.secondi) };
}

/** "45 s" under a minute, "1:05" from a minute up (like the stopwatch) */
export function formattaSecondi(secondi) {
  const s = Math.max(0, Math.round(secondi));
  if (s < 60) return traduci('serieATempo.secondi', { n: s });
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "30-60 s": a target time (seconds or range) with its unit; '' if there is none */
export function formattaTempoTarget(secondiTarget) {
  const forbice = leggiForbice(secondiTarget);
  if (!forbice) return '';
  return traduci('serieATempo.secondi', { n: forbice.min === forbice.max ? forbice.min : `${forbice.min}-${forbice.max}` });
}

/**
 * What each set of a plan entry asks for, as text: "30-60 s" for a timed
 * exercise, the reps ("8-12") for the others, with "per side" when the reps
 * are counted for each side. Empty if the plan gives nothing.
 */
export function richiestaDellaVoce(voce) {
  const base = eATempo(voce) && voce.misura === 'TEMPO' ? formattaTempoTarget(voce.secondiTarget) : String(voce?.repTarget ?? '');
  if (!base) return '';
  return voce?.perLato ? `${base} ${traduci('serieATempo.perLato')}` : base;
}

/** The weight of a plank with ballast, as shown next to the time: "+10 kg"; '' without */
export const zavorraDi = peso => (Number(peso) > 0 ? `+${Number(peso).toLocaleString(undefined, { maximumFractionDigits: 2 })} kg` : '');

/**
 * A done set as text for the history and the live list, when it is timed:
 * "45 s" (with ballast "45 s · +10 kg"), and "× side" when the reps are per
 * side. For a set by reps it returns null: the caller writes it as it did.
 */
export function testoSerieATempo(serie) {
  if (serie?.secondiEffettivi == null) return null;
  const parti = [formattaSecondi(serie.secondiEffettivi), zavorraDi(serie.pesoEffettivo)].filter(Boolean);
  return parti.join(' · ');
}

/** The small "× side" mark of a set whose reps are counted per side, or '' */
export const marcaLato = serie => (serie?.perLato ? traduci('serieATempo.perLatoMarca') : '');

/**
 * A personal record as text: the weight for an exercise by reps ("80 kg"),
 * the longest time for a timed one ("1:05", with ballast "45 s · +10 kg").
 * @param {{ pesoMaxRaggiunto: number, secondiMax?: number | null, esercizio?: { tipoCarico?: string } }} record
 * @param {Function} [t] - the translation function, for "Bodyweight"
 */
export function formattaRecord(record, t) {
  if (record?.secondiMax == null) return formattaCarico(record?.pesoMaxRaggiunto, record?.esercizio?.tipoCarico, t);
  return [formattaSecondi(record.secondiMax), zavorraDi(record.pesoMaxRaggiunto)].filter(Boolean).join(' · ');
}
