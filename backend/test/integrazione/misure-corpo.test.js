// Body circumferences (migration 20261104_misure_corpo): schema, validation,
// user and personal trainer endpoints, and GDPR data export.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, tokenPer, giorniFa } from '../supporto/dati.js';
import { pesoCorporeoDi } from '../../src/utils/carico.js';

const CIRCONFERENZE = [
  'colloCm', 'spalleCm', 'pettoCm', 'vitaCm', 'fianchiCm',
  'braccioSxCm', 'braccioDxCm', 'cosciaSxCm', 'cosciaDxCm', 'polpaccioCm'
];

let server;
let utente;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente({ altezzaCm: 180, pesoKg: 75 });
});

const chiedi = (metodo, percorso, corpo, { chi = utente, lingua = 'it' } = {}) =>
  server.richiesta(metodo, percorso, { token: tokenPer(chi), corpo, lingua });

describe('migration 20261104_misure_corpo and circumferences persistence', () => {
  it('stores all 10 circumference columns and allows saving circumferences without weight', async () => {
    const payload = {
      data: giorniFa(1).toISOString(),
      colloCm: '39.5',
      spalleCm: 118,
      pettoCm: 102.5,
      vitaCm: 82,
      fianchiCm: 96,
      braccioSxCm: 38,
      braccioDxCm: 38.5,
      cosciaSxCm: 57.5,
      cosciaDxCm: 58,
      polpaccioCm: 37.5,
      note: 'Solo metro'
    };
    const res = await chiedi('POST', '/misurazioni', payload);
    assert.equal(res.stato, 201);
    const m = res.corpo.dati;
    assert.equal(m.peso, null);
    assert.equal(m.bmi, null);
    assert.equal(m.colloCm, 39.5);
    assert.equal(m.spalleCm, 118);
    assert.equal(m.pettoCm, 102.5);
    assert.equal(m.vitaCm, 82);
    assert.equal(m.fianchiCm, 96);
    assert.equal(m.braccioSxCm, 38);
    assert.equal(m.braccioDxCm, 38.5);
    assert.equal(m.cosciaSxCm, 57.5);
    assert.equal(m.cosciaDxCm, 58);
    assert.equal(m.polpaccioCm, 37.5);
    assert.equal(m.note, 'Solo metro');

    // A circumference-only measurement does not erase bodyweight fallback
    assert.equal(await pesoCorporeoDi(prisma, utente.id), 75);

    const lista = await chiedi('GET', '/misurazioni');
    assert.equal(lista.stato, 200);
    assert.equal(lista.corpo.dati.length, 1);
    assert.equal(lista.corpo.dati[0].vitaCm, 82);
  });
});

describe('circumferences validation (0..300 cm)', () => {
  it('accepts 0 and 300, rejects negative, >300 and non-numeric values in IT and EN', async () => {
    const limitiValidi = await chiedi('POST', '/misurazioni', {
      colloCm: 0,
      spalleCm: 300,
      vitaCm: '81.2'
    });
    assert.equal(limitiValidi.stato, 201);
    assert.equal(limitiValidi.corpo.dati.colloCm, 0);
    assert.equal(limitiValidi.corpo.dati.spalleCm, 300);
    assert.equal(limitiValidi.corpo.dati.vitaCm, 81.2);

    for (const campo of CIRCONFERENZE) {
      for (const valore of [-0.1, -5, 300.1, 350, '-1', '301']) {
        const res = await chiedi('POST', '/misurazioni', { [campo]: valore });
        assert.equal(res.stato, 400, `${campo}=${valore}`);
        assert.match(res.corpo.messaggio, /deve essere compreso tra 0 e 300$/);
      }
      const nonNum = await chiedi('POST', '/misurazioni', { [campo]: { x: 1 } });
      assert.equal(nonNum.stato, 400);
      assert.match(nonNum.corpo.messaggio, /deve essere un numero$/);
    }

    const itNeg = await chiedi('POST', '/misurazioni', { vitaCm: -1 }, { lingua: 'it' });
    assert.equal(itNeg.corpo.messaggio, 'Vita deve essere compreso tra 0 e 300');

    const enMax = await chiedi('POST', '/misurazioni', { vitaCm: 301 }, { lingua: 'en' });
    assert.equal(enMax.corpo.messaggio, 'Waist must be between 0 and 300');
  });
});

describe('personal trainer client circumferences and GDPR export', () => {
  it('allows PT to save and read client circumferences, and exports them in GDPR JSON', async () => {
    const trainer = await creaUtente({ ruolo: 'PERSONAL_TRAINER' });
    await prisma.iscrizionePT.create({
      data: { utenteId: utente.id, trainerId: trainer.id, stato: 'ATTIVA' }
    });

    const bad = await chiedi('POST', `/misurazioni/cliente/${utente.id}`, { braccioDxCm: 350 }, { chi: trainer, lingua: 'en' });
    assert.equal(bad.stato, 400);
    assert.equal(bad.corpo.messaggio, 'Right arm must be between 0 and 300');

    const ok = await chiedi('POST', `/misurazioni/cliente/${utente.id}`, {
      vitaCm: 80.5,
      braccioDxCm: 39,
      polpaccioCm: 38
    }, { chi: trainer });
    assert.equal(ok.stato, 201);
    assert.equal(ok.corpo.dati.inseritaDaPTId, trainer.id);
    assert.equal(ok.corpo.dati.peso, null);
    assert.equal(ok.corpo.dati.vitaCm, 80.5);
    assert.equal(ok.corpo.dati.braccioDxCm, 39);
    assert.equal(ok.corpo.dati.polpaccioCm, 38);

    const lettePT = await chiedi('GET', `/misurazioni/cliente/${utente.id}`, undefined, { chi: trainer });
    assert.equal(lettePT.stato, 200);
    assert.equal(lettePT.corpo.dati[0].vitaCm, 80.5);

    const exportRes = await chiedi('GET', '/utenti/esportazione');
    assert.equal(exportRes.stato, 200);
    assert.equal(exportRes.corpo.misurazioni.length, 1);
    const exp = exportRes.corpo.misurazioni[0];
    assert.equal(exp.vitaCm, 80.5);
    assert.equal(exp.braccioDxCm, 39);
    assert.equal(exp.polpaccioCm, 38);
    assert.ok('colloCm' in exp && 'spalleCm' in exp && 'pettoCm' in exp && 'fianchiCm' in exp);
    assert.ok('braccioSxCm' in exp && 'cosciaSxCm' in exp && 'cosciaDxCm' in exp);
  });
});
