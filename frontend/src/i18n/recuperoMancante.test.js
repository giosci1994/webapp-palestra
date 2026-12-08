// A plan exercise without a rest: the texts shown instead have no
// placeholder left to fill (the bug was "{secondi}s rec." on screen).
import { describe, it, expect } from 'vitest';
import { traduci } from './index.js';

describe('texts for an exercise without a rest', () => {
  for (const lingua of ['it', 'en']) {
    it(`${lingua}: no placeholder left`, () => {
      const scheda = traduci('dettaglioScheda.senzaRecupero', {}, lingua);
      const live = traduci('workoutLive.esercizio.riepilogoSerieSenzaRecupero', { serie: 3, rep: 10 }, lingua);
      expect(scheda).not.toMatch(/[{}]/);
      expect(live).toMatch(/^3 × 10 · /);
      expect(live).not.toMatch(/[{}]/);
    });
  }
  it('it: says "senza recupero"', () => {
    expect(traduci('dettaglioScheda.senzaRecupero', {}, 'it')).toBe('senza recupero');
    expect(traduci('workoutLive.esercizio.riepilogoSerieSenzaRecupero', { serie: 3, rep: 10 }, 'it')).toBe('3 × 10 · senza recupero');
  });
});
