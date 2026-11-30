// Optional effort target (rpeTarget) on workout plans (user & PT), cloning,
// PT assignment, Word export in RPE/RIR, session responses and null RPE logs.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, tokenPer, creaEsercizio } from '../supporto/dati.js';

let server;
let utente;
let trainer;
let panca;
let squat;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente();
  trainer = await creaUtente({ ruolo: 'PERSONAL_TRAINER', nome: 'Coach Marco' });
  panca = await creaEsercizio({ nome: 'Bench Press', nomeIt: 'Panca piana', gruppoMuscoloPrimario: 'Petto' });
  squat = await creaEsercizio({ nome: 'Squat', nomeIt: 'Squat', gruppoMuscoloPrimario: 'Gambe' });
});

const chiedi = (metodo, percorso, corpo, { u = utente, lingua = 'it' } = {}) =>
  server.richiesta(metodo, percorso, { token: tokenPer(u), corpo, lingua });

/** Reads word/document.xml from a generated .docx buffer */
function testoDocx(buffer) {
  const fine = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const voci = buffer.readUInt16LE(fine + 10);
  let pos = buffer.readUInt32LE(fine + 16);
  for (let i = 0; i < voci; i++) {
    const metodo = buffer.readUInt16LE(pos + 10);
    const compressi = buffer.readUInt32LE(pos + 20);
    const lungNome = buffer.readUInt16LE(pos + 28);
    const extra = buffer.readUInt16LE(pos + 30);
    const commento = buffer.readUInt16LE(pos + 32);
    const locale = buffer.readUInt32LE(pos + 42);
    const nome = buffer.toString('utf8', pos + 46, pos + 46 + lungNome);
    if (nome === 'word/document.xml') {
      const inizio = locale + 30 + buffer.readUInt16LE(locale + 26) + buffer.readUInt16LE(locale + 28);
      const dati = buffer.subarray(inizio, inizio + compressi);
      return (metodo === 8 ? inflateRawSync(dati) : dati).toString('utf8');
    }
    pos += 46 + lungNome + extra + commento;
  }
  throw new Error('word/document.xml not found');
}

describe('migration 20261105_sforzo_obiettivo_scheda', () => {
  it('applies the migration and adds rpe_target column to esercizi_scheda', async () => {
    const migrazioni = await prisma.$queryRaw`
      SELECT migration_name FROM _prisma_migrations WHERE migration_name = '20261105_sforzo_obiettivo_scheda'
    `;
    assert.equal(migrazioni.length, 1);

    const colonne = await prisma.$queryRaw`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'esercizi_scheda' AND column_name = 'rpe_target'
    `;
    assert.equal(colonne.length, 1);
    assert.equal(colonne[0].data_type, 'integer');
    assert.equal(colonne[0].is_nullable, 'YES');
  });
});

