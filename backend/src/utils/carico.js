// ============================================
// GymMaster — Load types (normal, bodyweight, assisted)
// ============================================
//
// Some exercises use normal weights (>= 0 kg), while bodyweight and assisted
// movements allow signed loads:
// - 0: pure bodyweight
// - > 0: bodyweight + added weight (dip belt, vest, plates)
// - < 0: assisted (counterweight machine, resistance band)
//
// Volume adds the user's most recent bodyweight (clamped to >= 0), while
// records and progression charts compare the signed load directly.

import { ErroreValidazione } from './errori.js';
import { t } from '../i18n/index.js';

export const TIPI_CARICO = ['NORMALE', 'CORPO_LIBERO', 'ASSISTITO'];

const ATTREZZATURE_CORPO_LIBERO = new Set([
  'Sbarra per Trazioni',
  'Parallele (Dip Station)',
  'Anelli Ginnici',
  'Corda da Arrampicata',
  'Suspension Trainer (TRX)'
]);

const ATTREZZATURE_CON_PESO = new Set([
  'Kettlebell',
  'Manubri (Set)',
  'Bilanciere Olimpico',
  'Bilanciere EZ',
  'Trap Bar (Hex Bar)',
  'Cavo Singolo Regolabile',
  'Landmine',
  'Clubbell',
  'Macebell',
  'Sandbag',
  'Sandbag Pesante',
  'Bulgarian Bag',
  'Disco (Peso)',
  'Slitta (Sled)'
]);

const CARDIO_REGEX = /(^|[^a-zA-ZÀ-ÿ])(tapis|cyclette|ellittic[a-zA-ZÀ-ÿ]*|vogatore|treadmill|elliptical|rowing machine|air bike|stepper)([^a-zA-ZÀ-ÿ]|$)/i;
const ASSISTITO_IT_REGEX = /(^|[^a-zA-ZÀ-ÿ])assistit[oaie]?([^a-zA-ZÀ-ÿ]|$)/i;
const ASSISTED_EN_REGEX = /(^|[^a-zA-ZÀ-ÿ])assisted([^a-zA-ZÀ-ÿ]|$)/i;
const ASSISTED_EQUILIBRIO_REGEX = /(^|[^a-zA-ZÀ-ÿ])(hand|wall|plate)\s+assisted([^a-zA-ZÀ-ÿ]|$)/i;
const CORPO_LIBERO_REGEX = /(^|[^a-zA-ZÀ-ÿ])(bodyweight|corpo libero|trazioni|pull[- ]?up|chin[- ]?up|dips?|piegamenti|push[- ]?up|muscle[- ]?up|plank|burpees?|sit[- ]?ups?)([^a-zA-ZÀ-ÿ]|$)/i;

/**
 * Validates and normalizes `tipoCarico`; empty/missing defaults to 'NORMALE'.
 */
export function leggiTipoCarico(valore) {
  if (valore === undefined || valore === null || valore === '') return 'NORMALE';
  if (!TIPI_CARICO.includes(valore)) throw new ErroreValidazione(t('carico.tipoNonValido'));
  return valore;
}

/**
 * True when an exercise (or load type string) accepts signed loads (+belt / -assisted).
 */
export function supportaCaricoConSegno(tipoOesercizio) {
  const tipo = tipoOesercizio && typeof tipoOesercizio === 'object'
    ? tipoOesercizio.tipoCarico
    : tipoOesercizio;
  return tipo === 'CORPO_LIBERO' || tipo === 'ASSISTITO';
}

/**
 * Effective load (kg) used to compute session volume for a single set.
 * For CORPO_LIBERO / ASSISTITO, adds the user's bodyweight (if known), clamped at >= 0.
 * For NORMALE, returns max(0, pesoEffettivo).
 */
export function pesoPerVolume(serie, pesoCorporeoUtente = null) {
  const tipoCarico = serie?.esercizio?.tipoCarico ?? serie?.tipoCarico ?? 'NORMALE';
  const peso = Number(serie?.pesoEffettivo) || 0;
  if (supportaCaricoConSegno(tipoCarico)) {
    const corporeo = pesoCorporeoUtente != null && Number.isFinite(Number(pesoCorporeoUtente))
      ? Number(pesoCorporeoUtente)
      : 0;
    return Math.max(0, corporeo + peso);
  }
  return Math.max(0, peso);
}

/**
 * Reads the user's most recent bodyweight (kg): latest MisurazioneCorporea with
 * non-null weight, falling back to Utente.pesoKg, or null if never recorded.
 */
export async function pesoCorporeoDi(prismaClient, utenteId) {
  if (!utenteId) return null;
  const [misurazione, utente] = await Promise.all([
    prismaClient.misurazioneCorporea.findFirst({
      where: { utenteId, peso: { not: null } },
      orderBy: [{ data: 'desc' }, { id: 'desc' }],
      select: { peso: true }
    }),
    prismaClient.utente.findUnique({
      where: { id: utenteId },
      select: { pesoKg: true }
    })
  ]);
  return misurazione?.peso ?? utente?.pesoKg ?? null;
}

/**
 * Classifies a catalog exercise consistently with the 20261103_carico_corpo_libero
 * SQL migration so freshly seeded databases match migrated ones.
 */
export function tipoCaricoCatalogo(esercizio) {
  const gruppo = String(esercizio?.gruppoMuscoloPrimario || '');
  const catAttr = String(esercizio?.attrezzaturaCategoria || esercizio?.attrezzatura?.categoria || '');
  const attrNome = String(
    esercizio?.attrezzatura?.nome ?? (typeof esercizio?.attrezzatura === 'string' ? esercizio.attrezzatura : '')
  );
  const testo = `${esercizio?.nome || ''} ${esercizio?.nomeIt || ''}`;

  if (
    gruppo === 'Cardio' ||
    gruppo === 'Cardiovascolare' ||
    catAttr === 'CARDIO' ||
    CARDIO_REGEX.test(testo)
  ) {
    return 'NORMALE';
  }

  if (
    ASSISTITO_IT_REGEX.test(testo) ||
    (ASSISTED_EN_REGEX.test(testo) && !ASSISTED_EQUILIBRIO_REGEX.test(testo))
  ) {
    return 'ASSISTITO';
  }

  if (
    esercizio?.classification === 'Calisthenics' ||
    ATTREZZATURE_CORPO_LIBERO.has(attrNome) ||
    (!ATTREZZATURE_CON_PESO.has(attrNome) &&
      !['MACCHINE', 'CAVI'].includes(catAttr) &&
      CORPO_LIBERO_REGEX.test(testo))
  ) {
    return 'CORPO_LIBERO';
  }

  return 'NORMALE';
}
