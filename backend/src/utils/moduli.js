// ============================================
// GymMaster — Toggleable app modules
// ============================================
//
// Each user can hide optional app modules from Profile (Utente.moduliSpenti,
// stored as a JSON array of keys, or null when every module is on).
// "classifiche" corresponds to Utente.gamificationAttiva: turning off
// Classifiche sets gamificationAttiva = false, and turning gamificationAttiva
// on or off updates "classifiche" in moduliSpenti, so the existing
// gamification backend continues to rely on gamificationAttiva unchanged.

import { ErroreValidazione } from './errori.js';
import { t } from '../i18n/index.js';

export const MODULO_GAMIFICATION = 'classifiche';

export const CHIAVI_MODULI = [
  MODULO_GAMIFICATION,
  'affluenza',
  'assistente',
  'chat',
  'pt',
  'pianificazione',
  'composizione'
];

const SET_MODULI = new Set(CHIAVI_MODULI);
const LUNGHEZZA_MASSIMA_JSON = 1000;

function estraiElencoGrezzo(valore) {
  if (valore === null) return [];
  if (Array.isArray(valore)) return valore;
  if (typeof valore === 'string' && valore.length <= LUNGHEZZA_MASSIMA_JSON) {
    try {
      const letto = JSON.parse(valore);
      return Array.isArray(letto) ? letto : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Checks whether `valore` is a valid disabled-modules payload: null, an array
 * of known module keys, or the JSON text of that array.
 */
export function elencoModuliValido(valore) {
  const elenco = estraiElencoGrezzo(valore);
  return elenco !== null && elenco.every(v => typeof v === 'string' && SET_MODULI.has(v));
}

/**
 * Parses and deduplicates a disabled-modules payload in canonical CHIAVI_MODULI
 * order. Throws ErroreValidazione when any key or type is invalid.
 */
export function leggiModuliSpenti(valore) {
  if (!elencoModuliValido(valore)) {
    throw new ErroreValidazione(t('utentiSchema.moduliNonValidi'));
  }
  const insieme = new Set(estraiElencoGrezzo(valore));
  return CHIAVI_MODULI.filter(chiave => insieme.has(chiave));
}

/** Parses an existing DB value leniently, dropping unknown or corrupt entries. */
function leggiModuliSalvati(valore) {
  const elenco = estraiElencoGrezzo(valore);
  if (!elenco) return [];
  const insieme = new Set(elenco.filter(v => typeof v === 'string' && SET_MODULI.has(v)));
  return CHIAVI_MODULI.filter(chiave => insieme.has(chiave));
}

/** Canonical DB representation: JSON array string, or null when none is disabled. */
export function serializzaModuliSpenti(elenco) {
  const insieme = new Set(elenco);
  const ordinati = CHIAVI_MODULI.filter(chiave => insieme.has(chiave));
  return ordinati.length > 0 ? JSON.stringify(ordinati) : null;
}

/**
 * Returns the aligned `moduliSpenti` JSON string (or null) for a user record,
 * keeping "classifiche" in step with `gamificationAttiva`.
 */
export function moduliSpentiAllineati(utente) {
  if (!utente) return null;
  const insieme = new Set(leggiModuliSalvati(utente.moduliSpenti));
  if (utente.gamificationAttiva === false) insieme.add(MODULO_GAMIFICATION);
  else if (utente.gamificationAttiva === true) insieme.delete(MODULO_GAMIFICATION);
  return serializzaModuliSpenti(insieme);
}

/**
 * Computes the aligned `{ moduliSpenti, gamificationAttiva }` pair for a
 * profile update where either field (or both) is modified.
 */
export function allineaModuliEGamification({
  moduliSpenti,
  gamificationAttiva,
  moduliSpentiAttuali = null,
  gamificationAttivaAttuale = true
}) {
  if (moduliSpenti !== undefined && gamificationAttiva === undefined) {
    const elenco = leggiModuliSpenti(moduliSpenti);
    return {
      moduliSpenti: serializzaModuliSpenti(elenco),
      gamificationAttiva: !elenco.includes(MODULO_GAMIFICATION)
    };
  }

  const insieme = new Set(
    moduliSpenti !== undefined
      ? leggiModuliSpenti(moduliSpenti)
      : leggiModuliSalvati(
        moduliSpentiAllineati({ moduliSpenti: moduliSpentiAttuali, gamificationAttiva: gamificationAttivaAttuale })
      )
  );

  if (gamificationAttiva === false) insieme.add(MODULO_GAMIFICATION);
  else if (gamificationAttiva === true) insieme.delete(MODULO_GAMIFICATION);

  return {
    moduliSpenti: serializzaModuliSpenti(insieme),
    gamificationAttiva: !insieme.has(MODULO_GAMIFICATION)
  };
}