describe('rpeTarget on workout plans and PT plans', () => {
  it('creates, updates, clones, adds and updates single exercises with rpeTarget and rejects invalid values', async () => {
    for (const rpeTarget of [0, 11, 7.5, -1, 'abc']) {
      const itErr = await chiedi('POST', '/schede', {
        titolo: 'Test',
        esercizi: [{ esercizioId: panca.id, rpeTarget }]
      });
      assert.equal(itErr.stato, 400, String(rpeTarget));
      assert.equal(itErr.corpo.dettagli[0].campo, 'esercizi.0.rpeTarget');
      assert.equal(itErr.corpo.dettagli[0].messaggio, "L'obiettivo di sforzo deve essere un numero intero da 1 a 10");

      const enErr = await chiedi('POST', '/schede', {
        titolo: 'Test',
        esercizi: [{ esercizioId: panca.id, rpeTarget }]
      }, { lingua: 'en' });
      assert.equal(enErr.stato, 400);
      assert.equal(enErr.corpo.dettagli[0].messaggio, 'The effort target must be a whole number from 1 to 10');
    }

    const creata = await chiedi('POST', '/schede', {
      titolo: 'Push Target',
      esercizi: [
        { esercizioId: panca.id, serieTarget: 4, repTarget: '6-8', rpeTarget: 8 },
        { esercizioId: squat.id, serieTarget: 3, repTarget: '8-12', rpeTarget: '' }
      ]
    });
    assert.equal(creata.stato, 201);
    assert.deepEqual(creata.corpo.dati.esercizi.map(e => e.rpeTarget), [8, null]);

    const dettaglio = await chiedi('GET', `/schede/${creata.corpo.dati.id}`);
    assert.equal(dettaglio.stato, 200);
    assert.deepEqual(dettaglio.corpo.dati.esercizi.map(e => e.rpeTarget), [8, null]);

    // Clone keeps rpeTarget
    const clonata = await chiedi('POST', `/schede/${creata.corpo.dati.id}/clona`);
    assert.equal(clonata.stato, 201);
    assert.deepEqual(clonata.corpo.dati.esercizi.map(e => e.rpeTarget), [8, null]);

    // Add single exercise with rpeTarget, then update and clear it
    const aggiunta = await chiedi('POST', `/schede/${creata.corpo.dati.id}/esercizi`, {
      esercizioId: squat.id,
      rpeTarget: '9'
    });
    assert.equal(aggiunta.stato, 201);
    assert.equal(aggiunta.corpo.dati.rpeTarget, 9);

    const aggiornataEs = await chiedi('PUT', `/schede/${creata.corpo.dati.id}/esercizi/${aggiunta.corpo.dati.id}`, {
      rpeTarget: null
    });
    assert.equal(aggiornataEs.stato, 200);
    assert.equal(aggiornataEs.corpo.dati.rpeTarget, null);

    // Update whole plan preserves or modifies rpeTarget
    const aggiornata = await chiedi('PUT', `/schede/${creata.corpo.dati.id}`, {
      esercizi: [{ esercizioId: panca.id, serieTarget: 3, repTarget: '8', rpeTarget: 7 }]
    });
    assert.equal(aggiornata.stato, 200);
    assert.deepEqual(aggiornata.corpo.dati.esercizi.map(e => e.rpeTarget), [7]);
  });

  it('PT creates plan with rpeTarget, validates invalid values, and assigns copy preserving rpeTarget', async () => {
    await prisma.iscrizionePT.create({
      data: { utenteId: utente.id, trainerId: trainer.id, stato: 'ATTIVA' }
    });

    for (const rpeTarget of [0, 11, 7.5, 'abc']) {
      const err = await chiedi('POST', '/pt/schede', {
        titolo: 'PT Err',
        esercizi: [{ esercizioId: panca.id, rpeTarget }]
      }, { u: trainer });
      assert.equal(err.stato, 400, String(rpeTarget));
      assert.equal(err.corpo.dettagli[0].campo, 'esercizi.0.rpeTarget');
      assert.equal(err.corpo.dettagli[0].messaggio, "L'obiettivo di sforzo deve essere un numero intero da 1 a 10");
    }

    const ptScheda = await chiedi('POST', '/pt/schede', {
      titolo: 'Forza PT',
      esercizi: [
        { esercizioId: panca.id, serieTarget: 4, repTarget: '5', rpeTarget: 8 },
        { esercizioId: squat.id, serieTarget: 3, repTarget: '10', rpeTarget: '' }
      ]
    }, { u: trainer });
    assert.equal(ptScheda.stato, 201);
    assert.deepEqual(ptScheda.corpo.dati.esercizi.map(e => e.rpeTarget), [8, null]);

    const assegnata = await chiedi('POST', `/pt/clienti/${utente.id}/assegna-scheda`, {
      schedaId: ptScheda.corpo.dati.id
    }, { u: trainer });
    assert.equal(assegnata.stato, 201);
    assert.deepEqual(assegnata.corpo.dati.esercizi.map(e => e.rpeTarget), [8, null]);

    const clienteDett = await chiedi('GET', `/pt/clienti/${utente.id}`, undefined, { u: trainer });
    assert.equal(clienteDett.stato, 200);
    assert.deepEqual(clienteDett.corpo.dati.schedeAssegnate[0].esercizi.map(e => e.rpeTarget), [8, null]);
  });

  it('Word export renders rpeTarget in the user effort scale (RPE or RIR)', async () => {
    const creata = await chiedi('POST', '/schede', {
      titolo: 'Docx Target',
      esercizi: [{ esercizioId: panca.id, serieTarget: 3, repTarget: '8-12', rpeTarget: 8 }]
    });
    const schedaId = creata.corpo.dati.id;

    // Default user (RPE)
    const resRpe = await server.richiesta('GET', `/schede/${schedaId}/docx`, { token: tokenPer(utente), lingua: 'it', grezzo: true });
    assert.equal(resRpe.stato, 200);
    const xmlRpe = testoDocx(resRpe.buffer);
    assert.ok(xmlRpe.includes('3 x 8-12 @ RPE 8'));

    // User switched to RIR
    await prisma.utente.update({ where: { id: utente.id }, data: { scalaSforzo: 'rir' } });
    const resRir = await server.richiesta('GET', `/schede/${schedaId}/docx`, { token: tokenPer(utente), lingua: 'it', grezzo: true });
    assert.equal(resRir.stato, 200);
    const xmlRir = testoDocx(resRir.buffer);
    assert.ok(xmlRir.includes('3 x 8-12 @ RIR 2'));
  });
});

