// Load types, signed volume calculation and catalog classification
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TIPI_CARICO,
  leggiTipoCarico,
  supportaCaricoConSegno,
  pesoPerVolume,
  tipoCaricoCatalogo
} from '../../src/utils/carico.js';
import { ErroreValidazione } from '../../src/utils/errori.js';
import { conLingua } from '../../src/i18n/index.js';

describe('TIPI_CARICO and leggiTipoCarico', () => {
  it('accepts NORMALE, CORPO_LIBERO, ASSISTITO and defaults empty to NORMALE', () => {
    assert.deepEqual(TIPI_CARICO, ['NORMALE', 'CORPO_LIBERO', 'ASSISTITO']);
    assert.equal(leggiTipoCarico(undefined), 'NORMALE');
    assert.equal(leggiTipoCarico(null), 'NORMALE');
    assert.equal(leggiTipoCarico(''), 'NORMALE');
    for (const tipo of TIPI_CARICO) assert.equal(leggiTipoCarico(tipo), tipo);
  });

  it('rejects unknown values with a translated validation error', () => {
    conLingua('it', () => assert.throws(
      () => leggiTipoCarico('ZAVORRATO'),
      err => err instanceof ErroreValidazione && err.message === 'Tipo di carico non valido'
    ));
    conLingua('en', () => assert.throws(
      () => leggiTipoCarico(123),
      err => err instanceof ErroreValidazione && err.message === 'Invalid load type'
    ));
  });
});

describe('supportaCaricoConSegno', () => {
  it('true for CORPO_LIBERO and ASSISTITO (string or exercise object), false otherwise', () => {
    assert.equal(supportaCaricoConSegno('CORPO_LIBERO'), true);
    assert.equal(supportaCaricoConSegno('ASSISTITO'), true);
    assert.equal(supportaCaricoConSegno('NORMALE'), false);
    assert.equal(supportaCaricoConSegno({ tipoCarico: 'CORPO_LIBERO' }), true);
    assert.equal(supportaCaricoConSegno({ tipoCarico: 'ASSISTITO' }), true);
    assert.equal(supportaCaricoConSegno({ tipoCarico: 'NORMALE' }), false);
    assert.equal(supportaCaricoConSegno(null), false);
    assert.equal(supportaCaricoConSegno(undefined), false);
  });
});

describe('pesoPerVolume', () => {
  it('adds user bodyweight for CORPO_LIBERO and ASSISTITO, clamped at 0', () => {
    assert.equal(pesoPerVolume({ pesoEffettivo: 0, esercizio: { tipoCarico: 'CORPO_LIBERO' } }, 80), 80);
    assert.equal(pesoPerVolume({ pesoEffettivo: 15, esercizio: { tipoCarico: 'CORPO_LIBERO' } }, 80), 95);
    assert.equal(pesoPerVolume({ pesoEffettivo: -20, esercizio: { tipoCarico: 'ASSISTITO' } }, 80), 60);
    assert.equal(pesoPerVolume({ pesoEffettivo: -100, esercizio: { tipoCarico: 'ASSISTITO' } }, 80), 0);
  });

  it('falls back to added load only (never negative) when bodyweight is null/missing', () => {
    assert.equal(pesoPerVolume({ pesoEffettivo: 15, esercizio: { tipoCarico: 'CORPO_LIBERO' } }, null), 15);
    assert.equal(pesoPerVolume({ pesoEffettivo: 0, esercizio: { tipoCarico: 'CORPO_LIBERO' } }, null), 0);
    assert.equal(pesoPerVolume({ pesoEffettivo: -20, esercizio: { tipoCarico: 'ASSISTITO' } }, null), 0);
    assert.equal(pesoPerVolume({ pesoEffettivo: -20, tipoCarico: 'ASSISTITO' }), 0);
  });

  it('ignores bodyweight for NORMALE and missing exercise', () => {
    assert.equal(pesoPerVolume({ pesoEffettivo: 80, esercizio: { tipoCarico: 'NORMALE' } }, 75), 80);
    assert.equal(pesoPerVolume({ pesoEffettivo: 60 }, 75), 60);
    assert.equal(pesoPerVolume({ pesoEffettivo: -10, esercizio: { tipoCarico: 'NORMALE' } }, 75), 0);
  });
});

describe('tipoCaricoCatalogo', () => {
  it('classifies assisted, bodyweight/calisthenics, normal and cardio exercises accurately', () => {
    assert.equal(tipoCaricoCatalogo({
      nome: 'Superband Assisted Bar Pull Up',
      attrezzatura: 'Superband',
      classification: 'Calisthenics',
      gruppoMuscoloPrimario: 'Schiena'
    }), 'ASSISTITO');
    assert.equal(tipoCaricoCatalogo({
      nome: 'Trazioni assistite alla macchina',
      gruppoMuscoloPrimario: 'Schiena'
    }), 'ASSISTITO');
    assert.equal(tipoCaricoCatalogo({
      nome: 'Bodyweight Push Up',
      classification: 'Calisthenics',
      gruppoMuscoloPrimario: 'Petto'
    }), 'CORPO_LIBERO');
    assert.equal(tipoCaricoCatalogo({
      nome: 'Bar Chin Up',
      attrezzatura: 'Sbarra per Trazioni',
      classification: 'Calisthenics',
      gruppoMuscoloPrimario: 'Schiena'
    }), 'CORPO_LIBERO');
    assert.equal(tipoCaricoCatalogo({
      nome: 'Bodyweight Hand Assisted Split Squat',
      classification: 'Bodybuilding',
      gruppoMuscoloPrimario: 'Quadricipiti'
    }), 'CORPO_LIBERO');
    assert.equal(tipoCaricoCatalogo({
      nome: 'Single Arm Dumbbell Suitcase Hand Assisted Single Leg Calf Raise',
      attrezzatura: 'Manubri (Set)',
      classification: 'Bodybuilding',
      gruppoMuscoloPrimario: 'Polpacci'
    }), 'NORMALE');
    assert.equal(tipoCaricoCatalogo({
      nome: 'Double Dumbbell Renegade Row to Push Up',
      attrezzatura: 'Manubri (Set)',
      classification: 'Bodybuilding',
      gruppoMuscoloPrimario: 'Schiena'
    }), 'NORMALE');
    assert.equal(tipoCaricoCatalogo({
      nome: 'Treadmill',
      nomeIt: 'Tapis Roulant',
      attrezzaturaCategoria: 'CARDIO',
      gruppoMuscoloPrimario: 'Cardio'
    }), 'NORMALE');
  });

  it('classifies the real catalog without false positives on cardio or dumbbell exercises', () => {
    const catalogo = JSON.parse(readFileSync(new URL('../../prisma/dati/esercizi.json', import.meta.url), 'utf8'));
    const tipi = catalogo.map(e => ({ nome: e.nome, tipo: tipoCaricoCatalogo(e) }));
    assert.ok(tipi.some(x => x.tipo === 'ASSISTITO'));
    assert.ok(tipi.some(x => x.tipo === 'CORPO_LIBERO'));
    assert.ok(tipi.some(x => x.tipo === 'NORMALE'));
    assert.equal(tipi.find(x => x.nome === 'Barbell Bench Press')?.tipo, 'NORMALE');
    assert.equal(tipi.find(x => x.nome === 'Superband Assisted Dips')?.tipo, 'ASSISTITO');
    assert.equal(tipi.find(x => x.nome === 'Bodyweight Dips')?.tipo, 'CORPO_LIBERO');
  });
});
