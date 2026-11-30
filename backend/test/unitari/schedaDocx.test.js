// The Word export of a plan: its headings and labels are in the language of the request.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { conLingua } from '../../src/i18n/index.js';
import { generaDocxSchede, nomeFileDocumento } from '../../src/services/schedaDocx.service.js';

/** The text of word/document.xml: a .docx is a zip, read here through its central directory */
function testoDelDocumento(buffer) {
  const fine = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const voci = buffer.readUInt16LE(fine + 10);
  let posizione = buffer.readUInt32LE(fine + 16);
  for (let i = 0; i < voci; i++) {
    const metodo = buffer.readUInt16LE(posizione + 10);
    const compressi = buffer.readUInt32LE(posizione + 20);
    const lunghezzaNome = buffer.readUInt16LE(posizione + 28);
    const extra = buffer.readUInt16LE(posizione + 30);
    const commento = buffer.readUInt16LE(posizione + 32);
    const locale = buffer.readUInt32LE(posizione + 42);
    const nome = buffer.toString('utf8', posizione + 46, posizione + 46 + lunghezzaNome);
    if (nome === 'word/document.xml') {
      const inizio = locale + 30 + buffer.readUInt16LE(locale + 26) + buffer.readUInt16LE(locale + 28);
      const dati = buffer.subarray(inizio, inizio + compressi);
      return (metodo === 8 ? inflateRawSync(dati) : dati).toString('utf8');
    }
    posizione += 46 + lunghezzaNome + extra + commento;
  }
  throw new Error('word/document.xml not found');
}

const voce = {
  serieTarget: 3, repTarget: '8-12', recuperoSecondi: 90, riscaldamento: true,
  esercizio: { nome: 'Bench Press', nomeIt: 'Panca piana', gruppoMuscoloPrimario: 'Petto', attrezzatura: null }
};
const scheda = { titolo: 'Push A', livello: 'INTERMEDIO', creatore: { nome: 'Mario' }, descrizione: '', esercizi: [voce] };
const genera = (lingua, schede = [scheda], opzioni) => conLingua(lingua, async () => testoDelDocumento(await generaDocxSchede(schede, opzioni)));

