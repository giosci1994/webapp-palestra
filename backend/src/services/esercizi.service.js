// ============================================
// GymMaster — Exercises created by hand (admin and personal trainers)
// ============================================
//
// The admin panel and the personal trainers create exercises with the same
// form: one check of the fields for both, before the database.

import prisma from '../config/database.js';
import { ErroreValidazione } from '../utils/errori.js';
import { ID_MASSIMO } from '../middleware/validazione.js';
import { t } from '../i18n/index.js';
import { traduciNomeEsercizio } from '../utils/traduzioneEsercizi.js';
import { eEsercizioCardio } from '../utils/macchineCardio.js';
import { leggiTipoCarico } from '../utils/carico.js';

/** The catalogue fields with a fixed set of values (difficulty, mechanics…): short texts */
const CATEGORIE = ['difficulty', 'bodyRegion', 'mechanics', 'posture', 'movementPattern', 'laterality', 'forceType', 'classification'];

const INCLUDI = { attrezzatura: { select: { id: true, nome: true } } };

/** A text field: trimmed, null when empty; an error if required and missing, or too long */
function testo(corpo, campo, massimo, obbligatorio = false) {
  const valore = corpo[campo];
  if (valore == null || (typeof valore === 'string' && valore.trim() === '')) {
    if (obbligatorio) throw new ErroreValidazione(t('eserciziService.obbligatorio', { campo }));
    return null;
  }
  if (typeof valore !== 'string') throw new ErroreValidazione(t('eserciziService.nonTesto', { campo }));
  if (valore.trim().length > massimo) throw new ErroreValidazione(t('eserciziService.troppoLungo', { campo, massimo }));
  return valore.trim();
}

/**
 * The exercise fields from a request body, checked.
 * @returns {Promise<object>} the data for prisma.esercizio (without nomeIt)
 */
async function leggiEsercizio(corpo = {}) {
  const dati = {
    nome: testo(corpo, 'nome', 200, true),
    gruppoMuscoloPrimario: testo(corpo, 'gruppoMuscoloPrimario', 60, true),
    gruppoMuscoloSecondario: testo(corpo, 'gruppoMuscoloSecondario', 60),
    descrizione: testo(corpo, 'descrizione', 2000),
    linkVideo: testo(corpo, 'linkVideo', 500),
    tipoCarico: leggiTipoCarico(corpo.tipoCarico),
    attrezzaturaRichiestaId: null
  };
  for (const campo of CATEGORIE) dati[campo] = testo(corpo, campo, 60);

  if (dati.linkVideo) {
    let indirizzo = null;
    try { indirizzo = new URL(dati.linkVideo); } catch { /* not a URL */ }
    if (!['http:', 'https:'].includes(indirizzo?.protocol)) throw new ErroreValidazione(t('eserciziService.linkVideoNonValido'));
  }

  const attrezzatura = corpo.attrezzaturaRichiestaId;
  if (attrezzatura != null && attrezzatura !== '') {
    const id = Number(attrezzatura);
    // Beyond ID_MASSIMO the database cannot even look it up
    const esiste = Number.isInteger(id) && id > 0 && id <= ID_MASSIMO
      && await prisma.attrezzatura.findUnique({ where: { id }, select: { id: true } });
    if (!esiste) throw new ErroreValidazione(t('eserciziService.attrezzaturaNonTrovata'));
    dati.attrezzaturaRichiestaId = id;
  }
  return dati;
}

/** A new exercise; the Italian name too, as for the catalogue, so the Italian search finds it */
export async function creaEsercizio(corpo) {
  const dati = await leggiEsercizio(corpo);
  return prisma.esercizio.create({
    data: { ...dati, nomeIt: traduciNomeEsercizio(dati.nome).nomeIt },
    include: INCLUDI
  });
}

/** Updates an exercise with the whole form (the Italian name is not part of it and stays) */
export async function aggiornaEsercizio(id, corpo) {
  return prisma.esercizio.update({ where: { id }, data: await leggiEsercizio(corpo), include: INCLUDI });
}

/** Maximum number of backup exercises proposed from the catalogue */
export const MAX_PROPOSTE_ALTERNATIVE = 8;

/**
 * Whether an exercise is cardio: matches the catalogue cardio machines and
 * equipment (utils/macchineCardio.js) as well as the "Cardiovascolare" group.
 */
