// ============================================
// GymMaster — Workout plan validation schemas
// Zod schemas for creating and editing plans and the exercises in them
// ============================================
//
// The messages are translation keys: middleware/validazione.js translates
// them into the request's language when it builds the response.
//
// Zod drops the keys a schema does not list, so every field the handlers in
// controllers/schede.controller.js read is listed here, even the loosest.

import { z } from 'zod';
import { ID_MASSIMO, TESTO_LIBERO_MASSIMO } from '../middleware/validazione.js';
import { leggiSecondiTarget } from '../utils/misuraSerie.js';
import { REGOLE_PROGRESSIONE, SERIE_MAX_PROGRESSIONE, erroreRegolaProgressione } from '../utils/regolaProgressione.js';

/**
 * A number that may arrive as a number or as a numeric string ("5"). Anything
 * else (text, an object, a list, NaN, out of range) is refused with
 * `messaggio`: without this check it reached the database and ended in a 500.
 * Missing (undefined/null) is the job of .optional()/.nullable() around it.
 *
 * @param {string} messaggio - translation key when the value is not valid
 * @param {object} [opzioni]
 * @param {number} [opzioni.min] - smallest value allowed
 * @param {number} [opzioni.max] - largest value allowed (default: the largest id)
 * @param {boolean} [opzioni.intero] - whole numbers only (default true)
 * @param {string} [opzioni.obbligatorio] - translation key when the value is missing:
 *   without it a missing value is not an error here
 * @param {'errore'|'nullo'|'assente'} [opzioni.vuoto] - what an empty string means:
 *   an error (default), null, or "not sent" (undefined)
 */
export function numero(messaggio, { min = 0, max = ID_MASSIMO, intero = true, obbligatorio, vuoto = 'errore' } = {}) {
  return z.unknown().transform((valore, ctx) => {
    if (obbligatorio && (valore === undefined || valore === null || (valore === '' && vuoto === 'errore'))) {
      ctx.addIssue({ code: 'custom', message: obbligatorio });
      return z.NEVER;
    }
    if (valore === '' && vuoto !== 'errore') return vuoto === 'nullo' ? null : undefined;

    const n = typeof valore === 'string' && /^-?\d+(\.\d+)?$/.test(valore) ? Number(valore) : valore;
    if (typeof n !== 'number' || !Number.isFinite(n) || (intero && !Number.isInteger(n)) || n < min || n > max) {
      ctx.addIssue({ code: 'custom', message: messaggio });
      return z.NEVER;
    }
    return n;
  });
}

/** An optional number: absent, null or empty means "no value" (the handler picks a default) */
const numeroFacoltativo = (messaggio, opzioni) => numero(messaggio, { ...opzioni, vuoto: 'nullo' }).nullable().optional();

/** Optional plan description, null allowed, at most TESTO_LIBERO_MASSIMO characters */
const descrizioneFacoltativa = () => z.string({ error: 'schedeSchema.descrizioneNonValida' })
  .max(TESTO_LIBERO_MASSIMO, { error: 'schedeSchema.descrizioneTroppoLunga' })
  .nullable()
  .optional();

/**
 * The longest title of a plan, a PT appointment or a PT announcement, in the
 * app, for the PT and from the bot (it keeps a title readable on the bot's
 * /schede buttons). Plans saved before the limit keep their longer titles
 * until they are edited.
 */
export const TITOLO_MASSIMO = 100;

/**
 * A title made by the server (a copy, a plan assigned by the PT) cut to
 * TITOLO_MASSIMO, so it can be saved again from the editor. The limit counts
 * UTF-16 units like the schemas; the end goes, never half of an emoji.
 */
export function tagliaTitolo(titolo) {
  if (titolo.length <= TITOLO_MASSIMO) return titolo;
  const taglio = titolo.slice(0, TITOLO_MASSIMO);
  const ultimo = taglio.charCodeAt(taglio.length - 1);
  // The first half of a surrogate pair, its second half cut off
  return ultimo >= 0xD800 && ultimo <= 0xDBFF ? taglio.slice(0, -1) : taglio;
}

