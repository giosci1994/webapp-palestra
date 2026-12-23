import { describe, it, expect } from 'vitest';
import { dimensioniRidotte, pesoDataUrl, comprimi } from './riduciFoto.js';

const dataUrl = (byte, tipo = 'image/jpeg') => `data:${tipo};base64,${btoa('x'.repeat(byte))}`;

describe('dimensioniRidotte', () => {
  it('brings the longest side to the limit and keeps the proportions', () => {
    expect(dimensioniRidotte(3024, 4032, 1080)).toEqual({ larghezza: 810, altezza: 1080 });
    expect(dimensioniRidotte(4032, 3024, 1080)).toEqual({ larghezza: 1080, altezza: 810 });
  });
  it('never enlarges, and never gets to zero', () => {
    expect(dimensioniRidotte(600, 800, 1080)).toEqual({ larghezza: 600, altezza: 800 });
    expect(dimensioniRidotte(10000, 2, 1080)).toEqual({ larghezza: 1080, altezza: 1 });
  });
});

describe('pesoDataUrl', () => {
  it('is the size of the content, whatever the padding', () => {
    for (const byte of [1, 2, 3, 1000, 1001]) expect(pesoDataUrl(dataUrl(byte))).toBe(byte);
  });
});

describe('comprimi', () => {
  it('lowers the quality until the photo fits', () => {
    const provate = [];
    const esporta = q => { provate.push(q); return dataUrl(Math.round(q * 1000)); };
    expect(pesoDataUrl(comprimi(esporta, 700))).toBe(650);
    expect(provate).toEqual([0.85, 0.75, 0.65]);
  });
  it('is null when it never fits, or the browser does not write JPEGs', () => {
    expect(comprimi(() => dataUrl(5000), 700)).toBeNull();
    expect(comprimi(() => dataUrl(10, 'image/png'), 700)).toBeNull();
    // A canvas too large for the browser exports "data:,"
    expect(comprimi(() => 'data:,', 700)).toBeNull();
  });
});
