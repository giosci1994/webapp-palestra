// ============================================
// GymMaster — Gym crowd data
// ============================================

import { traduci } from '../i18n/index.js';

/** After how many days without updates the crowd data counts as stale */
export const GIORNI_DATI_FERMI = 2;

/**
 * True if the crowd data was last collected more than GIORNI_DATI_FERMI days
 * ago: the app then says the pattern is the one recorded up to that day,
 * instead of showing an update time that looks like today's.
 * @param {string | null | undefined} ultimoAggiornamento - ISO instant from the server
 */
export function datiFermi(ultimoAggiornamento, adesso = Date.now()) {
  if (!ultimoAggiornamento) return false;
  return adesso - Date.parse(ultimoAggiornamento) > GIORNI_DATI_FERMI * 24 * 60 * 60 * 1000;
}

/**
 * Up to how many minutes the crowd data counts as recent. The scraper runs
 * every 6 hours (scraper/Dockerfile), so data that is just one run old is
 * still the latest there can be; the extra half hour covers the run itself.
 * Older than that, a run was missed and an update time alone ("Updated:
 * 18:23") would look like today's.
 */
export const MINUTI_DATI_RECENTI = 6 * 60 + 30;

/**
 * True if the crowd data was collected within the last MINUTI_DATI_RECENTI
 * minutes.
 * @param {string | null | undefined} istante - ISO instant from the server
 */
export function datiRecenti(istante, adesso = Date.now()) {
  if (!istante) return false;
  return adesso - Date.parse(istante) <= MINUTI_DATI_RECENTI * 60 * 1000;
}

/**
 * The reminder's "it is even quieter now" line, as a translation key: a live
 * value says how it is right now, the historical pattern only how it usually
 * is at this hour (the server falls back to it when the live value is not
 * fresh, or the scraper has stopped).
 * @param {boolean} live - true if the current level is a fresh live value
 */
export function chiaveAdessoMeno(live) {
  return live
    ? 'promemoriaAllenamento.quando.adessoMeno'
    : 'promemoriaAllenamento.quando.adessoMenoAbituale';
}

/**
 * Attribution line for the historical crowd pattern when it includes
 * user-submitted reports ('utenti' or 'misto'); null when only Google data is
 * used (so the UI keeps its existing Google timestamp / stale message).
 * @param {{ fonte?: string | null, segnalazioni?: number } | null | undefined} dati
 * @param {(chiave: string, variabili?: Record<string, unknown>) => string} [t]
 */
export function testoFonte(dati, t = traduci) {
  if (!dati || !dati.segnalazioni || dati.segnalazioni <= 0) return null;
  if (dati.fonte === 'utenti') {
    return t('dashboard.affluenza.fonteUtenti', { count: dati.segnalazioni });
  }
  if (dati.fonte === 'misto') {
    return t('dashboard.affluenza.fonteMista', { count: dati.segnalazioni });
  }
  return null;
}

/**
 * The date for the "recorded up to …" line, or null when there is none to show.
 * Google only (no user cells shown): as before, the stale rule on
 * `ultimoAggiornamento`. With user cells ('utenti' or 'misto', shown by
 * `testoFonte`) recent reports must not hide a stopped Google scraper: the
 * rule then looks at Google's own date, `ultimoAggiornamentoGoogle`; an older
 * server without that field, or a gym without Google data, shows no line.
 * @param {{ fonte?: string | null, segnalazioni?: number, ultimoAggiornamento?: string | null,
 *   ultimoAggiornamentoGoogle?: string | null } | null | undefined} dati
 * @returns {string | null} ISO instant from the server
 */
export function dataDatiFermi(dati, adesso = Date.now()) {
  if (!dati) return null;
  const conUtenti = dati.segnalazioni > 0 && (dati.fonte === 'utenti' || dati.fonte === 'misto');
  const data = conUtenti ? dati.ultimoAggiornamentoGoogle : dati.ultimoAggiornamento;
  return data && datiFermi(data, adesso) ? data : null;
}

/**
 * Attribution line for the live crowd reading when it comes from recent
 * user reports ('utenti'); null for Google live or when no live reading exists.
 * @param {{ liveFonte?: string | null, liveSegnalazioni?: number } | null | undefined} dati
 * @param {(chiave: string, variabili?: Record<string, unknown>) => string} [t]
 */
export function testoLiveFonte(dati, t = traduci) {
  if (!dati || dati.liveFonte !== 'utenti' || !dati.liveSegnalazioni || dati.liveSegnalazioni <= 0) {
    return null;
  }
  return t('dashboard.affluenza.liveUtenti', { count: dati.liveSegnalazioni });
}
