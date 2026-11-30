// The PDF export of a plan: the same content as the Word one, in the language of the request.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { conLingua } from '../../src/i18n/index.js';
import { generaPdfSchede, testoPdf } from '../../src/services/schedaPdf.service.js';
import { nomeFileDocumento } from '../../src/services/schedaDocumento.js';
import { testoDelPdf, pagineDelPdf as pagine } from '../supporto/pdf.js';

const voce = {
  serieTarget: 3, repTarget: '8-12', recuperoSecondi: 90, riscaldamento: true,
  esercizio: { nome: 'Bench Press', nomeIt: 'Panca piana', gruppoMuscoloPrimario: 'Petto', attrezzatura: null }
};
const scheda = { titolo: 'Push A', livello: 'INTERMEDIO', creatore: { nome: 'Mario' }, descrizione: '', esercizi: [voce] };
const generaBuffer = (lingua, schede = [scheda], opzioni) => conLingua(lingua, () => generaPdfSchede(schede, opzioni));
const genera = async (...argomenti) => testoDelPdf(await generaBuffer(...argomenti));

describe('PDF export of a plan', () => {
  it('is a PDF file', async () => {
    const buffer = await generaBuffer('it');
    assert.ok(Buffer.isBuffer(buffer));
    assert.equal(buffer.subarray(0, 5).toString(), '%PDF-');
    assert.ok(buffer.subarray(-6).toString().includes('%%EOF'));
    assert.equal(pagine(buffer), 1);
  });

  it('in Italian: headings, labels, exercise name, date and page number', async () => {
    const testo = await genera('it');
    for (const atteso of ['Push A', 'Esercizi', 'Serie x Reps', 'Recupero', 'Note Tecniche', 'Panca piana', 'Riscaldamento',
      'Livello: Intermedio', 'Creata da Mario', '1 esercizio', '3 x 8-12', '90"', 'Note', 'Esportata da GymMaster il', 'Pagina 1 di 1']) {
      assert.ok(testo.includes(atteso), atteso);
    }
  });

  it('in English: the same document, translated', async () => {
    const testo = await genera('en');
    for (const atteso of ['Exercises', 'Sets x Reps', 'Rest', 'Technical Notes', 'Bench Press', 'Warm-up',
      'Level: Intermediate', 'Created by Mario', '1 exercise', 'Notes', 'Exported from GymMaster on', 'Page 1 of 1']) {
      assert.ok(testo.includes(atteso), atteso);
    }
    assert.ok(!testo.includes('Panca piana'));
    assert.ok(!testo.includes('Esportata'));
  });

  it('a program of several plans, an empty plan and the guidelines written once', async () => {
    const descrizione = 'Warm up for 10 minutes.\nLast set to technical failure.';
    const programma = await genera('en', [{ ...scheda, descrizione }, { ...scheda, titolo: 'Pull B', descrizione, esercizi: [] }]);
    for (const atteso of ['Training Program', 'Weekly program of 2 sessions', '1 exercise in total', 'Session 1: Push A',
      'Session 2: Pull B', 'This plan has no exercises yet.', 'Guidelines', 'Warm up for 10 minutes.', 'Last set to technical failure.']) {
      assert.ok(programma.includes(atteso), atteso);
    }
    assert.equal(programma.split('Warm up for 10 minutes.').length, 2);

    const conTitolo = await genera('it', [scheda, scheda], { titolo: 'Settimana di forza' });
    assert.ok(conTitolo.includes('Settimana di forza'));
    assert.ok(conTitolo.includes('Programma settimanale su 2 sedute — 2 esercizi complessivi'));
  });

  it('superset, circuit, backup exercises and cardio, like the Word document', async () => {
    const forza = (nome, nomeIt, altro) => ({
      serieTarget: 4, repTarget: '8', recuperoSecondi: 0,
      esercizio: { nome, nomeIt, gruppoMuscoloPrimario: 'Petto', attrezzatura: null }, ...altro
    });
    const completa = {
      ...scheda,
      esercizi: [
        forza('Bench Press', 'Panca piana', {
          gruppo: 5,
          alternative: [
            { ordine: 1, esercizio: { nome: 'Dumbbell Press', nomeIt: 'Manubri piani' } },
            { ordine: 0, esercizio: { nome: 'Chest Press', nomeIt: null } }
          ]
        }),
        forza('Barbell Row', 'Rematore', { gruppo: 5, recuperoSecondi: 120 }),
        forza('Squat', 'Squat', { gruppo: 9, recuperoSecondi: 15 }),
        forza('Lunge', 'Affondi', { gruppo: 9 }),
        forza('Calf Raise', 'Polpacci', { gruppo: 9, recuperoSecondi: 60 }),
        {
          durataMinuti: 20, distanzaKm: 5, velocitaKmh: 9, inclinazione: 2, note: 'Ritmo costante',
          esercizio: { nome: 'Treadmill', nomeIt: 'Tapis roulant', gruppoMuscoloPrimario: 'Cardio', attrezzatura: null }
        }
      ]
    };
    const testo = await genera('it', [completa]);
    for (const atteso of ['A1 · Panca piana', 'A2 · Rematore', 'Superset con A2 Rematore, 4 giri', '120" dopo il giro',
      'B1 · Squat', 'Circuito con B2 Affondi, B3 Polpacci, 4 giri', '15"', '60" dopo il giro',
      'Riserva: Chest Press, Manubri piani', '20 min · 5 km', '9 km/h, pendenza 2%', 'Ritmo costante']) {
      assert.ok(testo.includes(atteso), atteso);
    }
  });

  it('a long plan goes on several pages, each with the table header and its number', async () => {
    const lunga = {
      ...scheda,
      esercizi: Array.from({ length: 40 }, (_, i) => ({ ...voce, note: `Esercizio numero ${i + 1}: ${'tecnica pulita, '.repeat(8)}` }))
    };
    const buffer = await generaBuffer('it', [lunga]);
    const testo = testoDelPdf(buffer);
    const totale = pagine(buffer);
    assert.ok(totale >= 2, `${totale} pages`);
    assert.ok(testo.includes(`Pagina ${totale} di ${totale}`));
    assert.equal(testo.split('Note Tecniche').length - 1, totale);
    assert.ok(testo.includes('Esercizio numero 40:'));
  });

  it('a note longer than a page is cut, not spread over a broken table', async () => {
    const enorme = { ...scheda, esercizi: [{ ...voce, note: 'parola '.repeat(3000) }, { ...voce, note: 'dopo' }] };
    const buffer = await generaBuffer('it', [enorme]);
    assert.equal(buffer.subarray(0, 5).toString(), '%PDF-');
    assert.ok(testoDelPdf(buffer).includes('dopo'));
  });

  it('Latin, Greek and Cyrillic letters stay; emoji and characters the font lacks go without leaving gaps', async () => {
    assert.equal(testoPdf('Però più già — 4 × 8 · “ok” • 10€'), 'Però più già — 4 × 8 · “ok” • 10€');
    assert.equal(testoPdf('💪 Push 🔥 A 🏋️‍♂️'), 'Push A');
    assert.equal(testoPdf('Spalle → ok ≥ 3'), 'Spalle -> ok >= 3');
    assert.equal(testoPdf('Ştefan Łukasz · Жим лёжа · Άσκηση'), 'Ştefan Łukasz · Жим лёжа · Άσκηση');
    assert.equal(testoPdf('卧推 Panca'), 'Panca');
    assert.equal(testoPdf(null), '');

    const testo = await genera('it', [{ ...scheda, titolo: 'Spinta 💪 Petto', esercizi: [{ ...voce, note: 'Più lento, così è perfetta ✓' }] }]);
    assert.ok(testo.includes('Spinta Petto'));
    assert.ok(testo.includes('Più lento, così è perfetta'));
  });

  it('the file name has the right extension', () => {
    assert.equal(conLingua('it', () => nomeFileDocumento('', 'pdf')), 'scheda.pdf');
    assert.equal(conLingua('en', () => nomeFileDocumento('', 'pdf')), 'plan.pdf');
    assert.equal(conLingua('en', () => nomeFileDocumento('Spinta più forte', 'pdf')), 'Spinta-piu-forte.pdf');
    assert.equal(conLingua('en', () => nomeFileDocumento('Push A')), 'Push-A.docx');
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

describe('PDF export in other alphabets', () => {
  it('Cyrillic, Greek and Polish names and notes are printed as written, with the embedded font', async () => {
    const straniera = {
      ...scheda,
      titolo: 'Тренировка Ω',
      creatore: { nome: 'Łukasz Żółć' },
      esercizi: [{ ...voce, note: 'Медленно вниз — αργά', esercizio: { ...voce.esercizio, nomeIt: 'Жим лёжа' } }]
    };
    const buffer = await generaBuffer('it', [straniera]);
    const testo = testoDelPdf(buffer);
    for (const atteso of ['Тренировка Ω', 'Creata da Łukasz Żółć', 'Жим лёжа', 'Медленно вниз — αργά']) {
      assert.ok(testo.includes(atteso), atteso);
    }
    assert.ok(!testo.includes('�'));
    assert.match(buffer.toString('latin1'), /\/BaseFont \/[A-Z]{6}\+NotoSans-Regular/);
  });
});
