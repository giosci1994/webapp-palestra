// Toggleable app modules (Utente.moduliSpenti) and alignment with gamificationAttiva.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHIAVI_MODULI,
  elencoModuliValido,
  leggiModuliSpenti,
  serializzaModuliSpenti,
  moduliSpentiAllineati,
  allineaModuliEGamification
} from '../../src/utils/moduli.js';
import { ErroreValidazione } from '../../src/utils/errori.js';

describe('toggleable app modules validation and alignment', () => {
  it('lists the seven optional modules in canonical order', () => {
    assert.deepEqual(CHIAVI_MODULI, [
      'classifiche',
      'affluenza',
      'assistente',
      'chat',
      'pt',
      'pianificazione',
      'composizione'
    ]);
  });

  it('accepts null, arrays of known keys and JSON strings, deduplicated in canonical order', () => {
    assert.equal(elencoModuliValido(null), true);
    assert.equal(elencoModuliValido([]), true);
    assert.equal(elencoModuliValido('[]'), true);
    assert.equal(elencoModuliValido(['chat', 'affluenza', 'chat']), true);
    assert.equal(elencoModuliValido('["pianificazione","classifiche"]'), true);

    assert.deepEqual(leggiModuliSpenti(null), []);
    assert.deepEqual(leggiModuliSpenti(['chat', 'affluenza', 'chat']), ['affluenza', 'chat']);
    assert.equal(serializzaModuliSpenti([]), null);
    assert.equal(serializzaModuliSpenti(['chat', 'affluenza']), '["affluenza","chat"]');
  });

  it('refuses unknown module keys and non-list values', () => {
    const nonValidi = [
      ['sconosciuto'],
      ['chat', 'inventato'],
      '["modulo_finto"]',
      'abc',
      '{}',
      { chat: false },
      123,
      true,
      [1],
      [null]
    ];
    for (const valore of nonValidi) {
      assert.equal(elencoModuliValido(valore), false, JSON.stringify(valore));
      assert.throws(() => leggiModuliSpenti(valore), ErroreValidazione);
    }
  });

  it('keeps "classifiche" aligned with gamificationAttiva in both directions', () => {
    // Disabling "classifiche" via moduliSpenti turns gamificationAttiva off
    assert.deepEqual(
      allineaModuliEGamification({ moduliSpenti: ['affluenza', 'classifiche'] }),
      { moduliSpenti: '["classifiche","affluenza"]', gamificationAttiva: false }
    );

    // Re-enabling "classifiche" via moduliSpenti turns gamificationAttiva back on
    assert.deepEqual(
      allineaModuliEGamification({
        moduliSpenti: ['affluenza'],
        moduliSpentiAttuali: '["classifiche","affluenza"]',
        gamificationAttivaAttuale: false
      }),
      { moduliSpenti: '["affluenza"]', gamificationAttiva: true }
    );

    // Updating gamificationAttiva alone updates "classifiche" without losing other disabled modules
    assert.deepEqual(
      allineaModuliEGamification({
        gamificationAttiva: false,
        moduliSpentiAttuali: '["chat"]',
        gamificationAttivaAttuale: true
      }),
      { moduliSpenti: '["classifiche","chat"]', gamificationAttiva: false }
    );
    assert.deepEqual(
      allineaModuliEGamification({
        gamificationAttiva: true,
        moduliSpentiAttuali: '["classifiche","chat"]',
        gamificationAttivaAttuale: false
      }),
      { moduliSpenti: '["chat"]', gamificationAttiva: true }
    );
    assert.deepEqual(
      allineaModuliEGamification({
        gamificationAttiva: true,
        moduliSpentiAttuali: '["classifiche"]',
        gamificationAttivaAttuale: false
      }),
      { moduliSpenti: null, gamificationAttiva: true }
    );

    // Legacy or direct DB rows with gamificationAttiva = false and moduliSpenti = null align on read
    assert.equal(moduliSpentiAllineati({ gamificationAttiva: false, moduliSpenti: null }), '["classifiche"]');
    assert.equal(moduliSpentiAllineati({ gamificationAttiva: true, moduliSpenti: null }), null);
  });
});
