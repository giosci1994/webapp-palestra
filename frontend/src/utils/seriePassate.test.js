import { describe, it, expect } from 'vitest';
import { serieDaValori } from './seriePassate.js';

const panca = { esercizio: { id: 1 }, serieTarget: 2, repTarget: '8-12' };
const affondi = { esercizio: { id: 2 }, serieTarget: 2, repTarget: '10', perLato: true };
const plank = { esercizio: { id: 3 }, serieTarget: 2, misura: 'TEMPO', secondiTarget: '30-60' };

describe('serieDaValori', () => {
  it('a set by reps as before: weight and reps, no per-side mark', () => {
    expect(serieDaValori([panca], { '1-1': { peso: '60', rep: '8' } })).toEqual([
      { esercizioId: 1, serieNumero: 1, pesoEffettivo: 60, repEffettive: 8 }
    ]);
  });

  it('the per-side exercises of the plan are sent per side', () => {
    expect(serieDaValori([affondi], { '2-2': { peso: '12', rep: '10' } })).toEqual([
      { esercizioId: 2, serieNumero: 2, pesoEffettivo: 12, repEffettive: 10, perLato: true }
    ]);
  });

  it('a timed exercise is entered in seconds, the weight is optional ballast', () => {
    expect(serieDaValori([plank], { '3-1': { secondi: '45' }, '3-2': { peso: '10', secondi: '30' } })).toEqual([
      { esercizioId: 3, serieNumero: 1, pesoEffettivo: 0, secondiEffettivi: 45, repEffettive: 0 },
      { esercizioId: 3, serieNumero: 2, pesoEffettivo: 10, secondiEffettivi: 30, repEffettive: 0 }
    ]);
  });

  it('a set left empty is not sent; for a timed one, ballast alone is not a set', () => {
    expect(serieDaValori([panca, plank], { '1-1': {}, '3-1': { peso: '10' } })).toEqual([]);
  });
});
