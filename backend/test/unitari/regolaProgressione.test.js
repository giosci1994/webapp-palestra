// The progression rule of a plan entry: what is refused and what is stored.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { erroreRegolaProgressione, campiRegolaProgressione } from '../../src/utils/regolaProgressione.js';

describe('erroreRegolaProgressione', () => {
  it('no rule, or the double one, is always fine', () => {
    assert.equal(erroreRegolaProgressione({}), null);
    assert.equal(erroreRegolaProgressione({ regolaProgressione: null, misura: 'TEMPO' }), null);
    assert.equal(erroreRegolaProgressione({ regolaProgressione: 'DOPPIA', misura: 'TEMPO' }), null);
  });

  it('the timed rule needs a timed exercise; linear and triple need one by reps', () => {
    assert.equal(erroreRegolaProgressione({ regolaProgressione: 'TEMPO', misura: 'TEMPO' }), null);
    assert.equal(erroreRegolaProgressione({ regolaProgressione: 'TEMPO', misura: 'RIPETIZIONI' }), 'schedeSchema.regolaTempoSoloATempo');
    assert.equal(erroreRegolaProgressione({ regolaProgressione: 'TEMPO' }), 'schedeSchema.regolaTempoSoloATempo');
    assert.equal(erroreRegolaProgressione({ regolaProgressione: 'LINEARE', misura: 'TEMPO' }), 'schedeSchema.regolaSoloARipetizioni');
    assert.equal(erroreRegolaProgressione({ regolaProgressione: 'TRIPLA', misura: 'TEMPO', serieMax: 9 }), 'schedeSchema.regolaSoloARipetizioni');
  });

  it('the triple rule needs serieMax above the sets, 3 when there are none', () => {
    assert.equal(erroreRegolaProgressione({ regolaProgressione: 'TRIPLA', serieTarget: 3, serieMax: 4 }), null);
    assert.equal(erroreRegolaProgressione({ regolaProgressione: 'TRIPLA', serieMax: '5' }), null);
    for (const voce of [{ serieMax: 3 }, { serieTarget: 4, serieMax: 4 }, { serieTarget: 5, serieMax: 2 }, { serieMax: null }, {}]) {
      assert.equal(erroreRegolaProgressione({ regolaProgressione: 'TRIPLA', ...voce }), 'schedeSchema.serieMaxNonValide', JSON.stringify(voce));
    }
  });
});

describe('campiRegolaProgressione', () => {
  it('stores null for the double rule and serieMax only for the triple one', () => {
    assert.deepEqual(campiRegolaProgressione({}), { regolaProgressione: null, serieMax: null });
    assert.deepEqual(campiRegolaProgressione({ regolaProgressione: 'DOPPIA', serieMax: 5 }), { regolaProgressione: null, serieMax: null });
    assert.deepEqual(campiRegolaProgressione({ regolaProgressione: 'LINEARE', serieMax: 5 }), { regolaProgressione: 'LINEARE', serieMax: null });
    assert.deepEqual(campiRegolaProgressione({ regolaProgressione: 'TRIPLA', serieTarget: 3, serieMax: '5' }), { regolaProgressione: 'TRIPLA', serieMax: 5 });
    assert.deepEqual(campiRegolaProgressione({ regolaProgressione: 'TEMPO', misura: 'TEMPO' }), { regolaProgressione: 'TEMPO', serieMax: null });
  });

  it('drops a rule the entry cannot follow instead of storing it broken', () => {
    assert.deepEqual(campiRegolaProgressione({ regolaProgressione: 'TEMPO', misura: 'RIPETIZIONI' }), { regolaProgressione: null, serieMax: null });
    assert.deepEqual(campiRegolaProgressione({ regolaProgressione: 'LINEARE', misura: 'TEMPO' }), { regolaProgressione: null, serieMax: null });
    assert.deepEqual(campiRegolaProgressione({ regolaProgressione: 'TRIPLA', serieTarget: 5, serieMax: 5 }), { regolaProgressione: null, serieMax: null });
  });
});
