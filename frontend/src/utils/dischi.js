// ============================================
// GymMaster — Plates to load on the barbell
// ============================================
//
// Once the total weight of a barbell set is entered, which plates to put on
// each side: no mental math between one set and the next.

import { localeCorrente } from '../i18n/index.js';

/**
 * The bars a user can pick for an exercise, with their empty weight: the same
 * types as the server (backend/src/utils/bilancieri.js). "altro" has the
 * weight the user writes. `nome` is a translation key: show it with t()
 */
export const TIPI_BILANCIERE = [
  { tipo: 'olimpico', peso: 20 },
  { tipo: 'olimpicoDonna', peso: 15 },
  { tipo: 'tecnico', peso: 10 },
  { tipo: 'ez', peso: 10 },
  { tipo: 'trapBar', peso: 25 },
  { tipo: 'altro', peso: null }
].map(b => ({ ...b, nome: `dischi.bilancieri.${b.tipo}` }));

/** Limits of the weight written by hand for "altro", in kg (as on the server) */
export const PESO_BILANCIERE_MIN = 1;
export const PESO_BILANCIERE_MAX = 50;

/** The catalog's bars, recognized by the equipment name */
const DAL_NOME = [
  { schema: /olimpic/i, tipo: 'olimpico' },
  { schema: /\bez\b/i, tipo: 'ez' },
  { schema: /trap bar|hex bar/i, tipo: 'trapBar' }
];

/** The bar weight written by hand for "altro" (comma or dot), or null if it is not valid */
export function pesoAltroValido(testo) {
  const scritto = String(testo ?? '').trim().replace(',', '.');
  const peso = Number(scritto);
  if (scritto === '' || !Number.isFinite(peso)) return null;
  return peso >= PESO_BILANCIERE_MIN && peso <= PESO_BILANCIERE_MAX ? peso : null;
}

const tipoBilanciere = tipo => TIPI_BILANCIERE.find(b => b.tipo === tipo) || null;

/** A gym's plates, heaviest first */
const DISCHI = [25, 20, 15, 10, 5, 2.5, 1.25];

/**
 * The barbell the exercise uses, or null: the one the user picked
 * (`scelta`, { tipo, peso } from the server) or else the one the equipment
 * suggests. { tipo, nome, peso, scelto }
 */
export function bilanciereDi(esercizio, scelta = null) {
  const scelto = tipoBilanciere(scelta?.tipo);
  // A known type has its own weight; "altro" the one the user wrote
  const peso = scelto?.peso ?? Number(scelta?.peso);
  if (scelto && peso > 0) return { ...scelto, peso, scelto: true };
  const nome = esercizio?.attrezzatura?.nome || '';
  const dalNome = DAL_NOME.find(b => b.schema.test(nome));
  return dalNome ? { ...tipoBilanciere(dalNome.tipo), scelto: false } : null;
}

const arrotonda = n => Math.round(n * 1000) / 1000;

/**
 * The plates for each side, heaviest first, to reach `pesoTotale`.
 * If the available plates cannot reach it exactly, `mancano` says how
 * many kg are left uncovered in total. null if the weight is not a number or
 * does not exceed the bar.
 */
export function dischiPerLato(pesoTotale, pesoBilanciere = 20, dischi = DISCHI) {
  const totale = Number(pesoTotale);
  if (!Number.isFinite(totale) || totale <= pesoBilanciere) return null;
  let restante = arrotonda((totale - pesoBilanciere) / 2);
  const perLato = [];
  for (const disco of dischi) {
    while (restante >= disco) {
      perLato.push(disco);
      restante = arrotonda(restante - disco);
    }
  }
  return { perLato, mancano: arrotonda(restante * 2) };
}

/** "2 × 20 + 2.5" (2,5 in Italian): identical plates grouped */
export function descriviDischi(perLato) {
  const gruppi = [];
  for (const disco of perLato) {
    const ultimo = gruppi.at(-1);
    if (ultimo && ultimo.disco === disco) ultimo.quanti++;
    else gruppi.push({ disco, quanti: 1 });
  }
  return gruppi
    .map(({ disco, quanti }) => `${quanti > 1 ? `${quanti} × ` : ''}${disco.toLocaleString(localeCorrente())}`)
    .join(' + ');
}
