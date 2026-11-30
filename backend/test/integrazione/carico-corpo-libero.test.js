// Weighted bodyweight and assisted exercises: migration classification,
// signed load validation, bodyweight-aware volume, signed personal records,
// progression statistics and admin editing.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import {
  creaUtente, tokenPer, creaEsercizio, creaScheda, creaSessione, giorniFa, MINUTO
} from '../supporto/dati.js';

let server;
let utente;
let admin;
let panca;
let trazioni;
let trazioniAssistite;
let scheda;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());

beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente({ pesoKg: 80 });
  admin = await creaUtente({ ruolo: 'SUPERADMIN' });
  panca = await creaEsercizio({ nome: 'Bench Press', nomeIt: 'Panca piana', tipoCarico: 'NORMALE' });
  trazioni = await creaEsercizio({ nome: 'Bar Pull Up', nomeIt: 'Trazioni alla Sbarra', gruppoMuscoloPrimario: 'Schiena', tipoCarico: 'CORPO_LIBERO' });
  trazioniAssistite = await creaEsercizio({ nome: 'Assisted Pull Up', nomeIt: 'Trazioni assistite', gruppoMuscoloPrimario: 'Schiena', tipoCarico: 'ASSISTITO' });
  scheda = await creaScheda(utente, [panca, trazioni, trazioniAssistite]);
});

const chiedi = (metodo, percorso, corpo, { chi = utente, lingua = 'it' } = {}) =>
  server.richiesta(metodo, percorso, { token: tokenPer(chi), corpo, lingua });

describe('migration 20261103_carico_corpo_libero classification', () => {
  it('classifies assisted, calisthenics/bodyweight and keeps dumbbell/cardio as NORMALE idempotently', async () => {
    const cardioAttr = await prisma.attrezzatura.create({ data: { nome: 'Tapis Roulant', categoria: 'CARDIO' } });
    const sbarraAttr = await prisma.attrezzatura.create({ data: { nome: 'Sbarra per Trazioni', categoria: 'FUNZIONALE' } });
    const manubriAttr = await prisma.attrezzatura.create({ data: { nome: 'Manubri (Set)', categoria: 'PESI_LIBERI' } });

    const exAssistito = await creaEsercizio({ nome: 'Superband Assisted Dips', gruppoMuscoloPrimario: 'Tricipiti', classification: 'Calisthenics' });
    const exSbarra = await creaEsercizio({ nome: 'Bar Chin Up', gruppoMuscoloPrimario: 'Schiena', attrezzaturaRichiestaId: sbarraAttr.id });
    const exBodyweight = await creaEsercizio({ nome: 'Bodyweight Push Up', gruppoMuscoloPrimario: 'Petto', classification: 'Calisthenics' });
    const exManubri = await creaEsercizio({ nome: 'Double Dumbbell Renegade Row to Push Up', gruppoMuscoloPrimario: 'Schiena', attrezzaturaRichiestaId: manubriAttr.id, classification: 'Bodybuilding' });
    const exCardio = await creaEsercizio({ nome: 'Treadmill', nomeIt: 'Tapis Roulant', gruppoMuscoloPrimario: 'Cardio', attrezzaturaRichiestaId: cardioAttr.id });

    // Extract only the UPDATE statement from the migration file and run it twice to verify idempotency
    const sql = readFileSync(new URL('../../prisma/migrations/20261103_carico_corpo_libero/migration.sql', import.meta.url), 'utf8');
    const updateSql = sql.slice(sql.indexOf('UPDATE "esercizi"'));
    await prisma.$executeRawUnsafe(updateSql);
    await prisma.$executeRawUnsafe(updateSql);

    const caricati = await prisma.esercizio.findMany({
      where: { id: { in: [exAssistito.id, exSbarra.id, exBodyweight.id, exManubri.id, exCardio.id] } },
      select: { id: true, tipoCarico: true }
    });
    const mappa = new Map(caricati.map(e => [e.id, e.tipoCarico]));
    assert.equal(mappa.get(exAssistito.id), 'ASSISTITO');
    assert.equal(mappa.get(exSbarra.id), 'CORPO_LIBERO');
    assert.equal(mappa.get(exBodyweight.id), 'CORPO_LIBERO');
    assert.equal(mappa.get(exManubri.id), 'NORMALE');
    assert.equal(mappa.get(exCardio.id), 'NORMALE');
  });
});

