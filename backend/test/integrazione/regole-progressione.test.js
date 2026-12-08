// Progression rules per plan exercise (migration 20261215_regole_progressione):
// the columns at their defaults, plan validation (triple needs serieMax above
// the sets, timed only for a timed exercise), single-exercise updates, copies,
// share links and the plan documents.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { conLingua } from '../../src/i18n/index.js';
import { preparaDocumento } from '../../src/services/schedaDocumento.js';
import { creaUtente, tokenPer, creaEsercizio, creaScheda } from '../supporto/dati.js';

let server;
let utente;
let altro;
let plank;
let panca;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente();
  altro = await creaUtente();
  plank = await creaEsercizio({ nome: 'Plank', nomeIt: 'Plank', gruppoMuscoloPrimario: 'Addome' });
  panca = await creaEsercizio({ nome: 'Bench Press', nomeIt: 'Panca piana' });
});

const chiedi = (metodo, percorso, corpo, chi = utente) => server.richiesta(metodo, percorso, { token: tokenPer(chi), corpo });
const crea = esercizi => chiedi('POST', '/schede', { titolo: 'Forza', esercizi });
const regole = scheda => scheda.esercizi.map(e => [e.regolaProgressione, e.serieMax]);

describe('migration 20261215_regole_progressione', () => {
  it('adds the enum and the columns, empty for the plans already there', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const voce = await prisma.esercizioScheda.findFirst({ where: { schedaId: scheda.id } });
    assert.equal(voce.regolaProgressione, null);
    assert.equal(voce.serieMax, null);

    const valori = await prisma.$queryRaw`
      SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'RegolaProgressione' ORDER BY e.enumsortorder`;
    assert.deepEqual(valori.map(v => v.enumlabel), ['DOPPIA', 'LINEARE', 'TRIPLA', 'TEMPO']);
  });

  it('an old plan reads the same through the API, with the rule empty', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const { corpo } = await chiedi('GET', `/schede/${scheda.id}`);
    assert.deepEqual(regole(corpo.dati), [[null, null]]);
  });
});

