// ============================================
// GymMaster — Barbell types
// ============================================
//
// The bars a user can pick for an exercise, with their empty weight. The app
// uses it for the plates per side and the warm-up. Same list as
// frontend/src/utils/dischi.js (TIPI_BILANCIERE).

/** Known types and their weight in kg; "altro" has the weight the user writes */
export const PESI_BILANCIERE = {
  olimpico: 20,
  olimpicoDonna: 15,
  tecnico: 10,
  ez: 10,
  trapBar: 25
};

export const TIPI_BILANCIERE = [...Object.keys(PESI_BILANCIERE), 'altro'];

/** Limits of the weight written by hand, in kg */
export const PESO_BILANCIERE_MIN = 1;
export const PESO_BILANCIERE_MAX = 50;

/**
 * The bar to save from the request body: { tipo, peso } or null if not valid.
 * A known type always takes its own weight; "altro" needs one within limits.
 */
export function leggiBilanciere({ tipo, peso } = {}) {
  if (!TIPI_BILANCIERE.includes(tipo)) return null;
  if (tipo !== 'altro') return { tipo, peso: PESI_BILANCIERE[tipo] };
  const valore = Number(peso);
  if (peso === null || peso === '' || !Number.isFinite(valore)) return null;
  if (valore < PESO_BILANCIERE_MIN || valore > PESO_BILANCIERE_MAX) return null;
  return { tipo, peso: Math.round(valore * 100) / 100 };
}
