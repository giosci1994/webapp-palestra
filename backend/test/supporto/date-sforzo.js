import { DATA_SFORZO_AFFIDABILE } from '../../src/utils/massimali.js';

const GIORNO = 24 * 60 * 60 * 1000;

export const DATA_PRE_TAGLIO = new Date(DATA_SFORZO_AFFIDABILE.getTime() - 1);

/** Four distinct recent sessions, after the cutoff and inside rolling 7/30-day windows. */
export function dataSforzoRecente(giorniFa = 0, adesso = new Date()) {
  const base = Math.max(adesso.getTime(), DATA_SFORZO_AFFIDABILE.getTime() + 4 * GIORNO);
  return new Date(base - giorniFa * GIORNO);
}
