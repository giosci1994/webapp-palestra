// Free-text notes: at most TESTO_LIBERO_MASSIMO (2000) characters, like the
// body measurements. 2000 characters are saved, 2001 are a 400 in the
// language of the request, and nothing changes in the database.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, creaEsercizio, creaScheda, creaSessione, tokenPer } from '../supporto/dati.js';
import { TESTO_LIBERO_MASSIMO } from '../../src/middleware/validazione.js';

let server;
let utente;
let trainer;
let esercizio;
let scheda;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente();
  trainer = await creaUtente({ ruolo: 'PERSONAL_TRAINER' });
  esercizio = await creaEsercizio();
  scheda = await creaScheda(utente, [esercizio]);
});

const GIUSTE = 'x'.repeat(2000);
const LUNGHE = 'x'.repeat(2001);
const chiedi = (chi, metodo, percorso, corpo, lingua = 'it') => server.richiesta(metodo, percorso, { token: tokenPer(chi), corpo, lingua });

/** The body with too long notes is a 400 in Italian and in English, with these messages */
async function rifiutata(chi, metodo, percorso, corpo, italiano, inglese) {
  const it = await chiedi(chi, metodo, percorso, corpo);
  assert.equal(it.stato, 400, `${metodo} ${percorso} → ${it.stato} ${it.corpo?.messaggio}`);
  assert.equal(it.corpo.messaggio, italiano);
  const en = await chiedi(chi, metodo, percorso, corpo, 'en');
  assert.equal(en.stato, 400);
  assert.equal(en.corpo.messaggio, inglese);
}

it('the limit is 2000 characters', () => {
  assert.equal(TESTO_LIBERO_MASSIMO, 2000);
});

describe('workout notes', () => {
  const IT = '"noteFinali" può avere al massimo 2000 caratteri';
  const EN = '"noteFinali" can\'t be longer than 2000 characters';

  it('PATCH /sessioni/:id/completa', async () => {
    const sessione = await creaSessione(utente, scheda, { conclusa: false });
    await rifiutata(utente, 'PATCH', `/sessioni/${sessione.id}/completa`, { noteFinali: LUNGHE }, IT, EN);
    assert.equal((await prisma.sessioneAllenamento.findUnique({ where: { id: sessione.id } })).dataFine, null);
    const buona = await chiedi(utente, 'PATCH', `/sessioni/${sessione.id}/completa`, { noteFinali: GIUSTE });
    assert.equal(buona.stato, 200);
    assert.equal((await prisma.sessioneAllenamento.findUnique({ where: { id: sessione.id } })).noteFinali, GIUSTE);
  });

  it('PATCH /sessioni/:id', async () => {
    const sessione = await creaSessione(utente, scheda);
    await rifiutata(utente, 'PATCH', `/sessioni/${sessione.id}`, { noteFinali: LUNGHE }, IT, EN);
    assert.equal((await prisma.sessioneAllenamento.findUnique({ where: { id: sessione.id } })).noteFinali, null);
    const buona = await chiedi(utente, 'PATCH', `/sessioni/${sessione.id}`, { noteFinali: GIUSTE });
    assert.equal(buona.stato, 200);
    assert.equal((await prisma.sessioneAllenamento.findUnique({ where: { id: sessione.id } })).noteFinali, GIUSTE);
  });

  it('POST /sessioni/passata: the final notes and the notes of a set', async () => {
    const dataInizio = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const corpo = (noteFinali, noteSerie) => ({
      schedaId: scheda.id, dataInizio, durataMinuti: 60, noteFinali,
      serie: [{ esercizioId: esercizio.id, serieNumero: 1, pesoEffettivo: 50, repEffettive: 8, noteSerie }]
    });
    await rifiutata(utente, 'POST', '/sessioni/passata', corpo(LUNGHE, null), IT, EN);
    await rifiutata(utente, 'POST', '/sessioni/passata', corpo(null, LUNGHE),
      'Serie 1: "noteSerie" può avere al massimo 2000 caratteri', 'Set 1: "noteSerie" can\'t be longer than 2000 characters');
    assert.equal(await prisma.sessioneAllenamento.count(), 0);
    const buona = await chiedi(utente, 'POST', '/sessioni/passata', corpo(GIUSTE, GIUSTE));
    assert.equal(buona.stato, 201, buona.corpo?.messaggio);
    const salvata = await prisma.sessioneAllenamento.findFirst({ include: { logSerie: true } });
    assert.equal(salvata.noteFinali, GIUSTE);
    assert.equal(salvata.logSerie[0].noteSerie, GIUSTE);
  });

  it('POST /sessioni/:id/serie: the notes of a set', async () => {
    const sessione = await creaSessione(utente, scheda, { conclusa: false });
    const corpo = noteSerie => ({ esercizioId: esercizio.id, serieNumero: 1, pesoEffettivo: 50, repEffettive: 8, noteSerie });
    await rifiutata(utente, 'POST', `/sessioni/${sessione.id}/serie`, corpo(LUNGHE),
      '"noteSerie" può avere al massimo 2000 caratteri', '"noteSerie" can\'t be longer than 2000 characters');
    assert.equal(await prisma.logSerie.count(), 0);
    const buona = await chiedi(utente, 'POST', `/sessioni/${sessione.id}/serie`, corpo(GIUSTE));
    assert.equal(buona.stato, 201, buona.corpo?.messaggio);
    assert.equal((await prisma.logSerie.findFirst()).noteSerie, GIUSTE);
  });
});

