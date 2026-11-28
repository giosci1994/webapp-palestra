// Free-text limits across plans, PT appointments and announcements, user bio,
// AI assistant and chat messages. Exact-limit values are saved, limit + 1 is
// refused with 400 (or socket error) in the language of the request, and
// nothing changes in the database.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, creaEsercizio, creaScheda, tokenPer } from '../supporto/dati.js';
import { TESTO_LIBERO_MASSIMO } from '../../src/middleware/validazione.js';
import { TITOLO_MASSIMO } from '../../src/validators/schede.schema.js';
import { BIO_MASSIMA } from '../../src/validators/utenti.schema.js';
import { MESSAGGIO_AI_MASSIMO } from '../../src/services/assistente.service.js';
import { gestoreChatMessaggi } from '../../src/socket/gestori/chat.gestore.js';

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
  await prisma.iscrizionePT.create({ data: { utenteId: utente.id, trainerId: trainer.id, stato: 'ATTIVA' } });
  esercizio = await creaEsercizio();
  scheda = await creaScheda(utente, [esercizio]);
});

const chiedi = (chi, metodo, percorso, corpo, lingua = 'it') =>
  server.richiesta(metodo, percorso, { token: tokenPer(chi), corpo, lingua });

/** The request is a 400 in Italian and in English, with these exact messages */
async function rifiutata(chi, metodo, percorso, corpo, italiano, inglese) {
  const it = await chiedi(chi, metodo, percorso, corpo);
  assert.equal(it.stato, 400, `${metodo} ${percorso} → ${it.stato} ${it.corpo?.messaggio}`);
  assert.equal(it.corpo.messaggio, italiano);
  const en = await chiedi(chi, metodo, percorso, corpo, 'en');
  assert.equal(en.stato, 400);
  assert.equal(en.corpo.messaggio, inglese);
}

it('shared limits keep their expected values', () => {
  assert.equal(TESTO_LIBERO_MASSIMO, 2000);
  assert.equal(TITOLO_MASSIMO, 100);
  assert.equal(BIO_MASSIMA, 200);
  assert.equal(MESSAGGIO_AI_MASSIMO, 1000);
});

