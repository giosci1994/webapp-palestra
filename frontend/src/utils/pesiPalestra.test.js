import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { dischiDi, manubriPer, manubrioSopra, manubrioSotto, manubrioVicino, leggiPesi, unisciPesi } from './pesiPalestra.js';
import { dischiPerLato } from './dischi.js';
import { incrementoPer, propostaCarico, propostaAggiustamentoSessione } from './progressione.js';
import { rampaRiscaldamento, pesoDrop } from './tipiSerie.js';
import { scegli } from '../i18n/index.js';

beforeEach(() => scegli('it'));
afterEach(() => scegli('it'));

const MANUBRI = [12, 14, 16, 17.5, 20, 22, 24];
const con = (nome, categoria = 'PESI_LIBERI') => ({ attrezzatura: { nome, categoria } });
const PALESTRA = { dischiKg: [5, 20, 10, 15], manubriKg: MANUBRI };

/** `volte` sessions, all sets at `peso` with `rip` reps */
const sedute = (peso, rip, volte = 1) => Array.from({ length: volte }, () => ({
  data: '2026-10-01', serie: [1, 2, 3].map(() => ({ pesoEffettivo: peso, repEffettive: rip }))
}));
const proposta = (storico, altro = {}) =>
  propostaCarico({ storico, serieTarget: 3, repTarget: '8-12', incremento: 2, manubri: MANUBRI, ...altro });

describe('the lists of the gym', () => {
  it('none when empty, missing or without a gym', () => {
    for (const palestra of [null, undefined, {}, { dischiKg: [], manubriKg: [] }]) {
      expect(dischiDi(palestra)).toBeNull();
      expect(manubriPer(con('Manubri (Set)'), palestra)).toBeNull();
    }
  });

  it('plates heaviest first; dumbbells lightest first, only for an exercise with dumbbells', () => {
    expect(dischiDi(PALESTRA)).toEqual([20, 15, 10, 5]);
    expect(manubriPer(con('Manubri (Set)'), { manubriKg: [14, 12] })).toEqual([12, 14]);
    expect(manubriPer(con('Bilanciere Olimpico'), PALESTRA)).toBeNull();
    expect(manubriPer(con('Kettlebell'), PALESTRA)).toBeNull();
  });

  it('the dumbbells around a weight', () => {
    expect([manubrioSopra(MANUBRI, 16), manubrioSopra(MANUBRI, 22.5), manubrioSopra(MANUBRI, 24)]).toEqual([17.5, 24, null]);
    expect([manubrioSotto(MANUBRI, 20), manubrioSotto(MANUBRI, 22.5), manubrioSotto(MANUBRI, 12)]).toEqual([17.5, 22, null]);
    expect([manubrioVicino(MANUBRI, 22.5), manubrioVicino(MANUBRI, 23), manubrioVicino(MANUBRI, 5)]).toEqual([22, 22, 12]);
  });
});

describe('the weights the admin writes', () => {
  it('one or more, with a comma or a dot', () => {
    expect(leggiPesi('12 14;17,5  2.5', 50)).toEqual([12, 14, 17.5, 2.5]);
    expect(leggiPesi('  ', 50)).toEqual([]);
  });

  it('null if one is not a valid weight', () => {
    for (const testo of ['abc', '0', '-5', '51', '1,255', '10 x', '10,5,2']) expect(leggiPesi(testo, 50), testo).toBeNull();
  });

  it('together without duplicates and in order', () => {
    expect(unisciPesi([20, 10], [2.5, 10])).toEqual([2.5, 10, 20]);
  });
});

