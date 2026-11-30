import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DATA_SFORZO_AFFIDABILE, stimaMassimale, isSerieDura } from '../../src/utils/massimali.js';

const DOPO_TAGLIO = new Date('2026-12-01T12:00:00.000Z');

describe('stimaMassimale', () => {
  it('uses classic Epley without effort, from 2 to 12 reps and rounded to half a kilo', () => {
    assert.deepEqual(stimaMassimale(100, 10), { peso: 133.5 });
    assert.deepEqual(stimaMassimale(80, 2), { peso: 85.5 });
    assert.equal(stimaMassimale(100, 1), null);
    assert.equal(stimaMassimale(100, 13), null);
    assert.equal(stimaMassimale(0, 10), null);
  });

  it('adds RIR to the reps after the reliable-effort cutoff', () => {
    assert.deepEqual(stimaMassimale(80, 8, { rpe: 8, data: DOPO_TAGLIO }), { peso: 106.5, daRpe: 8 });
    assert.deepEqual(stimaMassimale(80, 8, { rpe: 8, data: DATA_SFORZO_AFFIDABILE }), { peso: 106.5, daRpe: 8 });
    assert.deepEqual(stimaMassimale(100, 2, { rpe: 10, data: DOPO_TAGLIO }), { peso: 106.5, daRpe: 10 });
  });

  it('keeps classic Epley before the cutoff even when old sets contain RPE 7', () => {
    assert.deepEqual(stimaMassimale(80, 8, { rpe: 7, data: new Date('2026-11-29T23:59:59.000Z') }), { peso: 101.5 });
  });

  it('allows up to 15 possible reps with effort and rejects lighter estimates', () => {
    assert.deepEqual(stimaMassimale(100, 10, { rpe: 5, data: DOPO_TAGLIO }), { peso: 150, daRpe: 5 });
    assert.equal(stimaMassimale(100, 11, { rpe: 5, data: DOPO_TAGLIO }), null);
  });

  it('ignores missing or invalid effort and dates', () => {
    assert.deepEqual(stimaMassimale(100, 8, { rpe: null, data: DOPO_TAGLIO }), { peso: 126.5 });
    assert.deepEqual(stimaMassimale(100, 8, { rpe: 11, data: DOPO_TAGLIO }), { peso: 126.5 });
    assert.deepEqual(stimaMassimale(100, 8, { rpe: 8, data: new Date('invalid') }), { peso: 126.5 });
  });
});

describe('isSerieDura', () => {
  it('counts RPE 7+ (RIR 3 or less) and failure sets', () => {
    assert.equal(isSerieDura({ tipo: 'LAVORO', rpe: 7 }), true);
    assert.equal(isSerieDura({ tipo: 'LAVORO', rpe: 10 }), true);
    assert.equal(isSerieDura({ tipo: 'CEDIMENTO', rpe: null }), true);
  });

  it('does not count easier sets or missing effort', () => {
    assert.equal(isSerieDura({ tipo: 'LAVORO', rpe: 6 }), false);
    assert.equal(isSerieDura({ tipo: 'LAVORO', rpe: null }), false);
  });
});