/**
 * The longest note of an exercise in a plan (technique, tempo, grip), in the
 * app and from the bot. Plans saved before the limit keep their longer notes:
 * cloning copies them from the database without this check, and saving the
 * plan again from the editor asks to shorten them.
 */
export const NOTE_MASSIME = 500;

/** The longest reps text: "8-12", "10-8-6-4", "30 sec" and the like (the bot uses it too) */
export const RIPETIZIONI_MASSIME = 30;

/**
 * Optional reps text, null allowed, at most RIPETIZIONI_MASSIME characters.
 * Plans saved before the limit keep their longer texts: cloning and assigning
 * copy them from the database without this check.
 */
const ripetizioniFacoltative = () => z.string({ error: 'schedeSchema.repTargetNonValido' })
  .max(RIPETIZIONI_MASSIME, { error: 'schedeSchema.repTargetTroppoLungo' })
  .nullable()
  .optional();

/**
 * Optional target time of a timed exercise: seconds ("45") or a range
 * ("30-60"), 1 to 3600 each. Null, empty or missing means none.
 */
export const secondiTargetFacoltativi = () => z.preprocess(
  v => (v === '' ? null : v),
  z.string({ error: 'schedeSchema.secondiTargetNonValidi' })
    .refine(v => leggiSecondiTarget(v) !== null, { error: 'schedeSchema.secondiTargetNonValidi' })
    .nullable()
    .optional()
);

/** How the sets of an exercise are measured: reps (default) or time held */
export const misuraFacoltativa = () => z.preprocess(
  v => (v === null || v === '' ? undefined : v),
  z.enum(['RIPETIZIONI', 'TEMPO'], { error: 'schedeSchema.misuraNonValida' }).optional()
);

/** The reps are counted for each side: a real boolean, or not sent */
export const perLatoFacoltativo = () => z.preprocess(
  v => (v === null ? undefined : v),
  z.boolean({ error: 'schedeSchema.perLatoNonValido' }).optional()
);

/** The progression rule of an exercise in a plan: one of REGOLE_PROGRESSIONE, or none (the double one) */
export const regolaProgressioneFacoltativa = () => z.preprocess(
  v => (v === null || v === '' ? undefined : v),
  z.enum(REGOLE_PROGRESSIONE, { error: 'schedeSchema.regolaProgressioneNonValida' }).optional()
);

/**
 * The same for the update of a single exercise, where null means "back to the
 * double progression" and a missing field "leave it as it is"
 */
export const regolaProgressioneAggiornabile = () => z.preprocess(
  v => (v === '' ? undefined : v),
  z.enum(REGOLE_PROGRESSIONE, { error: 'schedeSchema.regolaProgressioneNonValida' }).nullable().optional()
);

/** The most sets of the triple progression */
export const serieMaxFacoltative = () =>
  numero('schedeSchema.serieMaxNonValide', { min: 1, max: SERIE_MAX_PROGRESSIONE, vuoto: 'nullo' }).nullable().optional();

/**
 * Rejects a rule the entry cannot follow: timed only for a timed exercise,
 * the others only for one by reps, triple with `serieMax` above its sets
 */
export function controllaRegolaProgressione(valore, ctx) {
  const errore = erroreRegolaProgressione(valore);
  if (errore) ctx.addIssue({ code: 'custom', path: ['regolaProgressione'], message: errore });
}

/** The body itself is not an object (a list, for example) */
const CORPO_NON_VALIDO = { error: 'schedeSchema.corpoNonValido' };

const LIVELLI = ['BASE', 'INTERMEDIO', 'AVANZATO'];
const VISIBILITA = ['PERSONALE', 'GLOBALE'];

