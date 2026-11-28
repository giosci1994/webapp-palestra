// Backup exercise ("esercizio di riserva") end-to-end integration tests:
// plans, PT assignment, DOCX/JSON export, live and past workouts, history edit,
// records, ultimi-carichi, progression chart, and catalogue proposals.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, creaEsercizio, tokenPer, giorniFa } from '../supporto/dati.js';

let server;
let utente;
let bilanciere;
let manubri;
let macchina;
let panca;
let manubriPiani;
let chestPress;
let crociCavi;
let squat;
let tapis;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente();
  bilanciere = await prisma.attrezzatura.create({ data: { nome: 'Bilanciere', categoria: 'PESI_LIBERI' } });
  manubri = await prisma.attrezzatura.create({ data: { nome: 'Manubri', categoria: 'PESI_LIBERI' } });
  macchina = await prisma.attrezzatura.create({ data: { nome: 'Chest Press Machine', categoria: 'MACCHINE' } });
  const attrCardio = await prisma.attrezzatura.create({ data: { nome: 'Tapis Roulant', categoria: 'CARDIO' } });

  panca = await creaEsercizio({
    nome: 'Bench Press', nomeIt: 'Panca piana', gruppoMuscoloPrimario: 'Petto',
    attrezzaturaRichiestaId: bilanciere.id, movementPattern: 'Horizontal Push', mechanics: 'Composto', forceType: 'Push'
  });
  manubriPiani = await creaEsercizio({
    nome: 'Dumbbell Press', nomeIt: 'Manubri piani', gruppoMuscoloPrimario: 'Petto',
    attrezzaturaRichiestaId: manubri.id, movementPattern: 'Horizontal Push', mechanics: 'Composto', forceType: 'Push'
  });
  chestPress = await creaEsercizio({
    nome: 'Chest Press', nomeIt: 'Chest Press', gruppoMuscoloPrimario: 'Petto',
    attrezzaturaRichiestaId: macchina.id, movementPattern: 'Horizontal Push', mechanics: 'Composto', forceType: 'Push'
  });
  crociCavi = await creaEsercizio({
    nome: 'Cable Fly', nomeIt: 'Croci ai cavi', gruppoMuscoloPrimario: 'Petto',
    attrezzaturaRichiestaId: null, movementPattern: 'Horizontal Adduction', mechanics: 'Isolamento', forceType: 'Push'
  });
  squat = await creaEsercizio({ nome: 'Back Squat', nomeIt: 'Squat', gruppoMuscoloPrimario: 'Quadricipiti' });
  tapis = await creaEsercizio({
    nome: 'Treadmill', nomeIt: 'Tapis Roulant', gruppoMuscoloPrimario: 'Cardio', attrezzaturaRichiestaId: attrCardio.id
  });
});

const chiedi = (metodo, percorso, corpo, { chi = utente, lingua = 'it', fuso = 'UTC' } = {}) =>
  server.richiesta(metodo, percorso, { token: tokenPer(chi), corpo, lingua, fuso });

function testoDocx(buffer) {
  const fine = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const voci = buffer.readUInt16LE(fine + 10);
  let pos = buffer.readUInt32LE(fine + 16);
  for (let i = 0; i < voci; i++) {
    const metodo = buffer.readUInt16LE(pos + 10);
    const comp = buffer.readUInt32LE(pos + 20);
    const lenNome = buffer.readUInt16LE(pos + 28);
    const extra = buffer.readUInt16LE(pos + 30);
    const comm = buffer.readUInt16LE(pos + 32);
    const locale = buffer.readUInt32LE(pos + 42);
    const nome = buffer.toString('utf8', pos + 46, pos + 46 + lenNome);
    if (nome === 'word/document.xml') {
      const inizio = locale + 30 + buffer.readUInt16LE(locale + 26) + buffer.readUInt16LE(locale + 28);
      const dati = buffer.subarray(inizio, inizio + comp);
      return (metodo === 8 ? inflateRawSync(dati) : dati).toString('utf8');
    }
    pos += 46 + lenNome + extra + comm;
  }
  throw new Error('word/document.xml not found');
}