describe('signed load validation', () => {
  it('rejects negative weights on NORMALE exercises across live, past and edit endpoints', async () => {
    const aperta = (await chiedi('POST', '/sessioni', { schedaId: scheda.id })).corpo.dati;

    const liveIt = await chiedi('POST', `/sessioni/${aperta.id}/serie`, {
      esercizioId: panca.id, serieNumero: 1, pesoEffettivo: -10, repEffettive: 8
    });
    assert.equal(liveIt.stato, 400);
    assert.equal(liveIt.corpo.messaggio, 'Peso non valido');

    const liveEn = await chiedi('POST', `/sessioni/${aperta.id}/serie`, {
      esercizioId: panca.id, serieNumero: 1, pesoEffettivo: -10, repEffettive: 8
    }, { lingua: 'en' });
    assert.equal(liveEn.stato, 400);
    assert.equal(liveEn.corpo.messaggio, 'Invalid weight');

    await chiedi('PATCH', `/sessioni/${aperta.id}/completa`, {});

    const passata = await chiedi('POST', '/sessioni/passata', {
      schedaId: scheda.id,
      dataInizio: giorniFa(2).toISOString(),
      durataMinuti: 40,
      serie: [{ esercizioId: panca.id, serieNumero: 1, pesoEffettivo: -15, repEffettive: 8 }]
    });
    assert.equal(passata.stato, 400);
    assert.equal(passata.corpo.messaggio, 'Serie 1: peso non valido');

    const finita = await creaSessione(utente, scheda, {
      inizio: giorniFa(3),
      serie: [{ esercizio: panca, peso: 60, rep: 8 }]
    });
    const modifica = await chiedi('PATCH', `/sessioni/${finita.id}`, {
      serie: [{ id: finita.logSerie[0].id, pesoEffettivo: -5 }]
    });
    assert.equal(modifica.stato, 400);
    assert.equal(modifica.corpo.messaggio, 'Serie 1: peso non valido');
  });

  it('accepts +15, 0 and -20 on CORPO_LIBERO and ASSISTITO exercises', async () => {
    const aperta = (await chiedi('POST', '/sessioni', { schedaId: scheda.id })).corpo.dati;

    const s1 = await chiedi('POST', `/sessioni/${aperta.id}/serie`, {
      esercizioId: trazioni.id, serieNumero: 1, pesoEffettivo: 15, repEffettive: 6
    });
    const s2 = await chiedi('POST', `/sessioni/${aperta.id}/serie`, {
      esercizioId: trazioni.id, serieNumero: 2, pesoEffettivo: 0, repEffettive: 10
    });
    const s3 = await chiedi('POST', `/sessioni/${aperta.id}/serie`, {
      esercizioId: trazioniAssistite.id, serieNumero: 1, pesoEffettivo: -20, repEffettive: 8
    });
    assert.deepEqual([s1.stato, s2.stato, s3.stato], [201, 201, 201]);
    assert.deepEqual(
      [s1.corpo.dati.pesoEffettivo, s2.corpo.dati.pesoEffettivo, s3.corpo.dati.pesoEffettivo],
      [15, 0, -20]
    );
  });
});

