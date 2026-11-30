// ============================================
// GymMaster — Estimated one-rep max and hard sets
// ============================================

// Sets logged before PR 7A could contain a default RPE 7 that was never chosen.
// Keep this equal to DATA_SFORZO_AFFIDABILE in frontend/src/utils/sforzo.js (checked by sforzo.test.js).
export const DATA_SFORZO_AFFIDABILE = new Date('2026-12-01T00:00:00.000Z');

export function isSforzoAffidabile(data) {
  return data != null && new Date(data) >= DATA_SFORZO_AFFIDABILE;
}

const RIPETIZIONI_MAX_CLASSICHE = 12;
const RIPETIZIONI_MAX_CON_SFORZO = 15;

/** Epley estimate to the nearest half kilo, including logged effort when reliable. */
export function stimaMassimale(peso, rip, { rpe, data } = {}) {
  if (!Number.isFinite(peso) || peso <= 0 || !Number.isFinite(rip) || rip < 1) return null;
  const usaSforzo = Number.isFinite(rpe) && rpe >= 1 && rpe <= 10 && isSforzoAffidabile(data);
  const ripPossibili = usaSforzo ? rip + Math.max(0, 10 - rpe) : rip;
  const massimo = usaSforzo ? RIPETIZIONI_MAX_CON_SFORZO : RIPETIZIONI_MAX_CLASSICHE;
  if (ripPossibili < 2 || ripPossibili > massimo) return null;
  return {
    peso: Math.round(peso * (1 + ripPossibili / 30) * 2) / 2,
    ...(usaSforzo ? { daRpe: rpe } : {})
  };
}

/** Only reliable post-7A sets count as hard: RPE 7+ (RIR 3 or less), or failure. */
export function isSerieDura(serie, data) {
  return isSforzoAffidabile(data) &&
    (serie?.tipo === 'CEDIMENTO' || (Number.isFinite(serie?.rpe) && serie.rpe >= 7));
}
