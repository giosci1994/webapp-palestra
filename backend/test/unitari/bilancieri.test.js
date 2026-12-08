// Which barbell gets saved from what the app sends.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { leggiBilanciere, TIPI_BILANCIERE } from '../../src/utils/bilancieri.js';

describe('leggiBilanciere', () => {
  it('i tipi noti hanno il loro peso, qualunque peso arrivi', () => {
    assert.deepEqual(leggiBilanciere({ tipo: 'olimpico' }), { tipo: 'olimpico', peso: 20 });
    assert.deepEqual(leggiBilanciere({ tipo: 'olimpicoDonna', peso: 99 }), { tipo: 'olimpicoDonna', peso: 15 });
    assert.deepEqual(leggiBilanciere({ tipo: 'tecnico' }), { tipo: 'tecnico', peso: 10 });
    assert.deepEqual(leggiBilanciere({ tipo: 'ez' }), { tipo: 'ez', peso: 10 });
    assert.deepEqual(leggiBilanciere({ tipo: 'trapBar' }), { tipo: 'trapBar', peso: 25 });
  });

  it('«altro» vuole un peso da 1 a 50 kg, anche scritto come testo', () => {
    assert.deepEqual(leggiBilanciere({ tipo: 'altro', peso: 7.5 }), { tipo: 'altro', peso: 7.5 });
    assert.deepEqual(leggiBilanciere({ tipo: 'altro', peso: '12' }), { tipo: 'altro', peso: 12 });
    assert.deepEqual(leggiBilanciere({ tipo: 'altro', peso: 1 }), { tipo: 'altro', peso: 1 });
    assert.deepEqual(leggiBilanciere({ tipo: 'altro', peso: 50 }), { tipo: 'altro', peso: 50 });
    for (const peso of [undefined, null, '', 0, 0.9, 50.5, 'tanti', Infinity]) {
      assert.equal(leggiBilanciere({ tipo: 'altro', peso }), null, String(peso));
    }
  });

  it('un tipo sconosciuto o niente: null', () => {
    assert.equal(leggiBilanciere({ tipo: 'smith' }), null);
    assert.equal(leggiBilanciere({}), null);
    assert.equal(leggiBilanciere(), null);
  });

  it('i tipi sono gli stessi del frontend', () => {
    assert.deepEqual(TIPI_BILANCIERE, ['olimpico', 'olimpicoDonna', 'tecnico', 'ez', 'trapBar', 'altro']);
  });
});
