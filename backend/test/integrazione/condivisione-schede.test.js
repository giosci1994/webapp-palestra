import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, creaEsercizio, creaScheda, tokenPer } from '../supporto/dati.js';
import { improntaToken } from '../../src/utils/token.js';

let server;
let proprietario;
let altro;
let scheda;
let panca;
let curl;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  proprietario = await creaUtente({ nome: 'Owner Private Name' });
  altro = await creaUtente({ nome: 'Importing User' });
  panca = await creaEsercizio({ nome: 'Bench Press', nomeIt: 'Panca piana' });
  curl = await creaEsercizio({ nome: 'Dumbbell Curl', nomeIt: 'Curl manubri' });
  scheda = await creaScheda(proprietario, [panca, curl], { titolo: 'Shared Strength', descrizione: 'Controlled reps' });
  await prisma.esercizioScheda.updateMany({
    where: { schedaId: scheda.id, esercizioId: panca.id },
    data: { rpeTarget: 8, note: 'Keep the bar path vertical', gruppo: 1 }
  });
  await prisma.esercizioScheda.updateMany({ where: { schedaId: scheda.id, esercizioId: curl.id }, data: { gruppo: 1 } });
  const voce = await prisma.esercizioScheda.findFirst({ where: { schedaId: scheda.id, esercizioId: panca.id } });
  await prisma.alternativaEsercizioScheda.create({ data: { esercizioSchedaId: voce.id, esercizioId: curl.id, ordine: 0 } });
});

const come = (metodo, percorso, chi, corpo) => server.richiesta(metodo, percorso, { token: chi && tokenPer(chi), corpo });
const creaLink = async () => {
  const risposta = await come('POST', `/schede/${scheda.id}/condivisione`, proprietario);
  assert.equal(risposta.stato, 201);
  return risposta.corpo.dati;
};
const tokenDi = link => link.link.split('/').at(-1);

describe('workout plan sharing', () => {
  it('stores only the token hash, exposes no user data and imports a complete independent copy', async () => {
    const link = await creaLink();
    const token = tokenDi(link);
    const salvata = await prisma.schedaCondivisione.findUnique({ where: { id: link.id } });
    assert.equal(salvata.tokenHash, improntaToken(token));
    assert.notEqual(salvata.tokenHash, token);
    assert.ok(Math.abs(new Date(salvata.scadeIl).getTime() - Date.now() - 30 * 86400000) < 60000);

    const pubblica = await come('GET', `/condivisioni/${token}`);
    assert.equal(pubblica.stato, 200);
    assert.equal(pubblica.corpo.dati.titolo, 'Shared Strength');
    const testo = JSON.stringify(pubblica.corpo);
    assert.doesNotMatch(testo, /Owner Private Name|creatoreId|autoreId|sessioni|tokenHash/);
    assert.equal(pubblica.corpo.dati.esercizi[0].esercizio.nomeIt, 'Panca piana');
    assert.equal(pubblica.corpo.dati.esercizi[0].rpeTarget, 8);
    assert.equal(pubblica.corpo.dati.esercizi[0].alternative[0].esercizio.nome, 'Dumbbell Curl');

    const importata = await come('POST', `/condivisioni/${token}/importa`, altro);
    assert.equal(importata.stato, 201);
    assert.equal(importata.corpo.dati.creatoreId, altro.id);
    assert.equal(importata.corpo.dati.visibilita, 'PERSONALE');
    assert.equal(importata.corpo.dati.esercizi[0].rpeTarget, 8);
    assert.equal(importata.corpo.dati.esercizi[0].note, 'Keep the bar path vertical');
    assert.equal(importata.corpo.dati.esercizi[0].gruppo, 1);
    assert.equal(importata.corpo.dati.esercizi[0].alternative[0].esercizioId, curl.id);

    await prisma.schedaAllenamento.update({ where: { id: scheda.id }, data: { titolo: 'Changed Original' } });
    await come('DELETE', `/schede/${scheda.id}/condivisione`, proprietario);
    const copia = await prisma.schedaAllenamento.findUnique({ where: { id: importata.corpo.dati.id }, include: { esercizi: true } });
    assert.equal(copia.titolo, 'Shared Strength (copia)');
    assert.equal(copia.esercizi[0].rpeTarget, 8);
  });

  it('lets only the owner revoke; revoked links fail reading and import, and a new link works', async () => {
    const link = await creaLink();
    const token = tokenDi(link);
    assert.equal((await come('DELETE', `/schede/${scheda.id}/condivisione`, altro)).stato, 403);
    assert.equal((await come('GET', `/condivisioni/${token}`)).stato, 200);

    assert.equal((await come('DELETE', `/schede/${scheda.id}/condivisione`, proprietario)).stato, 200);
    assert.equal((await come('GET', `/condivisioni/${token}`)).stato, 404);
    assert.equal((await come('POST', `/condivisioni/${token}/importa`, altro)).stato, 404);

    const nuovo = await creaLink();
    assert.notEqual(tokenDi(nuovo), token);
    assert.equal((await come('GET', `/condivisioni/${tokenDi(nuovo)}`)).stato, 200);
    assert.equal((await come('GET', `/condivisioni/${token}`)).stato, 404);
  });

  it('does not let personal API tokens create, revoke or import share links', async () => {
    const link = await creaLink();
    const { dati: rw } = (await come('POST', '/utenti/token-personali', proprietario, { nome: 'RW', permessi: 'LETTURA_SCRITTURA' })).corpo;
    assert.equal((await server.richiesta('POST', `/schede/${scheda.id}/condivisione`, { token: rw.token })).stato, 403);
    assert.equal((await server.richiesta('DELETE', `/schede/${scheda.id}/condivisione`, { token: rw.token })).stato, 403);
    const { dati: rwAltro } = (await come('POST', '/utenti/token-personali', altro, { nome: 'RW', permessi: 'LETTURA_SCRITTURA' })).corpo;
    assert.equal((await server.richiesta('POST', `/condivisioni/${tokenDi(link)}/importa`, { token: rwAltro.token })).stato, 403);
    assert.equal(await prisma.schedaCondivisione.count({ where: { revocatoIl: null } }), 1);
  });

  it('rejects expired links in both reading and importing', async () => {
    const link = await creaLink();
    await prisma.schedaCondivisione.update({ where: { id: link.id }, data: { scadeIl: new Date(Date.now() - 1000) } });
    assert.equal((await come('GET', `/condivisioni/${tokenDi(link)}`)).stato, 404);
    assert.equal((await come('POST', `/condivisioni/${tokenDi(link)}/importa`, altro)).stato, 404);
  });

  it('rejects malformed tokens without exposing whether a link exists', async () => {
    const risposta = await come('GET', '/condivisioni/not-a-token');
    assert.equal(risposta.stato, 404);
    assert.equal(risposta.corpo.messaggio, 'Questo link non è valido, è scaduto o è stato revocato');
  });
});
