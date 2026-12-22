// Rotations: plans done in a fixed order. The next one comes from the last
// finished workout, "skip" moves on by one, the dashboard follows it, and a
// personal trainer can set one up for an active client.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, creaEsercizio, creaScheda, creaSessione, tokenPer, giorniFa } from '../supporto/dati.js';
import { giornoLocale } from '../../src/utils/date.js';

let server;
let utente;
let altro;
let panca;
let a, b, c;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente();
  altro = await creaUtente();
  panca = await creaEsercizio({ nome: 'Panca', gruppoMuscoloPrimario: 'Petto' });
  [a, b, c] = await Promise.all(['Push', 'Pull', 'Legs'].map(titolo => creaScheda(utente, [panca], { titolo })));
});

const chiedi = (metodo, percorso, corpo, chi = utente, lingua = 'it') =>
  server.richiesta(metodo, percorso, { token: tokenPer(chi), corpo, lingua });
const crea = (schede = [a, b, c], altroCorpo = {}, chi = utente) =>
  chiedi('POST', '/rotazioni', { nome: 'PPL', schede: schede.map(s => s.id), ...altroCorpo }, chi);
const elenco = async (chi = utente) => (await chiedi('GET', '/rotazioni', undefined, chi)).corpo.dati;
const prossima = async () => (await elenco())[0].prossima?.titolo ?? null;
const consiglio = async lingua => (await chiedi('GET', '/statistiche/consiglio', undefined, utente, lingua)).corpo.dati;
const fatta = (scheda, giorni, opzioni = {}) => creaSessione(utente, scheda, { inizio: giorniFa(giorni), ...opzioni });

describe('the next plan', () => {
  it('goes A, B, C and back to A', async () => {
    assert.equal((await crea()).stato, 201);
    assert.equal(await prossima(), 'Push');
    await fatta(a, 9);
    assert.equal(await prossima(), 'Pull');
    await fatta(b, 7);
    assert.equal(await prossima(), 'Legs');
    await fatta(c, 5);
    assert.equal(await prossima(), 'Push');
  });

  it('free workouts, other plans, open workouts and other people do not count', async () => {
    await crea();
    await fatta(a, 5);
    const fuori = await creaScheda(utente, [panca]);
    await fatta(fuori, 4);
    await prisma.sessioneAllenamento.create({ data: { utenteId: utente.id, dataInizio: giorniFa(3), dataFine: giorniFa(3) } });
    await fatta(b, 0.01, { conclusa: false });
    await creaSessione(altro, b, { inizio: giorniFa(2) });
    assert.equal(await prossima(), 'Pull');
  });

  it('a deleted plan is skipped, even the one done last', async () => {
    await crea();
    await fatta(a, 5);
    await chiedi('DELETE', `/schede/${b.id}`);
    assert.equal(await prossima(), 'Legs');
    await fatta(c, 3);
    await chiedi('DELETE', `/schede/${c.id}`);
    assert.equal(await prossima(), 'Push');
    await chiedi('DELETE', `/schede/${a.id}`);
    assert.equal(await prossima(), null);
    assert.equal(await consiglio(), null);
  });

  it('the only plan done is deleted, or taken out: it goes on from there', async () => {
    const { id } = (await crea()).corpo.dati;
    await fatta(b, 5);
    await chiedi('PUT', `/rotazioni/${id}`, { schede: [a.id, c.id] });
    assert.equal(await prossima(), 'Legs');
    await chiedi('PUT', `/rotazioni/${id}`, { schede: [a.id, b.id, c.id] });
    await prisma.rotazione.update({ where: { id }, data: { saltataSchedaId: null, saltataIl: null } });
    assert.equal(await prossima(), 'Legs');
    await chiedi('DELETE', `/schede/${b.id}`);
    assert.equal(await prossima(), 'Legs');
  });

  it('the first one is deleted after doing it: the second is next', async () => {
    await crea();
    await fatta(a, 5);
    await chiedi('DELETE', `/schede/${a.id}`);
    assert.equal(await prossima(), 'Pull');
  });

  it('deleting one that is not the last done moves nothing', async () => {
    await crea();
    await fatta(b, 5);
    await chiedi('DELETE', `/schede/${a.id}`);
    assert.equal(await prossima(), 'Legs');
    assert.equal((await prisma.rotazione.findFirst()).saltataSchedaId, null);
  });

  it('a global plan that goes back to personal leaves the rotation', async () => {
    const globale = await creaScheda(altro, [panca], { titolo: 'Globale', visibilita: 'GLOBALE' });
    await crea([a, globale, c]);
    await fatta(a, 5);
    assert.equal(await prossima(), 'Globale');
    await prisma.schedaAllenamento.update({ where: { id: globale.id }, data: { visibilita: 'PERSONALE' } });
    assert.equal(await prossima(), 'Legs');
  });
});