describe('plans with backup exercises', () => {
  it('create, read, update, add/edit single exercise and preserve exact order', async () => {
    const creata = await chiedi('POST', '/schede', {
      titolo: 'Push',
      esercizi: [
        { esercizioId: panca.id, alternative: [chestPress.id, manubriPiani.id, crociCavi.id] },
        { esercizioId: squat.id, alternative: null }
      ]
    });
    assert.equal(creata.stato, 201);
    assert.deepEqual(creata.corpo.dati.esercizi[0].alternative.map(a => [a.ordine, a.esercizioId]), [
      [0, chestPress.id], [1, manubriPiani.id], [2, crociCavi.id]
    ]);
    assert.equal(creata.corpo.dati.esercizi[0].alternative[0].esercizio.attrezzatura.nome, 'Chest Press Machine');
    assert.deepEqual(creata.corpo.dati.esercizi[1].alternative, []);

    const dettaglio = await chiedi('GET', `/schede/${creata.corpo.dati.id}`);
    assert.deepEqual(dettaglio.corpo.dati.esercizi[0].alternative.map(a => a.esercizioId), [chestPress.id, manubriPiani.id, crociCavi.id]);

    const lista = await chiedi('GET', '/schede');
    assert.deepEqual(lista.corpo.dati[0].esercizi[0].alternative.map(a => a.esercizioId), [chestPress.id, manubriPiani.id, crociCavi.id]);

    const aggiornata = await chiedi('PUT', `/schede/${creata.corpo.dati.id}`, {
      esercizi: [
        { esercizioId: panca.id, alternative: [chestPress.id, manubriPiani.id] },
        { esercizioId: squat.id }
      ]
    });
    assert.equal(aggiornata.stato, 200);
    assert.deepEqual(aggiornata.corpo.dati.esercizi[0].alternative.map(a => [a.ordine, a.esercizioId]), [
      [0, chestPress.id], [1, manubriPiani.id]
    ]);
    assert.deepEqual(aggiornata.corpo.dati.esercizi[1].alternative, []);

    // PUT /schede/:id omitting `alternative` preserves existing backups in the same order
    const senzaCampo = await chiedi('PUT', `/schede/${creata.corpo.dati.id}`, {
      esercizi: [
        { esercizioId: panca.id, serieTarget: 4 },
        { esercizioId: squat.id, serieTarget: 4 }
      ]
    });
    assert.equal(senzaCampo.stato, 200);
    assert.equal(senzaCampo.corpo.dati.esercizi[0].serieTarget, 4);
    assert.deepEqual(senzaCampo.corpo.dati.esercizi[0].alternative.map(a => [a.ordine, a.esercizioId]), [
      [0, chestPress.id], [1, manubriPiani.id]
    ]);
    assert.deepEqual(senzaCampo.corpo.dati.esercizi[1].alternative, []);

    // PUT /schede/:id with `alternative: null` clears existing backups
    const conNull = await chiedi('PUT', `/schede/${creata.corpo.dati.id}`, {
      esercizi: [{ esercizioId: panca.id, alternative: null }]
    });
    assert.equal(conNull.stato, 200);
    assert.deepEqual(conNull.corpo.dati.esercizi[0].alternative, []);

    // Restore, then clear with `alternative: []`
    await chiedi('PUT', `/schede/${creata.corpo.dati.id}`, {
      esercizi: [{ esercizioId: panca.id, alternative: [manubriPiani.id] }]
    });
    const conVuoto = await chiedi('PUT', `/schede/${creata.corpo.dati.id}`, {
      esercizi: [{ esercizioId: panca.id, alternative: [] }]
    });
    assert.equal(conVuoto.stato, 200);
    assert.deepEqual(conVuoto.corpo.dati.esercizi[0].alternative, []);

    // Add single exercise with alternatives
    const aggiunta = await chiedi('POST', `/schede/${creata.corpo.dati.id}/esercizi`, {
      esercizioId: chestPress.id,
      alternative: [panca.id, manubriPiani.id]
    });
    assert.equal(aggiunta.stato, 201);
    assert.deepEqual(aggiunta.corpo.dati.alternative.map(a => a.esercizioId), [panca.id, manubriPiani.id]);

    // Update single exercise WITHOUT touching alternatives
    const senzaAlt = await chiedi('PUT', `/schede/${creata.corpo.dati.id}/esercizi/${aggiunta.corpo.dati.id}`, {
      serieTarget: 5
    });
    assert.equal(senzaAlt.stato, 200);
    assert.equal(senzaAlt.corpo.dati.serieTarget, 5);
    assert.deepEqual(senzaAlt.corpo.dati.alternative.map(a => a.esercizioId), [panca.id, manubriPiani.id]);

    // Update single exercise replacing alternatives, then clearing with null
    const sostituite = await chiedi('PUT', `/schede/${creata.corpo.dati.id}/esercizi/${aggiunta.corpo.dati.id}`, {
      alternative: [crociCavi.id]
    });
    assert.deepEqual(sostituite.corpo.dati.alternative.map(a => a.esercizioId), [crociCavi.id]);

    const svuotate = await chiedi('PUT', `/schede/${creata.corpo.dati.id}/esercizi/${aggiunta.corpo.dati.id}`, {
      alternative: null
    });
    assert.deepEqual(svuotate.corpo.dati.alternative, []);
  });

  it('rejects invalid alternatives with 400 in Italian and English', async () => {
    const cardiologia = await creaEsercizio({ nome: 'Corsa libera', gruppoMuscoloPrimario: 'Cardiovascolare' });
    const base = await chiedi('POST', '/schede', {
      titolo: 'Base',
      esercizi: [{ esercizioId: panca.id, alternative: [chestPress.id] }]
    });
    const esSchedaId = base.corpo.dati.esercizi[0].id;

    const casi = [
      [{ esercizioId: panca.id, alternative: [chestPress.id, manubriPiani.id, crociCavi.id, squat.id] }, 'massimo 3', 'at most 3'],
      [{ esercizioId: panca.id, alternative: [panca.id] }, 'sé stesso', 'itself'],
      [{ esercizioId: panca.id, alternative: [chestPress.id, chestPress.id] }, 'duplicati', 'duplicates'],
      [{ esercizioId: panca.id, alternative: [99999] }, 'non trovato', 'not found'],
      [{ esercizioId: tapis.id, alternative: [panca.id] }, 'cardio', 'Cardio'],
      [{ esercizioId: cardiologia.id, alternative: [panca.id] }, 'cardio', 'Cardio'],
      [{ esercizioId: panca.id, alternative: [tapis.id] }, 'cardio', 'cardio'],
      [{ esercizioId: panca.id, alternative: [cardiologia.id] }, 'cardio', 'cardio']
    ];

    for (const [voce, attesoIt, attesoEn] of casi) {
      const it = await chiedi('POST', '/schede', { titolo: 'X', esercizi: [voce] }, { lingua: 'it' });
      assert.equal(it.stato, 400, JSON.stringify(voce));
      assert.ok(it.corpo.messaggio.toLowerCase().includes(attesoIt.toLowerCase()), `IT: ${it.corpo.messaggio}`);

      const en = await chiedi('POST', '/schede', { titolo: 'X', esercizi: [voce] }, { lingua: 'en' });
      assert.equal(en.stato, 400, JSON.stringify(voce));
      assert.ok(en.corpo.messaggio.toLowerCase().includes(attesoEn.toLowerCase()), `EN: ${en.corpo.messaggio}`);
    }

    // PUT single exercise rejects self-reference and cardio
    const selfPut = await chiedi('PUT', `/schede/${base.corpo.dati.id}/esercizi/${esSchedaId}`, {
      alternative: [panca.id]
    });
    assert.equal(selfPut.stato, 400);
    assert.ok(selfPut.corpo.messaggio.includes('sé stesso'));

    const cardioPut = await chiedi('PUT', `/schede/${base.corpo.dati.id}/esercizi/${esSchedaId}`, {
      alternative: [tapis.id]
    }, { lingua: 'en' });
    assert.equal(cardioPut.stato, 400);
    assert.ok(cardioPut.corpo.messaggio.toLowerCase().includes('cardio'));

    // Original alternatives were not harmed
    const letta = await chiedi('GET', `/schede/${base.corpo.dati.id}`);
    assert.deepEqual(letta.corpo.dati.esercizi[0].alternative.map(a => a.esercizioId), [chestPress.id]);
  });

  it('cloning, PT creation + assignment, DOCX and GDPR export preserve alternatives', async () => {
    const trainer = await creaUtente({ ruolo: 'PERSONAL_TRAINER' });
    await prisma.iscrizionePT.create({ data: { utenteId: utente.id, trainerId: trainer.id, stato: 'ATTIVA' } });

    const schedaPT = await chiedi('POST', '/pt/schede', {
      titolo: 'PT Push',
      esercizi: [{ esercizioId: panca.id, alternative: [chestPress.id, manubriPiani.id] }]
    }, { chi: trainer });
    assert.equal(schedaPT.stato, 201);
    assert.deepEqual(schedaPT.corpo.dati.esercizi[0].alternative.map(a => [a.ordine, a.esercizioId]), [
      [0, chestPress.id], [1, manubriPiani.id]
    ]);

    const assegnata = await chiedi('POST', `/pt/clienti/${utente.id}/assegna-scheda`, {
      schedaId: schedaPT.corpo.dati.id
    }, { chi: trainer });
    assert.equal(assegnata.stato, 201);
    assert.deepEqual(assegnata.corpo.dati.esercizi[0].alternative.map(a => [a.ordine, a.esercizioId]), [
      [0, chestPress.id], [1, manubriPiani.id]
    ]);

    const clonata = await chiedi('POST', `/schede/${assegnata.corpo.dati.id}/clona`);
    assert.equal(clonata.stato, 201);
    assert.deepEqual(clonata.corpo.dati.esercizi[0].alternative.map(a => [a.ordine, a.esercizioId]), [
      [0, chestPress.id], [1, manubriPiani.id]
    ]);

    // DOCX export in Italian and English
    const docxIt = await server.richiesta('GET', `/schede/${clonata.corpo.dati.id}/docx`, {
      token: tokenPer(utente), lingua: 'it', grezzo: true
    });
    assert.equal(docxIt.stato, 200);
    assert.ok(testoDocx(docxIt.buffer).includes('Riserva: Chest Press, Manubri piani'));

    const docxEn = await server.richiesta('GET', `/schede/${clonata.corpo.dati.id}/docx`, {
      token: tokenPer(utente), lingua: 'en', grezzo: true
    });
    assert.equal(docxEn.stato, 200);
    assert.ok(testoDocx(docxEn.buffer).includes('Backup: Chest Press, Dumbbell Press'));

    // Data export
    const exp = await chiedi('GET', '/utenti/esportazione');
    assert.equal(exp.stato, 200);
    const schedaExport = exp.corpo.schede.find(s => s.id === clonata.corpo.dati.id);
    assert.deepEqual(schedaExport.esercizi[0].alternative.map(a => a.esercizio.nome), ['Chest Press', 'Dumbbell Press']);
  });
});