describe('volume calculation with bodyweight', () => {
  it('uses latest MisurazioneCorporea weight over Utente.pesoKg, and never negative without bodyweight', async () => {
    // Latest measurement overrides Utente.pesoKg (80 -> 75)
    await prisma.misurazioneCorporea.create({
      data: { utenteId: utente.id, peso: 78, data: giorniFa(10) }
    });
    await prisma.misurazioneCorporea.create({
      data: { utenteId: utente.id, peso: 75, data: giorniFa(1) }
    });

    const aperta = (await chiedi('POST', '/sessioni', { schedaId: scheda.id })).corpo.dati;
    await chiedi('POST', `/sessioni/${aperta.id}/serie`, {
      esercizioId: trazioni.id, serieNumero: 1, pesoEffettivo: 15, repEffettive: 6, idClient: 'cl-11111111'
    });
    await chiedi('POST', `/sessioni/${aperta.id}/serie`, {
      esercizioId: trazioniAssistite.id, serieNumero: 1, pesoEffettivo: -20, repEffettive: 8, idClient: 'as-22222222'
    });
    const chiusa = await chiedi('PATCH', `/sessioni/${aperta.id}/completa`, {});
    assert.equal(chiusa.stato, 200);
    // (75 + 15) * 6 + (75 - 20) * 8 = 540 + 440 = 980
    assert.equal(chiusa.corpo.dati.volumeTotaleKg, 980);

    // Deleting the assisted set recalculates volume
    const delRes = await chiedi('DELETE', `/sessioni/${aperta.id}/serie/as-22222222`);
    assert.equal(delRes.stato, 200);
    const dopoDel = await prisma.sessioneAllenamento.findUnique({ where: { id: aperta.id } });
    assert.equal(dopoDel.volumeTotaleKg, 540);

    // Editing sets via PATCH recalculates volume with bodyweight
    const modRes = await chiedi('PATCH', `/sessioni/${aperta.id}`, {
      serie: [{ esercizioId: trazioni.id, pesoEffettivo: 0, repEffettive: 10 }]
    });
    assert.equal(modRes.stato, 200);
    assert.equal(modRes.corpo.dati.volumeTotaleKg, 750);

    // Without any bodyweight (neither measurement nor Utente.pesoKg): only positive added weight counts
    const senzaPeso = await creaUtente({ pesoKg: null });
    const schedaSenza = await creaScheda(senzaPeso, [trazioni, trazioniAssistite]);
    const passata = await chiedi('POST', '/sessioni/passata', {
      schedaId: schedaSenza.id,
      dataInizio: giorniFa(2).toISOString(),
      durataMinuti: 30,
      serie: [
        { esercizioId: trazioni.id, serieNumero: 1, pesoEffettivo: 15, repEffettive: 4 },
        { esercizioId: trazioni.id, serieNumero: 2, pesoEffettivo: 0, repEffettive: 10 },
        { esercizioId: trazioniAssistite.id, serieNumero: 1, pesoEffettivo: -20, repEffettive: 8 }
      ]
    }, { chi: senzaPeso });
    assert.equal(passata.stato, 201);
    assert.equal(passata.corpo.dati.volumeTotaleKg, 60);
  });
});