describe('skip this one', () => {
  const salta = (id, scheda, chi) => chiedi('POST', `/rotazioni/${id}/salta`, { schedaId: scheda.id }, chi);

  it('moves on by one, and the next workout goes on from there', async () => {
    const { id } = (await crea()).corpo.dati;
    await fatta(a, 5);
    assert.equal((await salta(id, b)).corpo.dati.prossima.titolo, 'Legs');
    assert.equal((await salta(id, c)).corpo.dati.prossima.titolo, 'Push');
    await creaSessione(utente, a, { inizio: new Date(Date.now() - 1000), durataMinuti: 1 });
    assert.equal(await prossima(), 'Pull');
  });

  it('two in a row, then the second is deleted: the first does not come back', async () => {
    const { id } = (await crea()).corpo.dati;
    await fatta(a, 5);
    await salta(id, b);
    await salta(id, c);
    await chiedi('DELETE', `/schede/${c.id}`);
    assert.equal(await prossima(), 'Push');
  });

  it('a double tap skips only one', async () => {
    const { id } = (await crea()).corpo.dati;
    const risposte = await Promise.all([salta(id, a), salta(id, a)]);
    assert.deepEqual(risposte.map(r => r.stato), [200, 200]);
    assert.equal(await prossima(), 'Pull');
  });

  it('many at the same instant do not use up the database connections', async () => {
    const { id } = (await crea()).corpo.dati;
    const risposte = await Promise.all(Array.from({ length: 30 }, () => salta(id, a)));
    assert.deepEqual([...new Set(risposte.map(r => r.stato))], [200]);
    assert.equal(await prossima(), 'Pull');
  });

  it('not on a rotation that is off, nor on someone else\'s', async () => {
    const { id } = (await crea(undefined, { attiva: false })).corpo.dati;
    assert.equal((await salta(id, a)).stato, 400);
    assert.equal((await salta(id, a, altro)).stato, 404);
  });
});

describe('the dashboard', () => {
  it('shows the next of the rotation instead of the rested muscles, in both languages', async () => {
    assert.equal((await consiglio()).motivo, 'inizio');
    await crea();
    await fatta(a, 5);
    assert.deepEqual(await consiglio('it'), { motivo: 'rotazione', scheda: { id: b.id, titolo: 'Pull' }, testo: 'Prossima della rotazione: B.' });
    assert.equal((await consiglio('en')).testo, 'Next in the rotation: B.');
  });

  it('warns if the plan loads muscles that are still recovering', async () => {
    await crea();
    await fatta(a, 0.2, { serie: [{ esercizio: panca, peso: 80, rep: 8 }] });
    assert.equal((await consiglio()).testo, 'Prossima della rotazione: B. Attenzione: Petto recupera ancora.');
  });

  it('the plan scheduled today comes before the rotation', async () => {
    await crea();
    await prisma.allenamentoPianificato.create({ data: { utenteId: utente.id, schedaId: c.id, data: giornoLocale(new Date()) } });
    const dati = await consiglio();
    assert.deepEqual([dati.motivo, dati.scheda.titolo], ['oggi', 'Legs']);
  });

  it('with the rotation off the advice is the usual one', async () => {
    const prima = await consiglio();
    const { id } = (await crea()).corpo.dati;
    await chiedi('PUT', `/rotazioni/${id}`, { attiva: false });
    assert.deepEqual(await consiglio(), prima);
  });
});

