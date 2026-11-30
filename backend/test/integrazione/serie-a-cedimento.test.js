// Failure sets (CEDIMENTO): migration check, logging live sets, editing type
// in history, deleting with drop sets, counts, volume, records and stats.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, tokenPer, creaEsercizio, creaScheda, creaSessione, giorniFa, MINUTO } from '../supporto/dati.js';

let server;
let utente;
let panca;
let scheda;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente();
  panca = await creaEsercizio({ nome: 'Bench Press', nomeIt: 'Panca piana', gruppoMuscoloPrimario: 'Petto' });
  scheda = await creaScheda(utente, [panca]);
});

const chiedi = (metodo, percorso, corpo) => server.richiesta(metodo, percorso, { token: tokenPer(utente), corpo });

describe('migration 20261101_serie_a_cedimento', () => {
  it('applies the migration and adds CEDIMENTO to the TipoSerie enum in PostgreSQL', async () => {
    const migrazioni = await prisma.$queryRaw`
      SELECT migration_name FROM _prisma_migrations WHERE migration_name = '20261101_serie_a_cedimento'
    `;
    assert.equal(migrazioni.length, 1);

    const valoriEnum = await prisma.$queryRaw`
      SELECT e.enumlabel
      FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'TipoSerie'
      ORDER BY e.enumsortorder
    `;
    assert.deepEqual(valoriEnum.map(v => v.enumlabel), ['LAVORO', 'RISCALDAMENTO', 'DROP', 'CEDIMENTO']);
  });
});