describe('signed personal records and progression', () => {
  it('tracks signed records (-20 -> -10 -> 0 -> +5), realigns on edit/delete, and never creates 0 kg record on NORMALE', async () => {
    const passata = (giorno, serie) => chiedi('POST', '/sessioni/passata', {
      schedaId: scheda.id,
      dataInizio: giorniFa(giorno).toISOString(),
      durataMinuti: 45,
      serie
    });

    const r1 = await passata(20, [
      { esercizioId: trazioniAssistite.id, serieNumero: 1, pesoEffettivo: -20, repEffettive: 8 },
      { esercizioId: panca.id, serieNumero: 1, pesoEffettivo: 0, repEffettive: 10 }
    ]);
    assert.deepEqual(r1.corpo.recordPersonali.map(r => [r.esercizioId, r.pesoMaxRaggiunto]), [[trazioniAssistite.id, -20]]);

    const r2 = await passata(15, [
      { esercizioId: trazioniAssistite.id, serieNumero: 1, pesoEffettivo: -10, repEffettive: 8 }
    ]);
    assert.deepEqual(r2.corpo.recordPersonali.map(r => r.pesoMaxRaggiunto), [-10]);

    const r3 = await passata(10, [
      { esercizioId: trazioniAssistite.id, serieNumero: 1, pesoEffettivo: 0, repEffettive: 8 }
    ]);
    assert.deepEqual(r3.corpo.recordPersonali.map(r => r.pesoMaxRaggiunto), [0]);

    const r4 = await passata(5, [
      { esercizioId: trazioniAssistite.id, serieNumero: 1, pesoEffettivo: 5, repEffettive: 5 }
    ]);
    assert.deepEqual(r4.corpo.recordPersonali.map(r => r.pesoMaxRaggiunto), [5]);

    // Deleting +5 session removes 5 record; realigning keeps 0
    await chiedi('DELETE', `/sessioni/${r4.corpo.dati.id}`);
    let records = await prisma.recordPersonale.findMany({
      where: { utenteId: utente.id, esercizioId: trazioniAssistite.id },
      orderBy: { pesoMaxRaggiunto: 'asc' }
    });
    assert.deepEqual(records.map(r => r.pesoMaxRaggiunto), [-20, -10, 0]);

    // Deleting 0 and -10 sessions leaves -20 as top record
    await chiedi('DELETE', `/sessioni/${r3.corpo.dati.id}`);
    await chiedi('DELETE', `/sessioni/${r2.corpo.dati.id}`);
    records = await prisma.recordPersonale.findMany({
      where: { utenteId: utente.id, esercizioId: trazioniAssistite.id },
      orderBy: { pesoMaxRaggiunto: 'asc' }
    });
    assert.deepEqual(records.map(r => r.pesoMaxRaggiunto), [-20]);

    // Deleting the last assisted session deletes the -20 record too
    await chiedi('DELETE', `/sessioni/${r1.corpo.dati.id}`);
    records = await prisma.recordPersonale.findMany({
      where: { utenteId: utente.id, esercizioId: trazioniAssistite.id }
    });
    assert.deepEqual(records, []);
    // NORMALE at 0 kg never created any record
    assert.equal(await prisma.recordPersonale.count({ where: { utenteId: utente.id, esercizioId: panca.id } }), 0);
  });

  it('GET /statistiche/progressione/:id and /statistiche/muscoli expose tipoCarico and keep Epley off for <= 0', async () => {
    await creaSessione(utente, scheda, {
      inizio: giorniFa(10),
      serie: [
        { esercizio: trazioniAssistite, peso: -20, rep: 8 },
        { esercizio: trazioniAssistite, peso: -10, rep: 6 }
      ]
    });
    await creaSessione(utente, scheda, {
      inizio: giorniFa(5),
      serie: [{ esercizio: trazioniAssistite, peso: 0, rep: 8 }]
    });
    await creaSessione(utente, scheda, {
      inizio: giorniFa(2),
      serie: [{ esercizio: trazioniAssistite, peso: 10, rep: 8 }]
    });

    const prog = await chiedi('GET', `/statistiche/progressione/${trazioniAssistite.id}`, undefined);
    assert.equal(prog.stato, 200);
    assert.equal(prog.corpo.tipoCarico, 'ASSISTITO');
    assert.deepEqual(
      prog.corpo.dati.map(d => [d.peso, d.rip, d.stimato]),
      [
        [-10, 6, null], // -10 > -20; Epley null for <= 0
        [0, 8, null],   // 0 > -10; Epley null for <= 0
        [10, 8, 12.5]   // +10 kg × 8 -> Epley 10*(1+8/30) = 12.66 -> 12.5
      ]
    );

    const muscoli = await chiedi('GET', '/statistiche/muscoli?giorni=30', undefined);
    assert.equal(muscoli.stato, 200);
    assert.equal(muscoli.corpo.dati.esercizi[trazioniAssistite.id].tipoCarico, 'ASSISTITO');
    assert.equal(muscoli.corpo.dati.esercizi[trazioniAssistite.id].ultimo.peso, 10);
  });
});

describe('admin manages tipoCarico', () => {
  it('creates, updates and approves suggestions with tipoCarico, rejecting invalid values', async () => {
    const creato = await chiedi('POST', '/admin/esercizi', {
      nome: 'Ring Dips Custom',
      gruppoMuscoloPrimario: 'Petto',
      tipoCarico: 'CORPO_LIBERO'
    }, { chi: admin });
    assert.equal(creato.stato, 201);
    assert.equal(creato.corpo.dati.tipoCarico, 'CORPO_LIBERO');

    const modificato = await chiedi('PUT', `/admin/esercizi/${creato.corpo.dati.id}`, {
      nome: 'Ring Dips Custom',
      gruppoMuscoloPrimario: 'Petto',
      tipoCarico: 'ASSISTITO'
    }, { chi: admin });
    assert.equal(modificato.stato, 200);
    assert.equal(modificato.corpo.dati.tipoCarico, 'ASSISTITO');

    const invalido = await chiedi('PUT', `/admin/esercizi/${creato.corpo.dati.id}`, {
      nome: 'Ring Dips Custom',
      gruppoMuscoloPrimario: 'Petto',
      tipoCarico: 'ALTRO'
    }, { chi: admin });
    assert.equal(invalido.stato, 400);

    const sugg = await prisma.suggerimentoEsercizio.create({
      data: { utenteId: utente.id, nome: 'Assisted Dip Machine', gruppoMuscoloPrimario: 'Petto' }
    });
    const approvata = await chiedi('PATCH', `/admin/suggerimenti/${sugg.id}/approva`, {
      tipoCarico: 'ASSISTITO'
    }, { chi: admin });
    assert.equal(approvata.stato, 200);
    assert.equal(approvata.corpo.dati.tipoCarico, 'ASSISTITO');
  });
});