describe('workouts, records, ultimi-carichi, history, progression and save-as-plan', () => {
  let scheda;
  beforeEach(async () => {
    scheda = (await chiedi('POST', '/schede', {
      titolo: 'Upper',
      esercizi: [
        { esercizioId: panca.id, gruppo: 1, recuperoSecondi: 0, alternative: [chestPress.id, manubriPiani.id] },
        { esercizioId: squat.id, gruppo: 1, recuperoSecondi: 90 }
      ]
    })).corpo.dati;
  });

  it('start & detail include backup exercises; logging set with esercizioPrevistoId works, validates and isolates records/ultimi-carichi', async () => {
    const avviata = await chiedi('POST', '/sessioni', { schedaId: scheda.id });
    assert.equal(avviata.stato, 201);
    assert.deepEqual(avviata.corpo.dati.scheda.esercizi[0].alternative.map(a => a.esercizioId), [chestPress.id, manubriPiani.id]);

    const sid = avviata.corpo.dati.id;

    // Invalid esercizioPrevistoId cases -> 400 in it/en
    for (const bad of [chestPress.id, 99999, 'abc', 0, -3, 1.5, 2147483648, '']) {
      const it = await chiedi('POST', `/sessioni/${sid}/serie`, {
        esercizioId: chestPress.id, esercizioPrevistoId: bad, serieNumero: 1, pesoEffettivo: 70, repEffettive: 10
      }, { lingua: 'it' });
      assert.equal(it.stato, 400, String(bad));
      assert.equal(it.corpo.messaggio, "L'esercizio previsto non è valido");

      const en = await chiedi('POST', `/sessioni/${sid}/serie`, {
        esercizioId: chestPress.id, esercizioPrevistoId: bad, serieNumero: 1, pesoEffettivo: 70, repEffettive: 10
      }, { lingua: 'en' });
      assert.equal(en.stato, 400, String(bad));
      assert.equal(en.corpo.messaggio, 'The planned exercise is not valid');
    }

    // Log backup set for panca using chestPress -> keeps superset gruppo 1 from panca
    const logRes = await chiedi('POST', `/sessioni/${sid}/serie`, {
      esercizioId: chestPress.id,
      esercizioPrevistoId: panca.id,
      serieNumero: 1,
      pesoEffettivo: 75,
      repEffettive: 10
    });
    assert.equal(logRes.stato, 201);
    assert.equal(logRes.corpo.dati.esercizioPrevistoId, panca.id);
    assert.equal(logRes.corpo.dati.esercizioPrevisto.nomeIt, 'Panca piana');
    assert.equal(logRes.corpo.dati.gruppo, 1);

    // Detail returns esercizioPrevisto and scheda alternatives
    const det = await chiedi('GET', `/sessioni/${sid}`);
    assert.deepEqual(det.corpo.dati.scheda.esercizi[0].alternative.map(a => a.esercizioId), [chestPress.id, manubriPiani.id]);
    assert.equal(det.corpo.dati.logSerie[0].esercizioPrevistoId, panca.id);
    assert.equal(det.corpo.dati.logSerie[0].esercizioPrevisto.nome, 'Bench Press');

    // Complete workout: record goes ONLY to chestPress, NEVER to panca
    const chiusa = await chiedi('PATCH', `/sessioni/${sid}/completa`, {});
    assert.equal(chiusa.stato, 200);
    assert.deepEqual(chiusa.corpo.recordPersonali.map(r => [r.esercizioId, r.pesoMaxRaggiunto]), [[chestPress.id, 75]]);
    assert.equal(await prisma.recordPersonale.count({ where: { utenteId: utente.id, esercizioId: panca.id } }), 0);

    // ultimi-carichi: panca stays empty, chestPress has the session
    const carichi = (await chiedi('GET', `/sessioni/ultimi-carichi?esercizi=${panca.id},${chestPress.id}`)).corpo.dati;
    assert.equal(carichi[panca.id], undefined);
    assert.equal(carichi[chestPress.id].serie[0].pesoEffettivo, 75);

    // History returns esercizioPrevistoId and esercizioPrevisto
    const [storico] = (await chiedi('GET', '/sessioni/storico')).corpo.dati;
    assert.equal(storico.esercizi[0].serie[0].esercizioPrevistoId, panca.id);
    assert.equal(storico.esercizi[0].serie[0].esercizioPrevisto.nomeIt, 'Panca piana');

    // PATCH /sessioni/:id without sending esercizioPrevistoId preserves it, and adding a set inherits it
    const corretta = await chiedi('PATCH', `/sessioni/${sid}`, {
      serie: [
        { id: logRes.corpo.dati.id, pesoEffettivo: 80, repEffettive: 8 },
        { esercizioId: chestPress.id, pesoEffettivo: 80, repEffettive: 8 }
      ]
    });
    assert.equal(corretta.stato, 200);
    assert.deepEqual(
      corretta.corpo.dati.esercizi[0].serie.map(s => [s.pesoEffettivo, s.esercizioPrevistoId]),
      [[80, panca.id], [80, panca.id]]
    );

    // Export carries esercizioPrevistoId
    const exp = await chiedi('GET', '/utenti/esportazione');
    assert.equal(exp.corpo.allenamenti[0].serie[0].esercizioPrevistoId, panca.id);
    assert.equal(exp.corpo.allenamenti[0].serie[0].esercizioPrevisto.nome, 'Bench Press');

    // Progression marks the backup day with comeRiserva: true and esercizioPrevisto
    const prog = await chiedi('GET', `/statistiche/progressione/${chestPress.id}`);
    assert.equal(prog.stato, 200);
    assert.equal(prog.corpo.dati[0].comeRiserva, true);
    assert.deepEqual(prog.corpo.dati[0].esercizioPrevisto, { id: panca.id, nome: 'Bench Press', nomeIt: 'Panca piana' });
  });

  it('POST /sessioni/passata saves esercizioPrevistoId, validates it and attributes records to performed exercise', async () => {
    const passataErr = await chiedi('POST', '/sessioni/passata', {
      schedaId: scheda.id,
      dataInizio: giorniFa(3).toISOString(),
      durataMinuti: 45,
      serie: [{ esercizioId: manubriPiani.id, esercizioPrevistoId: manubriPiani.id, serieNumero: 1, pesoEffettivo: 30, repEffettive: 10 }]
    });
    assert.equal(passataErr.stato, 400);
    assert.equal(passataErr.corpo.messaggio, "L'esercizio previsto non è valido");

    const passataOk = await chiedi('POST', '/sessioni/passata', {
      schedaId: scheda.id,
      dataInizio: giorniFa(3).toISOString(),
      durataMinuti: 45,
      serie: [{ esercizioId: manubriPiani.id, esercizioPrevistoId: panca.id, serieNumero: 1, pesoEffettivo: 32, repEffettive: 10 }]
    });
    assert.equal(passataOk.stato, 201);
    assert.deepEqual(passataOk.corpo.recordPersonali.map(r => [r.esercizioId, r.pesoMaxRaggiunto]), [[manubriPiani.id, 32]]);

    const serieDb = await prisma.logSerie.findFirst({ where: { sessioneId: passataOk.corpo.dati.id } });
    assert.equal(serieDb.esercizioPrevistoId, panca.id);
    assert.equal(serieDb.gruppo, 1);
  });

  it('salvaComeScheda keeps planned exercise, total sets, rest, notes and backups when sets used a backup', async () => {
    const conNote = (await chiedi('POST', '/schede', {
      titolo: 'Spinta con note',
      esercizi: [
        { esercizioId: panca.id, gruppo: 1, recuperoSecondi: 120, note: 'Scapole addotte', alternative: [chestPress.id, manubriPiani.id] },
        { esercizioId: squat.id, gruppo: 1, recuperoSecondi: 90 }
      ]
    })).corpo.dati;

    const avviata = (await chiedi('POST', '/sessioni', { schedaId: conNote.id })).corpo.dati;
    // Mixed: 1 set on original + 2 sets on backup + 1 set on superset partner
    await chiedi('POST', `/sessioni/${avviata.id}/serie`, {
      esercizioId: panca.id, serieNumero: 1, pesoEffettivo: 60, repEffettive: 10
    });
    await chiedi('POST', `/sessioni/${avviata.id}/serie`, {
      esercizioId: chestPress.id, esercizioPrevistoId: panca.id, serieNumero: 1, pesoEffettivo: 70, repEffettive: 8
    });
    await chiedi('POST', `/sessioni/${avviata.id}/serie`, {
      esercizioId: chestPress.id, esercizioPrevistoId: panca.id, serieNumero: 2, pesoEffettivo: 70, repEffettive: 6
    });
    await chiedi('POST', `/sessioni/${avviata.id}/serie`, {
      esercizioId: squat.id, serieNumero: 1, pesoEffettivo: 90, repEffettive: 8
    });
    await chiedi('PATCH', `/sessioni/${avviata.id}/completa`, {});

    const salvata = await chiedi('POST', `/sessioni/${avviata.id}/scheda`, { titolo: 'Dal vivo' });
    assert.equal(salvata.stato, 201);

    const det = await chiedi('GET', `/schede/${salvata.corpo.dati.id}`);
    assert.equal(det.corpo.dati.esercizi.length, 2);
    const primo = det.corpo.dati.esercizi[0];
    assert.equal(primo.esercizioId, panca.id);
    assert.equal(primo.serieTarget, 3);
    assert.equal(primo.repTarget, '6-10');
    assert.equal(primo.recuperoSecondi, 120);
    assert.equal(primo.note, 'Scapole addotte');
    assert.equal(primo.gruppo, 1);
    assert.deepEqual(primo.alternative.map(a => a.esercizioId), [chestPress.id, manubriPiani.id]);
  });
});

