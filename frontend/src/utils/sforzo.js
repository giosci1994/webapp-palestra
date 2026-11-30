// ============================================
// GymMaster — Effort scale (RPE and RIR)
// ============================================
//
// Sets are always saved in LogSerie.rpe as an integer 1..10. When the user
// chooses RIR ("Reps In Reserve", 0..5+) in Profile, values are converted on
// the fly with RIR = 10 - RPE (RPE <= 5 maps to "5+"), so switching scales
// converts the whole history immediately without losing data.

import { localeCorrente } from '../i18n/index.js';

export const SCALE_SFORZO = ['rpe', 'rir'];
export const OPZIONI_RIR = [0, 1, 2, 3, 4, 5];
export const DATA_SFORZO_AFFIDABILE = new Date('2026-12-01T00:00:00.000Z');

export function isSforzoAffidabile(data) {
  return data != null && new Date(data) >= DATA_SFORZO_AFFIDABILE;
}

/** Whether the user has chosen the RIR effort scale (default / null = RPE). */
export function usaRir(utente) {
  return utente?.scalaSforzo === 'rir';
}

/** Active effort scale code for the user ("rir" or "rpe"). */
export function scalaDi(utente) {
  return usaRir(utente) ? 'rir' : 'rpe';
}

/**
 * Converts an RPE value (1..10) to RIR (0..5):
 * 10→0, 9→1, 8→2, 7→3, 6→4, <=5→5 (clamped to 0..5). Null/empty → null.
 */
export function rpeInRir(rpe) {
  if (rpe == null || rpe === '') return null;
  const n = Number(rpe);
  if (!Number.isFinite(n)) return null;
  return Math.min(5, Math.max(0, 10 - Math.round(n)));
}

/**
 * Converts an RIR value (0..5) to RPE (5..10):
 * 0→10, 1→9, 2→8, 3→7, 4→6, 5→5 (clamped to 0..5). Null/empty → null.
 */
export function rirInRpe(rir) {
  if (rir == null || rir === '') return null;
  const n = Number(rir);
  if (!Number.isFinite(n)) return null;
  const clamped = Math.min(5, Math.max(0, Math.round(n)));
  return 10 - clamped;
}

/** Formats an RIR integer (0..5) for display ("5+" for 5). */
export function formattaRir(rir) {
  if (rir == null || rir === '') return '—';
  return Number(rir) >= 5 ? '5+' : String(Number(rir));
}

/**
 * Formats a stored RPE (1..10) in the requested scale ("rpe" or "rir").
 * Null/empty → "—". In RIR mode, RPE <= 5 shows as "5+".
 */
export function formattaSforzo(rpe, scala = 'rpe') {
  if (rpe == null || rpe === '') return '—';
  const n = Number(rpe);
  if (!Number.isFinite(n)) return '—';
  if (scala === 'rir') {
    const rir = rpeInRir(n);
    return rir === 5 ? '5+' : String(rir);
  }
  return String(n);
}

/** Numeric mean effort in the requested scale, preserving one decimal when needed. */
export function sforzoInScala(rpe, scala = 'rpe') {
  if (rpe == null || rpe === '') return null;
  const n = Number(rpe);
  if (!Number.isFinite(n)) return null;
  const valore = scala === 'rir' ? Math.min(5, Math.max(0, 10 - n)) : n;
  return Math.round(valore * 10) / 10;
}

/** Mean effort with its scale label, without rounding RIR means to an integer. */
export function formattaMediaSforzo(rpe, scala = 'rpe') {
  const valore = sforzoInScala(rpe, scala);
  if (valore == null) return null;
  return `${scala === 'rir' ? 'RIR' : 'RPE'} ${valore.toLocaleString(localeCorrente(), { maximumFractionDigits: 1 })}`;
}

/**
 * Translation key describing a stored RPE (1..10) in the requested scale
 * ("costanti.rpe.1".."costanti.rpe.10" or "costanti.rir.0".."costanti.rir.5").
 */
export function chiaveEtichettaSforzo(rpe, scala = 'rpe') {
  if (rpe == null || rpe === '') return null;
  const n = Number(rpe);
  if (!Number.isFinite(n)) return null;
  if (scala === 'rir') {
    return `costanti.rir.${rpeInRir(n)}`;
  }
  const clamped = Math.min(10, Math.max(1, Math.round(n)));
  return `costanti.rpe.${clamped}`;
}

/**
 * Select option value (RPE string "" or "1".."10") for an effort dropdown.
 * In RIR mode, an existing RPE <= 5 maps to "5" (the "5+" option) without
 * altering the underlying state unless the user picks another option.
 */
export function valoreSelectSforzo(rpe, scala = 'rpe') {
  if (rpe == null || rpe === '') return '';
  const n = Number(rpe);
  if (!Number.isFinite(n)) return '';
  if (scala === 'rir' && n <= 5) return '5';
  return String(n);
}

/**
 * Compares a logged RPE (1..10) against the plan's target RPE (1..10):
 * - 'in_linea' when |rpeFatto - rpeTarget| <= 1
 * - 'duro' when rpeFatto - rpeTarget >= 2
 * - 'leggero' when rpeTarget - rpeFatto >= 2
 * - null if either value is missing or not finite.
 */
export function statoRispettoTarget(rpeFatto, rpeTarget) {
  if (rpeFatto == null || rpeFatto === '' || rpeTarget == null || rpeTarget === '') return null;
  const fatto = Number(rpeFatto);
  const target = Number(rpeTarget);
  if (!Number.isFinite(fatto) || !Number.isFinite(target)) return null;
  const scarto = fatto - target;
  if (scarto >= 2) return 'duro';
  if (scarto <= -2) return 'leggero';
  if (Math.abs(scarto) <= 1) return 'in_linea';
  return null;
}

/**
 * Formats an effort value with its scale label (e.g. "RIR 2" or "RPE 8").
 * Returns null if the target is missing or not finite.
 */
export function formattaObiettivoSforzo(rpeTarget, scala = 'rpe') {
  const valore = formattaSforzo(rpeTarget, scala);
  if (valore === '—') return null;
  return `${scala === 'rir' ? 'RIR' : 'RPE'} ${valore}`;
}
