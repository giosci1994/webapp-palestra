// ============================================
// GymMaster — Appending a plan to the workout in progress
// ============================================
//
// At the end of a plan (or from the exercise picker) the workout can go on
// with the exercises of another plan, or of the same one for another round.
// The appended exercises are extras of this workout: they keep their plan's
// values (sets, reps, rest, timed or reps, per side, progression rule,
// notes, backups, supersets) but nothing is sent about that plan, so it does
// not count as a workout of it. They live in the workout's list
// (eserciziLive), which the workout page saves on the phone with the rest of
// its progress and clears when the workout ends or is thrown away.

import { idOriginaleDi } from './riserva.js';
import { serieDiOggi, SERIE_MAX_OGGI } from './ripresa.js';

/** The fields of a plan entry that belong to the plan, not to the exercise */
const DELLA_SCHEDA = ['id', 'schedaId', 'ordineEsecuzione'];

/**
 * A plan entry as an exercise of the workout: all its values, without what
 * belongs to the plan itself (the entry's id, its plan and its position).
 */
export function voceAccodata(voce) {
  const valori = { ...voce, esercizioId: voce.esercizioId ?? voce.esercizio?.id };
  for (const campo of DELLA_SCHEDA) delete valori[campo];
  return valori;
}

/** Whether the workout already has a slot for this exercise (its sets would count there too) */
export const indiceNelAllenamento = (eserciziLive, esercizioId) =>
  eserciziLive.findIndex(e => idOriginaleDi(e) === esercizioId);

/**
 * The workout's exercises with the chosen plan entries appended.
 * - Each new one keeps its plan's values.
 * - Its superset or circuit numbers move past the workout's, so a group of the
 *   appended plan never joins a group already there.
 * - An exercise already in the workout is not added twice (the sets are
 *   counted by exercise, a second slot would look already done): that slot
 *   gets the appended sets on top of today's ones, like "one more set".
 * @param {object[]} eserciziLive - the workout's exercises
 * @param {object[]} voci - the plan entries chosen, in the plan's order
 * @returns {{ eserciziLive: object[], indice: number|null }} indice: where the
 *   first chosen entry ended up (null and the same list if nothing was chosen)
 */
export function accodaVoci(eserciziLive, voci) {
  if (!voci?.length) return { eserciziLive, indice: null };
  const spostamento = Math.max(0, ...eserciziLive.map(e => e.gruppo ?? 0));
  const lista = [...eserciziLive];
  const toccati = [];
  for (const voce of voci) {
    const nuova = voceAccodata(voce);
    const gia = indiceNelAllenamento(lista, nuova.esercizioId);
    if (gia !== -1) {
      const oggi = serieDiOggi(lista[gia]) ?? 1;
      lista[gia] = { ...lista[gia], serieOggi: Math.min(SERIE_MAX_OGGI, oggi + (nuova.serieTarget ?? 1)) };
      toccati.push(gia);
    } else {
      lista.push(nuova.gruppo != null ? { ...nuova, gruppo: nuova.gruppo + spostamento } : nuova);
      toccati.push(lista.length - 1);
    }
  }
  return { eserciziLive: lista, indice: toccati[0] };
}

/**
 * The plans that can be appended, in the order the sheet shows them: the one
 * of this workout first (another round; it is already on the phone, so it is
 * there offline too), then the favorites, then the user's own, the personal
 * trainer's and the global ones. Each once, only with exercises.
 * @param {object} p
 * @param {object|null} [p.inCorso] - the plan of this workout (sessione.scheda)
 * @param {object[]} [p.schede] - GET /schede: own plans and global ones
 * @param {object[]} [p.daPT] - the plans assigned by the personal trainer
 * @param {number} [p.utenteId]
 * @param {Set<number>} [p.preferite] - ids of the favorite plans
 * @returns {{ scheda: object, tipo: 'questa'|'mia'|'pt'|'globale' }[]}
 */
export function schedeDaAccodare({ inCorso = null, schede = [], daPT = [], utenteId = null, preferite = new Set() } = {}) {
  const viste = new Set();
  const idPT = new Set(daPT.map(s => s.id));
  const tipoDi = s => {
    if (inCorso && s.id === inCorso.id) return 'questa';
    if (idPT.has(s.id) || s.assegnataDaPTId != null) return 'pt';
    if (s.creatoreId === utenteId) return 'mia';
    return 'globale';
  };
  const voci = [];
  for (const s of [inCorso, ...schede, ...daPT]) {
    if (!s?.id || viste.has(s.id) || !s.esercizi?.length) continue;
    viste.add(s.id);
    voci.push({ scheda: s, tipo: tipoDi(s) });
  }
  const ORDINE = { questa: 0, mia: 2, pt: 3, globale: 4 };
  const posto = v => (v.tipo !== 'questa' && preferite.has(v.scheda.id) ? 1 : ORDINE[v.tipo]);
  // A stable sort: within each group the order of the server (newest first)
  return voci.map((v, i) => ({ v, i })).sort((a, b) => posto(a.v) - posto(b.v) || a.i - b.i).map(x => x.v);
}

/**
 * The entries of the plan picked in the sheet, and whether they can be
 * appended. The list's entries carry the exercise without its equipment
 * (barbell, load step), so another plan is appended only with its full
 * entries (GET /schede/:id); this workout's plan is already complete.
 * @param {{ scheda: object, tipo: string }|null} scelta
 * @param {Record<number, object[]>} [dettagli] - full entries by plan id
 * @param {Set<number>} [errori] - plans whose full entries did not load
 * @returns {{ voci: object[], stato: 'pronte'|'caricamento'|'errore' }}
 */
export function vociDellaScelta(scelta, dettagli = {}, errori = new Set()) {
  if (!scelta) return { voci: [], stato: 'pronte' };
  const { scheda, tipo } = scelta;
  if (tipo === 'questa') return { voci: scheda.esercizi, stato: 'pronte' };
  if (dettagli[scheda.id]) return { voci: dettagli[scheda.id], stato: 'pronte' };
  return { voci: scheda.esercizi, stato: errori.has(scheda.id) ? 'errore' : 'caricamento' };
}