describe('Word export of a plan', () => {
  it('in Italian: headings, labels, exercise name and date', async () => {
    const testo = await genera('it');
    for (const atteso of ['Esercizi', 'Serie x Reps', 'Recupero', 'Note Tecniche', 'Panca piana', 'Riscaldamento',
      'Livello: Intermedio', 'Creata da Mario', '1 esercizio', 'Note', 'Esportata da GymMaster il']) {
      assert.ok(testo.includes(atteso), atteso);
    }
  });

  it('in English: the same document, translated', async () => {
    const testo = await genera('en');
    for (const atteso of ['Exercises', 'Sets x Reps', 'Rest', 'Technical Notes', 'Bench Press', 'Warm-up',
      'Level: Intermediate', 'Created by Mario', '1 exercise', 'Notes', 'Exported from GymMaster on']) {
      assert.ok(testo.includes(atteso), atteso);
    }
    assert.ok(!testo.includes('Panca piana'));
    assert.ok(!testo.includes('Esportata'));
  });

  it('a program of several plans, and the file name when there is no title', async () => {
    const programma = await genera('en', [scheda, { ...scheda, titolo: 'Pull B', esercizi: [] }]);
    for (const atteso of ['Training Program', 'Weekly program of 2 sessions', '1 exercise in total', 'Session 2: Pull B', 'This plan has no exercises yet.']) {
      assert.ok(programma.includes(atteso), atteso);
    }
    const italiano = await genera('it', [scheda, scheda]);
    assert.ok(italiano.includes('Programma settimanale su 2 sedute — 2 esercizi complessivi'));

    assert.equal(conLingua('it', () => nomeFileDocumento('')), 'scheda.docx');
    assert.equal(conLingua('en', () => nomeFileDocumento('')), 'plan.docx');
    assert.equal(conLingua('en', () => nomeFileDocumento('Push A')), 'Push-A.docx');
  });

  it('a superset and a circuit: labels, pause, rest after the round and the note with the rounds', async () => {
    const forza = (nome, nomeIt, altro) => ({
      serieTarget: 4, repTarget: '8', recuperoSecondi: 0,
      esercizio: { nome, nomeIt, gruppoMuscoloPrimario: 'Petto', attrezzatura: null }, ...altro
    });
    const conGruppi = {
      ...scheda,
      esercizi: [
        forza('Bench Press', 'Panca piana', { gruppo: 5 }),
        forza('Barbell Row', 'Rematore', { gruppo: 5, recuperoSecondi: 120 }),
        forza('Squat', 'Squat', { gruppo: 9, recuperoSecondi: 15 }),
        forza('Lunge', 'Affondi', { gruppo: 9, serieTarget: 3 }),
        forza('Plank', 'Plank', { gruppo: 9, recuperoSecondi: 60 }),
        forza('Curl', 'Curl', { recuperoSecondi: 90 })
      ]
    };
    // The XML writes the seconds' " as &quot;
    const leggibile = async lingua => (await genera(lingua, [conGruppi])).replaceAll('&quot;', '"');
    const italiano = await leggibile('it');
    for (const atteso of ['A1 · Panca piana', 'A2 · Rematore', '120" dopo il giro', 'Superset con A2 Rematore, 4 giri',
      'B1 · Squat', 'B2 · Affondi', 'B3 · Plank', '15"', '60" dopo il giro', 'Circuito con B2 Affondi, B3 Plank', '90"']) {
      assert.ok(italiano.includes(atteso), atteso);
    }
    // Different sets in the circuit: no rounds; the plain exercise has no label
    assert.ok(!italiano.includes('B3 Plank, '));
    assert.ok(!italiano.includes('· Curl'));

    const en = await leggibile('en');
    for (const atteso of ['A1 · Bench Press', '120" after round', 'Superset with A2 Barbell Row, 4 rounds', 'Circuit with B2 Lunge, B3 Plank']) {
      assert.ok(en.includes(atteso), atteso);
    }
  });

  it('a plan without groups has no labels', async () => {
    const testo = await genera('it');
    assert.ok(!/A1 ·|Superset|dopo il giro/.test(testo));
  });

  it('prints backup exercises in the document language when present', async () => {
    const conRiserva = {
      ...scheda,
      esercizi: [{
        ...voce,
        alternative: [
          { ordine: 0, esercizio: { nome: 'Chest Press Machine', nomeIt: 'Chest Press' } },
          { ordine: 1, esercizio: { nome: 'Dumbbell Bench Press', nomeIt: 'Panca Manubri' } }
        ]
      }]
    };
    const it = await genera('it', [conRiserva]);
    assert.ok(it.includes('Riserva: Chest Press, Panca Manubri'), it);
    const en = await genera('en', [conRiserva]);
    assert.ok(en.includes('Backup: Chest Press Machine, Dumbbell Bench Press'), en);
  });

  it('prints optional effort target in RPE or RIR scale and skips it on cardio entries', async () => {
    const conObiettivo = {
      ...scheda,
      esercizi: [
        { ...voce, rpeTarget: 8 },
        { ...voce, rpeTarget: 4 },
        { serieTarget: 1, repTarget: null, durataMinuti: 15, rpeTarget: 8, esercizio: { nome: 'Treadmill', nomeIt: 'Tapis Roulant', gruppoMuscoloPrimario: 'Cardio', attrezzatura: null } }
      ]
    };
    const rpeIt = await genera('it', [conObiettivo]);
    assert.ok(rpeIt.includes('3 x 8-12 @ RPE 8'), rpeIt);
    assert.ok(rpeIt.includes('3 x 8-12 @ RPE 4'), rpeIt);
    assert.ok(!rpeIt.includes('15 min @'), rpeIt);

    const rirEn = await genera('en', [conObiettivo], { scalaSforzo: 'rir' });
    assert.ok(rirEn.includes('3 x 8-12 @ RIR 2'), rirEn);
    assert.ok(rirEn.includes('3 x 8-12 @ RIR 5+'), rirEn);
  });
});