describe('plan descriptions', () => {
  const GIUSTA = 'x'.repeat(2000);
  const LUNGA = 'x'.repeat(2001);
  const SCHEDE_IT = 'La descrizione è troppo lunga (al massimo 2000 caratteri)';
  const SCHEDE_EN = 'The description is too long (at most 2000 characters)';
  const PT_IT = 'La descrizione è troppo lunga: al massimo 2000 caratteri';
  const PT_EN = 'The description is too long: at most 2000 characters';

  it('POST /schede and PUT /schede/:id', async () => {
    await rifiutata(utente, 'POST', '/schede', { titolo: 'Troppo lunga', descrizione: LUNGA }, SCHEDE_IT, SCHEDE_EN);
    assert.equal(await prisma.schedaAllenamento.count(), 1);

    const creata = await chiedi(utente, 'POST', '/schede', { titolo: 'Giusta', descrizione: GIUSTA });
    assert.equal(creata.stato, 201, creata.corpo?.messaggio);
    const id = creata.corpo.dati.id;
    assert.equal((await prisma.schedaAllenamento.findUnique({ where: { id } })).descrizione, GIUSTA);

    await rifiutata(utente, 'PUT', `/schede/${id}`, { descrizione: LUNGA }, SCHEDE_IT, SCHEDE_EN);
    assert.equal((await prisma.schedaAllenamento.findUnique({ where: { id } })).descrizione, GIUSTA);

    const modificata = await chiedi(utente, 'PUT', `/schede/${id}`, { descrizione: GIUSTA.slice(1) });
    assert.equal(modificata.stato, 200, modificata.corpo?.messaggio);
    assert.equal((await prisma.schedaAllenamento.findUnique({ where: { id } })).descrizione, GIUSTA.slice(1));
  });

  it('a plan saved before the limit with a longer description is still cloned and assigned as it is', async () => {
    const vecchia = 'x'.repeat(2500);
    await prisma.schedaAllenamento.update({ where: { id: scheda.id }, data: { descrizione: vecchia } });

    const clonata = await chiedi(utente, 'POST', `/schede/${scheda.id}/clona`);
    assert.equal(clonata.stato, 201, clonata.corpo?.messaggio);
    assert.equal(clonata.corpo.dati.descrizione, vecchia);

    // Editing another field keeps working; sending the long description back refuses it
    assert.equal((await chiedi(utente, 'PUT', `/schede/${scheda.id}`, { titolo: 'Rinominata' })).stato, 200);
    await rifiutata(utente, 'PUT', `/schede/${scheda.id}`, { descrizione: vecchia }, SCHEDE_IT, SCHEDE_EN);

    const schedaPT = await creaScheda(trainer, [esercizio], { descrizione: vecchia });
    const assegnata = await chiedi(trainer, 'POST', `/pt/clienti/${utente.id}/assegna-scheda`, { schedaId: schedaPT.id });
    assert.equal(assegnata.stato, 201, assegnata.corpo?.messaggio);
    assert.equal(assegnata.corpo.dati.descrizione, vecchia);
  });

  it('POST /pt/schede', async () => {
    const corpo = descrizione => ({ titolo: 'Forza', descrizione, esercizi: [{ esercizioId: esercizio.id }] });
    await rifiutata(trainer, 'POST', '/pt/schede', corpo(LUNGA), PT_IT, PT_EN);
    assert.equal(await prisma.schedaAllenamento.count(), 1);

    const creata = await chiedi(trainer, 'POST', '/pt/schede', corpo(GIUSTA));
    assert.equal(creata.stato, 201, creata.corpo?.messaggio);
    assert.equal((await prisma.schedaAllenamento.findUnique({ where: { id: creata.corpo.dati.id } })).descrizione, GIUSTA);
  });
});

describe('PT appointments', () => {
  const TITOLO_OK = 't'.repeat(100);
  const TITOLO_LUNGO = 't'.repeat(101);
  const DESC_OK = 'd'.repeat(2000);
  const DESC_LUNGA = 'd'.repeat(2001);
  const TITOLO_IT = 'Il titolo è troppo lungo: al massimo 100 caratteri';
  const TITOLO_EN = 'The title is too long: at most 100 characters';
  const DESC_IT = 'La descrizione è troppo lunga: al massimo 2000 caratteri';
  const DESC_EN = 'The description is too long: at most 2000 characters';

  it('POST /pt/appuntamenti and PATCH /pt/appuntamenti/:id', async () => {
    const base = { clienteId: utente.id, titolo: 'Check', dataOra: '2030-01-07T10:00:00Z' };

    // Empty or whitespace-only titles keep the "required" message, never "too long"
    for (const titoloVuoto of ['', '   ', ' '.repeat(101)]) {
      await rifiutata(trainer, 'POST', '/pt/appuntamenti', { ...base, titolo: titoloVuoto },
        'Il titolo è obbligatorio', 'The title is required');
    }

    await rifiutata(trainer, 'POST', '/pt/appuntamenti', { ...base, titolo: TITOLO_LUNGO }, TITOLO_IT, TITOLO_EN);
    await rifiutata(trainer, 'POST', '/pt/appuntamenti', { ...base, descrizione: DESC_LUNGA }, DESC_IT, DESC_EN);
    assert.equal(await prisma.appuntamentoPT.count(), 0);

    const creato = await chiedi(trainer, 'POST', '/pt/appuntamenti', { ...base, titolo: TITOLO_OK, descrizione: DESC_OK });
    assert.equal(creato.stato, 201, creato.corpo?.messaggio);
    const id = creato.corpo.dati.id;
    let salvato = await prisma.appuntamentoPT.findUnique({ where: { id } });
    assert.equal(salvato.titolo, TITOLO_OK);
    assert.equal(salvato.descrizione, DESC_OK);

    for (const titoloVuoto of ['', '   ', ' '.repeat(101)]) {
      await rifiutata(trainer, 'PATCH', `/pt/appuntamenti/${id}`, { titolo: titoloVuoto },
        'Il titolo è obbligatorio', 'The title is required');
    }
    await rifiutata(trainer, 'PATCH', `/pt/appuntamenti/${id}`, { titolo: TITOLO_LUNGO }, TITOLO_IT, TITOLO_EN);
    await rifiutata(trainer, 'PATCH', `/pt/appuntamenti/${id}`, { descrizione: DESC_LUNGA }, DESC_IT, DESC_EN);
    salvato = await prisma.appuntamentoPT.findUnique({ where: { id } });
    assert.equal(salvato.titolo, TITOLO_OK);
    assert.equal(salvato.descrizione, DESC_OK);

    const modificato = await chiedi(trainer, 'PATCH', `/pt/appuntamenti/${id}`, {
      titolo: TITOLO_OK.slice(1),
      descrizione: DESC_OK.slice(1)
    });
    assert.equal(modificato.stato, 200, modificato.corpo?.messaggio);
    salvato = await prisma.appuntamentoPT.findUnique({ where: { id } });
    assert.equal(salvato.titolo, TITOLO_OK.slice(1));
    assert.equal(salvato.descrizione, DESC_OK.slice(1));
  });
});

