// ============================================
// GymMaster — Pure helpers for editing a past workout
// ============================================
//
// Converts a session from history into editable exercise groups, compares
// them for changes, validates them and serializes them for PATCH /sessioni/:id.

import { nomeEsercizio, eCardioNelloStorico } from './formattatori.js';
import { supportaCaricoConSegno } from './carico.js';
import { SECONDI_MAX } from './serieATempo.js';

export const DURATA_MAX = 600; // like the server: over 10 hours it is not a workout

/** Number from a form field; empty → null. */
export const numero = (valore) => (String(valore ?? '').trim() === '' ? null : Number(valore));

/** Field content from a saved value (null → empty). */
export const campo = (valore) => (valore == null ? '' : String(valore));

/** The exercises from the history as groups of editable rows. */
export function gruppiDaSessione(sessione) {
  return sessione.esercizi.map(voce => ({
    esercizio: voce.esercizio,
    // Decided on opening: adding or removing rows does not change the fields shown
    cardio: eCardioNelloStorico(voce),
    aTempo: voce.serie.some(s => s.secondiEffettivi != null),
    serie: voce.serie.map(s => ({
      chiave: `s${s.id}`,
      id: s.id,
      esercizioPrevistoId: s.esercizioPrevistoId ?? null,
      esercizioPrevisto: s.esercizioPrevisto ?? null,
      tipo: s.tipo ?? 'LAVORO',
      peso: campo(s.pesoEffettivo),
      rep: campo(s.repEffettive),
      secondi: campo(s.secondiEffettivi),
      perLato: Boolean(s.perLato),
      rpe: campo(s.rpe),
      minuti: campo(s.durataMinuti),
      livello: campo(s.livelloResistenza)
    }))
  }));
}

/** Comparable rows, to tell whether the sets have changed. */
export const impronta = (gruppi) => JSON.stringify(
  gruppi.map(g => g.serie.map(s => [s.id, s.esercizioPrevistoId, s.tipo, s.peso, s.rep, s.secondi, s.perLato, s.rpe, s.minuti, s.livello]))
);

/** First problem in the sets, to show before sending; null if all is well. */
export function erroreSerie(gruppi, t) {
  for (const g of gruppi) {
    for (const [i, s] of g.serie.entries()) {
      const dove = { esercizio: nomeEsercizio(g.esercizio), numero: i + 1 };
      if (g.cardio) {
        const minuti = numero(s.minuti);
        if (minuti == null) return t('modificaAllenamento.errori.minutiMancanti', dove);
        if (!Number.isInteger(minuti) || minuti < 0 || minuti > DURATA_MAX) return t('modificaAllenamento.errori.minutiNonValidi', dove);
        const livello = numero(s.livello);
        if (livello != null && (!Number.isInteger(livello) || livello < 0)) return t('modificaAllenamento.errori.livelloNonValido', dove);
      } else if (g.aTempo) {
        const peso = numero(s.peso);
        if (peso != null && !(peso >= 0 && peso <= 1000)) return t('modificaAllenamento.errori.pesoNonValido', dove);
        const secondi = numero(s.secondi);
        if (secondi == null) return t('modificaAllenamento.errori.secondiMancanti', dove);
        if (!Number.isInteger(secondi) || secondi < 1 || secondi > SECONDI_MAX) return t('modificaAllenamento.errori.secondiNonValidi', dove);
      } else {
        const minPeso = supportaCaricoConSegno(g.esercizio) ? -500 : 0;
        const peso = numero(s.peso);
        if (peso != null && !(peso >= minPeso && peso <= 1000)) return t('modificaAllenamento.errori.pesoNonValido', dove);
        const rep = numero(s.rep);
        if (rep == null) return t('modificaAllenamento.errori.ripMancanti', dove);
        if (!Number.isInteger(rep) || rep < 0 || rep > 1000) return t('modificaAllenamento.errori.ripNonValide', dove);
      }
    }
  }
  return null;
}

/** The sets in the PATCH /sessioni/:id format, in the order they are shown. */
export function serieDaInviare(gruppi) {
  return gruppi.flatMap(g => g.serie.map(s => ({
    ...(s.id ? { id: s.id } : { esercizioId: g.esercizio.id }),
    ...(s.esercizioPrevistoId != null && { esercizioPrevistoId: s.esercizioPrevistoId }),
    tipo: s.tipo,
    ...(g.cardio
      ? { durataMinuti: numero(s.minuti), livelloResistenza: numero(s.livello) }
      : g.aTempo
        ? { pesoEffettivo: numero(s.peso) ?? 0, secondiEffettivi: numero(s.secondi), repEffettive: 0, rpe: numero(s.rpe) }
        : { pesoEffettivo: numero(s.peso) ?? 0, repEffettive: numero(s.rep), rpe: numero(s.rpe), perLato: s.perLato })
  })));
}
