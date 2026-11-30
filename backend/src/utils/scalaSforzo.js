// ============================================
// GymMaster — Effort scale
// ============================================
//
// A user's `scalaSforzo` is chosen in Profile: "rpe" (1-10 perceived effort)
// or "rir" (0-5+ reps in reserve); null defaults to "rpe". Sets are always
// stored as RPE 1-10 in LogSerie.rpe and converted on the fly in the app.

import { ErroreValidazione } from './errori.js';
import { t } from '../i18n/index.js';

export const SCALE_SFORZO = ['rpe', 'rir'];

/**
 * Effort scale for Utente.scalaSforzo: one of SCALE_SFORZO, or null (empty,
 * null) for the default ("rpe"). Anything else is a validation error.
 */
export function leggiScalaSforzo(valore) {
  if (valore === null || valore === '') return null;
  if (SCALE_SFORZO.includes(valore)) return valore;
  throw new ErroreValidazione(t('scalaSforzo.nonSupportata', { scale: SCALE_SFORZO.join(', ') }));
}
