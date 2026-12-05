import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MAPPA_ICONE, ICONE_NOVITA, risolviIcona } from './icone.js';

describe('icone registry and fallback resolution', () => {
  it('resolves known Lucide icon names to their component', () => {
    expect(risolviIcona('Trophy')).toBe(MAPPA_ICONE.Trophy);
    expect(risolviIcona('Bell')).toBe(MAPPA_ICONE.Bell);
    expect(risolviIcona('Dumbbell')).toBe(MAPPA_ICONE.Dumbbell);
  });

  it('falls back safely when a legacy emoji or unknown name is passed', () => {
    const emoji = String.fromCodePoint(0x1F514);
    expect(risolviIcona(emoji)).toBe(MAPPA_ICONE.Sparkles);
    expect(risolviIcona('UnknownIconName', 'Dumbbell')).toBe(MAPPA_ICONE.Dumbbell);
    expect(risolviIcona('')).toBe(MAPPA_ICONE.Sparkles);
    expect(risolviIcona(null, 'CircleDot')).toBe(MAPPA_ICONE.CircleDot);
    expect(risolviIcona(undefined, 'Award')).toBe(MAPPA_ICONE.Award);
  });

  it('registers every icon offered in the AdminNovita picker', () => {
    expect(ICONE_NOVITA.length).toBeGreaterThan(0);
    for (const nome of ICONE_NOVITA) {
      expect(Object.hasOwn(MAPPA_ICONE, nome)).toBe(true);
    }
  });

  it('resolves every icon referenced by backend/prisma/novita.json', () => {
    const storie = JSON.parse(
      readFileSync(new URL('../../../backend/prisma/novita.json', import.meta.url), 'utf8')
    );
    for (const s of storie) {
      if (s.icona) expect(Object.hasOwn(MAPPA_ICONE, s.icona), s.icona).toBe(true);
      for (const p of s.punti || []) {
        if (p.icona) expect(Object.hasOwn(MAPPA_ICONE, p.icona), p.icona).toBe(true);
      }
    }
  });
});
