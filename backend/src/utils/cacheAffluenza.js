// ============================================
// GymMaster — Short in-memory cache of the users' crowd aggregates
// ============================================
//
// /palestre/:id/affluenza, /affluenza/migliori-orari and /pianificazione/oggi
// all read a gym's reports of the last 12 weeks (`celleNostre`) and of the
// last 45 minutes (`liveSegnalato`). The aggregates change slowly, so each gym
// keeps them in memory for a short while, shared by the three routes:
//
// - cells: DURATA_CELLE_MS (60 s). They average up to 12 weeks of reports: a
//   minute more or less changes nothing.
// - live: DURATA_LIVE_MS (30 s). It is the "right now" value, so it is kept
//   for less; the query covers only 45 minutes of one gym, so it stays cheap.
//
// A new report of a gym (affluenza.controller.js) drops that gym's entries:
// whoever reports sees the effect at once.
//
// Only the aggregates are kept (counts, averages, dates), never the single
// reports or who sent them: nothing here holds a user id. An entry computed
// at instant X answers only for an `adesso` between X and X + its duration;
// any other instant (a past one, as in the tests) is computed again.
// The cache lives in the process: with several backend processes each one has
// its own, at most one duration behind.

import { celleNostre, liveSegnalato } from './affluenzaSegnalata.js';

export const DURATA_CELLE_MS = 60 * 1000;
export const DURATA_LIVE_MS = 30 * 1000;

/**
 * A cache of promises by key, each valid for `durataMs` after the instant it
 * was computed for. Concurrent requests share the same pending query; a failed
 * query is not kept.
 * @param {number} durataMs
 */
export function creaCache(durataMs) {
  const voci = new Map();
  return {
    /**
     * The value for `chiave` at `adesso`, from the cache or from `calcola()`.
     * @template T
     * @param {string | number} chiave
     * @param {Date} adesso
     * @param {() => Promise<T>} calcola
     * @returns {Promise<T>}
     */
    leggi(chiave, adesso, calcola) {
      const istante = adesso.getTime();
      const voce = voci.get(chiave);
      if (voce && istante >= voce.istante && istante - voce.istante < durataMs) return voce.valore;
      const valore = Promise.resolve().then(calcola);
      // A past instant does not replace a newer entry
      if (!voce || istante >= voce.istante) {
        const nuova = { istante, valore };
        voci.set(chiave, nuova);
        valore.catch(() => { if (voci.get(chiave) === nuova) voci.delete(chiave); });
      }
      return valore;
    },
    invalida(chiave) { voci.delete(chiave); },
    svuota() { voci.clear(); },
    get dimensione() { return voci.size; }
  };
}

const cacheCelle = creaCache(DURATA_CELLE_MS);
const cacheLive = creaCache(DURATA_LIVE_MS);

/** `celleNostre` of a gym, shared for DURATA_CELLE_MS */
export function celleInCache(palestraId, adesso = new Date()) {
  return cacheCelle.leggi(palestraId, adesso, () => celleNostre(palestraId, adesso));
}

/** `liveSegnalato` of a gym, shared for DURATA_LIVE_MS */
export function liveInCache(palestraId, adesso = new Date()) {
  return cacheLive.leggi(palestraId, adesso, () => liveSegnalato(palestraId, adesso));
}

/** After a new report: the gym's next read goes to the database */
export function invalidaAffluenza(palestraId) {
  cacheCelle.invalida(palestraId);
  cacheLive.invalida(palestraId);
}

/** Empties the whole cache (the tests, after emptying the database) */
export function svuotaCacheAffluenza() {
  cacheCelle.svuota();
  cacheLive.svuota();
}
