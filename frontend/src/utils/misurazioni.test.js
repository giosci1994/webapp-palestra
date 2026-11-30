import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  CAMPI_BILANCIA,
  CAMPI_CIRCONFERENZE,
  METRICHE_GRAFICO,
  calcolaDelta,
  formattaValoreMisura,
  metricheDisponibili,
  datiGrafico,
  ultimiDueValori,
  riepilogoCirconferenze,
  riassuntoStorico
} from './misurazioni.js';
import { scegli, linguaCorrente, traduci } from '../i18n/index.js';

describe('misurazioni helpers', () => {
  let linguaPrecedente;

  beforeEach(async () => {
    linguaPrecedente = linguaCorrente();
    await scegli('it');
  });

  afterEach(async () => {
    await scegli(linguaPrecedente);
  });
  it('defines 12 scale fields, 10 circumferences and ordered chart metrics', () => {
    expect(CAMPI_BILANCIA).toHaveLength(12);
    expect(CAMPI_CIRCONFERENZE).toHaveLength(10);
    expect(METRICHE_GRAFICO.slice(0, 3).map(m => m.k)).toEqual([
      'peso', 'grassoCorporeoPct', 'massaMuscolareKg'
    ]);
    expect(METRICHE_GRAFICO.slice(3).map(m => m.k)).toEqual(CAMPI_CIRCONFERENZE.map(c => c.k));
  });

  it('returns only metrics with at least 2 non-null values in sensible order', () => {
    const lista = [
      { id: 3, data: '2026-11-20T09:00:00Z', peso: 78.2, grassoCorporeoPct: 16.0, vitaCm: 81.5 },
      { id: 2, data: '2026-11-10T09:00:00Z', peso: 78.6, massaMuscolareKg: 35.1, vitaCm: 82.0, braccioDxCm: 38.5 },
      { id: 1, data: '2026-11-01T09:00:00Z', grassoCorporeoPct: 16.8, braccioDxCm: 38.0 }
    ];

    expect(metricheDisponibili(lista).map(m => m.k)).toEqual([
      'peso', 'grassoCorporeoPct', 'vitaCm', 'braccioDxCm'
    ]);
    expect(metricheDisponibili([])).toEqual([]);
    expect(metricheDisponibili([lista[0]])).toEqual([]);
  });

  it('builds ascending chronological chart series and skips null points', () => {
    const lista = [
      { id: 3, data: '2026-11-20T09:00:00Z', vitaCm: 81.5 },
      { id: 2, data: '2026-11-15T09:00:00Z', peso: 78.5, vitaCm: null },
      { id: 1, data: '2026-11-05T09:00:00Z', vitaCm: 83.0 }
    ];

    const serie = datiGrafico(lista, 'vitaCm', 'it-IT');
    expect(serie.map(p => [p.id, p.valore])).toEqual([
      [1, 83],
      [3, 81.5]
    ]);
    expect(serie[0].data).toMatch(/05\/11/);
    expect(serie[1].data).toMatch(/20\/11/);
    expect(datiGrafico(lista, null, 'it-IT')).toEqual([]);
  });

  it('keeps the latest two non-null values per circumference even after weight-only rows', () => {
    // Most recent entry has only weight: circumferences must not turn empty
    const lista = [
      { id: 4, data: '2026-11-25T08:00:00Z', peso: 77.9, vitaCm: null, braccioDxCm: null },
      { id: 3, data: '2026-11-18T08:00:00Z', peso: 78.4, vitaCm: 81.5, braccioDxCm: 38.5 },
      { id: 2, data: '2026-11-12T08:00:00Z', peso: 78.8, vitaCm: null, braccioDxCm: 38.2 },
      { id: 1, data: '2026-11-01T08:00:00Z', peso: 79.5, vitaCm: 83.0, colloCm: 39.5 }
    ];

    expect(ultimiDueValori(lista, 'vitaCm')).toEqual({
      attuale: 81.5,
      precedente: 83,
      data: '2026-11-18T08:00:00Z'
    });

    const riepilogo = riepilogoCirconferenze(lista);
    expect(riepilogo.map(r => r.k)).toEqual(['colloCm', 'vitaCm', 'braccioDxCm']);

    const vita = riepilogo.find(r => r.k === 'vitaCm');
    expect(vita.attuale).toBe(81.5);
    expect(vita.precedente).toBe(83);
    expect(vita.delta).toBe(-1.5);

    const braccioDx = riepilogo.find(r => r.k === 'braccioDxCm');
    expect(braccioDx.attuale).toBe(38.5);
    expect(braccioDx.precedente).toBe(38.2);
    expect(braccioDx.delta).toBe(0.3);

    const collo = riepilogo.find(r => r.k === 'colloCm');
    expect(collo.attuale).toBe(39.5);
    expect(collo.precedente).toBeNull();
    expect(collo.delta).toBeNull();
  });

  it('calculates clean deltas without -0 and formats values per locale', () => {
    expect(Object.is(calcolaDelta(80, 80), 0)).toBe(true);
    expect(calcolaDelta(38.5, 38.1)).toBe(0.4);
    expect(calcolaDelta(80, null)).toBeNull();
    expect(formattaValoreMisura(38.5, 'it-IT')).toBe('38,5');
    expect(formattaValoreMisura(38.5, 'en-US')).toBe('38.5');
    expect(formattaValoreMisura(82, 'it-IT')).toBe('82');
  });

  it('formats history summary with circumferences even when weight is absent', async () => {
    const soloCirconferenze = {
      peso: null,
      grassoCorporeoPct: null,
      massaMuscolareKg: null,
      vitaCm: 82,
      braccioDxCm: 38.5
    };
    expect(riassuntoStorico(soloCirconferenze, { t: traduci, locale: 'it-IT' }))
      .toBe('Vita 82 cm · Braccio dx 38,5 cm');

    const completa = {
      peso: 78.5,
      grassoCorporeoPct: 16.2,
      massaMuscolareKg: 35.4,
      vitaCm: 82,
      polpaccioCm: 37.5
    };
    expect(riassuntoStorico(completa, { t: traduci, bmi: 24.2, locale: 'it-IT' }))
      .toBe('78,5 kg · BMI 24,2 · 16,2% grasso · 35,4kg musc. · Vita 82 cm · Polpaccio 37,5 cm');

    await scegli('en');
    expect(riassuntoStorico(soloCirconferenze, { t: traduci, locale: 'en-US' }))
      .toBe('Waist 82 cm · Right arm 38.5 cm');

    expect(riassuntoStorico({ peso: null }, { t: traduci, locale: 'it-IT' })).toBe('');
  });
});
