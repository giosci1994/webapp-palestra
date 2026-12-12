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
import { DATA_SFORZO_AFFIDABILE } from './sforzo.js';

/** Values for an exercise added during the workout (WorkoutLive uses them too) */
export const ESERCIZIO_EXTRA = { serieTarget: 3, repTarget: 10, recuperoSecondi: 90 };

// Local resume uses the actual 7A merge time to migrate its old default RPE 7.
// It is intentionally earlier than the shared reliable-effort cutoff for statistics.
const DATA_RIPRESA_PRE_7A = Date.parse('2026-11-30T16:01:00.000Z');

// --- Progress saved on the phone (localStorage), one entry per workout ---
// It holds the point where you are and the workout's exercises as they are
// now (eserciziLive): the extras added and the plans appended come back with
// their values on reopening, even before any set of theirs. It is cleared when
// the workout ends or is thrown away.

/** The localStorage key of a workout's saved progress */
export const chiaveProgressi = id => `gymmaster_workout_${id}`;

/** The saved progress of a workout; false if there is none or it cannot be read */
export function leggiProgressi(id, archivio = globalThis.localStorage) {
  try {
    const raw = archivio?.getItem(chiaveProgressi(id));
    return raw ? JSON.parse(raw) : false;
  } catch {
    return false;
  }
}

/** Saves a workout's progress; a full or missing storage is ignored */
export function scriviProgressi(id, stato, archivio = globalThis.localStorage) {
  try {
    archivio?.setItem(chiaveProgressi(id), JSON.stringify(stato));
  } catch {
    // localStorage full or unavailable: ignored
  }
}

/** Clears a workout's saved progress (finished or thrown away) */
export function togliProgressi(id, archivio = globalThis.localStorage) {
  try {
    archivio?.removeItem(chiaveProgressi(id));
  } catch {
    // storage unavailable
  }
}

/** The workout's exercises on opening: the saved ones, otherwise the plan's */
export const eserciziIniziali = (salvati, sessione) =>
  (salvati?.eserciziLive?.length ? salvati.eserciziLive : [...(sessione?.scheda?.esercizi ?? [])]);

/** Old saved workouts had an automatic RPE 7; real RPE 7 values after PR 7A stay untouched. */
export function formDaProgressiSalvati(ss) {
  const form = { modalitaCarico: null, alCedimento: false, rpe: null, ...ss?.form };
  if (ss?.tempoInizio < DATA_RIPRESA_PRE_7A && ss?.tempoInizio < DATA_SFORZO_AFFIDABILE.getTime() && form.rpe === 7) form.rpe = null;
  return form;
}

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
    // A backup set carries only the id and names of the exercise it replaced:
    // a set of that exercise itself also has its muscle group and equipment
    const propria = serie.find(x => x.esercizioId === origId && x.esercizio);
    extra.push({
      esercizioId: origId,
      esercizio: propria?.esercizio ?? s.esercizioPrevisto ?? s.esercizio,
      ...ESERCIZIO_EXTRA,
      // How the extra was being done: by time, and per side (the plan is not there to say)
      ...(s.secondiEffettivi != null && { misura: 'TEMPO' }),
      ...(s.perLato && { perLato: true })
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

/** Whether an exercise object lacks the data the workout screen shows (muscle group) */
const incompleto = esercizio => Boolean(esercizio?.id) && esercizio.gruppoMuscoloPrimario == null;

/**
 * The exercises of the workout (shown or replaced by a backup) that came back
 * from the server with only their id and names: an extra done only as a
 * backup, whose own data the sets do not carry.
 * @returns {{ id: number, nome: string }[]} one per exercise
 */
export function eserciziIncompleti(eserciziLive = []) {
  const perId = new Map();
  for (const e of eserciziLive) {
    for (const es of [e.esercizio, e.esercizioOriginale?.esercizio]) {
      if (incompleto(es) && !perId.has(es.id)) perId.set(es.id, { id: es.id, nome: es.nome });
    }
  }
  return [...perId.values()];
}

/**
 * The workout's exercises with the incomplete ones replaced by the full
 * objects found (catalog entries); everything else stays as it is.
 * @param {object[]} eserciziLive
 * @param {object[]} trovati - full exercise objects, null entries ignored
 */
export function completaEsercizi(eserciziLive = [], trovati = []) {
  const perId = new Map(trovati.filter(Boolean).map(es => [es.id, es]));
  if (perId.size === 0) return eserciziLive;
  const pieno = es => (incompleto(es) && perId.has(es.id) ? perId.get(es.id) : es);
  return eserciziLive.map(e => {
    const esercizio = pieno(e.esercizio);
    const originale = e.esercizioOriginale && pieno(e.esercizioOriginale.esercizio);
    if (esercizio === e.esercizio && originale === e.esercizioOriginale?.esercizio) return e;
    return {
      ...e,
      esercizio,
      ...(e.esercizioOriginale && { esercizioOriginale: { ...e.esercizioOriginale, esercizio: originale } })
    };
  });
}
