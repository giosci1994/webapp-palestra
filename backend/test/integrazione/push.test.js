// Push notifications: device subscriptions, sends and the end of the rest.
// The real send (web-push to the browsers' push services) is simulated.
import { describe, it, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import webpush from 'web-push';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, tokenPer } from '../supporto/dati.js';
import { creaNotifica } from '../../src/services/notifiche.service.js';

let server;
let utente;
let invii;

const iscrizione = (n = 1) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/dispositivo-${n}`,
  keys: { p256dh: `chiave-${n}`, auth: `segreto-${n}` }
});
const chiama = (metodo, percorso, corpo, chi = utente) =>
  server.richiesta(metodo, `/notifiche/push${percorso}`, { token: tokenPer(chi), corpo });
const attendi = ms => new Promise(risolvi => setTimeout(risolvi, ms));

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente();
  invii = mock.method(webpush, 'sendNotification', async () => ({ statusCode: 201 }));
});

describe('push senza chiavi VAPID', () => {
  it('risultano spente e non si puo\' iscriversi', async () => {
    const stato = await chiama('GET', '');
    assert.deepEqual(stato.corpo.dati, { attive: false, chiave: null, dispositivi: 0 });
    assert.equal((await chiama('POST', '/iscrizione', iscrizione())).stato, 400);
  });
});

describe('push con le chiavi VAPID', () => {
  before(() => {
    const chiavi = webpush.generateVAPIDKeys();
    process.env.VAPID_CHIAVE_PUBBLICA = chiavi.publicKey;
    process.env.VAPID_CHIAVE_PRIVATA = chiavi.privateKey;
  });

  it('un dispositivo si iscrive e si toglie; lo stesso browser passa a chi ci entra', async () => {
    assert.equal((await chiama('GET', '')).corpo.dati.chiave, process.env.VAPID_CHIAVE_PUBBLICA);
    assert.equal((await chiama('POST', '/iscrizione', iscrizione())).stato, 201);
    assert.equal((await chiama('POST', '/iscrizione', iscrizione())).stato, 201); // again: no duplicate
    assert.equal((await chiama('GET', '')).corpo.dati.dispositivi, 1);

    const altro = await creaUtente();
    await chiama('POST', '/iscrizione', iscrizione(), altro);
    assert.equal((await chiama('GET', '')).corpo.dati.dispositivi, 0);
    assert.equal((await chiama('GET', '', undefined, altro)).corpo.dati.dispositivi, 1);

    // Someone else's device cannot be removed
    await chiama('DELETE', '/iscrizione', { endpoint: iscrizione().endpoint });
    assert.equal(await prisma.iscrizionePush.count(), 1);
    await chiama('DELETE', '/iscrizione', { endpoint: iscrizione().endpoint }, altro);
    assert.equal(await prisma.iscrizionePush.count(), 0);
  });

  it('iscrizioni non valide: 400', async () => {
    for (const corpo of [
      {}, { endpoint: 'http://non-sicuro.example/x', keys: iscrizione().keys },
      { endpoint: 'non un indirizzo', keys: iscrizione().keys }, { endpoint: iscrizione().endpoint },
      { endpoint: iscrizione().endpoint, keys: { p256dh: 'x'.repeat(300), auth: 'y' } }
    ]) {
      assert.equal((await chiama('POST', '/iscrizione', corpo)).stato, 400, JSON.stringify(corpo).slice(0, 60));
    }
  });

  it('la prova arriva a tutti i dispositivi dell\'utente', async () => {
    await chiama('POST', '/iscrizione', iscrizione(1));
    await chiama('POST', '/iscrizione', iscrizione(2));
    const risposta = await chiama('POST', '/prova');
    assert.equal(risposta.corpo.dati.raggiunti, 2);
    const [destinatario, contenuto, opzioni] = invii.mock.calls[0].arguments;
    assert.deepEqual(destinatario.keys, iscrizione(1).keys);
    assert.deepEqual([JSON.parse(contenuto).titolo, JSON.parse(contenuto).sempre], ['🔔 Notifiche attive', true]);
    assert.equal(opzioni.urgency, 'normal');
  });

  it('un\'iscrizione revocata dal browser (410) si cancella', async () => {
    await chiama('POST', '/iscrizione', iscrizione());
    invii.mock.mockImplementation(async () => { throw Object.assign(new Error('Gone'), { statusCode: 410 }); });
    assert.equal((await chiama('POST', '/prova')).corpo.dati.raggiunti, 0);
    assert.equal(await prisma.iscrizionePush.count(), 0);
  });

  it('the test says when the asking device\'s subscription was rejected (410) and deleted', async () => {
    await chiama('POST', '/iscrizione', iscrizione(1));
    await chiama('POST', '/iscrizione', iscrizione(2));
    invii.mock.mockImplementation(async ({ endpoint }) => {
      if (endpoint === iscrizione(1).endpoint) throw Object.assign(new Error('Gone'), { statusCode: 410 });
      return { statusCode: 201 };
    });
    const risposta = await chiama('POST', '/prova', { endpoint: iscrizione(1).endpoint });
    assert.deepEqual(risposta.corpo.dati, { raggiunti: 1, revocate: 1, revocataQuesta: true });
    assert.deepEqual((await prisma.iscrizionePush.findMany()).map(i => i.endpoint), [iscrizione(2).endpoint]);
  });

  it('another device\'s rejected subscription, or no endpoint sent, is not this device\'s', async () => {
    await chiama('POST', '/iscrizione', iscrizione(1));
    await chiama('POST', '/iscrizione', iscrizione(2));
    invii.mock.mockImplementation(async ({ endpoint }) => {
      if (endpoint === iscrizione(2).endpoint) throw Object.assign(new Error('Not found'), { statusCode: 404 });
      return { statusCode: 201 };
    });
    assert.deepEqual((await chiama('POST', '/prova', { endpoint: iscrizione(1).endpoint })).corpo.dati, { raggiunti: 1, revocate: 1, revocataQuesta: false });
    invii.mock.mockImplementation(async () => { throw Object.assign(new Error('Gone'), { statusCode: 410 }); });
    assert.deepEqual((await chiama('POST', '/prova')).corpo.dati, { raggiunti: 0, revocate: 1, revocataQuesta: false });
  });

  it('the test with an invalid endpoint: 400', async () => {
    assert.equal((await chiama('POST', '/prova', { endpoint: 'http://non-sicuro.example/x' })).stato, 400);
  });

  it('le notifiche dell\'app arrivano anche come push', async () => {
    await chiama('POST', '/iscrizione', iscrizione());
    await creaNotifica(null, utente.id, { tipo: 'SISTEMA', titolo: 'Allenamento chiuso', messaggio: 'Prova', percorso: '/storico' });
    await attendi(100);
    assert.deepEqual(JSON.parse(invii.mock.calls[0].arguments[1]), {
      titolo: 'Allenamento chiuso', messaggio: 'Prova', percorso: '/storico', tag: 'SISTEMA'
    });
  });

  it('fine del recupero: la push arriva allo scadere, urgente e con vita breve', async () => {
    await chiama('POST', '/iscrizione', iscrizione());
    assert.equal((await chiama('POST', '/recupero', { secondi: 1, prossimo: 'Panca piana · serie 2', sessioneId: 42 })).stato, 200);
    assert.equal(invii.mock.callCount(), 0);
    await attendi(1300);
    assert.equal(invii.mock.callCount(), 1);
    const [, contenuto, opzioni] = invii.mock.calls[0].arguments;
    // The tap goes back to the workout, not to the list of plans
    assert.deepEqual(JSON.parse(contenuto), {
      titolo: '⏱️ Recupero finito', messaggio: 'Tocca a te: Panca piana · serie 2', percorso: '/allenamento/42', tag: 'recupero'
    });
    assert.deepEqual([opzioni.urgency, opzioni.TTL], ['high', 60]);
  });

  it("from an app that does not send the workout yet, the tap opens the workout page", async () => {
    await chiama('POST', '/iscrizione', iscrizione());
    await chiama('POST', '/recupero', { secondi: 1 });
    await attendi(1300);
    assert.equal(JSON.parse(invii.mock.calls[0].arguments[1]).percorso, '/allenamento');
  });

  it('un recupero interrotto, o sostituito da uno nuovo, non avvisa', async () => {
    await chiama('POST', '/iscrizione', iscrizione());
    await chiama('POST', '/recupero', { secondi: 1 });
    assert.equal((await chiama('DELETE', '/recupero')).corpo.dati.annullato, true);
    await chiama('POST', '/recupero', { secondi: 1 });
    await chiama('POST', '/recupero', { secondi: 3 });
    await attendi(1300);
    assert.equal(invii.mock.callCount(), 0);
    await chiama('DELETE', '/recupero');
  });

  it('recupero non valido: 400', async () => {
    for (const corpo of [
      {}, { secondi: 0 }, { secondi: 901 }, { secondi: '30' }, { secondi: 30, prossimo: 'x'.repeat(121) },
      { secondi: 30, sessioneId: '42' }, { secondi: 30, sessioneId: 0 }, { secondi: 30, sessioneId: 2.5 }, { secondi: 30, sessioneId: 2 ** 31 }
    ]) {
      assert.equal((await chiama('POST', '/recupero', corpo)).stato, 400, JSON.stringify(corpo).slice(0, 60));
    }
  });
});
