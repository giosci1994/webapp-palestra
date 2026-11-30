// The effort scale a user can save on the account (Utente.scalaSforzo).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { leggiScalaSforzo, SCALE_SFORZO } from '../../src/utils/scalaSforzo.js';
import { ErroreValidazione } from '../../src/utils/errori.js';

describe('the effort scale saved on the account', () => {
  it('is rpe or rir', () => {
    assert.deepEqual(SCALE_SFORZO, ['rpe', 'rir']);
    assert.equal(leggiScalaSforzo('rpe'), 'rpe');
    assert.equal(leggiScalaSforzo('rir'), 'rir');
  });

  it('null or empty reset to null (default rpe)', () => {
    assert.deepEqual([null, ''].map(leggiScalaSforzo), [null, null]);
  });

  it('anything else is refused', () => {
    for (const valore of ['RIR', 'rpe10', 'borg', 1, {}]) {
      assert.throws(() => leggiScalaSforzo(valore), ErroreValidazione);
    }
  });
});
