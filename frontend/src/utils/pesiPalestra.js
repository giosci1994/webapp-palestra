// ============================================
// GymMaster — The gym's plates and dumbbells
// ============================================
//
// The admin sets them for each gym (Admin → Gyms). An empty list means the
// app's standard ones: every function here then says "none" (null) and the
// weights are worked out by equipment step, as without a gym.

/** The same limits as the server (backend/src/validators/admin.schema.js) */
export const DISCO_MASSIMO = 50;
export const MANUBRIO_MASSIMO = 100;
export const VOCI_MASSIME = 100;

const centesimi = n => Math.round(n * 100) / 100;

const elenco = valori => {
  const validi = Array.isArray(valori) ? valori.map(Number).filter(n => Number.isFinite(n) && n > 0) : [];
  return validi.length ? [...new Set(validi)].sort((a, b) => a - b) : null;
};

/** The gym's plates, heaviest first, or null if it has not set them */
export const dischiDi = palestra => elenco(palestra?.dischiKg)?.reverse() ?? null;

/** The gym's dumbbells, lightest first, if the exercise uses dumbbells and the gym has set them; otherwise null */
export const manubriPer = (esercizio, palestra) =>
  (/manubri/i.test(esercizio?.attrezzatura?.nome || '') ? elenco(palestra?.manubriKg) : null);

/** The next dumbbell up from `peso`, or null if there is none */
export const manubrioSopra = (manubri, peso) => manubri.find(m => m > peso) ?? null;

/** The next dumbbell down from `peso`, or null if there is none */
export const manubrioSotto = (manubri, peso) => manubri.findLast(m => m < peso) ?? null;

/** The dumbbell for a weight already lifted: never heavier, unless the gym has only heavier ones */
export const manubrioPer = (manubri, peso) => manubri.findLast(m => m <= peso) ?? manubri[0];

/** The dumbbell closest to `peso`; halfway between two, the lighter one */
export const manubrioVicino = (manubri, peso) =>
  manubri.reduce((scelto, m) => (Math.abs(m - peso) < Math.abs(scelto - peso) ? m : scelto));

/**
 * The weights written in a field of the admin's form: one or more, separated by
 * spaces or semicolons, with a comma or a dot for the decimals.
 * null if any of them is not a weight above 0 and up to `massimo`, with at
 * most two decimals.
 */
export function leggiPesi(testo, massimo) {
  const pesi = String(testo ?? '').split(/[\s;]+/).filter(Boolean).map(p => Number(p.replace(',', '.')));
  return pesi.every(p => Number.isFinite(p) && p > 0 && p <= massimo && centesimi(p) === p) ? pesi : null;
}

/** Two lists of weights together, without duplicates, lightest first */
export const unisciPesi = (pesi, nuovi) => [...new Set([...pesi, ...nuovi])].sort((a, b) => a - b);

/**
 * The list of a field of the admin's form ({ pesi, testo }): what is written
 * but not added yet counts too. null if it is not valid or there are too many.
 */
export function pesiConScritti({ pesi, testo }, massimo) {
  const scritti = leggiPesi(testo, massimo);
  const tutti = scritti && unisciPesi(pesi, scritti);
  return tutti && tutti.length <= VOCI_MASSIME ? tutti : null;
}
