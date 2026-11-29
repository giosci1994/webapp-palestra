// ============================================
// GymMaster — Backup exercise helpers
// ============================================
//
// Pure domain helpers used during live workouts (WorkoutLive, FoglioRiserva),
// session resume (utils/ripresa.js), and plan editors (CreaScheda,
// DashboardPT). All functions keep inputs immutable.

import { diLavoro } from './tipiSerie.js';
import { preferitiPrima } from './ricerca.js';

/** Matches backend `ALTERNATIVE_MASSIME` in validators/schede.schema.js */
export const MAX_ALTERNATIVE = 3;

/**
 * Whether an exercise is cardio (matches backend `eCardio` in
 * services/esercizi.service.js). Cardio exercises never have backups and
 * cannot be chosen as backups.
 */
export function eCardioEsercizio(esercizio) {
  if (!esercizio) return false;
  const gruppo = String(esercizio.gruppoMuscoloPrimario || '').toLowerCase();
  return gruppo === 'cardio' || gruppo === 'cardiovascolare' || esercizio.attrezzatura?.categoria === 'CARDIO';
}

/** Planned/original exercise id for a workout entry (whether swapped or not). */
export function idOriginaleDi(voce) {
  return voce?.esercizioOriginale?.esercizioId ?? voce?.esercizioId ?? null;
}

/** Planned/original exercise object for a workout entry. */
export function esercizioOriginaleDi(voce) {
  return voce?.esercizioOriginale?.esercizio ?? voce?.esercizio ?? null;
}

/** Ordered backup exercises stored in the plan for a workout entry (up to MAX_ALTERNATIVE). */
export function alternativeDellaScheda(voce) {
  if (!Array.isArray(voce?.alternative)) return [];
  return [...voce.alternative]
    .sort((a, b) => (a?.ordine ?? 0) - (b?.ordine ?? 0))
    .map(a => a?.esercizio ?? a)
    .filter(e => e && e.id != null)
    .slice(0, MAX_ALTERNATIVE);
}

/**
 * Restores a swapped workout entry back to its original planned exercise,
 * keeping target sets, reps, rest, note, superset group, backups and skips.
 */
export function ripristinaOriginale(voce) {
  if (!voce?.esercizioOriginale) return voce;
  const { esercizioOriginale, ...resto } = voce;
  return {
    ...resto,
    esercizioId: esercizioOriginale.esercizioId,
    esercizio: esercizioOriginale.esercizio
  };
}

/**
 * Swaps a workout entry to a backup exercise while keeping `serieTarget`,
 * `serieOggi`, `repTarget`, `recuperoSecondi`, `note`, superset `gruppo`,
 * plan `alternative`, and `saltate`.
 * Swapping back to the root original restores it instead of wrapping it.
 */
export function scambiaConRiserva(voce, riserva) {
  if (!voce || !riserva?.id || riserva.id === voce.esercizioId) return voce;
  const originale = voce.esercizioOriginale ?? {
    esercizioId: voce.esercizioId,
    esercizio: voce.esercizio
  };
  if (riserva.id === originale.esercizioId) return ripristinaOriginale(voce);
  return {
    ...voce,
    esercizioId: riserva.id,
    esercizio: riserva,
    esercizioOriginale: originale
  };
}

/**
 * Whether a logged set belongs to this workout slot:
 * - backup sets carry `esercizioPrevistoId` matching the slot's original id
 * - regular sets have no `esercizioPrevistoId` and match the slot's original id
 */
export function appartieneASlot(serie, voce) {
  const origId = idOriginaleDi(voce);
  if (origId == null || !serie) return false;
  if (serie.esercizioPrevistoId != null) return serie.esercizioPrevistoId === origId;
  return serie.esercizioId === origId;
}

/** Working sets completed in `voce`'s slot (both original and backup sets). */
export function serieFatteNelSlot(voce, serieCompletate = []) {
  return serieCompletate.filter(s => diLavoro(s) && appartieneASlot(s, voce));
}

/** Working sets still to do in `voce`'s slot (including skipped sets in groups). */
export function serieRimanenti(voce, serieCompletate = []) {
  const target = voce?.serieOggi ?? voce?.serieTarget ?? 0;
  const fatte = serieFatteNelSlot(voce, serieCompletate).length + (voce?.saltate ?? 0);
  return Math.max(0, target - fatte);
}

/**
 * Key of an exercise done in a slot, for the skipped sets kept by the
 * workout screen (`saltatePerEsercizio`): the slot's original id and the
 * exercise actually done, so the same exercise in two slots (planned in one,
 * backup in another) keeps two counts.
 */
export const chiaveSlot = (origId, esercizioId) => `${origId}:${esercizioId}`;

/** `chiaveSlot` of the exercise shown in a workout entry */
export const chiaveSlotDi = voce => chiaveSlot(idOriginaleDi(voce), voce?.esercizioId);

