// The weight goal and its weekly pace (PATCH /utenti/profilo): limits, the
// goal removed with its pace, and the personal trainer who reads them.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, tokenPer } from '../supporto/dati.js';

let server;
let utente;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente({ nome: 'Giulia', pesoKg: 80 });
});

const chiedi = (metodo, percorso, corpo, { chi = utente, lingua } = {}) =>
  server.richiesta(metodo, percorso, { token: tokenPer(chi), corpo, ...(lingua && { lingua }) });
const salvati = () => prisma.utente.findUnique({ where: { id: utente.id }, select: { pesoObiettivoKg: true, ritmoSettimanaleKg: true } });

describe('weight goal and pace', () => {
  it('are saved, read back in the profile and in the export', async () => {
    const res = await chiedi('PATCH', '/utenti/profilo', { pesoObiettivoKg: 74.5, ritmoSettimanaleKg: -0.5 });
    assert.equal(res.stato, 200);
    assert.equal(res.corpo.dati.pesoObiettivoKg, 74.5);
    assert.equal(res.corpo.dati.ritmoSettimanaleKg, -0.5);
    const { corpo: profilo } = await chiedi('GET', '/utenti/profilo');
    assert.deepEqual([profilo.dati.pesoObiettivoKg, profilo.dati.ritmoSettimanaleKg], [74.5, -0.5]);
    const { corpo: file } = await chiedi('GET', '/utenti/esportazione');
    assert.deepEqual([file.profilo.pesoObiettivoKg, file.profilo.ritmoSettimanaleKg], [74.5, -0.5]);
  });

  it('take the limits and refuse what is past them, or is not a number', async () => {
    for (const [campo, buoni, cattivi, messaggio] of [
      ['pesoObiettivoKg', [30, 300], [29.9, 300.1, 0, -70, '70', '', true, {}], 'Il peso obiettivo deve essere un numero di chilogrammi da 30 a 300'],
      ['ritmoSettimanaleKg', [-1.5, 0, 1], [-1.6, 1.1, '-0.5', '', [], {}], 'Il ritmo deve essere un numero di chilogrammi a settimana da -1,5 a 1']
    ]) {
      for (const valore of buoni) assert.equal((await chiedi('PATCH', '/utenti/profilo', { [campo]: valore })).stato, 200, `${campo} ${valore}`);
      for (const valore of cattivi) {
        const res = await chiedi('PATCH', '/utenti/profilo', { [campo]: valore });
        assert.equal(res.stato, 400, `${campo} ${JSON.stringify(valore)}`);
        assert.equal(res.corpo.messaggio, messaggio);
      }
    }
    const inglese = await chiedi('PATCH', '/utenti/profilo', { pesoObiettivoKg: 5 }, { lingua: 'en' });
    assert.equal(inglese.corpo.messaggio, 'The weight goal must be a number of kilograms from 30 to 300');
    assert.deepEqual(await salvati(), { pesoObiettivoKg: 300, ritmoSettimanaleKg: 1 });
  });

  it('removing the goal removes the pace; other changes leave both', async () => {
    await chiedi('PATCH', '/utenti/profilo', { pesoObiettivoKg: 75, ritmoSettimanaleKg: -0.5 });
    await chiedi('PATCH', '/utenti/profilo', { bio: 'ciao' });
    assert.deepEqual(await salvati(), { pesoObiettivoKg: 75, ritmoSettimanaleKg: -0.5 });
    await chiedi('PATCH', '/utenti/profilo', { pesoObiettivoKg: null });
    assert.deepEqual(await salvati(), { pesoObiettivoKg: null, ritmoSettimanaleKg: null });
  });

  it('are in the login\'s answer: the page opened right after it needs them', async () => {
    await creaUtente({ email: 'accesso@test.local', password: 'Password123', pesoKg: 80, pesoObiettivoKg: 75, ritmoSettimanaleKg: -0.5 });
    const res = await server.richiesta('POST', '/auth/login', { corpo: { email: 'accesso@test.local', password: 'Password123' } });
    assert.equal(res.stato, 200);
    const { pesoKg, pesoObiettivoKg, ritmoSettimanaleKg } = res.corpo.dati.utente;
    assert.deepEqual({ pesoKg, pesoObiettivoKg, ritmoSettimanaleKg }, { pesoKg: 80, pesoObiettivoKg: 75, ritmoSettimanaleKg: -0.5 });
  });

  it('the active trainer reads them in the client\'s detail, another one does not', async () => {
    await chiedi('PATCH', '/utenti/profilo', { pesoObiettivoKg: 75, ritmoSettimanaleKg: -0.5 });
    const [trainer, estraneo] = [await creaUtente({ ruolo: 'PERSONAL_TRAINER' }), await creaUtente({ ruolo: 'PERSONAL_TRAINER' })];
    await prisma.iscrizionePT.create({ data: { utenteId: utente.id, trainerId: trainer.id, stato: 'ATTIVA' } });
    const res = await chiedi('GET', `/pt/clienti/${utente.id}`, undefined, { chi: trainer });
    assert.deepEqual([res.corpo.dati.cliente.pesoObiettivoKg, res.corpo.dati.cliente.ritmoSettimanaleKg], [75, -0.5]);
    assert.equal((await chiedi('GET', `/pt/clienti/${utente.id}`, undefined, { chi: estraneo })).stato, 403);
  });
});
