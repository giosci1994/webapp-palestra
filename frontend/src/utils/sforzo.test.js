import { describe, it, expect } from 'vitest';
import {
  OPZIONI_RIR,
  usaRir,
  scalaDi,
  rpeInRir,
  rirInRpe,
  formattaRir,
  formattaSforzo,
  chiaveEtichettaSforzo,
  valoreSelectSforzo,
  statoRispettoTarget,
  formattaObiettivoSforzo,
  sforzoInScala,
  formattaMediaSforzo,
  DATA_SFORZO_AFFIDABILE
} from './sforzo.js';
import { DATA_SFORZO_AFFIDABILE as DATA_SFORZO_BACKEND } from '../../../backend/src/utils/massimali.js';

describe('effort scale helpers (RPE / RIR)', () => {
  it('shares the exact reliable-effort cutoff with the backend', () => {
    expect(DATA_SFORZO_AFFIDABILE.getTime()).toBe(DATA_SFORZO_BACKEND.getTime());
  });

  it('detects user effort scale preference (null and "rpe" default to RPE)', () => {
    expect(usaRir(null)).toBe(false);
    expect(usaRir(undefined)).toBe(false);
    expect(usaRir({})).toBe(false);
    expect(usaRir({ scalaSforzo: null })).toBe(false);
    expect(usaRir({ scalaSforzo: 'rpe' })).toBe(false);
    expect(usaRir({ scalaSforzo: 'rir' })).toBe(true);
    expect(scalaDi({ scalaSforzo: 'rir' })).toBe('rir');
    expect(scalaDi({ scalaSforzo: null })).toBe('rpe');
  });

  it('converts RPE 1..10 to RIR 0..5 with <= 5 clamped to 5 and null preserved', () => {
    expect(rpeInRir(10)).toBe(0);
    expect(rpeInRir(9)).toBe(1);
    expect(rpeInRir(8)).toBe(2);
    expect(rpeInRir(7)).toBe(3);
    expect(rpeInRir(6)).toBe(4);
    expect(rpeInRir(5)).toBe(5);
    expect(rpeInRir(3)).toBe(5);
    expect(rpeInRir(1)).toBe(5);
    expect(rpeInRir(12)).toBe(0);
    expect(rpeInRir(null)).toBeNull();
    expect(rpeInRir(undefined)).toBeNull();
    expect(rpeInRir('')).toBeNull();
  });

  it('converts RIR 0..5 to RPE 10..5 and round-trips 5..10', () => {
    expect(OPZIONI_RIR).toEqual([0, 1, 2, 3, 4, 5]);
    expect(rirInRpe(0)).toBe(10);
    expect(rirInRpe(1)).toBe(9);
    expect(rirInRpe(2)).toBe(8);
    expect(rirInRpe(3)).toBe(7);
    expect(rirInRpe(4)).toBe(6);
    expect(rirInRpe(5)).toBe(5);
    expect(rirInRpe(-1)).toBe(10);
    expect(rirInRpe(8)).toBe(5);
    expect(rirInRpe(null)).toBeNull();

    for (let rpe = 5; rpe <= 10; rpe += 1) {
      expect(rirInRpe(rpeInRir(rpe))).toBe(rpe);
    }
  });

  it('formats effort values for display in RPE and RIR', () => {
    expect(formattaRir(0)).toBe('0');
    expect(formattaRir(5)).toBe('5+');
    expect(formattaSforzo(10, 'rir')).toBe('0');
    expect(formattaSforzo(8, 'rir')).toBe('2');
    expect(formattaSforzo(5, 'rir')).toBe('5+');
    expect(formattaSforzo(2, 'rir')).toBe('5+');
    expect(formattaSforzo(null, 'rir')).toBe('—');
    expect(formattaSforzo(8, 'rpe')).toBe('8');
    expect(formattaSforzo(2, 'rpe')).toBe('2');
    expect(formattaSforzo(null, 'rpe')).toBe('—');
  });

  it('returns i18n description keys for RPE and RIR', () => {
    expect(chiaveEtichettaSforzo(10, 'rir')).toBe('costanti.rir.0');
    expect(chiaveEtichettaSforzo(8, 'rir')).toBe('costanti.rir.2');
    expect(chiaveEtichettaSforzo(5, 'rir')).toBe('costanti.rir.5');
    expect(chiaveEtichettaSforzo(3, 'rir')).toBe('costanti.rir.5');
    expect(chiaveEtichettaSforzo(8, 'rpe')).toBe('costanti.rpe.8');
    expect(chiaveEtichettaSforzo(1, 'rpe')).toBe('costanti.rpe.1');
    expect(chiaveEtichettaSforzo(null, 'rir')).toBeNull();
  });

  it('maps old RPE <= 5 to option "5" in RIR select without touching RPE mode', () => {
    expect(valoreSelectSforzo('3', 'rir')).toBe('5');
    expect(valoreSelectSforzo('5', 'rir')).toBe('5');
    expect(valoreSelectSforzo('8', 'rir')).toBe('8');
    expect(valoreSelectSforzo('', 'rir')).toBe('');
    expect(valoreSelectSforzo('3', 'rpe')).toBe('3');
  });

  it('compares logged effort with target RPE', () => {
    expect(statoRispettoTarget(8, 8)).toBe('in_linea');
    expect(statoRispettoTarget(9, 8)).toBe('in_linea');
    expect(statoRispettoTarget(7, 8)).toBe('in_linea');
    expect(statoRispettoTarget(10, 8)).toBe('duro');
    expect(statoRispettoTarget(6, 8)).toBe('leggero');
    expect(statoRispettoTarget(null, 8)).toBeNull();
    expect(statoRispettoTarget(8, null)).toBeNull();
    expect(statoRispettoTarget('', 8)).toBeNull();
  });

  it('converts and formats mean effort without losing decimal RIR values', () => {
    expect(sforzoInScala(8.4, 'rir')).toBe(1.6);
    expect(sforzoInScala(8.4, 'rpe')).toBe(8.4);
    expect(sforzoInScala(4, 'rir')).toBe(5);
    expect(sforzoInScala(null, 'rir')).toBeNull();
    expect(formattaMediaSforzo(8, 'rir')).toBe('RIR 2');
    expect(formattaMediaSforzo(8, 'rpe')).toBe('RPE 8');
    expect(formattaMediaSforzo(null, 'rpe')).toBeNull();
  });

  it('formats effort target with scale label in RPE or RIR', () => {
    expect(formattaObiettivoSforzo(8, 'rir')).toBe('RIR 2');
    expect(formattaObiettivoSforzo(10, 'rir')).toBe('RIR 0');
    expect(formattaObiettivoSforzo(4, 'rir')).toBe('RIR 5+');
    expect(formattaObiettivoSforzo(8, 'rpe')).toBe('RPE 8');
    expect(formattaObiettivoSforzo(null, 'rir')).toBeNull();
    expect(formattaObiettivoSforzo(undefined, 'rpe')).toBeNull();
  });
});
