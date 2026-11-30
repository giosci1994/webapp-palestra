// ============================================
// GymMaster — Estimated one-rep max and hard sets
// ============================================

// Sets logged before PR 7A could contain a default RPE 7 that was never chosen.
export const DATA_SFORZO_AFFIDABILE = new Date('2026-11-30T00:00:00.000Z');

const RIPETIZIONI_MAX_CLASSICHE = 12;
const RIPETIZIONI_MAX_CON_SFORZO = 15;

/** Epley estimate to the nearest half kilo, including logged effort when reliable. */
export function stimaMassimale(peso, rip, { rpe, data } = {}) {
  if (!Number.isFinite(peso) || peso <= 0 || !Number.isFinite(rip)) return null;
  const usaSforzo = Number.isFinite(rpe) && rpe >= 1 && rpe <= 10 &&
    data != null && new Date(data) >= DATA_SFORZO_AFFIDABILE;
  const ripPossibili = usaSforzo ? rip + Math.max(0, 10 - rpe) : rip;
  const massimo = usaSforzo ? RIPETIZIONI_MAX_CON_SFORZO : RIPETIZIONI_MAX_CLASSICHE;
  if (ripPossibili < 2 || ripPossibili > massimo) return null;
  return {
    peso: Math.round(peso * (1 + ripPossibili / 30) * 2) / 2,
    ...(usaSforzo ? { daRpe: rpe } : {})
  };
}

/** A working set is hard at RPE 7+ (RIR 3 or less), or when logged to failure. */
export function isSerieDura(serie) {
  return serie?.tipo === 'CEDIMENTO' || (Number.isFinite(serie?.rpe) && serie.rpe >= 7);
}
