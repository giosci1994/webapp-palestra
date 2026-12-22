// Read-only personal API tokens: creation, hashing, 5-token limit, dedicated
// fitness endpoint, strict read-only perimeter, account isolation, single and
// password-triggered revocation.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import {
  creaUtente, tokenPer, creaEsercizio, creaScheda, creaSessione, creaRecord, giorniFa
} from '../supporto/dati.js';
import { improntaToken, nuovoToken } from '../../src/utils/token.js';
import { giornoLocale } from '../../src/utils/date.js';

const PASSWORD = 'Password123';

let server;
let utente;
let altro;
let trainer;
let admin;
let esercizio;
let scheda;
let sessione;
let palestra;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());

beforeEach(async () => {
  await svuotaDatabase();
  palestra = await prisma.palestra.create({
    data: { nomeCatena: 'FitClub', citta: 'Copenaghen', indirizzo: 'Via 1' }
  });
  utente = await creaUtente({
    nome: 'Giulia',
    email: 'giulia.privata@test.local',
    password: PASSWORD,
    pesoKg: 62,
    altezzaCm: 168,
    genere: 'F',
    obiettivoFitness: 'Massa Muscolare',
    scalaSforzo: 'rir',
    lingua: 'it',
    linguaApp: 'it',
    fusoOrario: 'Europe/Rome',
    palestraId: palestra.id
  });
  altro = await creaUtente({ nome: 'Marco', email: 'marco.privato@test.local', password: PASSWORD });
  trainer = await creaUtente({ nome: 'Coach Anna', ruolo: 'PERSONAL_TRAINER', password: PASSWORD });
  admin = await creaUtente({ nome: 'Admin Luca', ruolo: 'SUPERADMIN', password: PASSWORD });

  await prisma.iscrizionePT.create({
    data: { utenteId: utente.id, trainerId: trainer.id, stato: 'ATTIVA', notePT: 'nota privata PT' }
  });
  await prisma.collegamentoTelegram.create({
    data: { utenteId: utente.id, telegramChatId: 999888777n, collegatoIl: giorniFa(5) }
  });
  await prisma.refreshToken.create({
    data: { token: 'refresh-segreto', utenteId: utente.id, scadenza: giorniFa(-7), famiglia: 'f1', dispositivo: 'Chrome · Android' }
  });
  await prisma.passkey.create({
    data: { utenteId: utente.id, credenziale: 'cred-1', chiavePubblica: 'pub-1', nome: 'iPhone' }
  });
  await prisma.iscrizionePush.create({
    data: { utenteId: utente.id, endpoint: 'https://push.example/1', p256dh: 'p1', auth: 'a1', dispositivo: 'Android' }
  });
  await prisma.allenamentoNotifica.create({
    data: { utenteId: utente.id, titolo: 'Notifica segreta', messaggio: 'Non deve uscire' }
  });
  await prisma.conversazione.create({
    data: {
      partecipanti: { create: [{ utenteId: utente.id }, { utenteId: altro.id }] },
      messaggi: { create: [{ mittenteId: altro.id, contenuto: 'Messaggio chat privata' }] }
    }
  });
  await prisma.conversazioneAI.create({
    data: {
      utenteId: utente.id, contesto: 'domanda_libera',
      messaggi: { create: [{ ruolo: 'utente', contenuto: 'Domanda AI privata' }] }
    }
  });

  esercizio = await creaEsercizio({ nome: 'Bench Press', nomeIt: 'Panca piana' });
  scheda = await creaScheda(utente, [esercizio], { titolo: 'Spinta' });
  sessione = await creaSessione(utente, scheda, {
    inizio: giorniFa(2), serie: [{ esercizio, peso: 50, rep: 8 }]
  });
  await prisma.sessioneAllenamento.create({
    data: {
      utenteId: utente.id,
      schedaId: null,
      titolo: 'Allenamento libero',
      dataInizio: giorniFa(1),
      dataFine: giorniFa(1),
      durataMinuti: 45
    }
  });
  await creaRecord(utente, esercizio, 50, sessione.dataInizio);
  await prisma.misurazioneCorporea.create({ data: { utenteId: utente.id, peso: 62, grassoCorporeoPct: 21 } });
  await prisma.allenamentoPianificato.create({
    data: { utenteId: utente.id, schedaId: scheda.id, data: giornoLocale(new Date()) }
  });
  await prisma.esercizioPreferito.create({ data: { utenteId: utente.id, esercizioId: esercizio.id } });
  await prisma.schedaPreferita.create({ data: { utenteId: utente.id, schedaId: scheda.id } });
});

