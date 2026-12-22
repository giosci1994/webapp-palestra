import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { letteraRotazione, prossimaScheda } from '../../src/services/rotazioni.service.js';

const schede = (...esercizi) => esercizi.map((n, i) => ({ id: i + 1, esercizi: n }));

describe('the next plan of a rotation', () => {
  it('the first one with nothing done, then the one after, and after the last the first again', () => {
    const abc = schede(3, 3, 3);
    assert.deepEqual([null, 1, 2, 3].map(id => prossimaScheda(abc, id).id), [1, 2, 3, 1]);
  });

  it('a plan with no exercises is skipped; with none left there is no next', () => {
    assert.equal(prossimaScheda(schede(3, 0, 3), 1).id, 3);
    assert.equal(prossimaScheda(schede(3, 0, 0), 1).id, 1);
    assert.equal(prossimaScheda(schede(0, 0), 1), null);
    assert.equal(prossimaScheda([], 1), null);
  });

  it('named with letters', () => {
    assert.deepEqual([0, 1, 13].map(letteraRotazione), ['A', 'B', 'N']);
  });
});
