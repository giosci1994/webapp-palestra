// ============================================
// GymMaster — Take an exercise out of the live workout
// ============================================
//
// From the exercise picker an exercise leaves today's workout: the plan
// saved does not change. Its sets go with it (after a confirmation, and with
// an "Undo" notice before anything reaches the server). The pure logic is
// here; pagine/WorkoutLive.jsx applies it.

import { serieDiOggi } from './ripresa.js';
import { appartieneASlot, idOriginaleDi, serieFatteNelSlot } from './riserva.js';
import { normalizzaGruppi, separa } from './superset.js';

/** An index of the list before, in the list without the entry at `tolto` (null if it is that one) */
export const indiceDopo = (indice, tolto) =>
  (indice == null || indice === tolto ? null : indice > tolto ? indice - 1 : indice);

/** An index of the list without the entry at `tolto`, in the list with it back in */
export const indicePrima = (indice, tolto) => (indice == null ? null : indice >= tolto ? indice + 1 : indice);

/** Whether another entry of the workout has the same slot (the same exercise twice): the sets are of both */
const slotCondiviso = (eserciziLive, indice) => {
  const origId = idOriginaleDi(eserciziLive[indice]);
  return eserciziLive.some((e, i) => i !== indice && idOriginaleDi(e) === origId);
};

/** The places of the other members of the superset or circuit of the entry at `indice` */
const compagniDi = (eserciziLive, indice) => {
  const gruppi = normalizzaGruppi(eserciziLive).map(e => e.gruppo);
  return gruppi[indice] == null ? [] : gruppi.flatMap((g, i) => (g === gruppi[indice] && i !== indice ? [i] : []));
};

/**
 * The logged rows that leave with the exercise at `indice`: warm-up, working
 * and drop sets. None when another entry has the same slot: they stay with it.
 */
export function serieDaTogliere(eserciziLive, serie, indice) {
  const voce = eserciziLive[indice];
  if (!voce || slotCondiviso(eserciziLive, indice)) return [];
  return serie.filter(s => appartieneASlot(s, voce));
}

/**
 * Whether the exercise can be taken out: never the last one left ("Termina"
 * is there for that), nor one with a set the server could not be told about.
 */
export function puoTogliere(eserciziLive, serieCompletate, indice) {
  return eserciziLive.length > 1 && Boolean(eserciziLive[indice])
    && serieDaTogliere(eserciziLive, serieCompletate, indice).every(s => s.idClient);
}

/**
 * The workout without the exercise at `indice`.
 * @param {object} stato
 * @param {object[]} stato.eserciziLive
 * @param {object[]} stato.serieCompletate - the sets done
 * @param {object[]} [stato.serieSaltate] - the rows logged as skipped (exercise ids and idClient)
 * @param {Record<string, number>} [stato.saltatePerEsercizio] - skipped sets by slot (utils/riserva.js)
 * @param {number} stato.esercizioIdx - the exercise on screen
 * @param {number} indice - the exercise to take out
 * @returns {null | { eserciziLive: object[], serieCompletate: object[], serieSaltate: object[],
 *   saltatePerEsercizio: Record<string, number>, esercizioIdx: number, idClient: string[] }}
 *   null if it cannot be taken out; esercizioIdx: the exercise on screen
 *   afterwards (when it was the one taken out, the next with sets to do, the
 *   other members of its superset or circuit first);
 *   idClient: the keys of the rows to delete on the server
 */
export function togliEsercizio({ eserciziLive, serieCompletate, serieSaltate = [], saltatePerEsercizio = {}, esercizioIdx }, indice) {
  if (!puoTogliere(eserciziLive, serieCompletate, indice)) return null;
  const via = new Set([
    ...serieDaTogliere(eserciziLive, serieCompletate, indice),
    ...serieDaTogliere(eserciziLive, serieSaltate, indice)
  ]);

  // Out of its superset or circuit first (utils/superset.js, separa: the rest
  // after the round stays with the others). The entry may move past the group,
  // so it is found again by its mark. The numbers of the groups come out all
  // different: two groups that end up next to each other do not merge
  const separati = separa(eserciziLive.map((e, i) => ({ ...e, posto: i })), indice);
  const restano = normalizzaGruppi(separati.filter(e => e.posto !== indice))
    .map(e => {
      const voce = { ...e };
      delete voce.posto;
      return voce;
    });

  const serieDopo = serieCompletate.filter(s => !via.has(s));
  let nuovoIdx = indiceDopo(esercizioIdx, indice);
  if (nuovoIdx == null) {
    const fatte = restano.map(e => serieFatteNelSlot(e, serieDopo).length + (e.saltate ?? 0));
    const daFare = (e, i) => fatte[i] < (serieDiOggi(e) ?? 1);
    // Out of a superset or circuit: first its other members, from the one with the fewest sets
    const compagni = compagniDi(eserciziLive, indice).map(i => indiceDopo(i, indice)).filter(i => daFare(restano[i], i));
    nuovoIdx = compagni.length ? compagni.reduce((a, b) => (fatte[b] < fatte[a] ? b : a)) : -1;
    if (nuovoIdx === -1) nuovoIdx = restano.findIndex((e, i) => i >= indice && daFare(e, i));
    if (nuovoIdx === -1) nuovoIdx = restano.findIndex(daFare);
    if (nuovoIdx === -1) nuovoIdx = Math.min(indice, restano.length - 1);
  }

  // The skips counted for the slot go too: the exercise added again starts from scratch
  const origId = idOriginaleDi(eserciziLive[indice]);
  const saltateDopo = slotCondiviso(eserciziLive, indice)
    ? saltatePerEsercizio
    : Object.fromEntries(Object.entries(saltatePerEsercizio)
      .filter(([chiave]) => !chiave.startsWith(`${origId}:`) && chiave !== String(origId)));

  return {
    eserciziLive: restano,
    serieCompletate: serieDopo,
    serieSaltate: serieSaltate.filter(s => !via.has(s)),
    saltatePerEsercizio: saltateDopo,
    esercizioIdx: nuovoIdx,
    idClient: [...via].map(s => s.idClient).filter(Boolean)
  };
}