describe('GET /esercizi/:id/alternative', () => {
  it('ranks same-muscle alternatives by movement, mechanics/force and user context, handles cardio/404/400/401', async () => {
    const pal = await prisma.palestra.create({ data: { nomeCatena: 'Fit', citta: 'Roma', indirizzo: 'Via 1' } });
    await prisma.palestraAttrezzatura.create({ data: { palestraId: pal.id, attrezzaturaId: macchina.id } });
    await prisma.utente.update({ where: { id: utente.id }, data: { palestraId: pal.id } });
    await prisma.esercizioPreferito.create({ data: { utenteId: utente.id, esercizioId: manubriPiani.id } });

    const altraSessione = await prisma.sessioneAllenamento.create({
      data: {
        utenteId: utente.id,
        dataInizio: giorniFa(1),
        dataFine: giorniFa(1),
        logSerie: { create: [{ esercizioId: chestPress.id, serieNumero: 1, pesoEffettivo: 50, repEffettive: 10 }] }
      }
    });
    assert.ok(altraSessione.id);

    // Unauthenticated -> 401
    assert.equal((await server.richiesta('GET', `/esercizi/${panca.id}/alternative`)).stato, 401);
    // Invalid id -> 400
    assert.equal((await chiedi('GET', '/esercizi/abc/alternative')).stato, 400);
    // Not found -> 404
    assert.equal((await chiedi('GET', '/esercizi/99999/alternative')).stato, 404);
    // Old /catalogo prefix is not mounted -> 404
    assert.equal((await chiedi('GET', `/catalogo/esercizi/${panca.id}/alternative`)).stato, 404);
    // Cardio -> []
    const cardioRes = await chiedi('GET', `/esercizi/${tapis.id}/alternative`);
    assert.equal(cardioRes.stato, 200);
    assert.deepEqual(cardioRes.corpo.dati, []);

    const res = await chiedi('GET', `/esercizi/${panca.id}/alternative`);
    assert.equal(res.stato, 200);
    // chestPress has 2 context signals (already done + in gym), manubriPiani has 1 (favourite), crociCavi has different movement/mechanics
    assert.deepEqual(res.corpo.dati.map(e => e.id), [chestPress.id, manubriPiani.id, crociCavi.id]);
    assert.equal(res.corpo.dati[0].attrezzatura.nome, 'Chest Press Machine');
  });
});
