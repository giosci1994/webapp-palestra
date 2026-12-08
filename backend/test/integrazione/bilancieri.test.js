// The barbell of each exercise: every user picks their own.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, tokenPer, creaEsercizio } from '../supporto/dati.js';

let server;
let utente;
let squat;
let curl;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente();
  squat = await creaEsercizio({ nome: 'Back Squat', nomeIt: 'Squat' });
  curl = await creaEsercizio({ nome: 'EZ Curl', nomeIt: 'Curl con bilanciere EZ' });
});

const bilancieri = (chi = utente) => server.richiesta('GET', '/esercizi/bilancieri', { token: tokenPer(chi) });
const scegli = (id, corpo, chi = utente) =>
  server.richiesta('PUT', `/esercizi/${id}/bilanciere`, { token: tokenPer(chi), corpo });
const togli = (id, chi = utente) => server.richiesta('DELETE', `/esercizi/${id}/bilanciere`, { token: tokenPer(chi) });

describe('bilanciere degli esercizi', () => {
  it('si sceglie, si cambia e si toglie', async () => {
    const scelto = await scegli(squat.id, { tipo: 'olimpicoDonna' });
    assert.equal(scelto.stato, 200);
    assert.deepEqual(scelto.corpo.dati, { esercizioId: squat.id, tipo: 'olimpicoDonna', peso: 15 });
    await scegli(curl.id, { tipo: 'altro', peso: 7.5 });
    assert.deepEqual((await bilancieri()).corpo.dati, [
      { esercizioId: squat.id, tipo: 'olimpicoDonna', peso: 15 },
      { esercizioId: curl.id, tipo: 'altro', peso: 7.5 }
    ]);

    await scegli(squat.id, { tipo: 'tecnico' });
    assert.equal(await prisma.bilanciereEsercizio.count(), 2);
    assert.deepEqual((await bilancieri()).corpo.dati[0], { esercizioId: squat.id, tipo: 'tecnico', peso: 10 });

    assert.equal((await togli(squat.id)).stato, 200);
    assert.equal((await togli(squat.id)).stato, 200); // already gone: nothing changes
    assert.deepEqual((await bilancieri()).corpo.dati.map(b => b.esercizioId), [curl.id]);
  });

  it('un tipo noto tiene il suo peso, anche se ne arriva un altro', async () => {
    const res = await scegli(squat.id, { tipo: 'olimpico', peso: 13 });
    assert.equal(res.corpo.dati.peso, 20);
  });

  it('tipo sconosciuto o peso fuori dai limiti: 400', async () => {
    for (const corpo of [
      {}, { tipo: 'smith' }, { tipo: 'altro' }, { tipo: 'altro', peso: 0.5 },
      { tipo: 'altro', peso: 51 }, { tipo: 'altro', peso: 'dieci' }
    ]) {
      assert.equal((await scegli(squat.id, corpo)).stato, 400, JSON.stringify(corpo));
    }
    assert.equal(await prisma.bilanciereEsercizio.count(), 0);
  });

  it('ognuno ha i suoi', async () => {
    const altro = await creaUtente();
    await scegli(squat.id, { tipo: 'trapBar' }, altro);
    assert.deepEqual((await bilancieri()).corpo.dati, []);
    assert.equal((await bilancieri(altro)).corpo.dati.length, 1);
  });

  it('esercizio inesistente 404, id non valido 400, senza login 401', async () => {
    assert.equal((await scegli(99999, { tipo: 'ez' })).stato, 404);
    assert.equal((await scegli('abc', { tipo: 'ez' })).stato, 400);
    assert.equal((await server.richiesta('GET', '/esercizi/bilancieri')).stato, 401);
  });

  it('finiscono nell\'esportazione dei dati', async () => {
    await scegli(squat.id, { tipo: 'ez' });
    const esportazione = await server.richiesta('GET', '/utenti/esportazione', { token: tokenPer(utente) });
    const [bilanciere] = esportazione.corpo.bilancieri;
    assert.equal(bilanciere.esercizio.nomeIt, 'Squat');
    assert.equal(bilanciere.tipo, 'ez');
    assert.equal(bilanciere.peso, 10);
  });
});
