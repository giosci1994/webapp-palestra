import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { statoRecupero, gradinoAllenamento, SCALA_ALLENAMENTO, RIPETIZIONI_MASSIME, TITOLO_MASSIMO, NOTE_MASSIME, TESTO_LIBERO_MASSIMO, BIO_MASSIMA, MESSAGGIO_AI_MASSIMO } from './costanti.js';

describe('statoRecupero', () => {
  const adesso = new Date('2026-10-10T12:00:00Z').getTime();
  const oreFa = ore => new Date(adesso - ore * 3600 * 1000).toISOString();

  it('un muscolo mai allenato non ha stato', () => {
    expect(statoRecupero(null, null, adesso)).toBeNull();
  });

  it("e' in recupero per 48 ore dopo un lavoro diretto", () => {
    expect(statoRecupero(oreFa(10), oreFa(10), adesso)).toBe('recupero');
    expect(statoRecupero(oreFa(47), oreFa(47), adesso)).toBe('recupero');
    expect(statoRecupero(oreFa(49), oreFa(49), adesso)).toBe('pronto');
  });

  it("il lavoro da muscolo secondario non lo mette in recupero, ma basta a non trascurarlo", () => {
    // Yesterday only as a secondary muscle, as a primary one a month ago
    expect(statoRecupero(oreFa(24), oreFa(30 * 24), adesso)).toBe('pronto');
    expect(statoRecupero(oreFa(24), null, adesso)).toBe('pronto');
  });

  it("dopo 14 giorni senza lavoro e' trascurato", () => {
    expect(statoRecupero(oreFa(14 * 24), oreFa(14 * 24), adesso)).toBe('pronto');
    expect(statoRecupero(oreFa(15 * 24), oreFa(15 * 24), adesso)).toBe('trascurato');
  });
});

describe('gradinoAllenamento', () => {
  const ultimo = SCALA_ALLENAMENTO.length;

  it('zero serie, o nessun massimo, vuol dire mai allenato', () => {
    expect(gradinoAllenamento(0, 20)).toBe(0);
    expect(gradinoAllenamento(5, 0)).toBe(0);
    expect(gradinoAllenamento(undefined, 20)).toBe(0);
  });

  it('anche una sola serie conta come primo gradino', () => {
    expect(gradinoAllenamento(1, 100)).toBe(1);
  });

  it("il muscolo piu' allenato sta in cima, e non la supera mai", () => {
    expect(gradinoAllenamento(20, 20)).toBe(ultimo);
    expect(gradinoAllenamento(30, 20)).toBe(ultimo);
  });

  it('in mezzo sale per gradini proporzionali', () => {
    expect(gradinoAllenamento(10, 20)).toBe(Math.ceil(ultimo / 2));
  });
});

describe('RIPETIZIONI_MASSIME', () => {
  it('is the same limit the server checks', () => {
    const schema = readFileSync(new URL('../../../backend/src/validators/schede.schema.js', import.meta.url), 'utf8');
    expect(schema).toMatch(new RegExp(`export const RIPETIZIONI_MASSIME = ${RIPETIZIONI_MASSIME};`));
  });
});

describe('TITOLO_MASSIMO', () => {
  it('is the same limit the server checks', () => {
    const schema = readFileSync(new URL('../../../backend/src/validators/schede.schema.js', import.meta.url), 'utf8');
    expect(schema).toMatch(new RegExp(`export const TITOLO_MASSIMO = ${TITOLO_MASSIMO};`));
  });
});

describe('NOTE_MASSIME', () => {
  it('is the same limit the server checks', () => {
    const schema = readFileSync(new URL('../../../backend/src/validators/schede.schema.js', import.meta.url), 'utf8');
    expect(schema).toMatch(new RegExp(`export const NOTE_MASSIME = ${NOTE_MASSIME};`));
  });
});

describe('TESTO_LIBERO_MASSIMO', () => {
  it('is the same limit the server checks', () => {
    const validazione = readFileSync(new URL('../../../backend/src/middleware/validazione.js', import.meta.url), 'utf8');
    expect(validazione).toMatch(new RegExp(`export const TESTO_LIBERO_MASSIMO = ${TESTO_LIBERO_MASSIMO};`));
  });
});

describe('BIO_MASSIMA', () => {
  it('is the same limit the server checks', () => {
    const schema = readFileSync(new URL('../../../backend/src/validators/utenti.schema.js', import.meta.url), 'utf8');
    expect(schema).toMatch(new RegExp(`export const BIO_MASSIMA = ${BIO_MASSIMA};`));
  });
});

describe('MESSAGGIO_AI_MASSIMO', () => {
  it('is the same limit the server checks', () => {
    const servizio = readFileSync(new URL('../../../backend/src/services/assistente.service.js', import.meta.url), 'utf8');
    expect(servizio).toMatch(new RegExp(`export const MESSAGGIO_AI_MASSIMO = ${MESSAGGIO_AI_MASSIMO};`));
  });
});