/** One of the allowed values; on creation null and '' mean "not sent" (the default applies) */
const unoDi = (valori, messaggio, { vuotoAmmesso }) => {
  const scelta = z.enum(valori, { error: messaggio }).optional();
  return vuotoAmmesso ? z.preprocess(v => (v === null || v === '' ? undefined : v), scelta) : scelta;
};

/** Maximum number of backup exercises that can be attached to a plan exercise */
export const ALTERNATIVE_MASSIME = 3;

const alternativaId = numero('schedeSchema.alternativaNonValida', {
  min: 1,
  obbligatorio: 'schedeSchema.alternativaNonValida'
});

/**
 * Optional list of backup exercise ids: up to ALTERNATIVE_MASSIME distinct
 * positive integers, or null/undefined (none / leave untouched).
 */
export const alternativeFacoltative = z
  .array(alternativaId, { error: 'schedeSchema.alternativeNonValide' })
  .max(ALTERNATIVE_MASSIME, { error: 'schedeSchema.alternativeTroppe' })
  .refine(elenco => new Set(elenco).size === elenco.length, { error: 'schedeSchema.alternativeDuplicate' })
  .nullable()
  .optional();

/** Rejects a backup list that includes the exercise itself */
export function controllaAlternativaDiversa(valore, ctx) {
  if (valore.alternative?.includes(valore.esercizioId)) {
    ctx.addIssue({ code: 'custom', path: ['alternative'], message: 'schedeSchema.alternativaUguale' });
  }
}

/**
 * An exercise inside a plan, as the plan editor sends it (cardio fields
 * included). The bot checks its entries with the same fields (bot.schema.js).
 */
export const schemaEsercizioInScheda = z.object({
  esercizioId: numero('schedeSchema.esercizioIdNonValido', { min: 1, obbligatorio: 'schedeSchema.esercizioIdObbligatorio' }),
  serieTarget: numeroFacoltativo('schedeSchema.serieTargetNonValido', { max: 1000 }),
  repTarget: ripetizioniFacoltative(),
  // Timed exercise (plank): its target time instead of reps; per side: the
  // reps count for each side (see utils/misuraSerie.js)
  misura: misuraFacoltativa(),
  secondiTarget: secondiTargetFacoltativi(),
  perLato: perLatoFacoltativo(),
  regolaProgressione: regolaProgressioneFacoltativa(),
  serieMax: serieMaxFacoltative(),
  recuperoSecondi: numeroFacoltativo('schedeSchema.recuperoSecondiNonValido', { max: 86400 }),
  rpeTarget: numeroFacoltativo('schedeSchema.rpeTargetNonValido', { min: 1, max: 10 }),
  note: z.string({ error: 'schedeSchema.noteNonValide' })
    .max(NOTE_MASSIME, { error: 'schedeSchema.noteTroppoLunghe' }).nullable().optional(),
  // Superset or circuit (utils/superset.js): a group left with one member,
  // or not next to its others, is fixed by the handler, not refused
  gruppo: numeroFacoltativo('schedeSchema.gruppoNonValido', { min: 1, max: 1000 }),
  // Backup exercises used when the machine is busy during a workout
  alternative: alternativeFacoltative,
  // Any value: the handler only asks whether it is truthy
  riscaldamento: z.unknown().optional(),
  durataMinuti: numeroFacoltativo('schedeSchema.durataMinutiNonValida', { max: 1440 }),
  velocitaKmh: numeroFacoltativo('schedeSchema.velocitaKmhNonValida', { max: 200, intero: false }),
  inclinazione: numeroFacoltativo('schedeSchema.inclinazioneNonValida', { min: -100, max: 100, intero: false }),
  livelloResistenza: numeroFacoltativo('schedeSchema.livelloResistenzaNonValido', { max: 1000 }),
  distanzaKm: numeroFacoltativo('schedeSchema.distanzaKmNonValida', { max: 10000, intero: false })
}, { error: 'schedeSchema.esercizioNonValido' }).superRefine(controllaAlternativaDiversa).superRefine(controllaRegolaProgressione);

