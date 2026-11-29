// ============================================
// GymMaster — Resuming a workout from the server
// ============================================
//
// The workout screen keeps the point where you are in the browser
// (localStorage). If nothing is there (workout resumed from the history,
// opened from another device, browser data cleared) the point is rebuilt
// from the sets logged on the server: without this, it started again from the
// first set and the sets already done were logged a second time.

import { diLavoro } from './tipiSerie.js';
import { normalizzaGruppi, membroDiTurno } from './superset.js';
import { appartieneASlot, scambiaConRiserva } from './riserva.js';

/** Values for an exercise added during the workout (WorkoutLive uses them too) */
export const ESERCIZIO_EXTRA = { serieTarget: 3, repTarget: 10, recuperoSecondi: 90 };

/**
 * The sets planned today for an exercise of the workout: those set during it
 * (serieOggi: one more because today you have more strength, one less), the
 * plan's otherwise. The plan itself does not change, and the load proposal
 * keeps reading the plan's serieTarget.
 */
export const serieDiOggi = esercizio => esercizio?.serieOggi ?? esercizio?.serieTarget;

/** The most sets of one exercise in a workout, adding them as you go */
export const SERIE_MAX_OGGI = 20;

/**
 * Today's sets after a change: never fewer than those already done (they are
 * in the history: they are removed from there), never fewer than one, never
 * more than SERIE_MAX_OGGI.
 * @param {number} quante - the number asked for
 * @param {number} fatte - working sets already done today
 */
export const limitaSerieOggi = (quante, fatte) => Math.min(SERIE_MAX_OGGI, Math.max(1, fatte, quante));

/**
 * @param {object} sessione - from GET /sessioni/:id: scheda with its exercises, logSerie with the exercise
 * @returns {{ eserciziLive: object[], serieCompletate: object[], esercizioIdx: number, serieCorrente: number, tempoInizio: number }}
 */
export function statoDaSessione(sessione) {
  const eserciziScheda = sessione.scheda?.esercizi ?? [];
  const serie = [...(sessione.logSerie ?? [])].sort((a, b) => a.id - b.id);

  // The exercises added during the workout: they have sets (or replaced an extra) and are not in the plan
  const nellaScheda = new Set(eserciziScheda.map(e => e.esercizioId));
  const extra = [];
  for (const s of serie) {
    const origId = s.esercizioPrevistoId ?? s.esercizioId;
    if (nellaScheda.has(origId) || extra.some(e => e.esercizioId === origId)) continue;
    extra.push({
      esercizioId: origId,
      esercizio: s.esercizioPrevisto ?? s.esercizio,
      ...ESERCIZIO_EXTRA
    });
  }
  // Backup sets count towards the planned exercise slot they replaced; skipped
  // sets count as done, warm-up and drop sets do not
  const tutti = [...eserciziScheda, ...extra].map(e => {
    const delSlot = serie.filter(s => appartieneASlot(s, e));
    const ultima = delSlot[delSlot.length - 1];
    if (ultima?.esercizioPrevistoId != null && ultima.esercizioId !== e.esercizioId && ultima.esercizio) {
      return scambiaConRiserva(e, ultima.esercizio);
    }
    return e;
  });
  const registrate = e => serie.filter(s => diLavoro(s) && appartieneASlot(s, e)).length;
  // In a superset or circuit the skipped sets are kept on the member
  // (saltate): the turns go by sets done or skipped, and only the done ones
  // are among the completed sets
  const inGruppo = normalizzaGruppi(tutti).map(e => e.gruppo != null);
  const saltate = e => serie.filter(s => diLavoro(s) && !s.completato && appartieneASlot(s, e)).length;
  const eserciziLive = tutti.map((e, i) => {
    const fatteSlot = registrate(e);
    const conOggi = fatteSlot > (e.serieTarget ?? 0) ? { ...e, serieOggi: fatteSlot } : e;
    const nSaltate = saltate(e);
    return inGruppo[i] && nSaltate > 0 ? { ...conOggi, saltate: nSaltate } : conOggi;
  });

  // Start again from the first exercise with sets still to do; in a group,
  // from the member whose turn it is (half a round done: the next member)
  const fatte = eserciziLive.map(e => registrate(e));
  let esercizioIdx = eserciziLive.findIndex((e, i) => fatte[i] < (serieDiOggi(e) ?? 1));
  if (esercizioIdx === -1) esercizioIdx = Math.max(0, eserciziLive.length - 1);
  else esercizioIdx = membroDiTurno(eserciziLive, fatte, esercizioIdx);
  const attuale = eserciziLive[esercizioIdx];

  return {
    eserciziLive,
    serieCompletate: serie.filter(s => s.completato),
    esercizioIdx,
    serieCorrente: attuale ? registrate(attuale) + 1 : 1,
    tempoInizio: new Date(sessione.dataInizio).getTime()
  };
}