describe('PT announcements', () => {
  const TITOLO_OK = 't'.repeat(100);
  const TITOLO_LUNGO = 't'.repeat(101);
  const CONTENUTO_OK = 'c'.repeat(2000);
  const CONTENUTO_LUNGO = 'c'.repeat(2001);

  it('POST /pt/annunci', async () => {
    await rifiutata(trainer, 'POST', '/pt/annunci', { titolo: TITOLO_LUNGO, contenuto: 'Ok' },
      'Il titolo è troppo lungo: al massimo 100 caratteri', 'The title is too long: at most 100 characters');
    await rifiutata(trainer, 'POST', '/pt/annunci', { titolo: 'Ok', contenuto: CONTENUTO_LUNGO },
      'Il contenuto è troppo lungo: al massimo 2000 caratteri', 'The content is too long: at most 2000 characters');
    assert.equal(await prisma.annuncioPT.count(), 0);

    const creato = await chiedi(trainer, 'POST', '/pt/annunci', { titolo: TITOLO_OK, contenuto: CONTENUTO_OK });
    assert.equal(creato.stato, 201, creato.corpo?.messaggio);
    const salvato = await prisma.annuncioPT.findUnique({ where: { id: creato.corpo.dati.id } });
    assert.equal(salvato.titolo, TITOLO_OK);
    assert.equal(salvato.contenuto, CONTENUTO_OK);
  });
});

describe('user bio', () => {
  const BIO_OK = 'b'.repeat(200);
  const BIO_LUNGA = 'b'.repeat(201);

  it('PATCH /utenti/completa-profilo', async () => {
    await rifiutata(utente, 'PATCH', '/utenti/completa-profilo', { bio: BIO_LUNGA },
      'La bio deve essere un testo di al massimo 200 caratteri', 'The bio must be text of at most 200 characters');
    let salvato = await prisma.utente.findUnique({ where: { id: utente.id } });
    assert.equal(salvato.bio, null);
    assert.equal(salvato.profiloCompletato, false);

    const buona = await chiedi(utente, 'PATCH', '/utenti/completa-profilo', { bio: BIO_OK });
    assert.equal(buona.stato, 200, buona.corpo?.messaggio);
    salvato = await prisma.utente.findUnique({ where: { id: utente.id } });
    assert.equal(salvato.bio, BIO_OK);
    assert.equal(salvato.profiloCompletato, true);
  });

  it('PATCH /utenti/profilo', async () => {
    await rifiutata(utente, 'PATCH', '/utenti/profilo', { bio: BIO_LUNGA },
      'La bio non può superare i 200 caratteri', "The bio can't be longer than 200 characters");
    assert.equal((await prisma.utente.findUnique({ where: { id: utente.id } })).bio, null);

    const buona = await chiedi(utente, 'PATCH', '/utenti/profilo', { bio: BIO_OK });
    assert.equal(buona.stato, 200, buona.corpo?.messaggio);
    assert.equal((await prisma.utente.findUnique({ where: { id: utente.id } })).bio, BIO_OK);
  });
});