export function eCardio(esercizio) {
  return eEsercizioCardio(esercizio) || esercizio?.gruppoMuscoloPrimario === 'Cardiovascolare';
}

const ugualeValorizzato = (a, b) => Boolean(a && b && a === b);
const nomeOrdinamento = e => e?.nomeIt || e?.nome || '';

/**
 * Pure selector of backup exercises from the catalogue when a machine is busy.
 *
 * Filtering rules:
 * - Cardio exercises never get proposals and are never proposed.
 * - Excludes the exercise itself and requires the same `gruppoMuscoloPrimario`.
 * - Requires different equipment (`attrezzaturaRichiestaId`): if the exercise
 *   uses equipment, candidates with a different equipment or bodyweight (`null`)
 *   are accepted; if the exercise is bodyweight (`null`), only candidates with
 *   equipment (`!= null`) are accepted so another bodyweight move is not
 *   treated as different equipment.
 *
 * Deterministic ranking (up to 8 results):
 * 1. Same `movementPattern` (when both are set)
 * 2. Matching `mechanics` and matching `forceType` (1 point each when both set)
 * 3. User context: in `preferiti`, in `giaFatti`, and equipment in
 *    `attrezzaturePalestra` (when `attrezzaturaRichiestaId != null`), ranked by
 *    total matching signals with tie-break `preferiti` > `giaFatti` > gym equipment
 * 4. Alphabetical by displayed name, then `id` ascending
 *
 * @param {object} esercizio
 * @param {object[]} candidati
 * @param {{ preferiti?: Set<number>, giaFatti?: Set<number>, attrezzaturePalestra?: Set<number> }} [contesto]
 * @returns {object[]}
 */
export function alternativeDi(esercizio, candidati = [], contesto = {}) {
  if (!esercizio || eCardio(esercizio) || !esercizio.gruppoMuscoloPrimario) return [];

  const preferiti = contesto?.preferiti instanceof Set ? contesto.preferiti : new Set(contesto?.preferiti || []);
  const giaFatti = contesto?.giaFatti instanceof Set ? contesto.giaFatti : new Set(contesto?.giaFatti || []);
  const attrezzaturePalestra = contesto?.attrezzaturePalestra instanceof Set
    ? contesto.attrezzaturePalestra
    : new Set(contesto?.attrezzaturePalestra || []);
  const attrezzaturaOrigine = esercizio.attrezzaturaRichiestaId ?? null;

  const punteggio = (c) => {
    const movimento = ugualeValorizzato(esercizio.movementPattern, c.movementPattern) ? 1 : 0;
    const meccanicaForza = (ugualeValorizzato(esercizio.mechanics, c.mechanics) ? 1 : 0)
      + (ugualeValorizzato(esercizio.forceType, c.forceType) ? 1 : 0);
    const preferito = preferiti.has(c.id) ? 1 : 0;
    const fatto = giaFatti.has(c.id) ? 1 : 0;
    const inPalestra = c.attrezzaturaRichiestaId != null && attrezzaturePalestra.has(c.attrezzaturaRichiestaId) ? 1 : 0;
    return {
      movimento,
      meccanicaForza,
      contestoTotale: preferito + fatto + inPalestra,
      preferito,
      fatto,
      inPalestra
    };
  };

  return candidati
    .filter(c => c
      && c.id !== esercizio.id
      && !eCardio(c)
      && c.gruppoMuscoloPrimario === esercizio.gruppoMuscoloPrimario
      && (c.attrezzaturaRichiestaId ?? null) !== attrezzaturaOrigine)
    .map(c => ({ c, p: punteggio(c) }))
    .sort((a, b) => (b.p.movimento - a.p.movimento)
      || (b.p.meccanicaForza - a.p.meccanicaForza)
      || (b.p.contestoTotale - a.p.contestoTotale)
      || (b.p.preferito - a.p.preferito)
      || (b.p.fatto - a.p.fatto)
      || (b.p.inPalestra - a.p.inPalestra)
      || nomeOrdinamento(a.c).localeCompare(nomeOrdinamento(b.c), 'it')
      || (a.c.id - b.c.id))
    .slice(0, MAX_PROPOSTE_ALTERNATIVE)
    .map(({ c }) => c);
}