describe('saving a plan with progression rules', () => {
  it('keeps each rule, with serieMax only for the triple one', async () => {
    const r = await crea([
      { esercizioId: panca.id, regolaProgressione: 'LINEARE', repTarget: '5', serieMax: 9 },
      { esercizioId: panca.id, regolaProgressione: 'TRIPLA', serieTarget: 3, serieMax: 5 },
      { esercizioId: plank.id, misura: 'TEMPO', regolaProgressione: 'TEMPO' },
      { esercizioId: panca.id },
      { esercizioId: panca.id, regolaProgressione: 'DOPPIA' },
      { esercizioId: panca.id, regolaProgressione: null, serieMax: '' }
    ]);
    assert.equal(r.stato, 201);
    assert.deepEqual(regole(r.corpo.dati), [['LINEARE', null], ['TRIPLA', 5], ['TEMPO', null], [null, null], [null, null], [null, null]]);
  });

  it('the triple rule needs serieMax above the sets (3 when none are given)', async () => {
    for (const voce of [
      { regolaProgressione: 'TRIPLA' },
      { regolaProgressione: 'TRIPLA', serieMax: 3 },
      { regolaProgressione: 'TRIPLA', serieTarget: 4, serieMax: 4 },
      { regolaProgressione: 'TRIPLA', serieTarget: 5, serieMax: 4 },
      { regolaProgressione: 'TRIPLA', serieMax: null }
    ]) {
      const r = await crea([{ esercizioId: panca.id, ...voce }]);
      assert.equal(r.stato, 400, JSON.stringify(voce));
    }
    const buona = await crea([{ esercizioId: panca.id, regolaProgressione: 'TRIPLA', serieTarget: 4, serieMax: 6 }]);
    assert.equal(buona.stato, 201);
  });

  it('refuses a serieMax that is not a number from 1 to 20', async () => {
    for (const serieMax of ['abc', 21, 3.5, -1, true]) {
      const r = await crea([{ esercizioId: panca.id, regolaProgressione: 'TRIPLA', serieMax }]);
      assert.equal(r.stato, 400, JSON.stringify(serieMax));
    }
    assert.equal((await crea([{ esercizioId: panca.id, regolaProgressione: 'TRIPLA', serieMax: 20 }])).stato, 201);
  });

  it('the timed rule is only for a timed exercise, and a timed exercise takes no linear or triple rule', async () => {
    assert.equal((await crea([{ esercizioId: panca.id, regolaProgressione: 'TEMPO' }])).stato, 400);
    assert.equal((await crea([{ esercizioId: panca.id, misura: 'RIPETIZIONI', regolaProgressione: 'TEMPO' }])).stato, 400);
    assert.equal((await crea([{ esercizioId: plank.id, misura: 'TEMPO', regolaProgressione: 'LINEARE' }])).stato, 400);
    assert.equal((await crea([{ esercizioId: plank.id, misura: 'TEMPO', regolaProgressione: 'TRIPLA', serieMax: 5 }])).stato, 400);
    assert.equal((await crea([{ esercizioId: plank.id, misura: 'TEMPO', regolaProgressione: 'DOPPIA' }])).stato, 201);
  });

  it('refuses an unknown rule', async () => {
    for (const regolaProgressione of ['QUADRUPLA', 'lineare', 5, true]) {
      const r = await crea([{ esercizioId: panca.id, regolaProgressione }]);
      assert.equal(r.stato, 400, JSON.stringify(regolaProgressione));
    }
  });

  it('the errors are translated', async () => {
    const r = await server.richiesta('POST', '/schede', {
      token: tokenPer(utente), lingua: 'it',
      corpo: { titolo: 'X', esercizi: [{ esercizioId: panca.id, regolaProgressione: 'TRIPLA', serieMax: 3 }] }
    });
    assert.equal(r.stato, 400);
    assert.match(JSON.stringify(r.corpo), /serie massime/);
    const t = await server.richiesta('POST', '/schede', {
      token: tokenPer(utente), lingua: 'en',
      corpo: { titolo: 'X', esercizi: [{ esercizioId: panca.id, regolaProgressione: 'TEMPO' }] }
    });
    assert.match(JSON.stringify(t.corpo), /only for timed exercises/);
  });

  it('keeps the rules when the plan is saved again from the editor', async () => {
    const { corpo } = await crea([
      { esercizioId: panca.id, regolaProgressione: 'TRIPLA', serieMax: 5 },
      { esercizioId: plank.id, misura: 'TEMPO', regolaProgressione: 'TEMPO' }
    ]);
    const r = await chiedi('PUT', `/schede/${corpo.dati.id}`, {
      esercizi: corpo.dati.esercizi.map(({ esercizioId, misura, secondiTarget, repTarget, serieTarget, regolaProgressione, serieMax }) =>
        ({ esercizioId, misura, secondiTarget, repTarget, serieTarget, regolaProgressione, serieMax }))
    });
    assert.equal(r.stato, 200);
    assert.deepEqual(regole(r.corpo.dati), [['TRIPLA', 5], ['TEMPO', null]]);
    // Saved again without the rule: it goes back to the default
    const senza = await chiedi('PUT', `/schede/${corpo.dati.id}`, { esercizi: [{ esercizioId: panca.id }] });
    assert.deepEqual(regole(senza.corpo.dati), [[null, null]]);
  });
});