describe('scheduled workout notes', () => {
  const IT = 'Le note non possono superare 2000 caratteri';
  const EN = 'The notes can\'t be longer than 2000 characters';

  it('POST /pianificazione and PATCH /pianificazione/:id', async () => {
    await rifiutata(utente, 'POST', '/pianificazione', { schedaId: scheda.id, data: '2030-01-07', note: LUNGHE }, IT, EN);
    assert.equal(await prisma.allenamentoPianificato.count(), 0);
    const creato = await chiedi(utente, 'POST', '/pianificazione', { schedaId: scheda.id, data: '2030-01-07', note: GIUSTE });
    assert.equal(creato.stato, 201, creato.corpo?.messaggio);
    const id = creato.corpo.dati.id;
    assert.equal((await prisma.allenamentoPianificato.findUnique({ where: { id } })).note, GIUSTE);

    await rifiutata(utente, 'PATCH', `/pianificazione/${id}`, { note: LUNGHE }, IT, EN);
    assert.equal((await prisma.allenamentoPianificato.findUnique({ where: { id } })).note, GIUSTE);
    const modificato = await chiedi(utente, 'PATCH', `/pianificazione/${id}`, { note: GIUSTE.slice(1) });
    assert.equal(modificato.stato, 200, modificato.corpo?.messaggio);
    assert.equal((await prisma.allenamentoPianificato.findUnique({ where: { id } })).note, GIUSTE.slice(1));
  });

  it('notes that are not text are a 400, not a 500', async () => {
    const risposta = await chiedi(utente, 'POST', '/pianificazione', { schedaId: scheda.id, data: '2030-01-07', note: { a: 1 } }, 'en');
    assert.equal(risposta.stato, 400);
    assert.equal(risposta.corpo.messaggio, 'The notes must be text');
  });
});

describe('personal trainer notes', () => {
  const IT = 'Le note sono troppo lunghe: al massimo 2000 caratteri';
  const EN = 'The notes are too long: at most 2000 characters';

  it('POST /pt/appuntamenti and PATCH /pt/appuntamenti/:id', async () => {
    await prisma.iscrizionePT.create({ data: { utenteId: utente.id, trainerId: trainer.id, stato: 'ATTIVA' } });
    const corpo = note => ({ clienteId: utente.id, titolo: 'Check', dataOra: '2030-01-07T10:00:00Z', note });
    await rifiutata(trainer, 'POST', '/pt/appuntamenti', corpo(LUNGHE), IT, EN);
    assert.equal(await prisma.appuntamentoPT.count(), 0);
    const creato = await chiedi(trainer, 'POST', '/pt/appuntamenti', corpo(GIUSTE));
    assert.equal(creato.stato, 201, creato.corpo?.messaggio);
    const id = creato.corpo.dati.id;

    await rifiutata(trainer, 'PATCH', `/pt/appuntamenti/${id}`, { note: LUNGHE }, IT, EN);
    const modificato = await chiedi(trainer, 'PATCH', `/pt/appuntamenti/${id}`, { note: GIUSTE.slice(1) });
    assert.equal(modificato.stato, 200, modificato.corpo?.messaggio);
    assert.equal((await prisma.appuntamentoPT.findUnique({ where: { id } })).note, GIUSTE.slice(1));
  });

  it('PATCH /pt/richieste/:id/accetta: the trainer notes', async () => {
    const richiesta = await prisma.iscrizionePT.create({ data: { utenteId: utente.id, trainerId: trainer.id, stato: 'IN_ATTESA' } });
    await rifiutata(trainer, 'PATCH', `/pt/richieste/${richiesta.id}/accetta`, { notePT: LUNGHE },
      'Le note del trainer sono troppo lunghe: al massimo 2000 caratteri', 'The trainer notes are too long: at most 2000 characters');
    assert.equal((await prisma.iscrizionePT.findUnique({ where: { id: richiesta.id } })).stato, 'IN_ATTESA');
    const accettata = await chiedi(trainer, 'PATCH', `/pt/richieste/${richiesta.id}/accetta`, { notePT: GIUSTE });
    assert.equal(accettata.stato, 200, accettata.corpo?.messaggio);
    assert.equal((await prisma.iscrizionePT.findUnique({ where: { id: richiesta.id } })).notePT, GIUSTE);
  });
});