describe('creating and changing', () => {
  it('only one is active, even with requests at the same instant', async () => {
    await Promise.all([crea(), crea([c, b]), crea([b, a])]);
    const tutte = await elenco();
    assert.deepEqual(tutte.map(r => r.attiva), [true, false, false]);
    await chiedi('PUT', `/rotazioni/${tutte[2].id}`, { attiva: true });
    assert.deepEqual((await elenco()).filter(r => r.attiva).map(r => r.id), [tutte[2].id]);
  });

  it('changes name and order; the next follows the new order', async () => {
    const { id } = (await crea()).corpo.dati;
    await fatta(a, 5);
    const r = await chiedi('PUT', `/rotazioni/${id}`, { nome: ' Nuova ', schede: [a.id, c.id, b.id] });
    assert.deepEqual([r.corpo.dati.nome, r.corpo.dati.schede.map(s => s.titolo), r.corpo.dati.prossima.titolo], ['Nuova', ['Push', 'Legs', 'Pull'], 'Legs']);
  });

  it('refuses wrong data, in the language of the request', async () => {
    const manda = corpo => chiedi('POST', '/rotazioni', corpo, utente, 'en');
    for (const corpo of [
      {}, { nome: ' ', schede: [a.id, b.id] }, { nome: 'x'.repeat(101), schede: [a.id, b.id] }, { nome: 'a\u0000b', schede: [a.id, b.id] },
      { nome: 'X', schede: [a.id] }, { nome: 'X', schede: [a.id, a.id] }, { nome: 'X', schede: ['1', '2'] }, { nome: 'X', schede: 'no' },
      { nome: 'X', schede: Array.from({ length: 15 }, (_, i) => i + 1) }, { nome: 'X', schede: [a.id, b.id], attiva: 'yes' }
    ]) {
      assert.equal((await manda(corpo)).stato, 400, JSON.stringify(corpo).slice(0, 80));
    }
    assert.match(JSON.stringify((await manda({ nome: 'X', schede: [a.id] })).corpo), /Choose at least two plans/);
    assert.equal(await prisma.rotazione.count(), 0);
  });

  it("someone else's personal plan is refused, a global one is fine", async () => {
    const sua = await creaScheda(altro, [panca]);
    const globale = await creaScheda(altro, [panca], { visibilita: 'GLOBALE' });
    assert.equal((await crea([a, sua])).stato, 404);
    assert.equal((await crea([a, globale])).stato, 201);
  });

  it("nobody sees or touches someone else's", async () => {
    const { id } = (await crea()).corpo.dati;
    assert.deepEqual(await elenco(altro), []);
    assert.equal((await chiedi('PUT', `/rotazioni/${id}`, { nome: 'X' }, altro)).stato, 404);
    assert.equal((await chiedi('DELETE', `/rotazioni/${id}`, undefined, altro)).stato, 404);
    assert.equal((await server.richiesta('GET', '/rotazioni')).stato, 401);
    assert.equal((await chiedi('DELETE', `/rotazioni/${id}`)).stato, 200);
    assert.equal(await prisma.schedaAllenamento.count(), 3);
  });

  it('the plans to choose from: own, assigned by a trainer and global, with exercises', async () => {
    await creaScheda(utente, [], { titolo: 'Vuota' });
    await creaScheda(utente, [panca], { titolo: 'Dal PT', assegnataDaPTId: altro.id });
    await creaScheda(altro, [panca], { titolo: 'Globale', visibilita: 'GLOBALE' });
    await creaScheda(altro, [panca], { titolo: 'Sua' });
    const { dati } = (await chiedi('GET', '/rotazioni/schede')).corpo;
    assert.deepEqual(dati.map(s => s.titolo).sort(), ['Dal PT', 'Globale', 'Legs', 'Pull', 'Push']);
  });

  it('goes in the data export and away with the account', async () => {
    await crea();
    const { corpo } = await chiedi('GET', '/utenti/esportazione');
    assert.deepEqual(corpo.rotazioni.map(r => [r.nome, r.creataDa, r.schede.map(s => s.titolo)]), [['PPL', null, ['Push', 'Pull', 'Legs']]]);
    const { eliminaAccount } = await import('../../src/services/eliminazioneAccount.service.js');
    await eliminaAccount(utente.id);
    assert.equal(await prisma.rotazione.count() + await prisma.rotazioneScheda.count(), 0);
  });
});

