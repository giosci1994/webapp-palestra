// ============================================
// GymMaster — Sets of a workout logged afterwards
// ============================================
//
// From the values typed in the grid of AggiungiAllenamentoPassato to the sets
// POST /sessioni/passata takes.

import { eATempo } from './serieATempo.js';

/**
 * @param {object[]} esercizi - the plan's entries (esercizio, serieTarget, misura, perLato)
 * @param {Record<string, { peso?: string, rep?: string, secondi?: string }>} valori
 *   by "esercizioId-serieNumero"
 */
export function serieDaValori(esercizi, valori) {
  const out = [];
  for (const voce of esercizi) {
    const totaleSerie = voce.serieTarget || 3;
    const aTempo = eATempo(voce);
    for (let n = 1; n <= totaleSerie; n++) {
      const v = valori[`${voce.esercizio.id}-${n}`];
      // A set with no weight and no reps was not done: it is left out. For a
      // timed exercise the weight is only ballast: without seconds there is no set
      if (!v || (aTempo ? !v.secondi : (!v.peso && !v.rep))) continue;
      out.push({
        esercizioId: voce.esercizio.id,
        serieNumero: n,
        pesoEffettivo: parseFloat(v.peso) || 0,
        ...(aTempo
          ? { secondiEffettivi: parseInt(v.secondi) || 0, repEffettive: 0 }
          : { repEffettive: parseInt(v.rep) || 0 }),
        // As the plan says; the server also takes it from the plan if it is missing
        ...(voce.perLato && { perLato: true })
      });
    }
  }
  return out;
}
