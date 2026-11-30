import { describe, it, expect } from 'vitest';
import {
  TIPI_CARICO,
  supportaCaricoConSegno,
  modalitaDaPeso,
  pesoDaModalita,
  pesoPerVolume,
  formattaCarico,
  formattaCaricoAsse
} from './carico.js';
import { traduci } from '../i18n/index.js';

describe('carico helpers', () => {
  it('esports TIPI_CARICO and recognizes signed-load exercise types', () => {
    expect(TIPI_CARICO).toEqual(['NORMALE', 'CORPO_LIBERO', 'ASSISTITO']);
    expect(supportaCaricoConSegno('CORPO_LIBERO')).toBe(true);
    expect(supportaCaricoConSegno('ASSISTITO')).toBe(true);
    expect(supportaCaricoConSegno('NORMALE')).toBe(false);
    expect(supportaCaricoConSegno({ tipoCarico: 'CORPO_LIBERO' })).toBe(true);
    expect(supportaCaricoConSegno({ tipoCarico: 'ASSISTITO' })).toBe(true);
    expect(supportaCaricoConSegno({ tipoCarico: 'NORMALE' })).toBe(false);
    expect(supportaCaricoConSegno(null)).toBe(false);
    expect(supportaCaricoConSegno({})).toBe(false);
  });

  it('derives UI load mode from weight and tipoCarico', () => {
    expect(modalitaDaPeso(15, 'CORPO_LIBERO')).toBe('aggiunto');
    expect(modalitaDaPeso(-20, 'ASSISTITO')).toBe('assistito');
    expect(modalitaDaPeso(0, 'CORPO_LIBERO')).toBe('corpo_libero');
    expect(modalitaDaPeso(null, 'CORPO_LIBERO')).toBe('corpo_libero');
    expect(modalitaDaPeso(null, 'ASSISTITO')).toBe('assistito');
    expect(modalitaDaPeso('', 'ASSISTITO')).toBe('assistito');
  });

  it('converts UI load mode and magnitude into signed load without -0', () => {
    expect(pesoDaModalita('corpo_libero', '15')).toBe(0);
    expect(pesoDaModalita('corpo_libero')).toBe(0);
    expect(pesoDaModalita('aggiunto', '15')).toBe(15);
    expect(pesoDaModalita('aggiunto', 12.5)).toBe(12.5);
    expect(pesoDaModalita('assistito', '20')).toBe(-20);
    expect(pesoDaModalita('assistito', '-20')).toBe(-20);
    expect(Object.is(pesoDaModalita('assistito', 0), 0)).toBe(true);
    expect(pesoDaModalita('aggiunto', '')).toBeNull();
    expect(pesoDaModalita('assistito', null)).toBeNull();
  });

  it('computes volume weight with and without user bodyweight', () => {
    expect(pesoPerVolume({ pesoEffettivo: 80, esercizio: { tipoCarico: 'NORMALE' } }, 75)).toBe(80);
    expect(pesoPerVolume({ pesoEffettivo: -10, esercizio: { tipoCarico: 'NORMALE' } }, 75)).toBe(0);
    expect(pesoPerVolume({ pesoEffettivo: 0, esercizio: { tipoCarico: 'CORPO_LIBERO' } }, 80)).toBe(80);
    expect(pesoPerVolume({ pesoEffettivo: 15, esercizio: { tipoCarico: 'CORPO_LIBERO' } }, 80)).toBe(95);
    expect(pesoPerVolume({ pesoEffettivo: -20, esercizio: { tipoCarico: 'ASSISTITO' } }, 80)).toBe(60);
    expect(pesoPerVolume({ pesoEffettivo: -90, esercizio: { tipoCarico: 'ASSISTITO' } }, 75)).toBe(0);
    expect(pesoPerVolume({ pesoEffettivo: 15, esercizio: { tipoCarico: 'CORPO_LIBERO' } }, null)).toBe(15);
    expect(pesoPerVolume({ pesoEffettivo: -20, esercizio: { tipoCarico: 'ASSISTITO' } }, null)).toBe(0);
  });

  it('formats signed and normal loads cleanly in Italian and for chart axes', () => {
    expect(formattaCarico(15, 'CORPO_LIBERO', traduci)).toBe('+15 kg');
    expect(formattaCarico(-20, 'ASSISTITO', traduci)).toBe('−20 kg');
    expect(formattaCarico(0, 'CORPO_LIBERO', traduci)).toBe(traduci('carico.corpoLibero'));
    expect(formattaCarico(80, 'NORMALE', traduci)).toBe('80 kg');
    expect(formattaCarico(0, 'NORMALE', traduci)).toBe('0 kg');

    expect(formattaCaricoAsse(10, 'CORPO_LIBERO')).toBe('+10 kg');
    expect(formattaCaricoAsse(0, 'CORPO_LIBERO')).toBe('0 kg');
    expect(formattaCaricoAsse(-20, 'ASSISTITO')).toBe('−20 kg');
    expect(formattaCaricoAsse(80, 'NORMALE')).toBe('80 kg');
  });
});
