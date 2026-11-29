import { describe, it, expect, beforeEach } from 'vitest';
import { datiFermi, dataDatiFermi, datiRecenti, chiaveAdessoMeno, testoFonte, testoLiveFonte } from './affluenza.js';
import { scegli } from '../i18n/index.js';

const ADESSO = Date.parse('2026-11-11T17:00:00Z');

beforeEach(() => scegli('it'));

describe('datiFermi', () => {
  it('data collected today or yesterday is fresh', () => {
    expect(datiFermi('2026-11-11T16:30:00Z', ADESSO)).toBe(false);
    expect(datiFermi('2026-11-10T09:00:00Z', ADESSO)).toBe(false);
  });

  it('data from more than two days ago is stale', () => {
    expect(datiFermi('2026-10-12T18:30:19Z', ADESSO)).toBe(true);
  });

  it('without a date there is nothing to say', () => {
    expect(datiFermi(null, ADESSO)).toBe(false);
    expect(datiFermi(undefined, ADESSO)).toBe(false);
  });
});

describe('dataDatiFermi', () => {
  const VECCHIA = '2026-10-12T18:30:19Z';
  const RECENTE = '2026-11-11T16:30:00Z';

  it('Google only: the same rule as before, on ultimoAggiornamento', () => {
    expect(dataDatiFermi({ fonte: 'google', segnalazioni: 0, ultimoAggiornamento: VECCHIA, ultimoAggiornamentoGoogle: VECCHIA }, ADESSO)).toBe(VECCHIA);
    expect(dataDatiFermi({ fonte: 'google', segnalazioni: 0, ultimoAggiornamento: RECENTE, ultimoAggiornamentoGoogle: RECENTE }, ADESSO)).toBeNull();
    // An older server without the new field
    expect(dataDatiFermi({ fonte: 'google', segnalazioni: 0, ultimoAggiornamento: VECCHIA }, ADESSO)).toBe(VECCHIA);
  });

  it('with user cells, recent reports do not hide a stopped Google scraper', () => {
    for (const fonte of ['utenti', 'misto']) {
      expect(dataDatiFermi({ fonte, segnalazioni: 15, ultimoAggiornamento: RECENTE, ultimoAggiornamentoGoogle: VECCHIA }, ADESSO)).toBe(VECCHIA);
      expect(dataDatiFermi({ fonte, segnalazioni: 15, ultimoAggiornamento: RECENTE, ultimoAggiornamentoGoogle: RECENTE }, ADESSO)).toBeNull();
    }
  });

  it('with user cells and no Google date (no Google data, or an older server) there is no line', () => {
    expect(dataDatiFermi({ fonte: 'utenti', segnalazioni: 16, ultimoAggiornamento: VECCHIA, ultimoAggiornamentoGoogle: null }, ADESSO)).toBeNull();
    expect(dataDatiFermi({ fonte: 'misto', segnalazioni: 15, ultimoAggiornamento: VECCHIA }, ADESSO)).toBeNull();
  });

  it('nothing to say without data', () => {
    expect(dataDatiFermi(null, ADESSO)).toBeNull();
    expect(dataDatiFermi(undefined, ADESSO)).toBeNull();
    expect(dataDatiFermi({}, ADESSO)).toBeNull();
  });
});

describe('datiRecenti', () => {
  it('data from the last scraper run is recent', () => {
    expect(datiRecenti('2026-11-11T16:30:00Z', ADESSO)).toBe(true);
    expect(datiRecenti('2026-11-11T10:35:00Z', ADESSO)).toBe(true);
  });

  it('data older than one run plus margin is not', () => {
    expect(datiRecenti('2026-11-11T10:25:00Z', ADESSO)).toBe(false);
    expect(datiRecenti('2026-11-10T18:23:00Z', ADESSO)).toBe(false);
  });

  it('without a date it is not recent', () => {
    expect(datiRecenti(null, ADESSO)).toBe(false);
    expect(datiRecenti(undefined, ADESSO)).toBe(false);
  });
});

describe('chiaveAdessoMeno', () => {
  it('a live value speaks of right now', () => {
    expect(chiaveAdessoMeno(true)).toBe('promemoriaAllenamento.quando.adessoMeno');
  });

  it('the historical pattern speaks of how it usually is', () => {
    expect(chiaveAdessoMeno(false)).toBe('promemoriaAllenamento.quando.adessoMenoAbituale');
    expect(chiaveAdessoMeno(undefined)).toBe('promemoriaAllenamento.quando.adessoMenoAbituale');
  });
});

describe('testoFonte', () => {
  it('returns null when source is Google, missing, or has 0 user reports', () => {
    expect(testoFonte(null)).toBeNull();
    expect(testoFonte(undefined)).toBeNull();
    expect(testoFonte({ fonte: 'google', segnalazioni: 0 })).toBeNull();
    expect(testoFonte({ fonte: 'utenti', segnalazioni: 0 })).toBeNull();
  });

  it('formats user-only and mixed sources in Italian and English', () => {
    expect(testoFonte({ fonte: 'utenti', segnalazioni: 1 })).toBe('Da 1 segnalazione degli utenti');
    expect(testoFonte({ fonte: 'utenti', segnalazioni: 23 })).toBe('Da 23 segnalazioni degli utenti');
    expect(testoFonte({ fonte: 'misto', segnalazioni: 1 })).toBe('Da 1 segnalazione degli utenti e storico');
    expect(testoFonte({ fonte: 'misto', segnalazioni: 23 })).toBe('Da 23 segnalazioni degli utenti e storico');

    scegli('en');
    expect(testoFonte({ fonte: 'utenti', segnalazioni: 1 })).toBe('Based on 1 report from users');
    expect(testoFonte({ fonte: 'utenti', segnalazioni: 23 })).toBe('Based on 23 reports from users');
    expect(testoFonte({ fonte: 'misto', segnalazioni: 1 })).toBe('Based on 1 report from users and history');
    expect(testoFonte({ fonte: 'misto', segnalazioni: 23 })).toBe('Based on 23 reports from users and history');
  });
});

describe('testoLiveFonte', () => {
  it('returns null for Google live or missing live reports', () => {
    expect(testoLiveFonte(null)).toBeNull();
    expect(testoLiveFonte({ liveFonte: 'google', liveSegnalazioni: 0 })).toBeNull();
    expect(testoLiveFonte({ liveFonte: null, liveSegnalazioni: 0 })).toBeNull();
    expect(testoLiveFonte({ liveFonte: 'utenti', liveSegnalazioni: 0 })).toBeNull();
  });

  it('formats user live reports in Italian and English', () => {
    expect(testoLiveFonte({ liveFonte: 'utenti', liveSegnalazioni: 1 })).toBe('Adesso: 1 segnalazione negli ultimi 45 min');
    expect(testoLiveFonte({ liveFonte: 'utenti', liveSegnalazioni: 3 })).toBe('Adesso: 3 segnalazioni negli ultimi 45 min');

    scegli('en');
    expect(testoLiveFonte({ liveFonte: 'utenti', liveSegnalazioni: 1 })).toBe('Right now: 1 report in the last 45 min');
    expect(testoLiveFonte({ liveFonte: 'utenti', liveSegnalazioni: 3 })).toBe('Right now: 3 reports in the last 45 min');
  });
});
