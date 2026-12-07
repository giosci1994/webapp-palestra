import { describe, it, expect } from 'vitest';
import {
  VALORI_BILANCIA, SPICCHI, kgSpicchio, puntiNelTempo, anello, righeBilancia, direzione, dataDelGiorno
} from './composizioneStatistiche.js';
import { CAMPI_BILANCIA } from './misurazioni.js';

const spicchio = id => SPICCHI.find(s => s.id === id);

describe('VALORI_BILANCIA', () => {
  it('has every scale field of the form plus BMI after the weight', () => {
    expect(VALORI_BILANCIA.map(v => v.k)).toEqual(['peso', 'bmi', ...CAMPI_BILANCIA.slice(1).map(c => c.k)]);
    expect(VALORI_BILANCIA.map(v => v.k)).toEqual(expect.arrayContaining([
      'massaGrassaKg', 'muscoloScheletricoKg', 'massaAcquaKg', 'massaProteicaKg', 'massaMuscolarePct', 'massaOsseaPct'
    ]));
  });

  it('the ring has water, protein, fat and bone, each with its kg and % field', () => {
    expect(SPICCHI.map(s => [s.id, s.kg, s.pct])).toEqual([
      ['acqua', 'massaAcquaKg', 'acquaPct'],
      ['proteine', 'massaProteicaKg', 'proteinePct'],
      ['grasso', 'massaGrassaKg', 'grassoCorporeoPct'],
      ['ossa', 'massaOsseaKg', 'massaOsseaPct'],
    ]);
  });
});

describe('kgSpicchio', () => {
  it('uses the kg the scale gave', () => {
    expect(kgSpicchio({ peso: 80, massaGrassaKg: 12.4, grassoCorporeoPct: 20 }, spicchio('grasso'))).toEqual({ kg: 12.4, stimato: false });
  });

  it('works the kg out from % × weight when only the % is there, marked as an estimate', () => {
    expect(kgSpicchio({ peso: 80, grassoCorporeoPct: 15.5 }, spicchio('grasso'))).toEqual({ kg: 12.4, stimato: true });
    expect(kgSpicchio({ peso: 75.3, massaOsseaPct: 4.1 }, spicchio('ossa'))).toEqual({ kg: 3.09, stimato: true });
  });

  it('gives nothing without kg, or with a % but no weight', () => {
    expect(kgSpicchio({ peso: 80 }, spicchio('acqua'))).toBeNull();
    expect(kgSpicchio({ acquaPct: 55 }, spicchio('acqua'))).toBeNull();
    expect(kgSpicchio(null, spicchio('acqua'))).toBeNull();
  });
});

describe('puntiNelTempo', () => {
  it('keeps only the days with a value, oldest first', () => {
    const serie = [{ giorno: '2026-01-01', peso: 80 }, { giorno: '2026-01-02', peso: null }, { giorno: '2026-01-03', peso: '79.5' }];
    expect(puntiNelTempo(serie, v => v.peso)).toEqual([
      { giorno: '2026-01-01', valore: 80, stimato: false },
      { giorno: '2026-01-03', valore: 79.5, stimato: false },
    ]);
    expect(puntiNelTempo(undefined, v => v.peso)).toEqual([]);
  });
});

describe('anello', () => {
  it('is null when no measurement has a part of the ring', () => {
    expect(anello([{ giorno: '2026-01-01', peso: 80 }])).toBeNull();
    expect(anello([])).toBeNull();
    expect(anello(null)).toBeNull();
  });

  it('takes the latest measurement with a part, with the change from the previous one', () => {
    const serie = [
      { giorno: '2026-01-01', peso: 80, massaAcquaKg: 44, massaGrassaKg: 14 },
      { giorno: '2026-01-05', peso: 79, massaAcquaKg: 44.5, grassoCorporeoPct: 17 },
      // Weight only: the ring stays on 5 January
      { giorno: '2026-01-07', peso: 78.8 },
    ];
    const a = anello(serie);
    expect(a.giorno).toBe('2026-01-05');
    expect(a.peso).toBe(79);
    expect(a.spicchi.map(s => s.id)).toEqual(['acqua', 'grasso']);
    const [acqua, grasso] = a.spicchi;
    expect(acqua).toMatchObject({ attuale: 44.5, precedente: 44, delta: 0.5, stimato: false, deltaStimato: false });
    expect(grasso).toMatchObject({ attuale: 13.43, precedente: 14, delta: -0.57, stimato: true, deltaStimato: true });
    expect(grasso.punti).toHaveLength(2);
  });

  it('a small change is not rounded away', () => {
    const a = anello([
      { giorno: '2026-01-01', peso: 75.3, grassoCorporeoPct: 20 },
      { giorno: '2026-01-02', peso: 75.5, grassoCorporeoPct: 20 },
    ]);
    expect(a.spicchi[0]).toMatchObject({ attuale: 15.1, precedente: 15.06, delta: 0.04 });
  });

  it('a first measurement has no change', () => {
    const a = anello([{ giorno: '2026-01-01', peso: 80, massaProteicaKg: 12 }]);
    expect(a.spicchi[0]).toMatchObject({ attuale: 12, precedente: null, delta: null });
  });
});

describe('righeBilancia', () => {
  it('lists only the values with data, with the latest value and the change', () => {
    const serie = [
      { giorno: '2026-01-01', peso: 80, bmi: 24.7, massaOsseaPct: 4.2 },
      { giorno: '2026-01-05', peso: 79.4, bmi: 24.5 },
    ];
    const righe = righeBilancia(serie);
    expect(righe.map(r => r.k)).toEqual(['peso', 'bmi', 'massaOsseaPct']);
    expect(righe[0]).toMatchObject({ attuale: 79.4, precedente: 80, delta: -0.6, giorno: '2026-01-05' });
    // A value measured once: its day, no change
    expect(righe[2]).toMatchObject({ attuale: 4.2, precedente: null, delta: null, giorno: '2026-01-01' });
  });

  it('is empty without measurements', () => {
    expect(righeBilancia([])).toEqual([]);
  });
});

describe('direzione and dataDelGiorno', () => {
  it('gives the arrow of a change', () => {
    expect(direzione(0.4)).toBe('su');
    expect(direzione(-1)).toBe('giu');
    expect(direzione(0)).toBe('uguale');
    expect(direzione(null)).toBeNull();
  });

  it('keeps the local day', () => {
    const d = dataDelGiorno('2026-03-01');
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 2, 1]);
  });
});