describe('the plates on the bar', () => {
  it('only those of the gym, and what is missing', () => {
    expect(dischiPerLato(100, 20, [20, 15, 10, 5])).toEqual({ perLato: [20, 20], mancano: 0 });
    expect(dischiPerLato(62.5, 20, [20, 15, 10, 5])).toEqual({ perLato: [20], mancano: 2.5 });
    expect(dischiPerLato(25, 20, [20, 10])).toEqual({ perLato: [], mancano: 5 });
  });

  it('finds the plates that reach the weight even when the heaviest one does not lead there', () => {
    expect(dischiPerLato(80, 20, [20, 15])).toEqual({ perLato: [15, 15], mancano: 0 });
    expect(dischiPerLato(80, 20, [25, 20, 10])).toEqual({ perLato: [20, 10], mancano: 0 });
  });

  it('never more than the weight, whatever the plates', () => {
    for (const dischi of [[20, 15], [25, 7.5, 2.27], [0.01], [50]]) {
      for (let totale = 21; totale <= 200; totale += 6.5) {
        const { perLato, mancano } = dischiPerLato(totale, 20, dischi);
        expect(20 + 2 * perLato.reduce((s, d) => s + d, 0) + mancano).toBeCloseTo(totale, 2);
        expect(mancano).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('half a hundredth does not go over the weight', () => {
    expect(dischiPerLato(22.49, 20, [20, 10, 5, 1.25])).toEqual({ perLato: [], mancano: 2.49 });
    expect(dischiPerLato(59.99, 20, [20, 10, 5]).perLato).toEqual([10, 5]);
  });

  it('without a list, as before', () => {
    expect(dischiPerLato(62.5, 20, null)).toEqual({ perLato: [20, 1.25], mancano: 0 });
  });
});

describe('the step', () => {
  it('for a barbell, the gym\'s lightest plate on each side', () => {
    expect(incrementoPer(con('Bilanciere Olimpico'), PALESTRA)).toBe(10);
    expect(incrementoPer(con('Bilanciere Olimpico'), { dischiKg: [20, 0.5] })).toBe(1);
  });

  it('the other equipment does not depend on the plates; an empty list is as before', () => {
    expect(incrementoPer(con('Lat Machine', 'MACCHINE'), PALESTRA)).toBe(5);
    expect(incrementoPer(con('Kettlebell'), PALESTRA)).toBe(4);
    expect(incrementoPer(con('Bilanciere Olimpico'), { dischiKg: [] })).toBe(2.5);
    expect(incrementoPer(con('Manubri (Set)'), { manubriKg: [] })).toBe(2);
  });
});

describe('the weight proposed with the gym\'s dumbbells', () => {
  it('goes up to the next one there is, and says by how much', () => {
    const p = proposta(sedute(16, 12));
    expect(p).toMatchObject({ peso: 17.5, esito: 'sali' });
    expect(p.motivo).toContain('si sale di 1,5 kg');
    expect(proposta(sedute(22.5, 12))).toMatchObject({ peso: 24, esito: 'sali' });
    expect(proposta(sedute(16, 8), { regola: 'LINEARE' })).toMatchObject({ peso: 17.5, esito: 'sali' });
  });

  it('with the heaviest one, stays there and aims for more reps', () => {
    for (const altro of [{}, { regola: 'LINEARE' }]) {
      const p = proposta(sedute(24, 12), altro);
      expect(p).toMatchObject({ peso: 24, esito: 'resta' });
      expect(p.motivo).toContain('più pesante della tua palestra è 24 kg');
    }
    expect(proposta(sedute(30, 12))).toMatchObject({ peso: 24, esito: 'resta' });
  });

  it('triple rule: at the heaviest one the sets stay those reached', () => {
    const cinque = [{ data: '2026-10-01', serie: Array.from({ length: 5 }, () => ({ pesoEffettivo: 24, repEffettive: 12 })) }];
    expect(proposta(cinque, { regola: 'TRIPLA', serieMax: 5 })).toMatchObject({ peso: 24, serie: 5, esito: 'resta' });
  });

  it('same weight as last time: the closest one, and it says so only if it changes', () => {
    const cambiato = proposta(sedute(22.5, 10));
    expect(cambiato).toMatchObject({ peso: 22, esito: 'resta' });
    expect(cambiato.motivo).toContain('usa il manubrio da 22 kg');
    const uguale = proposta(sedute(22, 10));
    expect(uguale.peso).toBe(22);
    expect(uguale.motivo).not.toContain('quel peso non c');
  });

  it('a deload goes down to one there is', () => {
    const p = proposta(sedute(24, 6, 3));
    expect(p).toMatchObject({ peso: 20, esito: 'scarico' });
    expect(p.motivo).toContain('passa al manubrio successivo, fino a tornare a 24 kg');
    const vicino = proposta(sedute(14, 6, 3));
    expect(vicino).toMatchObject({ peso: 12, esito: 'scarico' });
    expect(vicino.motivo).toContain('Torni a 14 kg');
  });

  it('a weight the gym does not have: never a heavier one, and no "back to" today\'s weight', () => {
    expect(proposta(sedute(22, 6), { manubri: [12, 30] })).toMatchObject({ peso: 12, esito: 'resta' });
    for (const [manubri, peso, oggi] of [[[20, 25], 22.5, 20], [[30, 35, 40], 50, 40], [[12], 20, 12], [[12, 30], 22, 12]]) {
      const p = proposta(sedute(peso, 6, 3), { manubri });
      expect(p).toMatchObject({ peso: oggi, esito: 'scarico' });
      expect(p.motivo).not.toMatch(/Torni a|tornare a/);
    }
    expect(proposta(sedute(22.5, 6, 3)).motivo).toContain('Torni a 22 kg');
  });

  it('no deload with the lightest one: there is nothing below', () => {
    expect(proposta(sedute(12, 6, 3))).toMatchObject({ peso: 12, esito: 'resta' });
  });

  it('timed rule: ballast up, at the heaviest, and down to none', () => {
    const tempo = (peso, secondi, volte = 1) => propostaCarico({
      storico: Array.from({ length: volte }, () => ({ data: '2026-10-01', serie: [1, 2, 3].map(() => ({ pesoEffettivo: peso, repEffettive: 0, secondiEffettivi: secondi })) })),
      serieTarget: 3, secondiTarget: '30-60', regola: 'TEMPO', incremento: 2, manubri: MANUBRI
    });
    expect(tempo(0, 60)).toMatchObject({ peso: 12, secondi: 30, esito: 'sali' });
    expect(tempo(24, 60)).toMatchObject({ peso: 24, secondi: 60, esito: 'resta' });
    expect(tempo(12, 20, 3)).toMatchObject({ peso: 0, secondi: 30, esito: 'scarico' });
    expect(tempo(13, 20, 3)).toMatchObject({ peso: 12, esito: 'scarico' });
    expect(tempo(0, 40)).toMatchObject({ peso: 0, esito: 'sali' });
  });

  it('without a list, the fixed step', () => {
    expect(proposta(sedute(16, 12), { manubri: null })).toMatchObject({ peso: 18, esito: 'sali' });
  });
});

describe('the other suggested weights', () => {
  it('during the session: the next one, and nothing past the ends', () => {
    const duro = (peso, tipoCarico) => propostaAggiustamentoSessione({ peso, rpeFatto: 10, rpeTarget: 7, incremento: 2, manubri: MANUBRI, tipoCarico });
    const leggero = peso => propostaAggiustamentoSessione({ peso, rpeFatto: 5, rpeTarget: 8, incremento: 2, manubri: MANUBRI });
    expect(duro(17.5)).toMatchObject({ peso: 16, delta: -1.5 });
    expect(leggero(17.5)).toMatchObject({ peso: 20, delta: 2.5 });
    expect(duro(12)).toBeNull();
    expect(leggero(24)).toBeNull();
    expect(duro(12, 'CORPO_LIBERO')).toMatchObject({ peso: 0 });
    expect(duro(-10, 'ASSISTITO')).toMatchObject({ peso: -12 });
  });

  it('warm-up: only dumbbells there are, without duplicates, below the working weight', () => {
    expect(rampaRiscaldamento(24, { incremento: 2, manubri: MANUBRI })).toEqual([{ peso: 12, rep: 10 }, { peso: 14, rep: 5 }, { peso: 20, rep: 3 }]);
    expect(rampaRiscaldamento(12, { incremento: 2, manubri: MANUBRI })).toEqual([]);
  });

  it('drop: a lighter dumbbell, or none', () => {
    expect(pesoDrop(20, 2, MANUBRI)).toBe(16);
    expect(pesoDrop(14, 2, MANUBRI)).toBe(12);
    expect(pesoDrop(12, 2, MANUBRI)).toBeNull();
  });
});
