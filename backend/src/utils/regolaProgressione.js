// ============================================
// GymMaster — Progression rule of a plan entry
// ============================================
//
// Each exercise of a plan can choose how its load is worked out from the last
// times (the work is done by the app, frontend utils/progressione.js):
// - double progression (DOPPIA, or nothing: the default),
// - LINEARE: fixed reps, the weight goes up when all are done,
// - TRIPLA: reps up to the top of the range, then one more set up to
//   `serieMax`, then the weight goes up and the sets start again from `serieTarget`,
// - TEMPO: for a timed exercise only, the seconds go up, then ballast.
// The database keeps null for the double one, so there is one way to say it.

/** The rules the API accepts */
export const REGOLE_PROGRESSIONE = ['DOPPIA', 'LINEARE', 'TRIPLA', 'TEMPO'];

/** The most sets a triple progression can reach (the app lets a workout have 20 at most) */
export const SERIE_MAX_PROGRESSIONE = 20;

/** The sets an entry gets when it has none (as mappaEsercizioScheda) */
const SERIE_DI_BASE = 3;

const normalizzata = regola => (regola && regola !== 'DOPPIA' ? regola : null);

/**
 * The translation key of what is wrong with the rule of a plan entry, or null
 * if it is fine. Needs the entry's measure and sets: in an update, the values
 * the entry will have (what was sent, else what it has).
 * @param {{ regolaProgressione?: string|null, serieMax?: number|null, serieTarget?: number|string|null, misura?: string|null }} voce
 */
export function erroreRegolaProgressione(voce) {
  const regola = normalizzata(voce.regolaProgressione);
  if (!regola) return null;
  const aTempo = voce.misura === 'TEMPO';
  if (regola === 'TEMPO' && !aTempo) return 'schedeSchema.regolaTempoSoloATempo';
  if (regola !== 'TEMPO' && aTempo) return 'schedeSchema.regolaSoloARipetizioni';
  if (regola === 'TRIPLA') {
    const serie = Number(voce.serieTarget) || SERIE_DI_BASE;
    if (!(Number(voce.serieMax) > serie)) return 'schedeSchema.serieMaxNonValide';
  }
  return null;
}

/**
 * The rule columns of a plan entry, as stored: null for the double one, and
 * `serieMax` only for the triple one. A rule the entry cannot follow (a copy
 * of an entry whose sets or measure changed) is dropped: the entry goes back
 * to the double progression, as the app does.
 */
export function campiRegolaProgressione(voce) {
  const regola = normalizzata(voce.regolaProgressione);
  if (!regola || erroreRegolaProgressione({ ...voce, regolaProgressione: regola })) {
    return { regolaProgressione: null, serieMax: null };
  }
  return { regolaProgressione: regola, serieMax: regola === 'TRIPLA' ? Number(voce.serieMax) : null };
}