describe('sessions with rpeTarget and optional live RPE (null)', () => {
  it('POST /sessioni and GET /sessioni/:id include rpeTarget, logSerie saves null cleanly, and salvaComeScheda preserves rpeTarget', async () => {
    const schedaResp = await chiedi('POST', '/schede', {
      titolo: 'Live Target',
      esercizi: [{ esercizioId: panca.id, serieTarget: 3, repTarget: '8', rpeTarget: 8 }]
    });
    const schedaId = schedaResp.corpo.dati.id;

    const avviata = await chiedi('POST', '/sessioni', { schedaId });
    assert.equal(avviata.stato, 201);
    assert.equal(avviata.corpo.dati.scheda.esercizi[0].rpeTarget, 8);

    const sessioneId = avviata.corpo.dati.id;
    const dettaglio = await chiedi('GET', `/sessioni/${sessioneId}`);
    assert.equal(dettaglio.stato, 200);
    assert.equal(dettaglio.corpo.dati.scheda.esercizi[0].rpeTarget, 8);

    // Log set with explicit rpe: null and another with rpe omitted (undefined)
    const s1 = await chiedi('POST', `/sessioni/${sessioneId}/serie`, {
      esercizioId: panca.id, serieNumero: 1, pesoEffettivo: 80, repEffettive: 8, rpe: null, completato: true, idClient: 'null-rpe-1'
    });
    assert.equal(s1.stato, 201);
    assert.equal(s1.corpo.dati.rpe, null);

    const s2 = await chiedi('POST', `/sessioni/${sessioneId}/serie`, {
      esercizioId: panca.id, serieNumero: 2, pesoEffettivo: 80, repEffettive: 8, completato: true, idClient: 'undef-rpe-2'
    });
    assert.equal(s2.stato, 201);
    assert.equal(s2.corpo.dati.rpe, null);

    const finita = await chiedi('PATCH', `/sessioni/${sessioneId}/completa`, {});
    assert.equal(finita.stato, 200);

    const salvata = await chiedi('POST', `/sessioni/${sessioneId}/scheda`, { titolo: 'Da Sessione' });
    assert.equal(salvata.stato, 201);
    const nuovaDettaglio = await chiedi('GET', `/schede/${salvata.corpo.dati.id}`);
    assert.equal(nuovaDettaglio.corpo.dati.esercizi[0].rpeTarget, 8);
  });
});