describe('AI assistant messages', () => {
  it('POST /assistente/chiedi refuses 1001 characters and accepts 1000', async () => {
    await rifiutata(utente, 'POST', '/assistente/chiedi', { messaggio: 'a'.repeat(1001) },
      'Il messaggio non può superare 1000 caratteri', "The message can't be longer than 1000 characters");
    // Passes length validation and reaches the missing Gemini key check (503)
    const valida = await chiedi(utente, 'POST', '/assistente/chiedi', { messaggio: 'a'.repeat(1000) });
    assert.equal(valida.stato, 503);
    assert.equal(valida.corpo.codice, 'AI_NON_CONFIGURATA');
    assert.equal(await prisma.messaggioAI.count(), 0);
  });
});

describe('chat socket messages', () => {
  /** Minimal socket stand-in: invokes the handler directly without proteggiGestori */
  function socketFinto(chi) {
    const eventi = {};
    const socket = {
      utente: { utenteId: chi.id },
      on: (nome, funzione) => { eventi[nome] = funzione; },
      join() {},
      leave() {},
      to: () => ({ emit() {} })
    };
    gestoreChatMessaggi({ to: () => ({ emit() {} }) }, socket, new Map());
    return (nome, dati) => new Promise((risolvi, rifiuta) => {
      try {
        Promise.resolve(eventi[nome](dati, risolvi)).catch(rifiuta);
      } catch (errore) {
        rifiuta(errore);
      }
    });
  }

  it('chat:invia_messaggio checks length (2000 ok, 2001 error) and bad payloads in it/en', async () => {
    const italiano = await creaUtente({ lingua: 'it' });
    const inglese = await creaUtente({ lingua: 'en' });
    const convIt = await prisma.conversazione.create({
      data: { partecipanti: { create: [{ utenteId: italiano.id }] } }
    });
    const convEn = await prisma.conversazione.create({
      data: { partecipanti: { create: [{ utenteId: inglese.id }] } }
    });
    const inviaIt = socketFinto(italiano);
    const inviaEn = socketFinto(inglese);

    const lungoIt = await inviaIt('chat:invia_messaggio', { conversazioneId: convIt.id, contenuto: 'x'.repeat(2001) });
    assert.equal(lungoIt.errore, 'Messaggio troppo lungo (max 2000 caratteri)');
    const lungoEn = await inviaEn('chat:invia_messaggio', { conversazioneId: convEn.id, contenuto: 'x'.repeat(2001) });
    assert.equal(lungoEn.errore, 'Message too long (max 2000 characters)');

    // Non-strings and NUL characters must return datiNonValidi cleanly without throwing
    for (const nonValido of [123, { a: 1 }, ['x'], true, null, 'ciao\u0000mondo']) {
      const resIt = await inviaIt('chat:invia_messaggio', { conversazioneId: convIt.id, contenuto: nonValido });
      assert.equal(resIt.errore, 'Dati messaggio non validi', JSON.stringify(nonValido));
      const resEn = await inviaEn('chat:invia_messaggio', { conversazioneId: convEn.id, contenuto: nonValido });
      assert.equal(resEn.errore, 'Invalid message data', JSON.stringify(nonValido));
    }
    assert.equal(await prisma.messaggio.count(), 0);

    const giusto = await inviaIt('chat:invia_messaggio', { conversazioneId: convIt.id, contenuto: 'x'.repeat(2000) });
    assert.equal(giusto.successo, true);
    assert.equal(giusto.messaggio.contenuto, 'x'.repeat(2000));
    assert.equal(await prisma.messaggio.count(), 1);
    await new Promise(risolvi => setTimeout(risolvi, 50));
  });
});