const elencoEsercizi = z
  .array(schemaEsercizioInScheda, { error: 'schedeSchema.eserciziNonValidi' })
  .nullable()
  .optional();

/**
 * Schema for POST /schede. The title is checked by the handler ("title is
 * required"): here only its type.
 */
export const schemaCreaScheda = z.object({
  titolo: z.string({ error: 'schedeSchema.titoloNonValido' })
    .max(TITOLO_MASSIMO, { error: 'schedeSchema.titoloTroppoLungo' }).nullable().optional(),
  descrizione: descrizioneFacoltativa(),
  livello: unoDi(LIVELLI, 'schedeSchema.livelloNonValido', { vuotoAmmesso: true }),
  visibilita: unoDi(VISIBILITA, 'schedeSchema.visibilitaNonValida', { vuotoAmmesso: true }),
  esercizi: elencoEsercizi
}, CORPO_NON_VALIDO);

/** Schema for PUT /schede/:id: what is not sent stays as it is */
export const schemaAggiornaScheda = z.object({
  titolo: z.string({ error: 'schedeSchema.titoloNonValido' })
    .max(TITOLO_MASSIMO, { error: 'schedeSchema.titoloTroppoLungo' }).optional(),
  descrizione: descrizioneFacoltativa(),
  livello: unoDi(LIVELLI, 'schedeSchema.livelloNonValido', { vuotoAmmesso: false }),
  visibilita: unoDi(VISIBILITA, 'schedeSchema.visibilitaNonValida', { vuotoAmmesso: false }),
  esercizi: elencoEsercizi
}, CORPO_NON_VALIDO);

/** Schema for POST /schede/:id/esercizi */
export const schemaAggiungiEsercizio = z.object({
  esercizioId: numero('schedeSchema.esercizioIdNonValido', { min: 1, obbligatorio: 'schedeSchema.esercizioIdObbligatorio' }),
  serieTarget: numeroFacoltativo('schedeSchema.serieTargetNonValido', { max: 1000 }),
  repTarget: ripetizioniFacoltative(),
  misura: misuraFacoltativa(),
  secondiTarget: secondiTargetFacoltativi(),
  perLato: perLatoFacoltativo(),
  regolaProgressione: regolaProgressioneFacoltativa(),
  serieMax: serieMaxFacoltative(),
  recuperoSecondi: numeroFacoltativo('schedeSchema.recuperoSecondiNonValido', { max: 86400 }),
  rpeTarget: numeroFacoltativo('schedeSchema.rpeTargetNonValido', { min: 1, max: 10 }),
  alternative: alternativeFacoltative
}, CORPO_NON_VALIDO).superRefine(controllaAlternativaDiversa).superRefine(controllaRegolaProgressione);

/** Schema for PUT /schede/:id/esercizi/:esercizioSchedaId */
export const schemaAggiornaEsercizioScheda = z.object({
  serieTarget: numeroFacoltativo('schedeSchema.serieTargetNonValido', { max: 1000 }),
  repTarget: ripetizioniFacoltative(),
  misura: misuraFacoltativa(),
  secondiTarget: secondiTargetFacoltativi(),
  perLato: perLatoFacoltativo(),
  regolaProgressione: regolaProgressioneAggiornabile(),
  serieMax: serieMaxFacoltative(),
  recuperoSecondi: numeroFacoltativo('schedeSchema.recuperoSecondiNonValido', { max: 86400 }),
  rpeTarget: numeroFacoltativo('schedeSchema.rpeTargetNonValido', { min: 1, max: 10 }),
  // The column cannot be empty: no null here
  ordineEsecuzione: numero('schedeSchema.ordineEsecuzioneNonValido', { max: 10000 }).optional(),
  alternative: alternativeFacoltative
}, CORPO_NON_VALIDO);