describe('the personal trainer', () => {
  let trainer;
  let x, y;
  beforeEach(async () => {
    trainer = await creaUtente({ ruolo: 'PERSONAL_TRAINER', nome: 'Coach Anna' });
    await prisma.iscrizionePT.create({ data: { utenteId: utente.id, trainerId: trainer.id, stato: 'ATTIVA' } });
    x = await creaScheda(utente, [panca], { titolo: 'X (da PT)', assegnataDaPTId: trainer.id });
    y = await creaScheda(utente, [panca], { titolo: 'Y (da PT)', assegnataDaPTId: trainer.id });
  });
  const base = () => `/pt/clienti/${utente.id}/rotazioni`;
  const comePT = (metodo, percorso, corpo, chi = trainer) => chiedi(metodo, percorso, corpo, chi);
  const perCliente = (corpo = {}) => comePT('POST', base(), { nome: 'Del coach', schede: [x.id, y.id], ...corpo });

  it('sets one up for a client: it becomes the active one, and the client is told', async () => {
    await crea();
    const r = await perCliente();
    assert.deepEqual([r.stato, r.corpo.dati.attiva, r.corpo.dati.creataDa.nome], [201, true, 'Coach Anna']);
    const attive = (await elenco()).filter(v => v.attiva);
    assert.deepEqual(attive.map(v => v.nome), ['Del coach']);
    const [notifica] = await prisma.allenamentoNotifica.findMany({ where: { utenteId: utente.id } });
    assert.equal(notifica.percorso, '/schede');
    assert.equal((await consiglio()).scheda.titolo, 'X (da PT)');
  });

  it('the client can change it, turn it off and delete it', async () => {
    const { id } = (await perCliente()).corpo.dati;
    assert.equal((await chiedi('PUT', `/rotazioni/${id}`, { schede: [y.id, a.id, x.id] })).stato, 200);
    assert.equal((await chiedi('PUT', `/rotazioni/${id}`, { attiva: false })).stato, 200);
    // The trainer can still save it with the client's plan in it, and turn it on again
    const r = await comePT('PUT', `${base()}/${id}`, { schede: [x.id, a.id, y.id], attiva: true });
    assert.deepEqual([r.stato, r.corpo.dati.attiva], [200, true]);
    assert.equal(await prisma.allenamentoNotifica.count({ where: { utenteId: utente.id } }), 2);
    assert.equal((await chiedi('DELETE', `/rotazioni/${id}`)).stato, 200);
  });

  it("does not see the client's own rotations or private plans", async () => {
    const { id } = (await crea()).corpo.dati;
    const { dati } = (await comePT('GET', base())).corpo;
    assert.deepEqual(dati.rotazioni, []);
    assert.deepEqual(dati.schede.map(s => s.titolo).sort(), ['X (da PT)', 'Y (da PT)']);
    assert.equal((await perCliente({ schede: [x.id, a.id] })).stato, 404);
    assert.equal((await comePT('PUT', `${base()}/${id}`, { nome: 'Z' })).stato, 404);
    assert.equal((await comePT('DELETE', `${base()}/${id}`)).stato, 404);
  });

  it('only for active clients, and only trainers', async () => {
    const { id } = (await perCliente()).corpo.dati;
    const provaTutte = async (chi, atteso) => {
      for (const [metodo, percorso, corpo] of [
        ['GET', base()], ['POST', base(), { nome: 'N', schede: [x.id, y.id] }],
        ['PUT', `${base()}/${id}`, { nome: 'N' }], ['DELETE', `${base()}/${id}`]
      ]) assert.equal((await comePT(metodo, percorso, corpo, chi)).stato, atteso, `${metodo} ${atteso}`);
    };
    await provaTutte(altro, 403);
    await provaTutte(await creaUtente({ ruolo: 'PERSONAL_TRAINER' }), 403);
    for (const stato of ['IN_ATTESA', 'TERMINATA', 'RIFIUTATA']) {
      await prisma.iscrizionePT.updateMany({ data: { stato } });
      await provaTutte(trainer, 403);
    }
    // The rotation stays with the client
    assert.equal((await elenco())[0].nome, 'Del coach');
  });
});