const creaToken = (chi, nome = 'Claude', lingua = 'it') =>
  server.richiesta('POST', '/utenti/token-personali', { token: tokenPer(chi), corpo: { nome }, lingua });

describe('personal read-only API tokens', () => {
  it('requires authentication and validates the token name in the request language', async () => {
    assert.equal((await server.richiesta('GET', '/utenti/token-personali')).stato, 401);
    assert.equal((await server.richiesta('POST', '/utenti/token-personali', { corpo: { nome: 'Test' } })).stato, 401);

    for (const corpo of [{}, { nome: '' }, { nome: '   ' }, { nome: 123 }, { nome: ['a'] }, ['a']]) {
      const res = await server.richiesta('POST', '/utenti/token-personali', { token: tokenPer(utente), corpo });
      assert.equal(res.stato, 400, JSON.stringify(corpo));
    }

    const troppoLungo = await creaToken(utente, 'a'.repeat(61), 'en');
    assert.equal(troppoLungo.stato, 400);
    assert.equal(troppoLungo.corpo.messaggio, 'The token name can be at most 60 characters long');
  });

  it('creates a gm_ro_ token once, stores only its SHA-256 fingerprint, lists metadata and enforces max 5 tokens', async () => {
    const creazione = await creaToken(utente, '  Claude  ');
    assert.equal(creazione.stato, 201);
    const { dati } = creazione.corpo;
    assert.equal(dati.nome, 'Claude');
    assert.match(dati.token, /^gm_ro_[0-9a-f]{64}$/);
    assert.equal(dati.prefisso, dati.token.slice(0, 14));
    assert.equal(dati.ultimoUso, null);
    assert.ok(dati.creatoIl);

    // Database must hold only the SHA-256 fingerprint, never the plain token
    const suDb = await prisma.tokenPersonale.findUnique({ where: { id: dati.id } });
    assert.equal(suDb.impronta, improntaToken(dati.token));
    assert.equal(await prisma.tokenPersonale.count({ where: { impronta: dati.token } }), 0);

    // Listing exposes only metadata, never the plain token or fingerprint
    const lista = await server.richiesta('GET', '/utenti/token-personali', { token: tokenPer(utente) });
    assert.equal(lista.stato, 200);
    assert.equal(lista.corpo.dati.length, 1);
    assert.deepEqual(Object.keys(lista.corpo.dati[0]).sort(), ['creatoIl', 'id', 'nome', 'permessi', 'prefisso', 'scadeIl', 'ultimoUso']);
    assert.ok(!lista.testo.includes(dati.token));
    assert.ok(!lista.testo.includes(suDb.impronta));

    // Up to 5 tokens allowed; the 6th fails with 400
    for (let i = 2; i <= 5; i++) {
      assert.equal((await creaToken(utente, `Script ${i}`)).stato, 201);
    }
    const sesto = await creaToken(utente, 'Sesto');
    assert.equal(sesto.stato, 400);
    assert.match(sesto.corpo.messaggio, /5/);

    // Revoking one frees a slot
    const revoca = await server.richiesta('DELETE', `/utenti/token-personali/${dati.id}`, { token: tokenPer(utente) });
    assert.equal(revoca.stato, 200);
    assert.equal((await creaToken(utente, 'Quinto nuovo')).stato, 201);
  });

  it('serves clean fitness JSON on /utenti/dati-allenamento without email, chats, AI, devices or PT client data', async () => {
    const { dati: creato } = (await creaToken(utente, 'Claude')).corpo;

    // Accessible both with normal JWT and with gm_ro_ token
    for (const bearer of [tokenPer(utente), creato.token]) {
      const res = await server.richiesta('GET', '/utenti/dati-allenamento', { token: bearer });
      assert.equal(res.stato, 200);
      assert.equal(res.intestazioni.get('cache-control'), 'no-store');
      assert.equal(res.corpo.formato, 'gymmaster-dati-allenamento');
      assert.equal(res.corpo.versioneFormato, 1);
      assert.ok(res.corpo.esportatoIl);

      assert.deepEqual(Object.keys(res.corpo).sort(), [
        'allenamenti', 'bilancieri', 'eserciziPreferiti', 'esportatoIl', 'formato',
        'misurazioni', 'pianificazione', 'profilo', 'recordPersonali',
        'rotazioni', 'schede', 'schedePreferite', 'versioneFormato'
      ]);

      assert.deepEqual(Object.keys(res.corpo.profilo).sort(), [
        'altezzaCm', 'dataNascita', 'fusoOrario', 'genere', 'id',
        'lingua', 'nome', 'obiettivoFitness', 'palestra', 'pesoKg',
        'puntiEsperienza', 'scalaSforzo'
      ]);
      assert.equal(res.corpo.profilo.nome, 'Giulia');
      assert.equal(res.corpo.profilo.palestra.nomeCatena, 'FitClub');
      assert.equal(res.corpo.schede.length, 1);
      assert.equal(res.corpo.allenamenti.length, 2); // includes free workout without error
      assert.equal(res.corpo.recordPersonali.length, 1);
      assert.equal(res.corpo.misurazioni.length, 1);
      assert.equal(res.corpo.pianificazione.length, 1);
      assert.equal(res.corpo.eserciziPreferiti.length, 1);
      assert.equal(res.corpo.schedePreferite.length, 1);

      // Must never leak private/social/device/PT fields
      for (const vietato of [
        'giulia.privata@test.local', '999888777', 'Messaggio chat privata',
        'Domanda AI privata', 'Notifica segreta', 'Chrome · Android',
        'cred-1', 'push.example', 'nota privata PT', 'passwordHash'
      ]) {
        assert.ok(!res.testo.includes(vietato), `unexpected leak: ${vietato}`);
      }
    }
  });

  it('lists the global plans the user trains, schedules or saves, not the whole catalogue', async () => {
    const globale = { visibilita: 'GLOBALE' };
    const allenata = await creaScheda(admin, [esercizio], { ...globale, titolo: 'Fase 1 · A' });
    const programmata = await creaScheda(admin, [esercizio], { ...globale, titolo: 'Fase 1 · B' });
    const preferita = await creaScheda(admin, [esercizio], { ...globale, titolo: 'Full body' });
    await creaScheda(admin, [esercizio], { ...globale, titolo: 'Catalogo non usata' });
    await creaScheda(altro, [esercizio], { titolo: 'Di Marco' });
    await creaSessione(utente, allenata, { inizio: giorniFa(3), serie: [{ esercizio, peso: 40, rep: 10 }] });
    await prisma.allenamentoPianificato.create({
      data: { utenteId: utente.id, schedaId: programmata.id, data: giornoLocale(giorniFa(-1)) }
    });
    await prisma.schedaPreferita.create({ data: { utenteId: utente.id, schedaId: preferita.id } });
    // Another user's session on a global plan does not bring it into this user's list
    await creaSessione(altro, await creaScheda(admin, [], { ...globale, titolo: 'Usata da Marco' }), { inizio: giorniFa(1) });

    const res = await server.richiesta('GET', '/utenti/dati-allenamento', { token: tokenPer(utente) });
    assert.equal(res.stato, 200);
    assert.deepEqual(res.corpo.schede.map(s => s.titolo).sort(), ['Fase 1 · A', 'Fase 1 · B', 'Full body', 'Spinta']);
    const fase1 = res.corpo.schede.find(s => s.titolo === 'Fase 1 · A');
    assert.equal(fase1.creataDa, 'Admin Luca');
    assert.equal(fase1.esercizi.length, 1);
    assert.equal(res.corpo.schede.find(s => s.titolo === 'Spinta').creataDa, 'Giulia');
  });

  it('allows only read-only fitness GET/HEAD routes, updates ultimoUso throttled and preserves linguaApp/fusoOrario', async () => {
    const { dati: creato } = (await creaToken(utente, 'Script')).corpo;

    // Send different Accept-Language and X-Fuso-Orario: must NOT overwrite the user's phone settings
    const primo = await server.richiesta('GET', '/utenti/profilo', {
      token: creato.token, lingua: 'en', fuso: 'America/New_York'
    });
    assert.equal(primo.stato, 200);
    assert.equal(primo.corpo.dati.nome, 'Giulia');

    // Wait briefly for the background ultimoUso update
    let salvato;
    for (let i = 0; i < 20; i++) {
      salvato = await prisma.tokenPersonale.findUnique({ where: { id: creato.id } });
      if (salvato.ultimoUso) break;
      await new Promise(r => setTimeout(r, 25));
    }
    assert.ok(salvato.ultimoUso, 'ultimoUso should be recorded');

    const utenteDopo = await prisma.utente.findUnique({ where: { id: utente.id } });
    assert.equal(utenteDopo.linguaApp, 'it');
    assert.equal(utenteDopo.fusoOrario, 'Europe/Rome');

    // Throttle: a second request within 60s does not overwrite ultimoUso
    const vecchioUso = new Date(Date.now() - 10 * 1000);
    await prisma.tokenPersonale.update({ where: { id: creato.id }, data: { ultimoUso: vecchioUso } });
    assert.equal((await server.richiesta('HEAD', '/utenti/dati-allenamento', { token: creato.token })).stato, 200);
    await new Promise(r => setTimeout(r, 40));
    const dopoSecondo = await prisma.tokenPersonale.findUnique({ where: { id: creato.id } });
    assert.equal(dopoSecondo.ultimoUso.getTime(), vecchioUso.getTime());

    // All allowed GET endpoints succeed
    for (const rotta of [
      '/utenti/dati-allenamento',
      '/utenti/profilo',
      '/schede',
      `/schede/${scheda.id}`,
      '/schede/preferite',
      `/schede/${scheda.id}/pdf`,
      `/schede/${scheda.id}/docx`,
      `/schede/pdf?ids=${scheda.id}`,
      `/schede/docx?ids=${scheda.id}`,
      '/sessioni',
      '/sessioni/storico',
      `/sessioni/precedente/${scheda.id}`,
      `/sessioni/ultimi-carichi?esercizi=${esercizio.id}`,
      '/sessioni/in-corso',
      `/sessioni/${sessione.id}`,
      '/pianificazione',
      `/pianificazione?utenteId=${utente.id}`,
      '/pianificazione/oggi',
      '/misurazioni',
      '/statistiche/riepilogo',
      '/statistiche/sessioni',
      '/statistiche/consiglio',
      '/statistiche/muscoli',
      '/statistiche/record',
      `/statistiche/progressione/${esercizio.id}`,
      '/statistiche/frequenza',
      '/statistiche/attivita-annuale',
      '/esercizi',
      '/esercizi/preferiti',
      `/esercizi/${esercizio.id}/alternative`,
      '/attrezzature'
    ]) {
      const res = await server.richiesta('GET', rotta, {
        token: creato.token,
        grezzo: rotta.includes('/pdf') || rotta.includes('/docx')
      });
      assert.equal(res.stato, 200, `expected 200 on GET ${rotta}, got ${res.stato}`);
    }
  });

  it('blocks writes (403) and blocks excluded routes (403) with localized messages', async () => {
    const { dati: creato } = (await creaToken(utente, 'Script')).corpo;

    // Write methods on allowed prefixes -> 403
    for (const [metodo, rotta, corpo] of [
      ['POST', '/schede', { titolo: 'Nuova', esercizi: [] }],
      ['PUT', `/schede/${scheda.id}`, { titolo: 'Modificata' }],
      ['DELETE', `/schede/${scheda.id}`],
      ['PATCH', '/utenti/profilo', { nome: 'Altro' }],
      ['POST', '/sessioni', { libero: true }],
      ['POST', '/misurazioni', { peso: 63 }],
      ['POST', '/pianificazione', { schedaId: scheda.id, data: '2026-12-01' }],
      ['PUT', `/esercizi/${esercizio.id}/preferito`],
      ['DELETE', `/esercizi/${esercizio.id}/preferito`]
    ]) {
      const itRes = await server.richiesta(metodo, rotta, { token: creato.token, corpo, lingua: 'it' });
      assert.equal(itRes.stato, 403, `${metodo} ${rotta}`);
      assert.equal(itRes.corpo.messaggio, 'Questo token di sola lettura consente solo richieste GET');

      const enRes = await server.richiesta(metodo, rotta, { token: creato.token, corpo, lingua: 'en' });
      assert.equal(enRes.stato, 403, `${metodo} ${rotta} (en)`);
      assert.equal(enRes.corpo.messaggio, 'This read-only token only allows GET requests');
    }

    // Excluded GET & POST routes -> 403
    for (const [metodo, rotta] of [
      ['GET', '/utenti/esportazione'],
      ['GET', '/utenti/token-personali'],
      ['POST', '/utenti/token-personali'],
      ['DELETE', `/utenti/token-personali/${creato.id}`],
      ['GET', '/utenti/cerca?q=Ma'],
      ['GET', '/utenti/mio-pt'],
      ['GET', '/utenti/telegram/stato'],
      ['GET', '/utenti/info-app'],
      ['GET', '/chat/conversazioni'],
      ['GET', '/chat/contatti/ricevute'],
      ['GET', '/notifiche'],
      ['GET', '/auth/sessioni'],
      ['GET', '/auth/passkey'],
      ['POST', '/auth/refresh'],
      ['GET', '/auth/verifica-email?token=abc'],
      ['GET', '/admin/utenti'],
      ['GET', '/pt/clienti'],
      ['GET', '/assistente/conversazioni'],
      ['GET', '/gamification/profilo'],
      ['GET', '/suggerimenti-esercizi'],
      ['GET', '/palestre'],
      ['GET', '/novita'],
      ['GET', '/schede/../admin/utenti']
    ]) {
      const res = await server.richiesta(metodo, rotta, { token: creato.token });
      assert.equal(res.stato, 403, `expected 403 on ${metodo} ${rotta}, got ${res.stato}`);
    }
  });

  it('enforces strict account isolation even for PT and SUPERADMIN tokens', async () => {
    const { dati: tokenPt } = (await creaToken(trainer, 'PT')).corpo;
    const { dati: tokenAdmin } = (await creaToken(admin, 'Admin')).corpo;

    // PT cannot query client measurements or schedule with another user's id
    assert.equal((await server.richiesta('GET', `/misurazioni/cliente/${utente.id}`, { token: tokenPt.token })).stato, 403);
    assert.equal((await server.richiesta('GET', `/pianificazione?utenteId=${utente.id}`, { token: tokenPt.token })).stato, 403);
    assert.equal((await server.richiesta('GET', `/statistiche/riepilogo?utenteId=${utente.id}`, { token: tokenPt.token })).stato, 403);

    // SUPERADMIN read-only token cannot read another user's schedule, stats, or workout details
    assert.equal((await server.richiesta('GET', `/pianificazione?utenteId=${utente.id}`, { token: tokenAdmin.token })).stato, 403);
    assert.equal((await server.richiesta('GET', `/statistiche/riepilogo?utenteId=${utente.id}`, { token: tokenAdmin.token })).stato, 403);
    assert.equal((await server.richiesta('GET', `/sessioni/${sessione.id}`, { token: tokenAdmin.token })).stato, 403);
    assert.equal((await server.richiesta('GET', '/utenti', { token: tokenAdmin.token })).stato, 403);

    // Same user's own utenteId is allowed
    assert.equal((await server.richiesta('GET', `/pianificazione?utenteId=${admin.id}`, { token: tokenAdmin.token })).stato, 200);
  });

  it('rejects unknown tokens, non-active accounts, single revocation and revokes all on password change or reset', async () => {
    assert.equal((await server.richiesta('GET', '/utenti/dati-allenamento', { token: 'gm_ro_inesistente' })).stato, 401);

    const { dati: t1 } = (await creaToken(utente, 'Token 1')).corpo;
    const { dati: t2 } = (await creaToken(utente, 'Token 2')).corpo;

    // Another user cannot revoke Giulia's token (404)
    const revocaAltrui = await server.richiesta('DELETE', `/utenti/token-personali/${t1.id}`, { token: tokenPer(altro) });
    assert.equal(revocaAltrui.stato, 404);
    assert.equal((await server.richiesta('GET', '/utenti/dati-allenamento', { token: t1.token })).stato, 200);

    // Non-existent token -> 404
    assert.equal((await server.richiesta('DELETE', '/utenti/token-personali/999999', { token: tokenPer(utente) })).stato, 404);

    // Owner revokes t1 -> 200, t1 immediately stops working, t2 keeps working
    assert.equal((await server.richiesta('DELETE', `/utenti/token-personali/${t1.id}`, { token: tokenPer(utente) })).stato, 200);
    assert.equal((await server.richiesta('GET', '/utenti/dati-allenamento', { token: t1.token })).stato, 401);
    assert.equal((await server.richiesta('GET', '/utenti/dati-allenamento', { token: t2.token })).stato, 200);

    // Banned account cannot use its token
    await prisma.utente.update({ where: { id: utente.id }, data: { stato: 'BANNATO' } });
    assert.equal((await server.richiesta('GET', '/utenti/dati-allenamento', { token: t2.token })).stato, 401);
    await prisma.utente.update({ where: { id: utente.id }, data: { stato: 'ATTIVO' } });
    assert.equal((await server.richiesta('GET', '/utenti/dati-allenamento', { token: t2.token })).stato, 200);

    // Password change revokes all personal tokens of the user
    const cambio = await server.richiesta('POST', '/utenti/cambia-password', {
      token: tokenPer(utente),
      corpo: { vecchiaPassword: PASSWORD, nuovaPassword: 'NuovaPassword1' }
    });
    assert.equal(cambio.stato, 200);
    assert.equal((await server.richiesta('GET', '/utenti/dati-allenamento', { token: t2.token })).stato, 401);
    assert.equal(await prisma.tokenPersonale.count({ where: { utenteId: utente.id } }), 0);

    // Password reset revokes all personal tokens of the user
    const { dati: t3 } = (await creaToken(utente, 'Dopo cambio')).corpo;
    assert.equal((await server.richiesta('GET', '/utenti/dati-allenamento', { token: t3.token })).stato, 200);

    const tokenReset = nuovoToken();
    await prisma.utente.update({
      where: { id: utente.id },
      data: { tokenResetPassword: improntaToken(tokenReset), tokenResetScadenza: giorniFa(-1) }
    });
    const reset = await server.richiesta('POST', '/auth/reimposta-password', {
      corpo: { token: tokenReset, password: 'ResetPassword1' }
    });
    assert.equal(reset.stato, 200);
    assert.equal((await server.richiesta('GET', '/utenti/dati-allenamento', { token: t3.token })).stato, 401);
    assert.equal(await prisma.tokenPersonale.count({ where: { utenteId: utente.id } }), 0);
  });

  it('creates gm_rw_ tokens with default 90d / custom expiration and rejects expired tokens (401)', async () => {
    const creaRw = await server.richiesta('POST', '/utenti/token-personali', {
      token: tokenPer(utente),
      corpo: { nome: 'Claude RW', permessi: 'LETTURA_SCRITTURA' }
    });
    assert.equal(creaRw.stato, 201);
    assert.ok(creaRw.corpo.dati.token.startsWith('gm_rw_'));
    assert.equal(creaRw.corpo.dati.permessi, 'LETTURA_SCRITTURA');
    assert.ok(creaRw.corpo.dati.scadeIl);
    const giorniDefault = (new Date(creaRw.corpo.dati.scadeIl).getTime() - Date.now()) / 86400000;
    assert.ok(giorniDefault > 89 && giorniDefault < 91);

    const crea30 = await server.richiesta('POST', '/utenti/token-personali', {
      token: tokenPer(utente),
      corpo: { nome: 'RW 30gg', permessi: 'LETTURA_SCRITTURA', durataGiorni: 30 }
    });
    assert.equal(crea30.stato, 201);
    const giorni30 = (new Date(crea30.corpo.dati.scadeIl).getTime() - Date.now()) / 86400000;
    assert.ok(giorni30 > 29 && giorni30 < 31);

    const invalido = await server.richiesta('POST', '/utenti/token-personali', {
      token: tokenPer(utente),
      corpo: { nome: 'Bad', permessi: 'LETTURA_SCRITTURA', durataGiorni: 999 }
    });
    assert.equal(invalido.stato, 400);

    // Expire token in DB -> must return 401
    await prisma.tokenPersonale.update({
      where: { id: crea30.corpo.dati.id },
      data: { scadeIl: new Date(Date.now() - 60000) }
    });
    const scaduto = await server.richiesta('GET', '/utenti/dati-allenamento', { token: crea30.corpo.dati.token });
    assert.equal(scaduto.stato, 401);
  });

  it('allows gm_rw_ writes on own fitness resources while blocking profile, admin, PT, global plans and other users', async () => {
    const { dati: rw } = (await server.richiesta('POST', '/utenti/token-personali', {
      token: tokenPer(utente),
      corpo: { nome: 'Assistente RW', permessi: 'LETTURA_SCRITTURA', durataGiorni: 30 }
    })).corpo;

    // 1. Measurements: create & delete own
    const creaMis = await server.richiesta('POST', '/misurazioni', {
      token: rw.token,
      corpo: { peso: 64.5 }
    });
    assert.equal(creaMis.stato, 201);
    const delMis = await server.richiesta('DELETE', `/misurazioni/${creaMis.corpo.dati.id}`, { token: rw.token });
    assert.equal(delMis.stato, 200);

    // 2. Personal plans: create, update & delete own
    const creaSch = await server.richiesta('POST', '/schede', {
      token: rw.token,
      corpo: { titolo: 'Scheda AI', esercizi: [] }
    });
    assert.equal(creaSch.stato, 201);
    const updSch = await server.richiesta('PUT', `/schede/${creaSch.corpo.dati.id}`, {
      token: rw.token,
      corpo: { titolo: 'Scheda AI Aggiornata', esercizi: [] }
    });
    assert.equal(updSch.stato, 200);
    const delSch = await server.richiesta('DELETE', `/schede/${creaSch.corpo.dati.id}`, { token: rw.token });
    assert.equal(delSch.stato, 200);

    // 3. Schedule & free workout session: create & delete own
    const creaPian = await server.richiesta('POST', '/pianificazione', {
      token: rw.token,
      corpo: { schedaId: scheda.id, data: '2026-12-15' }
    });
    assert.equal(creaPian.stato, 201);
    const delPian = await server.richiesta('DELETE', `/pianificazione/${creaPian.corpo.dati.id}`, { token: rw.token });
    assert.equal(delPian.stato, 200);

    const creaSess = await server.richiesta('POST', '/sessioni', {
      token: rw.token,
      corpo: { libero: true }
    });
    assert.equal(creaSess.stato, 201);
    const delSess = await server.richiesta('DELETE', `/sessioni/${creaSess.corpo.dati.id}`, { token: rw.token });
    assert.equal(delSess.stato, 200);

    // 4. Forbidden write routes -> 403
    for (const [metodo, rotta, corpo] of [
      ['PUT', '/utenti/profilo', { nome: 'Hacked' }],
      ['PATCH', '/utenti/profilo', { nome: 'Hacked' }],
      ['POST', '/utenti/token-personali', { nome: 'Altro' }],
      ['DELETE', `/utenti/token-personali/${rw.id}`],
      ['GET', '/pt/clienti'],
      ['GET', '/admin/utenti'],
      ['GET', `/misurazioni/cliente/${altro.id}`],
      ['POST', '/pianificazione', { schedaId: scheda.id, data: '2026-12-16', utenteId: altro.id }]
    ]) {
      const res = await server.richiesta(metodo, rotta, { token: rw.token, corpo });
      assert.equal(res.stato, 403, `expected 403 on ${metodo} ${rotta}, got ${res.stato}`);
    }

    // 5. Even SUPERADMIN gm_rw_ cannot create global plans or modify/delete another user's plan
    const { dati: rwAdmin } = (await server.richiesta('POST', '/utenti/token-personali', {
      token: tokenPer(admin),
      corpo: { nome: 'Admin RW', permessi: 'LETTURA_SCRITTURA' }
    })).corpo;

    assert.equal((await server.richiesta('POST', '/schede', {
      token: rwAdmin.token,
      corpo: { titolo: 'Globale vietata', visibilita: 'GLOBALE', esercizi: [] }
    })).stato, 403);
    assert.equal((await server.richiesta('PUT', `/schede/${scheda.id}`, {
      token: rwAdmin.token,
      corpo: { titolo: 'Modifica altrui' }
    })).stato, 403);
    assert.equal((await server.richiesta('DELETE', `/schede/${scheda.id}`, { token: rwAdmin.token })).stato, 403);
  });
});