describe('failure sets in live workouts and history', () => {
  it('POST /sessioni/:id/serie accepts CEDIMENTO and counts it in sets, volume, records and stats', async () => {
    const sessione = await creaSessione(utente, scheda, {
      inizio: new Date(Date.now() - 35 * MINUTO),
      conclusa: false
    });

    const r1 = await chiedi('POST', `/sessioni/${sessione.id}/serie`, {
      esercizioId: panca.id, serieNumero: 1, pesoEffettivo: 80, repEffettive: 8, rpe: 8, tipo: 'LAVORO', idClient: 'set-lavoro-1'
    });
    assert.equal(r1.stato, 201);
    assert.equal(r1.corpo.dati.tipo, 'LAVORO');

    const r2 = await chiedi('POST', `/sessioni/${sessione.id}/serie`, {
      esercizioId: panca.id, serieNumero: 2, pesoEffettivo: 90, repEffettive: 6, rpe: 10, tipo: 'CEDIMENTO', idClient: 'set-cedimento-2'
    });
    assert.equal(r2.stato, 201);
    assert.equal(r2.corpo.dati.tipo, 'CEDIMENTO');
    assert.equal(r2.corpo.dati.rpe, 10);

    const rDrop = await chiedi('POST', `/sessioni/${sessione.id}/serie`, {
      esercizioId: panca.id, serieNumero: 2, pesoEffettivo: 70, repEffettive: 6, tipo: 'DROP', idClient: 'set-drop-2'
    });
    assert.equal(rDrop.stato, 201);

    const fine = await chiedi('PATCH', `/sessioni/${sessione.id}/completa`, {});
    assert.equal(fine.stato, 200);
    // 80*8 + 90*6 + 70*6 = 640 + 540 + 420 = 1600
    assert.equal(fine.corpo.dati.volumeTotaleKg, 1600);
    // Failure set (90 kg) counts for personal records
    assert.deepEqual(fine.corpo.recordPersonali.map(r => r.pesoMaxRaggiunto), [90]);

    const storico = await chiedi('GET', '/sessioni/storico');
    const [voceStorico] = storico.corpo.dati.sessioni ?? storico.corpo.dati;
    assert.equal(voceStorico.serieCompletate, 2);
    assert.deepEqual(
      voceStorico.esercizi[0].serie.map(s => `${s.tipo} ${s.serieNumero} ${s.pesoEffettivo}`),
      ['LAVORO 1 80', 'CEDIMENTO 2 90', 'DROP 2 70']
    );

    const stats = await chiedi('GET', '/statistiche/muscoli?giorni=30');
    const petto = stats.corpo.dati.gruppi.find(g => g.nome === 'Petto');
    assert.equal(petto.seriePeriodo, 2);
    assert.equal(stats.corpo.dati.esercizi[panca.id].serie, 2);
  });

  it('PATCH /sessioni/:id toggles to/from CEDIMENTO, numbers working sets + drops, and updates records', async () => {
    const sessione = await creaSessione(utente, scheda, {
      inizio: giorniFa(1),
      serie: [
        { esercizio: panca, peso: 40, rep: 10, tipo: 'RISCALDAMENTO', serieNumero: 1 },
        { esercizio: panca, peso: 80, rep: 8, tipo: 'LAVORO', serieNumero: 1 },
        { esercizio: panca, peso: 100, rep: 5, tipo: 'RISCALDAMENTO', serieNumero: 2 }
      ]
    });
    const [riscaldamento, lavoro, seconda] = sessione.logSerie;

    // Mark set 2 as CEDIMENTO and insert a DROP right after it
    const risposta = await chiedi('PATCH', `/sessioni/${sessione.id}`, {
      serie: [
        { id: riscaldamento.id },
        { id: lavoro.id, tipo: 'CEDIMENTO' },
        { esercizioId: panca.id, tipo: 'DROP', pesoEffettivo: 60, repEffettive: 8 },
        { id: seconda.id, tipo: 'CEDIMENTO' }
      ]
    });
    assert.equal(risposta.stato, 200);
    assert.equal(risposta.corpo.dati.serieCompletate, 2);
    // 80*8 + 60*8 + 100*5 = 640 + 480 + 500 = 1620
    assert.equal(risposta.corpo.dati.volumeTotaleKg, 1620);
    assert.deepEqual(
      risposta.corpo.dati.esercizi[0].serie.map(s => `${s.tipo} ${s.serieNumero}`),
      ['RISCALDAMENTO 1', 'CEDIMENTO 1', 'DROP 1', 'CEDIMENTO 2']
    );
    assert.deepEqual(risposta.corpo.recordPersonali.map(r => r.pesoMaxRaggiunto), [100]);

    // Changing the 100 kg failure set back to RISCALDAMENTO removes its 100 kg record and leaves 80 kg
    const secondaRisposta = await chiedi('PATCH', `/sessioni/${sessione.id}`, {
      serie: [
        { id: riscaldamento.id },
        { id: lavoro.id, tipo: 'CEDIMENTO' },
        { id: seconda.id, tipo: 'RISCALDAMENTO' }
      ]
    });
    assert.equal(secondaRisposta.stato, 200);
    assert.equal(secondaRisposta.corpo.dati.serieCompletate, 1);
    assert.deepEqual(secondaRisposta.corpo.recordPersonali.map(r => r.pesoMaxRaggiunto), [80]);
  });

  it('DELETE /sessioni/:id/serie/:idClient on a CEDIMENTO set removes its drops and renumbers following sets', async () => {
    const sessione = await creaSessione(utente, scheda, {
      inizio: new Date(Date.now() - 20 * MINUTO),
      conclusa: false,
      serie: [
        { esercizio: panca, peso: 80, rep: 8, tipo: 'CEDIMENTO', serieNumero: 1, idClient: 'ced-1-del' },
        { esercizio: panca, peso: 60, rep: 6, tipo: 'DROP', serieNumero: 1, idClient: 'drop-1-del' },
        { esercizio: panca, peso: 80, rep: 8, tipo: 'LAVORO', serieNumero: 2, idClient: 'lav-2-keep' },
        { esercizio: panca, peso: 85, rep: 6, tipo: 'CEDIMENTO', serieNumero: 3, idClient: 'ced-3-keep' }
      ]
    });

    const risposta = await chiedi('DELETE', `/sessioni/${sessione.id}/serie/ced-1-del`);
    assert.equal(risposta.stato, 200);
    assert.deepEqual(risposta.corpo.dati, { eliminata: true, serie: 2, rinumerate: 2 });

    const rimaste = await prisma.logSerie.findMany({
      where: { sessioneId: sessione.id },
      orderBy: { serieNumero: 'asc' }
    });
    assert.deepEqual(
      rimaste.map(s => `${s.idClient}:${s.tipo}:${s.serieNumero}`),
      ['lav-2-keep:LAVORO:1', 'ced-3-keep:CEDIMENTO:2']
    );
  });
});
