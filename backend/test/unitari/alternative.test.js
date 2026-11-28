// Pure catalogue backup selector (`services/esercizi.service.js`: `alternativeDi`, `eCardio`).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { alternativeDi, eCardio, MAX_PROPOSTE_ALTERNATIVE } from '../../src/services/esercizi.service.js';

const ex = (id, altro = {}) => ({
  id,
  nome: `Exercise ${id}`,
  nomeIt: `Esercizio ${id}`,
  gruppoMuscoloPrimario: 'Petto',
  attrezzaturaRichiestaId: 10 + id,
  movementPattern: 'Horizontal Push',
  mechanics: 'Composto',
  forceType: 'Push',
  attrezzatura: { id: 10 + id, nome: `Attr ${id}`, categoria: 'MACCHINE' },
  ...altro
});

describe('eCardio', () => {
  it('recognises Cardio, Cardiovascolare and CARDIO equipment', () => {
    assert.equal(eCardio({ gruppoMuscoloPrimario: 'Cardio' }), true);
    assert.equal(eCardio({ gruppoMuscoloPrimario: 'Cardiovascolare' }), true);
    assert.equal(eCardio({ gruppoMuscoloPrimario: 'Gambe', attrezzatura: { categoria: 'CARDIO' } }), true);
    assert.equal(eCardio({ gruppoMuscoloPrimario: 'Petto', attrezzatura: { categoria: 'MACCHINE' } }), false);
  });
});

describe('alternativeDi', () => {
  it('filters by same primary muscle, excludes self, cardio and same equipment', () => {
    const origine = ex(1, { attrezzaturaRichiestaId: 1 });
    const candidati = [
      origine,
      ex(2, { attrezzaturaRichiestaId: 1 }), // same equipment
      ex(3, { gruppoMuscoloPrimario: 'Schiena', attrezzaturaRichiestaId: 2 }), // wrong muscle
      ex(4, { gruppoMuscoloPrimario: 'Cardio', attrezzaturaRichiestaId: 3 }), // cardio group
      ex(5, { attrezzaturaRichiestaId: 4, attrezzatura: { id: 4, nome: 'Bike', categoria: 'CARDIO' } }), // cardio equip
      ex(6, { attrezzaturaRichiestaId: 2 }), // valid
      ex(7, { attrezzaturaRichiestaId: null }) // bodyweight is different from equipment 1
    ];

    const risultato = alternativeDi(origine, candidati);
    assert.deepEqual(risultato.map(c => c.id), [6, 7]);
  });

  it('bodyweight target excludes other bodyweight exercises and keeps equipped ones', () => {
    const pushUp = ex(1, { attrezzaturaRichiestaId: null, attrezzatura: null });
    const candidati = [
      ex(2, { attrezzaturaRichiestaId: null, attrezzatura: null }),
      ex(3, { attrezzaturaRichiestaId: 5 })
    ];
    assert.deepEqual(alternativeDi(pushUp, candidati).map(c => c.id), [3]);
  });

  it('returns empty array when target exercise is cardio', () => {
    const corsa = ex(1, { gruppoMuscoloPrimario: 'Cardiovascolare', attrezzaturaRichiestaId: 1 });
    assert.deepEqual(alternativeDi(corsa, [ex(2, { gruppoMuscoloPrimario: 'Cardiovascolare', attrezzaturaRichiestaId: 2 })]), []);
    const bike = ex(3, { gruppoMuscoloPrimario: 'Quadricipiti', attrezzaturaRichiestaId: 9, attrezzatura: { id: 9, nome: 'Bike', categoria: 'CARDIO' } });
    assert.deepEqual(alternativeDi(bike, [ex(4, { gruppoMuscoloPrimario: 'Quadricipiti', attrezzaturaRichiestaId: 2 })]), []);
  });

  it('ranks movementPattern -> mechanics/forceType -> user context (preferiti, giaFatti, gym) deterministically', () => {
    const origine = ex(1, { attrezzaturaRichiestaId: 100 });
    const soloPalestra = ex(2, { movementPattern: 'Other', mechanics: 'Isolamento', forceType: 'Pull', attrezzaturaRichiestaId: 50 });
    const soloFatto = ex(3, { movementPattern: 'Other', mechanics: 'Isolamento', forceType: 'Pull' });
    const soloPreferito = ex(4, { movementPattern: 'Other', mechanics: 'Isolamento', forceType: 'Pull' });
    const meccanica = ex(5, { movementPattern: 'Other', mechanics: 'Composto', forceType: 'Pull' });
    const meccanicaEForza = ex(6, { movementPattern: 'Other', mechanics: 'Composto', forceType: 'Push' });
    const movimentoBase = ex(7, { movementPattern: 'Horizontal Push', mechanics: 'Isolamento', forceType: 'Pull' });
    const movimentoEMeccanica = ex(8, { movementPattern: 'Horizontal Push', mechanics: 'Composto', forceType: 'Pull' });
    const movimentoCompletoPreferito = ex(9, { movementPattern: 'Horizontal Push', mechanics: 'Composto', forceType: 'Push' });

    const risultato = alternativeDi(
      origine,
      [soloPalestra, soloFatto, soloPreferito, meccanica, meccanicaEForza, movimentoBase, movimentoEMeccanica, movimentoCompletoPreferito],
      {
        preferiti: new Set([soloPreferito.id, movimentoCompletoPreferito.id]),
        giaFatti: new Set([soloFatto.id]),
        attrezzaturePalestra: new Set([50])
      }
    );

    assert.deepEqual(risultato.map(c => c.id), [
      movimentoCompletoPreferito.id,
      movimentoEMeccanica.id,
      movimentoBase.id,
      meccanicaEForza.id,
      meccanica.id,
      soloPreferito.id,
      soloFatto.id,
      soloPalestra.id
    ]);
  });

  it('does not count null fields as matching movementPattern/mechanics/forceType and caps at 8', () => {
    const origine = ex(1, { attrezzaturaRichiestaId: 999, movementPattern: null, mechanics: null, forceType: null });
    const candidati = Array.from({ length: 12 }, (_, i) => ex(10 + i, {
      nome: `Alt ${String(12 - i).padStart(2, '0')}`,
      nomeIt: null,
      movementPattern: null,
      mechanics: null,
      forceType: null
    }));

    const risultato = alternativeDi(origine, candidati);
    assert.equal(risultato.length, MAX_PROPOSTE_ALTERNATIVE);
    assert.equal(risultato.length, 8);
    // Alphabetical ascending by displayed name ("Alt 01" .. "Alt 08")
    assert.deepEqual(risultato.map(c => c.nome), [
      'Alt 01', 'Alt 02', 'Alt 03', 'Alt 04', 'Alt 05', 'Alt 06', 'Alt 07', 'Alt 08'
    ]);
  });
});