describe('adding and updating a single exercise', () => {
  it('adds an exercise with its rule, refusing one it cannot follow', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const lineare = await chiedi('POST', `/schede/${scheda.id}/esercizi`, { esercizioId: panca.id, regolaProgressione: 'LINEARE', repTarget: '5' });
    assert.equal(lineare.stato, 201);
    assert.equal(lineare.corpo.dati.regolaProgressione, 'LINEARE');
    const tempo = await chiedi('POST', `/schede/${scheda.id}/esercizi`, { esercizioId: plank.id, misura: 'TEMPO', regolaProgressione: 'TEMPO' });
    assert.equal(tempo.corpo.dati.regolaProgressione, 'TEMPO');
    assert.equal((await chiedi('POST', `/schede/${scheda.id}/esercizi`, { esercizioId: panca.id, regolaProgressione: 'TEMPO' })).stato, 400);
    assert.equal((await chiedi('POST', `/schede/${scheda.id}/esercizi`, { esercizioId: panca.id, regolaProgressione: 'TRIPLA', serieMax: 3 })).stato, 400);
  });

  it('sets, changes and clears the rule of an exercise', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const voce = await prisma.esercizioScheda.findFirst({ where: { schedaId: scheda.id } });
    const vai = corpo => chiedi('PUT', `/schede/${scheda.id}/esercizi/${voce.id}`, corpo);

    const tripla = await vai({ regolaProgressione: 'TRIPLA', serieMax: 5 });
    assert.equal(tripla.stato, 200);
    assert.deepEqual([tripla.corpo.dati.regolaProgressione, tripla.corpo.dati.serieMax], ['TRIPLA', 5]);
    // Another field leaves the rule alone
    const riposo = await vai({ recuperoSecondi: 120 });
    assert.deepEqual([riposo.corpo.dati.regolaProgressione, riposo.corpo.dati.serieMax], ['TRIPLA', 5]);
    // serieMax alone is checked against the stored sets
    assert.equal((await vai({ serieMax: 3 })).stato, 400);
    assert.equal((await vai({ serieMax: 7 })).corpo.dati.serieMax, 7);
    const lineare = await vai({ regolaProgressione: 'LINEARE' });
    assert.deepEqual([lineare.corpo.dati.regolaProgressione, lineare.corpo.dati.serieMax], ['LINEARE', null]);
    const doppia = await vai({ regolaProgressione: 'DOPPIA' });
    assert.deepEqual([doppia.corpo.dati.regolaProgressione, doppia.corpo.dati.serieMax], [null, null]);
  });

  it('null brings the exercise back to the double progression; a missing field leaves it alone', async () => {
    const scheda = await creaScheda(utente, [panca, plank]);
    const [voce, voceTempo] = await prisma.esercizioScheda.findMany({ where: { schedaId: scheda.id }, orderBy: { ordineEsecuzione: 'asc' } });
    const vai = (id, corpo) => chiedi('PUT', `/schede/${scheda.id}/esercizi/${id}`, corpo);

    await vai(voce.id, { regolaProgressione: 'TRIPLA', serieMax: 5 });
    // Not sent: untouched
    const intatta = await vai(voce.id, { recuperoSecondi: 100 });
    assert.deepEqual([intatta.corpo.dati.regolaProgressione, intatta.corpo.dati.serieMax], ['TRIPLA', 5]);
    // null: double progression, null in the database, and no leftover serieMax
    const azzerata = await vai(voce.id, { regolaProgressione: null });
    assert.equal(azzerata.stato, 200);
    assert.deepEqual([azzerata.corpo.dati.regolaProgressione, azzerata.corpo.dati.serieMax], [null, null]);
    const nelDb = await prisma.esercizioScheda.findUnique({ where: { id: voce.id } });
    assert.deepEqual([nelDb.regolaProgressione, nelDb.serieMax], [null, null]);

    // The same for the timed rule
    await vai(voceTempo.id, { misura: 'TEMPO', regolaProgressione: 'TEMPO' });
    const tempo = await vai(voceTempo.id, { regolaProgressione: null });
    assert.equal(tempo.corpo.dati.regolaProgressione, null);
    assert.equal(tempo.corpo.dati.misura, 'TEMPO');

    // null on an entry that had no rule is fine, and an unknown value is still refused
    assert.equal((await vai(voce.id, { regolaProgressione: null })).stato, 200);
    assert.equal((await vai(voce.id, { regolaProgressione: 'QUADRUPLA' })).stato, 400);
    // The empty string, as before, means "not sent"
    await vai(voce.id, { regolaProgressione: 'LINEARE' });
    assert.equal((await vai(voce.id, { regolaProgressione: '' })).corpo.dati.regolaProgressione, 'LINEARE');
  });

  it('the triple rule is checked with the sets sent together with it', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const voce = await prisma.esercizioScheda.findFirst({ where: { schedaId: scheda.id } });
    const vai = corpo => chiedi('PUT', `/schede/${scheda.id}/esercizi/${voce.id}`, corpo);
    assert.equal((await vai({ regolaProgressione: 'TRIPLA', serieTarget: 5, serieMax: 4 })).stato, 400);
    assert.equal((await vai({ regolaProgressione: 'TRIPLA', serieTarget: 5, serieMax: 6 })).stato, 200);
    // More sets than the maximum, without touching the rule: the rule is dropped, not left broken
    const tolta = await vai({ serieTarget: 6 });
    assert.equal(tolta.stato, 200);
    assert.deepEqual([tolta.corpo.dati.regolaProgressione, tolta.corpo.dati.serieMax], [null, null]);
  });

  it('switching the measure drops the rule that no longer fits', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const voce = await prisma.esercizioScheda.findFirst({ where: { schedaId: scheda.id } });
    const vai = corpo => chiedi('PUT', `/schede/${scheda.id}/esercizi/${voce.id}`, corpo);

    await vai({ regolaProgressione: 'LINEARE' });
    const aTempo = await vai({ misura: 'TEMPO' });
    assert.equal(aTempo.corpo.dati.regolaProgressione, null);
    const tempo = await vai({ regolaProgressione: 'TEMPO' });
    assert.equal(tempo.corpo.dati.regolaProgressione, 'TEMPO');
    const aRipetizioni = await vai({ misura: 'RIPETIZIONI' });
    assert.equal(aRipetizioni.corpo.dati.regolaProgressione, null);
    // The new rule travels with the new measure
    const insieme = await vai({ misura: 'TEMPO', regolaProgressione: 'TEMPO' });
    assert.equal(insieme.corpo.dati.regolaProgressione, 'TEMPO');
    assert.equal((await vai({ misura: 'TEMPO', regolaProgressione: 'LINEARE' })).stato, 400);
  });

  it('does not let someone else change the rule', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const voce = await prisma.esercizioScheda.findFirst({ where: { schedaId: scheda.id } });
    const r = await chiedi('PUT', `/schede/${scheda.id}/esercizi/${voce.id}`, { regolaProgressione: 'LINEARE' }, altro);
    assert.equal(r.stato, 403);
  });
});

