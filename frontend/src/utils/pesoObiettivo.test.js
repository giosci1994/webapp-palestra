import { describe, it, expect } from 'vitest';
import { ritmoReale, situazioneObiettivo, leggiModuloObiettivo, versoObiettivo } from './pesoObiettivo.js';

const ADESSO = Date.UTC(2026, 11, 23, 12);
/** Measurements from [days ago, weight], newest first as the server sends them */
const pesate = (...voci) => voci
  .map(([giorniFa, peso], id) => ({ id, peso, data: new Date(ADESSO - giorniFa * 86400000).toISOString() }))
  .sort((a, b) => b.data.localeCompare(a.data));
const giornoDi = data => data.toISOString().slice(0, 10);

describe('ritmoReale', () => {
  it('is the slope of the last 4 weeks, in kg per week', () => {
    expect(ritmoReale(pesate([28, 82], [21, 81.5], [14, 81], [7, 80.5], [0, 80]), ADESSO)).toBe(-0.5);
    expect(ritmoReale(pesate([14, 70], [0, 71]), ADESSO)).toBe(0.5);
  });

  it('one odd day does not decide it', () => {
    const ritmo = ritmoReale(pesate([28, 82], [21, 81.5], [14, 81], [7, 80.5], [0, 82]), ADESSO);
    expect(ritmo).toBeLessThan(0);
  });

  it('leaves out older weigh-ins and those without a weight', () => {
    expect(ritmoReale(pesate([90, 100], [14, 81], [10, null], [0, 80]), ADESSO)).toBe(-0.5);
    expect(ritmoReale(pesate([90, 100], [40, 90], [0, 80]), ADESSO)).toBeNull();
  });

  it('needs two weigh-ins a week apart', () => {
    expect(ritmoReale([], ADESSO)).toBeNull();
    expect(ritmoReale(null, ADESSO)).toBeNull();
    expect(ritmoReale(pesate([0, 80]), ADESSO)).toBeNull();
    expect(ritmoReale(pesate([6, 81], [0, 80]), ADESSO)).toBeNull();
    expect(ritmoReale(pesate([7, 81], [0, 80]), ADESSO)).toBe(-1);
    expect(ritmoReale(pesate([0, 81], [0, 80]), ADESSO)).toBeNull();
  });

  it('is never minus zero', () => {
    expect(Object.is(ritmoReale(pesate([14, 80], [7, 80], [0, 80]), ADESSO), 0)).toBe(true);
  });
});

describe('situazioneObiettivo', () => {
  const inCalo = pesate([28, 82], [14, 81], [0, 80]);

  it('says when the goal is reached at the real pace, not at the chosen one', () => {
    const s = situazioneObiettivo({ lista: inCalo, obiettivo: 78, scelto: -1, adesso: ADESSO });
    expect(s).toMatchObject({ attuale: 80, mancano: -2, ritmo: -0.5, esito: 'arrivo' });
    // 2 kg at half a kilo a week: 4 weeks
    expect(giornoDi(s.arrivo)).toBe('2027-01-20');
  });

  it('works for gaining weight too', () => {
    const s = situazioneObiettivo({ lista: pesate([14, 70], [0, 71]), obiettivo: 72, scelto: 0.5, adesso: ADESSO });
    expect(s.esito).toBe('arrivo');
    expect(giornoDi(s.arrivo)).toBe('2027-01-06');
  });

  it('counts from the last weigh-in, but never gives a day gone by', () => {
    const lista = pesate([27, 82], [13, 81]);
    expect(giornoDi(situazioneObiettivo({ lista, obiettivo: 79, adesso: ADESSO }).arrivo)).toBe('2027-01-07');
    expect(giornoDi(situazioneObiettivo({ lista, obiettivo: 80.8, adesso: ADESSO }).arrivo)).toBe('2026-12-23');
  });

  it('gives no date going the wrong way, steady, too slowly or without data', () => {
    const prova = (lista, obiettivo, scelto) => situazioneObiettivo({ lista, obiettivo, scelto, adesso: ADESSO });
    expect(prova(inCalo, 85, 0.5)).toMatchObject({ esito: 'versoSbagliato', mancano: 5, arrivo: null });
    expect(prova(pesate([14, 80], [0, 80.05]), 75)).toMatchObject({ esito: 'fermo', arrivo: null });
    expect(prova(pesate([14, 80.2], [0, 80]), 60)).toMatchObject({ esito: 'lontano', arrivo: null });
    expect(prova(pesate([0, 80]), 75)).toMatchObject({ esito: 'pochiDati', mancano: -5 });
    expect(prova([], 75)).toMatchObject({ esito: 'senzaPeso', attuale: null });
  });

  it('is reached at the goal, and past it in the chosen direction', () => {
    const prova = (obiettivo, scelto) => situazioneObiettivo({ lista: inCalo, obiettivo, scelto, adesso: ADESSO }).esito;
    expect(prova(80, -0.5)).toBe('raggiunto');
    expect(prova(79.9, -0.5)).toBe('raggiunto');
    expect(prova(81, -0.5)).toBe('raggiunto');
    // Wants to gain and is under the goal: not reached
    expect(prova(81, 0.5)).toBe('versoSbagliato');
    // No pace: reached if the recent weigh-ins crossed it, not if it was always on the other side
    expect(prova(81, null)).toBe('raggiunto');
    expect(prova(85, null)).toBe('versoSbagliato');
  });
});

describe('leggiModuloObiettivo', () => {
  it('gives the pace the sign of the goal', () => {
    expect(leggiModuloObiettivo({ peso: '75', ritmo: '0.5' }, 80).dati).toEqual({ pesoObiettivoKg: 75, ritmoSettimanaleKg: -0.5 });
    expect(leggiModuloObiettivo({ peso: 85, ritmo: 0.25 }, 80).dati).toEqual({ pesoObiettivoKg: 85, ritmoSettimanaleKg: 0.25 });
    expect(versoObiettivo(80, 80)).toBe(0);
  });

  it('saving again a goal already passed keeps its direction', () => {
    const salvato = { obiettivo: 80, scelto: -1.5 };
    expect(leggiModuloObiettivo({ peso: 80, ritmo: 1.5 }, 79, salvato).dati).toEqual({ pesoObiettivoKg: 80, ritmoSettimanaleKg: -1.5 });
    // A new goal is a new direction
    expect(leggiModuloObiettivo({ peso: 82, ritmo: 0.5 }, 79, salvato).dati).toEqual({ pesoObiettivoKg: 82, ritmoSettimanaleKg: 0.5 });
  });

  it('without a pace, a weight or a distance the pace is empty', () => {
    for (const [ritmo, attuale] of [['', 80], [0, 80], ['0.5', null], ['0.5', 75]]) {
      expect(leggiModuloObiettivo({ peso: '75', ritmo }, attuale).dati).toEqual({ pesoObiettivoKg: 75, ritmoSettimanaleKg: null });
    }
  });

  it('refuses what the server would refuse', () => {
    for (const peso of ['', '29.9', '301', 'x']) expect(leggiModuloObiettivo({ peso, ritmo: '' }, 80)).toEqual({ errore: 'peso' });
    expect(leggiModuloObiettivo({ peso: 75, ritmo: 1.6 }, 80)).toEqual({ errore: 'ritmo', massimo: 1.5 });
    expect(leggiModuloObiettivo({ peso: 85, ritmo: 1.1 }, 80)).toEqual({ errore: 'ritmo', massimo: 1 });
    expect(leggiModuloObiettivo({ peso: 85, ritmo: -0.5 }, 80)).toEqual({ errore: 'ritmo', massimo: 1 });
  });
});