/** `chiaveSlot` of a logged set */
export const chiaveSlotDiSerie = serie => chiaveSlot(serie.esercizioPrevistoId ?? serie.esercizioId, serie.esercizioId);

/**
 * Skipped sets of the exercise shown in `voce`, in its slot. Progress saved
 * by an older version keys them by exercise id: that count is read until the
 * slot key exists, and a new skip starts from it (so none is lost).
 */
export function saltateNelSlot(voce, saltatePerEsercizio = {}) {
  return saltatePerEsercizio[chiaveSlotDi(voce)] ?? saltatePerEsercizio[voce?.esercizioId] ?? 0;
}

/**
 * Set number (`serieNumero`) to send to the server for the currently active
 * exercise in `voce`:
 * - for an untouched planned exercise without backup history in the slot, it
 *   keeps `serieCorrente` (which already accounts for non-grouped skips);
 * - once swapped (or once backup sets exist in the slot), each exercise
 *   numbers its own sets in this slot from 1, so the server logs backup set
 *   1, 2… cleanly even when the same exercise is also planned in another slot.
 * `saltatePerEsercizio` is keyed by `chiaveSlot` (see `saltateNelSlot`).
 */
export function prossimoNumeroSerie(voce, serieCompletate = [], serieCorrente = 1, saltatePerEsercizio = {}) {
  if (!voce?.esercizioId) return serieCorrente;
  const origId = idOriginaleDi(voce);
  const haRiservaNelSlot = Boolean(voce.esercizioOriginale) ||
    serieCompletate.some(s => s.esercizioPrevistoId === origId);
  if (!haRiservaNelSlot) return serieCorrente;
  const fatteSuQuesto = serieCompletate.filter(
    s => s.esercizioId === voce.esercizioId && diLavoro(s) && appartieneASlot(s, voce)
  ).length;
  return fatteSuQuesto + saltateNelSlot(voce, saltatePerEsercizio) + 1;
}

/**
 * Load information for an exercise in the workout:
 * - if the current exercise has its own history in `ultimiCarichi`, use it
 *   (from the 2nd time a backup is done, progression uses its own history);
 * - if it is a backup with no history of its own, propose NO automatic number
 *   and expose `pesoOriginale` (from today's original sets or `ultimiCarichi`
 *   of the original) to show as "On original: <weight> kg".
 */
export function statoRiservaCarico({ voce, ultimiCarichi = {}, serieCompletate = [], serieCorrente = 1 }) {
  if (!voce?.esercizioId) return { carico: null, pesoOriginale: null, usaStoriaPropria: false };
  const caricoCorrente = ultimiCarichi[voce.esercizioId] || null;
  const haStoriaPropria = Boolean(caricoCorrente?.serie?.length);
  if (!voce.esercizioOriginale || haStoriaPropria) {
    return { carico: caricoCorrente, pesoOriginale: null, usaStoriaPropria: haStoriaPropria };
  }

  const origId = voce.esercizioOriginale.esercizioId;
  const fatteOggiOriginale = serieCompletate.filter(
    s => s.esercizioId === origId && s.esercizioPrevistoId == null && diLavoro(s) && s.pesoEffettivo > 0
  );
  if (fatteOggiOriginale.length > 0) {
    return {
      carico: null,
      pesoOriginale: fatteOggiOriginale[fatteOggiOriginale.length - 1].pesoEffettivo,
      usaStoriaPropria: false
    };
  }

  const serieOrig = ultimiCarichi[origId]?.serie || [];
  const corrispondente = [...serieOrig].reverse().find(s => s.serieNumero === serieCorrente && s.pesoEffettivo > 0)
    || [...serieOrig].reverse().find(s => s.pesoEffettivo > 0)
    || null;
  return {
    carico: null,
    pesoOriginale: corrispondente ? corrispondente.pesoEffettivo : null,
    usaStoriaPropria: false
  };
}

/**
 * Builds deduplicated candidate lists for the backup picker in plan editors:
 * excludes cardio exercises and `escludiIds`, keeps `proposte` first, then
 * the remaining catalog items with favorites on top.
 */
export function unisciProposteECatalogo(catalogo = [], proposte = [], { escludiIds = new Set(), preferiti = new Set() } = {}) {
  const ammesso = e => Boolean(e && e.id != null && !escludiIds.has(e.id) && !eCardioEsercizio(e));
  const viste = new Set();
  const proposteValide = [];
  for (const p of proposte) {
    if (!ammesso(p) || viste.has(p.id)) continue;
    viste.add(p.id);
    proposteValide.push(p);
  }
  const restoCatalogo = preferitiPrima(
    catalogo.filter(e => ammesso(e) && !viste.has(e.id)),
    preferiti
  );
  return {
    proposte: proposteValide,
    resto: restoCatalogo,
    tutti: [...proposteValide, ...restoCatalogo]
  };
}
