import { describe, it, expect } from 'vitest';
import { letteraRotazione, spostaScheda, schedeDaAggiungere, rotazioneValida } from './rotazione.js';

const [a, b, c] = ['Push', 'Pull', 'Legs'].map((titolo, i) => ({ id: i + 1, titolo }));

describe('rotation', () => {
  it('letters by position', () => {
    expect([0, 1, 2, 13].map(letteraRotazione)).toEqual(['A', 'B', 'C', 'N']);
  });

  it('moves a plan up and down, and stops at the ends', () => {
    expect(spostaScheda([a, b, c], 0, 1)).toEqual([b, a, c]);
    expect(spostaScheda([a, b, c], 2, -1)).toEqual([a, c, b]);
    expect(spostaScheda([a, b, c], 0, -1)).toEqual([a, b, c]);
    expect(spostaScheda([a, b, c], 2, 1)).toEqual([a, b, c]);
  });

  it('offers only the plans not chosen yet, by name', () => {
    expect(schedeDaAggiungere([a, b, c], [b])).toEqual([a, c]);
    expect(schedeDaAggiungere([a, b, c], [], ' PU ')).toEqual([a, b]);
  });

  it('needs a name and two plans', () => {
    expect(rotazioneValida('PPL', [a, b])).toBe(true);
    expect(rotazioneValida('  ', [a, b])).toBe(false);
    expect(rotazioneValida('PPL', [a])).toBe(false);
    expect(rotazioneValida('PPL', Array(15).fill(a))).toBe(false);
  });
});
