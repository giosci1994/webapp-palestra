// Timed exercises and reps per side: the countdown, the texts, the records.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  SECONDI_MAX, eATempo, forbiceSecondi, forbiceDelCronometro, statoCronometro, formattaSecondi, formattaTempoTarget,
  richiestaDellaVoce, zavorraDi, testoSerieATempo, marcaLato, formattaRecord
} from './serieATempo.js';
import { modoProgressione } from './carico.js';
import { scegli } from '../i18n/index.js';

beforeEach(() => scegli('it'));
afterEach(() => scegli('it'));

describe('eATempo', () => {
  it('a plan entry is timed by its measure, a set by its seconds', () => {
    expect(eATempo({ misura: 'TEMPO' })).toBe(true);
    expect(eATempo({ misura: 'RIPETIZIONI' })).toBe(false);
    expect(eATempo({ secondiEffettivi: 45 })).toBe(true);
    expect(eATempo({ repEffettive: 8, secondiEffettivi: null })).toBe(false);
    expect(eATempo(undefined)).toBe(false);
  });
});

describe('forbiceSecondi', () => {
  it('reads a number or a range like the reps', () => {
    expect(forbiceSecondi({ secondiTarget: '45' })).toEqual({ min: 45, max: 45 });
    expect(forbiceSecondi({ secondiTarget: '30-60' })).toEqual({ min: 30, max: 60 });
    expect(forbiceSecondi({ secondiTarget: null })).toBeNull();
  });
});

describe('statoCronometro', () => {
  const inizio = 1_000_000;
  const forbice = { min: 30, max: 60 };

  it('counts down to the shortest time of the range', () => {
    expect(statoCronometro(inizio, inizio + 12_400, forbice)).toEqual({
      passati: 12, rimasti: 18, oltre: 0, raggiuntoMin: false, raggiuntoMax: false
    });
  });

  it('after the shortest time it counts upwards, and at the longest it says so', () => {
    expect(statoCronometro(inizio, inizio + 30_000, forbice)).toMatchObject({ rimasti: 0, oltre: 0, raggiuntoMin: true, raggiuntoMax: false });
    expect(statoCronometro(inizio, inizio + 45_000, forbice)).toMatchObject({ passati: 45, rimasti: 0, oltre: 15, raggiuntoMax: false });
    expect(statoCronometro(inizio, inizio + 60_000, forbice)).toMatchObject({ oltre: 30, raggiuntoMax: true });
  });

  it('a single number has no range: reaching it is the end of the target, not a maximum', () => {
    expect(statoCronometro(inizio, inizio + 50_000, { min: 45, max: 45 })).toMatchObject({ raggiuntoMin: true, raggiuntoMax: false });
  });

  it('without a target it is a stopwatch', () => {
    expect(statoCronometro(inizio, inizio + 20_000, null)).toEqual({
      passati: 20, rimasti: 0, oltre: 20, raggiuntoMin: false, raggiuntoMax: false
    });
  });

  it('never negative (clock set back) and never over the limit of the server', () => {
    expect(statoCronometro(inizio, inizio - 5_000, forbice).passati).toBe(0);
    expect(statoCronometro(inizio, inizio + 99_999_000, forbice).passati).toBe(SECONDI_MAX);
  });
});

describe('texts', () => {
  it('seconds under a minute and minutes from a minute up', () => {
    expect(formattaSecondi(45)).toBe('45 s');
    expect(formattaSecondi(65)).toBe('1:05');
    expect(formattaSecondi(600)).toBe('10:00');
  });

  it('the target and what a plan entry asks for', () => {
    expect(formattaTempoTarget('30-60')).toBe('30-60 s');
    expect(formattaTempoTarget('45')).toBe('45 s');
    expect(formattaTempoTarget(null)).toBe('');
    expect(richiestaDellaVoce({ misura: 'TEMPO', secondiTarget: '30-60' })).toBe('30-60 s');
    expect(richiestaDellaVoce({ repTarget: '8-12' })).toBe('8-12');
    expect(richiestaDellaVoce({ repTarget: '10', perLato: true })).toBe('10 per lato');
    expect(richiestaDellaVoce({ repTarget: '' })).toBe('');
  });

  it('a timed set, with its ballast; a set by reps is left to the caller', () => {
    expect(testoSerieATempo({ secondiEffettivi: 45, pesoEffettivo: 0 })).toBe('45 s');
    expect(testoSerieATempo({ secondiEffettivi: 45, pesoEffettivo: 10 })).toBe('45 s · +10 kg');
    expect(testoSerieATempo({ repEffettive: 8, secondiEffettivi: null })).toBeNull();
    expect(zavorraDi(0)).toBe('');
  });

  it('the per-side mark follows the language', () => {
    expect(marcaLato({ perLato: true })).toBe('× lato');
    expect(marcaLato({ perLato: false })).toBe('');
    scegli('en');
    expect(marcaLato({ perLato: true })).toBe('× side');
    expect(formattaSecondi(45)).toBe('45 s');
  });
});

describe('formattaRecord', () => {
  it('the weight for a record by reps, the time for a timed one', () => {
    expect(formattaRecord({ pesoMaxRaggiunto: 100, secondiMax: null, esercizio: { tipoCarico: 'NORMALE' } })).toBe('100 kg');
    expect(formattaRecord({ pesoMaxRaggiunto: 0, secondiMax: 65 })).toBe('1:05');
    expect(formattaRecord({ pesoMaxRaggiunto: 10, secondiMax: 45 })).toBe('45 s · +10 kg');
  });
});

describe('progression chart', () => {
  it('a timed exercise is always in seconds, even with ballast', () => {
    expect(modoProgressione([{ peso: 10, rip: 0, secondi: 45 }], 'NORMALE', true)).toBe('secondi');
    expect(modoProgressione([{ peso: 10, rip: 8, secondi: null }], 'NORMALE', false)).toBe('peso');
  });
});

describe('forbiceDelCronometro', () => {
  const forbice = { min: 30, max: 60 };

  it('with the timed progression the countdown goes to the proposed seconds', () => {
    expect(forbiceDelCronometro(forbice, { secondi: 45 })).toEqual({ min: 45, max: 60 });
    expect(forbiceDelCronometro(forbice, { secondi: 60 })).toEqual({ min: 60, max: 60 });
    // The countdown then ends at 45 s, as the stopwatch says "reached"
    const stato = statoCronometro(0, 45000, forbiceDelCronometro(forbice, { secondi: 45 }));
    expect(stato).toMatchObject({ rimasti: 0, raggiuntoMin: true, raggiuntoMax: false });
    expect(statoCronometro(0, 40000, forbiceDelCronometro(forbice, { secondi: 45 })).rimasti).toBe(5);
  });

  it('without a proposal, or one without seconds, it stays the target\'s', () => {
    expect(forbiceDelCronometro(forbice, null)).toBe(forbice);
    expect(forbiceDelCronometro(forbice)).toBe(forbice);
    expect(forbiceDelCronometro(forbice, { peso: 50, ripetizioni: { min: 8, max: 12 } })).toBe(forbice);
    expect(forbiceDelCronometro(null, { secondi: 45 })).toBeNull();
  });
});
