// Editing a past workout: timed sets keep their seconds, per-side sets their mark.
import { describe, it, expect, beforeEach } from 'vitest';
import { gruppiDaSessione, erroreSerie, serieDaInviare, impronta } from './modificaAllenamento.js';
import { traduci, scegli } from '../i18n/index.js';

beforeEach(() => scegli('it'));

const sessione = () => ({
  esercizi: [
    { esercizio: { id: 1, nome: 'Plank', nomeIt: 'Plank', tipoCarico: 'NORMALE' },
      serie: [{ id: 11, tipo: 'LAVORO', pesoEffettivo: 10, repEffettive: 0, secondiEffettivi: 45 }] },
    { esercizio: { id: 2, nome: 'Lunges', nomeIt: 'Affondi', tipoCarico: 'NORMALE' },
      serie: [{ id: 12, tipo: 'LAVORO', pesoEffettivo: 12, repEffettive: 10, perLato: true }] },
    { esercizio: { id: 3, nome: 'Bench Press', nomeIt: 'Panca', tipoCarico: 'NORMALE' },
      serie: [{ id: 13, tipo: 'LAVORO', pesoEffettivo: 80, repEffettive: 8 }] }
  ]
});

describe('gruppiDaSessione', () => {
  it('knows which exercises are timed and which sets are per side', () => {
    const [plank, affondi, panca] = gruppiDaSessione(sessione());
    expect([plank.aTempo, affondi.aTempo, panca.aTempo]).toEqual([true, false, false]);
    expect(plank.serie[0]).toMatchObject({ secondi: '45', peso: '10' });
    expect(affondi.serie[0].perLato).toBe(true);
    expect(panca.serie[0]).toMatchObject({ secondi: '', perLato: false });
  });
});

describe('serieDaInviare', () => {
  it('sends the seconds with no reps for a timed set, the per-side mark for the others', () => {
    const inviate = serieDaInviare(gruppiDaSessione(sessione()));
    expect(inviate[0]).toMatchObject({ id: 11, pesoEffettivo: 10, secondiEffettivi: 45, repEffettive: 0 });
    expect(inviate[0]).not.toHaveProperty('perLato');
    expect(inviate[1]).toMatchObject({ id: 12, repEffettive: 10, perLato: true });
    expect(inviate[2]).toMatchObject({ id: 13, repEffettive: 8, perLato: false });
    expect(inviate[2]).not.toHaveProperty('secondiEffettivi');
  });
});

describe('erroreSerie', () => {
  it('a timed set needs whole seconds from 1 to 3600', () => {
    const gruppi = gruppiDaSessione(sessione());
    expect(erroreSerie(gruppi, traduci)).toBeNull();
    gruppi[0].serie[0].secondi = '';
    expect(erroreSerie(gruppi, traduci)).toMatch(/secondi/);
    gruppi[0].serie[0].secondi = '3601';
    expect(erroreSerie(gruppi, traduci)).toMatch(/3600/);
    gruppi[0].serie[0].secondi = '12.5';
    expect(erroreSerie(gruppi, traduci)).toMatch(/3600/);
  });
});

describe('impronta', () => {
  it('changes when the seconds change', () => {
    const prima = gruppiDaSessione(sessione());
    const dopo = gruppiDaSessione(sessione());
    dopo[0].serie[0].secondi = '50';
    expect(impronta(prima)).not.toBe(impronta(dopo));
    expect(impronta(prima)).toBe(impronta(gruppiDaSessione(sessione())));
  });
});
