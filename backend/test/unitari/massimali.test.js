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
    assert.equal(stimaMassimale(80, 0, { rpe: 8, data: DOPO_TAGLIO }), null);
  });

  it('adds RIR to the reps after the reliable-effort cutoff', () => {
    assert.deepEqual(stimaMassimale(80, 8, { rpe: 8, data: DOPO_TAGLIO }), { peso: 106.5, daRpe: 8 });
    assert.deepEqual(stimaMassimale(80, 8, { rpe: 8, data: DATA_SFORZO_AFFIDABILE }), { peso: 106.5, daRpe: 8 });
    assert.deepEqual(stimaMassimale(100, 2, { rpe: 10, data: DOPO_TAGLIO }), { peso: 106.5, daRpe: 10 });
  });

  it('uses the 1 December cutoff and keeps classic Epley on all older sets', () => {
    assert.equal(DATA_SFORZO_AFFIDABILE.toISOString(), '2026-12-01T00:00:00.000Z');
    assert.deepEqual(stimaMassimale(80, 8, { rpe: 7, data: new Date('2026-11-29T23:59:59.000Z') }), { peso: 101.5 });
    assert.deepEqual(stimaMassimale(80, 8, { rpe: 8, data: new Date('2026-11-30T16:01:00.000Z') }), { peso: 101.5 });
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
  it('counts reliable RPE 7+ (RIR 3 or less) and failure sets', () => {
    assert.equal(isSerieDura({ tipo: 'LAVORO', rpe: 7 }, DOPO_TAGLIO), true);
    assert.equal(isSerieDura({ tipo: 'LAVORO', rpe: 10 }, DOPO_TAGLIO), true);
    assert.equal(isSerieDura({ tipo: 'CEDIMENTO', rpe: null }, DOPO_TAGLIO), true);
  });

  it('does not count easier, missing or pre-cutoff effort', () => {
    assert.equal(isSerieDura({ tipo: 'LAVORO', rpe: 6 }, DOPO_TAGLIO), false);
    assert.equal(isSerieDura({ tipo: 'LAVORO', rpe: null }, DOPO_TAGLIO), false);
    assert.equal(isSerieDura({ tipo: 'LAVORO', rpe: 10 }, new Date('2026-11-30T23:59:59.000Z')), false);
    assert.equal(isSerieDura({ tipo: 'CEDIMENTO', rpe: null }, new Date('2026-11-30T23:59:59.000Z')), false);
  });
});
