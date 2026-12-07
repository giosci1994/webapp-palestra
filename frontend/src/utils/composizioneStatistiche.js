// ============================================
// GymMaster — Body composition in the statistics
// Pure functions behind the ring and the list of scale values, fed by
// /statistiche/composizione: one entry per local day (`giorno`), oldest first.
// ============================================

import { CAMPI_BILANCIA, numeroValido as numero } from './misurazioni.js';

// BMI is a scale value too (the server works it out when the scale does not give it)
const CAMPO_BMI = { k: 'bmi', label: 'composizioneCorporea.campi.bmi', unita: '' };

/** Every scale value the list can show, in the order of the measurement form. */
export const VALORI_BILANCIA = [CAMPI_BILANCIA[0], CAMPO_BMI, ...CAMPI_BILANCIA.slice(1)];

/**
 * The parts of the ring, in kg. A scale gives some of them in kg and some
 * only as a percentage: `kg` is the field in kg, `pct` the percentage used
 * when the kg is missing. The colors are the categorical slots 1–4 (--serie-1…4),
 * checked for adjacent pairs, the last next to the first, in light and dark.
 */
export const SPICCHI = [
  { id: 'acqua', label: 'statisticheComposizione.spicchi.acqua', kg: 'massaAcquaKg', pct: 'acquaPct', colore: 'var(--serie-1)' },
  { id: 'proteine', label: 'statisticheComposizione.spicchi.proteine', kg: 'massaProteicaKg', pct: 'proteinePct', colore: 'var(--serie-2)' },
  { id: 'grasso', label: 'statisticheComposizione.spicchi.grasso', kg: 'massaGrassaKg', pct: 'grassoCorporeoPct', colore: 'var(--serie-3)' },
  { id: 'ossa', label: 'statisticheComposizione.spicchi.ossa', kg: 'massaOsseaKg', pct: 'massaOsseaPct', colore: 'var(--serie-4)' },
];

/**
 * A part of the ring in one measurement: the kg the scale gave or, when only
 * the percentage is there, percentage × weight. That is an estimate, and it
 * says so (`stimato`), so the screen can mark it with "≈".
 */
export function kgSpicchio(misurazione, spicchio) {
  const kg = numero(misurazione?.[spicchio.kg]);
  if (kg != null) return { kg, stimato: false };
  const pct = numero(misurazione?.[spicchio.pct]);
  const peso = numero(misurazione?.peso);
  if (pct == null || peso == null) return null;
  return { kg: Math.round(pct * peso) / 100, stimato: true };
}

/**
 * The points of one value over time, oldest first: { giorno, valore, stimato }.
 * `estrai` takes a day and gives a number, or { kg, stimato }, or nothing.
 */
export function puntiNelTempo(serie, estrai) {
  if (!Array.isArray(serie)) return [];
  return serie.flatMap(voce => {
    const v = estrai(voce);
    const valore = numero(typeof v === 'object' && v !== null ? v.kg : v);
    if (valore == null) return [];
    return [{ giorno: voce.giorno, valore, stimato: Boolean(v?.stimato) }];
  });
}

/**
 * Latest value, the one before it and the change between them, from the points
 * of a value. The change keeps 2 decimals, as the values on screen, so a small
 * move never reads "unchanged"; it is an estimate when either point is.
 */
function ultimoEVariazione(punti) {
  const ultimo = punti.at(-1) ?? null;
  const precedente = punti.at(-2) ?? null;
  const delta = ultimo && precedente ? Math.round((ultimo.valore - precedente.valore) * 100) / 100 : null;
  return {
    attuale: ultimo?.valore ?? null,
    stimato: ultimo?.stimato ?? false,
    giorno: ultimo?.giorno ?? null,
    precedente: precedente?.valore ?? null,
    delta: Object.is(delta, -0) ? 0 : delta,
    deltaStimato: Boolean(ultimo?.stimato || precedente?.stimato)
  };
}

/**
 * The ring of the latest measurement that has at least one of its parts:
 * the weight for the centre and, for each part it has, its kg, the change
 * from the previous measurement with that part and all the points over time.
 * Null when no measurement has any part.
 */
export function anello(serie) {
  if (!Array.isArray(serie)) return null;
  const indice = serie.findLastIndex(voce => SPICCHI.some(s => kgSpicchio(voce, s)));
  if (indice < 0) return null;
  const fino = serie.slice(0, indice + 1);
  const voce = serie[indice];
  const spicchi = SPICCHI
    .filter(s => kgSpicchio(voce, s))
    .map(s => {
      const punti = puntiNelTempo(fino, v => kgSpicchio(v, s));
      return { ...s, ...ultimoEVariazione(punti), punti };
    });
  return { giorno: voce.giorno, peso: numero(voce.peso), spicchi };
}

/**
 * The list under the ring: each scale value with at least one measurement,
 * its latest value, the change from the previous one and its points over time.
 */
export function righeBilancia(serie) {
  return VALORI_BILANCIA.flatMap(campo => {
    const punti = puntiNelTempo(serie, voce => voce?.[campo.k]);
    if (!punti.length) return [];
    return [{ ...campo, ...ultimoEVariazione(punti), punti }];
  });
}

/** The direction of a change, for its arrow: 'su', 'giu' or 'uguale'; null without a previous value. */
export function direzione(delta) {
  if (delta == null) return null;
  if (delta > 0) return 'su';
  if (delta < 0) return 'giu';
  return 'uguale';
}

/** A local day "YYYY-MM-DD" as a date at noon, so no time zone can move it to another day. */
export function dataDelGiorno(giorno) {
  return new Date(`${giorno}T12:00:00`);
}
