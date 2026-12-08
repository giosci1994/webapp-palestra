import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMPI_MISURAZIONI, COLONNE_ALLENAMENTI, cellaCsv, csvAllenamenti,
  csvMisurazioni, nomeFileEsportazioneCsv
} from '../../src/services/esportazioneCsv.service.js';

const INIZIO = new Date('2026-01-02T10:00:00.000Z');
const FINE = new Date('2026-01-02T10:45:00.000Z');

function serie(altro = {}) {
  return {
    esercizio: { nome: 'Bench Press', nomeIt: 'Panca piana' },
    serieNumero: 1,
    tipo: 'LAVORO',
    completato: true,
    pesoEffettivo: 80.5,
    repEffettive: 8,
    rpe: 8,
    distanzaKm: null,
    durataMinuti: null,
    noteSerie: null,
    gruppo: null,
    ...altro
  };
}

describe('CSV degli allenamenti', () => {
  it('usa le colonne concordate, date UTC, kg e numeri con il punto', () => {
    const csv = csvAllenamenti([{
      dataInizio: INIZIO, dataFine: FINE, titolo: 'Push day', scheda: null,
      noteFinali: 'Buona seduta', logSerie: [serie()]
    }]);
    const righe = csv.slice(1).split('\r\n');
    assert.equal(righe[0], COLONNE_ALLENAMENTI.join(','));
    assert.equal(righe[1], [
      '2026-01-02T10:00:00.000Z', '2026-01-02T10:45:00.000Z', 'Push day',
      'Bench Press', 'Panca piana', '1', 'LAVORO', 'true', '80.5', 'kg',
      '8', '8', '', '', '', 'Buona seduta', '', '', 'false'
    ].join(','));
    assert.ok(csv.startsWith('\uFEFF'));
    assert.ok(csv.endsWith('\r\n'));
    assert.equal(csv.replaceAll('\r\n', '').includes('\n'), false);
  });

  it('esporta i secondi di una serie a tempo e il per lato', () => {
    const csv = csvAllenamenti([{
      dataInizio: INIZIO, dataFine: FINE, titolo: 'Core', scheda: null, noteFinali: null,
      logSerie: [
        serie({ esercizio: { nome: 'Plank', nomeIt: 'Plank' }, pesoEffettivo: 0, repEffettive: 0, secondiEffettivi: 45, rpe: null }),
        serie({ esercizio: { nome: 'Lunge', nomeIt: 'Affondi' }, perLato: true })
      ]
    }]);
    const [, plank, affondi] = csv.slice(1).split('\r\n').map(r => r.split(','));
    assert.deepEqual(plank.slice(-2), ['45', 'false']);
    assert.deepEqual(affondi.slice(-2), ['', 'true']);
  });

  it('usa il titolo della scheda se manca quello della sessione e mantiene una seduta senza serie', () => {
    const csv = csvAllenamenti([{
      dataInizio: INIZIO, dataFine: FINE, titolo: null, scheda: { titolo: 'Spinta' },
      noteFinali: null, logSerie: []
    }]);
    const righe = csv.slice(1).split('\r\n');
    assert.equal(righe.length, 3);
    assert.equal(righe[1], '2026-01-02T10:00:00.000Z,2026-01-02T10:45:00.000Z,Spinta,,,,,,,,,,,,,,,,');
    assert.equal(righe[1].split(',').length, COLONNE_ALLENAMENTI.length);
  });

  it('esporta nell\'ordine ricevuto, una riga per serie', () => {
    const csv = csvAllenamenti([{
      dataInizio: INIZIO, dataFine: FINE, titolo: 'Push', scheda: null,
      noteFinali: null, logSerie: [serie(), serie({ serieNumero: 2, tipo: 'DROP', pesoEffettivo: 60 })]
    }]);
    const righe = csv.slice(1).trimEnd().split('\r\n');
    assert.equal(righe.length, 3);
    assert.match(righe[2], /,2,DROP,true,60,kg,/);
  });
});

describe('escape CSV e formule', () => {
  it('applica RFC 4180 a virgole, virgolette e a capo', () => {
    assert.equal(cellaCsv('uno,due'), '"uno,due"');
    assert.equal(cellaCsv('dice "ciao"'), '"dice ""ciao"""');
    assert.equal(cellaCsv('prima\r\ndopo'), '"prima\r\ndopo"');
  });

  it('neutralizza solo i testi che iniziano come una formula', () => {
    for (const testo of ['=1+1', '+2', '-20', '@comando', '\tcomando', '\rcomando']) {
      const atteso = `'${testo}`;
      assert.equal(cellaCsv(testo), testo.includes('\r') ? `"${atteso}"` : atteso);
    }
    assert.equal(cellaCsv('sicuro = 1'), 'sicuro = 1');
    assert.equal(cellaCsv('=1,"x"'), '"\'=1,""x"""');
  });

  it('lascia numeri veri anche negativi e conserva gli zero', () => {
    assert.equal(cellaCsv(-20), '-20');
    assert.equal(cellaCsv(-20.5), '-20.5');
    assert.equal(cellaCsv(0), '0');
    assert.equal(cellaCsv(null), '');
  });
});

describe('CSV delle misurazioni', () => {
  it('ha header inglesi con unita\' e nessun id interno', () => {
    const header = CAMPI_MISURAZIONI.map(([, nome]) => nome);
    for (const nome of ['date', 'weight_kg', 'body_fat_pct', 'waist_cm', 'left_arm_cm', 'bmr_kcal']) {
      assert.ok(header.includes(nome), nome);
    }
    assert.ok(!header.some(nome => /(^|_)id$/.test(nome)));
  });

  it('esporta i valori, protegge le note e mantiene i numeri negativi', () => {
    const misurazione = Object.fromEntries(CAMPI_MISURAZIONI.map(([campo]) => [campo, null]));
    Object.assign(misurazione, {
      data: INIZIO, peso: -20, grassoCorporeoPct: 21.5, vitaCm: 80,
      braccioSxCm: 31.2, note: '=non una formula', creatoIl: FINE
    });
    const righe = csvMisurazioni([misurazione]).slice(1).split('\r\n');
    assert.ok(righe[1].startsWith('2026-01-02T10:00:00.000Z,-20,'));
    assert.ok(righe[1].includes(",21.5,"));
    assert.ok(righe[1].includes(",80,"));
    assert.ok(righe[1].includes(",31.2,"));
    assert.ok(righe[1].includes(",'=non una formula,2026-01-02T10:45:00.000Z"));
  });
});

describe('nome del file CSV', () => {
  it('riusa il giorno del JSON e aggiunge il tipo', () => {
    assert.equal(
      nomeFileEsportazioneCsv('allenamenti', new Date('2026-10-09T22:30:00Z')),
      'gymmaster-dati-2026-10-10-allenamenti.csv'
    );
  });
});