describe('copies, sharing and documents', () => {
  it('cloning a plan brings along the rules', async () => {
    const { corpo } = await crea([
      { esercizioId: panca.id, regolaProgressione: 'TRIPLA', serieMax: 5 },
      { esercizioId: plank.id, misura: 'TEMPO', regolaProgressione: 'TEMPO' },
      { esercizioId: panca.id }
    ]);
    const copia = await chiedi('POST', `/schede/${corpo.dati.id}/clona`);
    assert.equal(copia.stato, 201);
    assert.deepEqual(regole(copia.corpo.dati), [['TRIPLA', 5], ['TEMPO', null], [null, null]]);
  });

  it('a share link shows the rules and the import keeps them', async () => {
    const { corpo } = await crea([{ esercizioId: panca.id, regolaProgressione: 'TRIPLA', serieMax: 5 }, { esercizioId: panca.id }]);
    const link = await chiedi('POST', `/schede/${corpo.dati.id}/condivisione`);
    const token = link.corpo.dati.link.split('/').at(-1);
    const pubblica = await server.richiesta('GET', `/condivisioni/${token}`);
    assert.deepEqual(regole(pubblica.corpo.dati), [['TRIPLA', 5], [null, null]]);

    const importata = await chiedi('POST', `/condivisioni/${token}/importa`, undefined, altro);
    assert.equal(importata.stato, 201);
    assert.deepEqual(regole(importata.corpo.dati), [['TRIPLA', 5], [null, null]]);
  });

  it('the Word and PDF content says the rule, in both languages, and nothing for the double one', async () => {
    const { corpo } = await crea([
      { esercizioId: panca.id, regolaProgressione: 'TRIPLA', serieMax: 5 },
      { esercizioId: panca.id, regolaProgressione: 'LINEARE' },
      { esercizioId: plank.id, misura: 'TEMPO', regolaProgressione: 'TEMPO' },
      { esercizioId: panca.id }
    ]);
    const scheda = await prisma.schedaAllenamento.findUnique({
      where: { id: corpo.dati.id },
      include: { esercizi: { orderBy: { ordineEsecuzione: 'asc' }, include: { esercizio: { include: { attrezzatura: true } }, alternative: true } } }
    });
    const note = lingua => conLingua(lingua, () => preparaDocumento([scheda]).sessioni[0].righe.map(r => r.note));
    const inglese = await note('en');
    assert.match(inglese[0], /Progression: triple, up to 5 sets/);
    assert.match(inglese[1], /Progression: linear/);
    assert.match(inglese[2], /Progression: timed/);
    assert.doesNotMatch(inglese[3], /Progression/);
    const italiano = await note('it');
    assert.match(italiano[0], /Progressione: tripla, fino a 5 serie/);
    assert.match(italiano[2], /Progressione: a tempo/);

    for (const formato of ['docx', 'pdf']) {
      const r = await server.richiesta('GET', `/schede/${corpo.dati.id}/${formato}`, { token: tokenPer(utente) });
      assert.equal(r.stato, 200, formato);
    }
  });
});
