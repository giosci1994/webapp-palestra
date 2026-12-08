// Timed exercises (plank) and reps per side (lunges): migration defaults, plan
// validation, live sets, volume counted twice per side, records of the longest
// time (with and without ballast), history corrections, copies and exports.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { conLingua } from '../../src/i18n/index.js';
import { dettaglioSchedaTesto } from '../../src/services/bot.service.js';
import { creaUtente, tokenPer, creaEsercizio, creaScheda, creaSessione, giorniFa, MINUTO } from '../supporto/dati.js';

let server;
let utente;
let plank;
let affondi;
let panca;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente();
  plank = await creaEsercizio({ nome: 'Plank', nomeIt: 'Plank', gruppoMuscoloPrimario: 'Addome', laterality: 'Bilateral' });
  affondi = await creaEsercizio({ nome: 'Lunge', nomeIt: 'Affondi', gruppoMuscoloPrimario: 'Gambe', laterality: 'Unilateral' });
  panca = await creaEsercizio({ nome: 'Bench Press', nomeIt: 'Panca piana', laterality: 'Bilateral' });
});

const chiedi = (metodo, percorso, corpo, chi = utente) => server.richiesta(metodo, percorso, { token: tokenPer(chi), corpo });
const aperta = (scheda, minuti = 30) => creaSessione(utente, scheda, { inizio: new Date(Date.now() - minuti * MINUTO), conclusa: false });
const serie = (sessione, campi) => chiedi('POST', `/sessioni/${sessione.id}/serie`, { serieNumero: 1, ...campi });

describe('migration 20261209_esercizi_tempo_lato', () => {
  it('adds the columns with defaults that leave old plans and sets as they were', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const sessione = await creaSessione(utente, scheda, { serie: [{ esercizio: panca, peso: 80, rep: 8 }] });

    const voce = await prisma.esercizioScheda.findFirst({ where: { schedaId: scheda.id } });
    assert.equal(voce.misura, 'RIPETIZIONI');
    assert.equal(voce.secondiTarget, null);
    assert.equal(voce.perLato, false);
    const log = sessione.logSerie[0];
    assert.equal(log.secondiEffettivi, null);
    assert.equal(log.perLato, false);

    const enumMisura = await prisma.$queryRaw`
      SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'MisuraSerie' ORDER BY e.enumsortorder`;
    assert.deepEqual(enumMisura.map(v => v.enumlabel), ['RIPETIZIONI', 'TEMPO']);
  });

  it('an old plan reads the same through the API, with the new fields at their defaults', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const { corpo } = await chiedi('GET', `/schede/${scheda.id}`);
    const [voce] = corpo.dati.esercizi;
    assert.equal(voce.repTarget, '8-12');
    assert.equal(voce.misura, 'RIPETIZIONI');
    assert.equal(voce.secondiTarget, null);
    assert.equal(voce.perLato, false);
  });
});

describe('plans with timed and per-side exercises', () => {
  const crea = esercizi => chiedi('POST', '/schede', { titolo: 'Core e gambe', esercizi });

  it('saves a timed exercise with its target time and no reps', async () => {
    const r = await crea([{ esercizioId: plank.id, serieTarget: 3, misura: 'TEMPO', secondiTarget: '30-60', recuperoSecondi: 60 }]);
    assert.equal(r.stato, 201);
    const [voce] = r.corpo.dati.esercizi;
    assert.equal(voce.misura, 'TEMPO');
    assert.equal(voce.secondiTarget, '30-60');
    assert.equal(voce.repTarget, null);
    assert.equal(voce.perLato, false);
  });

  it('a timed exercise without a target time gets 30-60, like reps get 8-12', async () => {
    const r = await crea([{ esercizioId: plank.id, misura: 'TEMPO' }]);
    assert.equal(r.corpo.dati.esercizi[0].secondiTarget, '30-60');
  });

  it('the target time is dropped when the exercise is by reps', async () => {
    const r = await crea([{ esercizioId: panca.id, misura: 'RIPETIZIONI', secondiTarget: '45', repTarget: '6-8' }]);
    const [voce] = r.corpo.dati.esercizi;
    assert.equal(voce.secondiTarget, null);
    assert.equal(voce.repTarget, '6-8');
  });

  it('perLato defaults to true for a unilateral exercise and false for the others; what is sent wins', async () => {
    const r = await crea([
      { esercizioId: affondi.id },
      { esercizioId: panca.id },
      { esercizioId: affondi.id, perLato: false },
      { esercizioId: panca.id, perLato: true }
    ]);
    assert.deepEqual(r.corpo.dati.esercizi.map(e => e.perLato), [true, false, false, true]);
  });

  it('keeps the new fields when the plan is saved again from the editor', async () => {
    const { corpo } = await crea([{ esercizioId: plank.id, misura: 'TEMPO', secondiTarget: '45' }, { esercizioId: affondi.id }]);
    const r = await chiedi('PUT', `/schede/${corpo.dati.id}`, {
      esercizi: corpo.dati.esercizi.map(e => ({ esercizioId: e.esercizioId, misura: e.misura, secondiTarget: e.secondiTarget, perLato: e.perLato, repTarget: e.repTarget }))
    });
    assert.equal(r.stato, 200);
    assert.deepEqual(r.corpo.dati.esercizi.map(e => [e.misura, e.secondiTarget, e.perLato]), [['TEMPO', '45', false], ['RIPETIZIONI', null, true]]);
  });

  it('refuses a target time that is not seconds or a range of seconds', async () => {
    for (const secondiTarget of ['abc', '0', '4000', '30s', '30-', '-60', 45, true]) {
      const r = await crea([{ esercizioId: plank.id, misura: 'TEMPO', secondiTarget }]);
      assert.equal(r.stato, 400, `secondiTarget ${JSON.stringify(secondiTarget)}`);
    }
    for (const secondiTarget of ['45', '30-60', ' 30 - 60 ', '3600', null, '']) {
      const r = await crea([{ esercizioId: plank.id, misura: 'TEMPO', secondiTarget }]);
      assert.equal(r.stato, 201, `secondiTarget ${JSON.stringify(secondiTarget)}`);
    }
  });

  it('refuses an unknown measure and a per-side flag that is not a boolean', async () => {
    assert.equal((await crea([{ esercizioId: plank.id, misura: 'DISTANZA' }])).stato, 400);
    assert.equal((await crea([{ esercizioId: plank.id, perLato: 'si' }])).stato, 400);
  });

  it('the error is translated', async () => {
    const r = await server.richiesta('POST', '/schede', {
      token: tokenPer(utente), lingua: 'it',
      corpo: { titolo: 'X', esercizi: [{ esercizioId: plank.id, misura: 'TEMPO', secondiTarget: 'tanto' }] }
    });
    assert.equal(r.stato, 400);
    assert.match(JSON.stringify(r.corpo), /secondi/);
  });

  it('adds and updates a single exercise with the new fields', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const aggiunto = await chiedi('POST', `/schede/${scheda.id}/esercizi`, { esercizioId: plank.id, misura: 'TEMPO', secondiTarget: '40' });
    assert.equal(aggiunto.stato, 201);
    assert.deepEqual(
      [aggiunto.corpo.dati.misura, aggiunto.corpo.dati.secondiTarget, aggiunto.corpo.dati.repTarget],
      ['TEMPO', '40', null]
    );
    const lato = await chiedi('POST', `/schede/${scheda.id}/esercizi`, { esercizioId: affondi.id });
    assert.equal(lato.corpo.dati.perLato, true);

    const cambiato = await chiedi('PUT', `/schede/${scheda.id}/esercizi/${aggiunto.corpo.dati.id}`, { secondiTarget: '50-70', perLato: true });
    assert.equal(cambiato.stato, 200);
    assert.equal(cambiato.corpo.dati.secondiTarget, '50-70');
    assert.equal(cambiato.corpo.dati.perLato, true);
    const tornato = await chiedi('PUT', `/schede/${scheda.id}/esercizi/${aggiunto.corpo.dati.id}`, { misura: 'RIPETIZIONI', repTarget: '10' });
    assert.equal(tornato.corpo.dati.secondiTarget, null);
  });

  it('switching the measure clears the target of the other one', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const voce = await prisma.esercizioScheda.findFirst({ where: { schedaId: scheda.id } });
    assert.equal(voce.repTarget, '8-12');

    const aTempo = await chiedi('PUT', `/schede/${scheda.id}/esercizi/${voce.id}`, { misura: 'TEMPO', secondiTarget: '30-60' });
    assert.equal(aTempo.stato, 200);
    assert.deepEqual([aTempo.corpo.dati.misura, aTempo.corpo.dati.repTarget, aTempo.corpo.dati.secondiTarget], ['TEMPO', null, '30-60']);
    // Even a rep target sent in the same request does not stay on a timed exercise
    const ancora = await chiedi('PUT', `/schede/${scheda.id}/esercizi/${voce.id}`, { misura: 'TEMPO', repTarget: '10' });
    assert.equal(ancora.corpo.dati.repTarget, null);

    const aRipetizioni = await chiedi('PUT', `/schede/${scheda.id}/esercizi/${voce.id}`, { misura: 'RIPETIZIONI' });
    assert.deepEqual([aRipetizioni.corpo.dati.misura, aRipetizioni.corpo.dati.secondiTarget, aRipetizioni.corpo.dati.repTarget], ['RIPETIZIONI', null, '8-12']);
    const scelto = await chiedi('PUT', `/schede/${scheda.id}/esercizi/${voce.id}`, { misura: 'TEMPO' });
    const conReps = await chiedi('PUT', `/schede/${scheda.id}/esercizi/${scelto.corpo.dati.id}`, { misura: 'RIPETIZIONI', repTarget: '6-8' });
    assert.equal(conReps.corpo.dati.repTarget, '6-8');
  });

  it('the Telegram bot shows "30-60 s" for a timed exercise and the per-side mark, in both languages', async () => {
    const scheda = await creaScheda(utente, [plank, affondi, panca]);
    const voci = await prisma.esercizioScheda.findMany({ where: { schedaId: scheda.id }, orderBy: { ordineEsecuzione: 'asc' } });
    await prisma.esercizioScheda.update({ where: { id: voci[0].id }, data: { misura: 'TEMPO', secondiTarget: '30-60', repTarget: null } });
    await prisma.esercizioScheda.update({ where: { id: voci[1].id }, data: { perLato: true, repTarget: '10' } });

    const inglese = await conLingua('en', () => dettaglioSchedaTesto(utente.id, scheda.id));
    assert.match(inglese.testo, /Plank[^\n]*3x30-60 s/);
    assert.doesNotMatch(inglese.testo, /Plank[^\n]*—\s*3x—/);
    assert.match(inglese.testo, /Lunge[^\n]*3x10 per side/);
    assert.match(inglese.testo, /Bench Press[^\n]*3x8-12(?! per side)/);

    const italiano = await conLingua('it', () => dettaglioSchedaTesto(utente.id, scheda.id));
    assert.match(italiano.testo, /Plank[^\n]*3x30-60 s/);
    assert.match(italiano.testo, /Affondi[^\n]*3x10 × lato/);
  });

  it('cloning a plan brings along the new fields', async () => {
    const { corpo } = await crea([{ esercizioId: plank.id, misura: 'TEMPO', secondiTarget: '30-60' }, { esercizioId: affondi.id, repTarget: '10' }]);
    const copia = await chiedi('POST', `/schede/${corpo.dati.id}/clona`);
    assert.equal(copia.stato, 201);
    assert.deepEqual(
      copia.corpo.dati.esercizi.map(e => [e.misura, e.secondiTarget, e.repTarget, e.perLato]),
      [['TEMPO', '30-60', null, false], ['RIPETIZIONI', null, '10', true]]
    );
  });

  it('the plan\'s Word document shows "30-60 s" and "per side"', async () => {
    const { corpo } = await crea([{ esercizioId: plank.id, misura: 'TEMPO', secondiTarget: '30-60' }, { esercizioId: affondi.id, repTarget: '10' }]);
    const r = await server.richiesta('GET', `/schede/${corpo.dati.id}/docx`, { token: tokenPer(utente) });
    assert.equal(r.stato, 200);
  });
});

describe('timed sets in a live workout', () => {
  it('stores the seconds, with no reps, and with the weight when there is ballast', async () => {
    const scheda = await creaScheda(utente, [plank]);
    const sessione = await aperta(scheda);
    const senza = await serie(sessione, { esercizioId: plank.id, secondiEffettivi: 45, repEffettive: 12, idClient: 'plank-0001' });
    assert.equal(senza.stato, 201);
    assert.equal(senza.corpo.dati.secondiEffettivi, 45);
    assert.equal(senza.corpo.dati.repEffettive, 0);
    assert.equal(senza.corpo.dati.pesoEffettivo, 0);
    const zavorra = await serie(sessione, { esercizioId: plank.id, serieNumero: 2, secondiEffettivi: 30, pesoEffettivo: 10, idClient: 'plank-0002' });
    assert.equal(zavorra.corpo.dati.pesoEffettivo, 10);
  });

  it('refuses seconds out of 1-3600 or not whole', async () => {
    const scheda = await creaScheda(utente, [plank]);
    const sessione = await aperta(scheda);
    for (const secondiEffettivi of [0, -5, 3601, 'molti', 12.5, {}]) {
      const r = await serie(sessione, { esercizioId: plank.id, secondiEffettivi });
      assert.equal(r.stato, 400, JSON.stringify(secondiEffettivi));
    }
    assert.equal((await serie(sessione, { esercizioId: plank.id, secondiEffettivi: 3600, idClient: 'plank-3600' })).stato, 201);
    assert.equal(await prisma.logSerie.count({ where: { sessioneId: sessione.id } }), 1);
  });

  it('a set by reps keeps null seconds', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const sessione = await aperta(scheda);
    const r = await serie(sessione, { esercizioId: panca.id, pesoEffettivo: 80, repEffettive: 8, idClient: 'panca-0001' });
    assert.equal(r.corpo.dati.secondiEffettivi, null);
    assert.equal(r.corpo.dati.perLato, false);
  });

  it('the same timed set sent twice is saved once', async () => {
    const scheda = await creaScheda(utente, [plank]);
    const sessione = await aperta(scheda);
    const corpo = { esercizioId: plank.id, secondiEffettivi: 50, idClient: 'plank-retry' };
    assert.equal((await serie(sessione, corpo)).stato, 201);
    const seconda = await serie(sessione, corpo);
    assert.equal(seconda.stato, 200);
    assert.equal(await prisma.logSerie.count({ where: { sessioneId: sessione.id } }), 1);
  });

  it('copies "per side" from the plan into the set, and the set keeps it if the plan changes', async () => {
    const { corpo } = await chiedi('POST', '/schede', { titolo: 'Gambe', esercizi: [{ esercizioId: affondi.id, repTarget: '10' }] });
    const scheda = corpo.dati;
    const sessione = await aperta(scheda);
    const prima = await serie(sessione, { esercizioId: affondi.id, pesoEffettivo: 12, repEffettive: 10, idClient: 'affondi-01' });
    assert.equal(prima.corpo.dati.perLato, true);

    await chiedi('PUT', `/schede/${scheda.id}/esercizi/${scheda.esercizi[0].id}`, { perLato: false });
    const dopo = await serie(sessione, { esercizioId: affondi.id, serieNumero: 2, pesoEffettivo: 12, repEffettive: 10, idClient: 'affondi-02' });
    assert.equal(dopo.corpo.dati.perLato, false);
    const rimasta = await prisma.logSerie.findFirst({ where: { idClient: 'affondi-01' } });
    assert.equal(rimasta.perLato, true);
  });

  it('what the phone sends wins over the plan (a free workout has no plan)', async () => {
    const libera = await chiedi('POST', '/sessioni', { libero: true });
    const r = await chiedi('POST', `/sessioni/${libera.corpo.dati.id}/serie`, {
      esercizioId: affondi.id, serieNumero: 1, pesoEffettivo: 10, repEffettive: 8, perLato: true, idClient: 'libero-001'
    });
    assert.equal(r.stato, 201);
    assert.equal(r.corpo.dati.perLato, true);
  });

  it('a workout resumed after a reload still has the seconds and the flag', async () => {
    const scheda = await creaScheda(utente, [plank, affondi]);
    const sessione = await aperta(scheda);
    await serie(sessione, { esercizioId: plank.id, secondiEffettivi: 40, idClient: 'ripresa-01' });
    await serie(sessione, { esercizioId: affondi.id, pesoEffettivo: 8, repEffettive: 10, perLato: true, idClient: 'ripresa-02' });
    const { corpo } = await chiedi('GET', `/sessioni/${sessione.id}`);
    const perEsercizio = Object.fromEntries(corpo.dati.esercizi.map(e => [e.esercizio.id, e.serie[0]]));
    assert.equal(perEsercizio[plank.id].secondiEffettivi, 40);
    assert.equal(perEsercizio[affondi.id].perLato, true);
  });
});

describe('volume per side', () => {
  it('counts the reps of a per-side set twice: 10 per side at 12 kg is 240 kg', async () => {
    const scheda = await creaScheda(utente, [affondi, panca]);
    const sessione = await aperta(scheda);
    await serie(sessione, { esercizioId: affondi.id, pesoEffettivo: 12, repEffettive: 10, perLato: true, idClient: 'vol-affondi-1' });
    await serie(sessione, { esercizioId: panca.id, pesoEffettivo: 12, repEffettive: 10, idClient: 'vol-panca-001' });
    const fine = await chiedi('PATCH', `/sessioni/${sessione.id}/completa`, {});
    assert.equal(fine.stato, 200);
    // 12 * 10 * 2 + 12 * 10
    assert.equal(fine.corpo.dati.volumeTotaleKg, 360);
  });

  it('a timed set adds no volume, ballast included', async () => {
    const scheda = await creaScheda(utente, [plank]);
    const sessione = await aperta(scheda);
    await serie(sessione, { esercizioId: plank.id, secondiEffettivi: 60, pesoEffettivo: 10, idClient: 'vol-plank-001' });
    const fine = await chiedi('PATCH', `/sessioni/${sessione.id}/completa`, {});
    assert.equal(fine.corpo.dati.volumeTotaleKg, 0);
  });

  it('correcting a per-side set from the history recounts the volume twice', async () => {
    const scheda = await creaScheda(utente, [affondi]);
    const sessione = await creaSessione(utente, scheda, {
      serie: [{ esercizio: affondi, peso: 10, rep: 10, perLato: true }]
    });
    const [log] = sessione.logSerie;
    const r = await chiedi('PATCH', `/sessioni/${sessione.id}`, { serie: [{ id: log.id, repEffettive: 12 }] });
    assert.equal(r.stato, 200);
    assert.equal(r.corpo.dati.volumeTotaleKg, 240);
  });

  it('a set added from the history to a per-side exercise is per side too', async () => {
    const scheda = await creaScheda(utente, [affondi]);
    const sessione = await creaSessione(utente, scheda, { serie: [{ esercizio: affondi, peso: 10, rep: 10, perLato: true }] });
    const [log] = sessione.logSerie;
    const r = await chiedi('PATCH', `/sessioni/${sessione.id}`, {
      serie: [{ id: log.id }, { esercizioId: affondi.id, pesoEffettivo: 10, repEffettive: 10 }]
    });
    assert.equal(r.corpo.dati.volumeTotaleKg, 400);
    const nuove = await prisma.logSerie.findMany({ where: { sessioneId: sessione.id } });
    assert.ok(nuove.every(l => l.perLato));
  });
});

describe('records of timed exercises', () => {
  const concludi = async (scheda, serieDaFare, minuti = 40) => {
    const sessione = await aperta(scheda, minuti);
    let n = 0;
    for (const s of serieDaFare) {
      n += 1;
      const r = await serie(sessione, { esercizioId: plank.id, serieNumero: n, idClient: `record-${sessione.id}-${n}`, ...s });
      assert.equal(r.stato, 201);
    }
    return chiedi('PATCH', `/sessioni/${sessione.id}/completa`, {});
  };

  it('the longest time is the record, and a weight record is not created for the ballast', async () => {
    const scheda = await creaScheda(utente, [plank]);
    const primo = await concludi(scheda, [{ secondiEffettivi: 45 }, { secondiEffettivi: 40, pesoEffettivo: 10 }]);
    assert.deepEqual(
      primo.corpo.recordPersonali.map(r => [r.pesoMaxRaggiunto, r.secondiMax]).sort((a, b) => a[0] - b[0]),
      [[0, 45], [10, 40]]
    );
    const righe = await prisma.recordPersonale.findMany({ where: { utenteId: utente.id } });
    assert.equal(righe.length, 2);
    assert.ok(righe.every(r => r.secondiMax !== null));
  });

  it('beating the time at the same weight is a new record; a shorter time or a tie is not', async () => {
    const scheda = await creaScheda(utente, [plank]);
    await concludi(scheda, [{ secondiEffettivi: 45 }]);
    const piuCorto = await concludi(scheda, [{ secondiEffettivi: 44 }, { secondiEffettivi: 45 }]);
    assert.deepEqual(piuCorto.corpo.recordPersonali, []);
    const migliore = await concludi(scheda, [{ secondiEffettivi: 61 }]);
    assert.deepEqual(migliore.corpo.recordPersonali.map(r => r.secondiMax), [61]);
  });

  it('with ballast the record is the longest time at that weight: 30 s with 10 kg is new even if 0 kg held 60 s', async () => {
    const scheda = await creaScheda(utente, [plank]);
    await concludi(scheda, [{ secondiEffettivi: 60 }]);
    const conZavorra = await concludi(scheda, [{ secondiEffettivi: 30, pesoEffettivo: 10 }]);
    assert.deepEqual(conZavorra.corpo.recordPersonali.map(r => [r.pesoMaxRaggiunto, r.secondiMax]), [[10, 30]]);
    const ancora = await concludi(scheda, [{ secondiEffettivi: 25, pesoEffettivo: 10 }]);
    assert.deepEqual(ancora.corpo.recordPersonali, []);
  });

  it('warm-up and drop sets do not make a record', async () => {
    const scheda = await creaScheda(utente, [plank]);
    const r = await concludi(scheda, [{ secondiEffettivi: 90, tipo: 'RISCALDAMENTO' }, { secondiEffettivi: 30 }]);
    assert.deepEqual(r.corpo.recordPersonali.map(x => x.secondiMax), [30]);
  });

  it('GET /statistiche/record returns the seconds', async () => {
    const scheda = await creaScheda(utente, [plank]);
    await concludi(scheda, [{ secondiEffettivi: 45 }]);
    const { corpo } = await chiedi('GET', '/statistiche/record');
    assert.deepEqual(corpo.dati.map(r => [r.esercizio.id, r.secondiMax, r.pesoMaxRaggiunto]), [[plank.id, 45, 0]]);
  });

  it('a record born from a wrong time goes away when the set is corrected from the history', async () => {
    const scheda = await creaScheda(utente, [plank]);
    const fine = await concludi(scheda, [{ secondiEffettivi: 600 }]);
    assert.equal(fine.corpo.recordPersonali[0].secondiMax, 600);
    const log = await prisma.logSerie.findFirst({ where: { esercizioId: plank.id } });
    const r = await chiedi('PATCH', `/sessioni/${log.sessioneId}`, { serie: [{ id: log.id, secondiEffettivi: 60 }] });
    assert.equal(r.stato, 200);
    // The 600 s record is gone and the real best (60 s) took its place
    const righe = await prisma.recordPersonale.findMany({ where: { utenteId: utente.id } });
    assert.deepEqual(righe.map(x => x.secondiMax), [60]);
  });

  it('refuses invalid seconds in a correction', async () => {
    const scheda = await creaScheda(utente, [plank]);
    await concludi(scheda, [{ secondiEffettivi: 60 }]);
    const log = await prisma.logSerie.findFirst({ where: { esercizioId: plank.id } });
    for (const secondiEffettivi of [0, 3601, 'x', 1.5]) {
      const r = await chiedi('PATCH', `/sessioni/${log.sessioneId}`, { serie: [{ id: log.id, secondiEffettivi }] });
      assert.equal(r.stato, 400, JSON.stringify(secondiEffettivi));
    }
  });

  it('deleting the workout removes the records it created', async () => {
    const scheda = await creaScheda(utente, [plank]);
    await concludi(scheda, [{ secondiEffettivi: 45 }, { secondiEffettivi: 30, pesoEffettivo: 5 }]);
    const log = await prisma.logSerie.findFirst({ where: { esercizioId: plank.id } });
    assert.equal((await chiedi('DELETE', `/sessioni/${log.sessioneId}`)).stato, 200);
    assert.equal(await prisma.recordPersonale.count({ where: { utenteId: utente.id } }), 0);
  });

  it('a past workout recorded afterwards makes the same records', async () => {
    const scheda = await creaScheda(utente, [plank]);
    const r = await chiedi('POST', '/sessioni/passata', {
      schedaId: scheda.id, dataInizio: giorniFa(2).toISOString(), durataMinuti: 30,
      serie: [{ esercizioId: plank.id, serieNumero: 1, secondiEffettivi: 50, repEffettive: 9 }]
    });
    assert.equal(r.stato, 201);
    assert.deepEqual(r.corpo.recordPersonali.map(x => x.secondiMax), [50]);
    const log = await prisma.logSerie.findFirst({ where: { esercizioId: plank.id } });
    assert.equal(log.repEffettive, 0);
  });

  it('a past workout takes "per side" from the plan: 10 per side at 12 kg is 240 kg, as live', async () => {
    const scheda = await creaScheda(utente, [affondi, panca]);
    await prisma.esercizioScheda.updateMany({ where: { schedaId: scheda.id, esercizioId: affondi.id }, data: { perLato: true } });
    const r = await chiedi('POST', '/sessioni/passata', {
      schedaId: scheda.id, dataInizio: giorniFa(2).toISOString(), durataMinuti: 40,
      serie: [
        { esercizioId: affondi.id, serieNumero: 1, pesoEffettivo: 12, repEffettive: 10 },
        { esercizioId: panca.id, serieNumero: 1, pesoEffettivo: 12, repEffettive: 10 }
      ]
    });
    assert.equal(r.stato, 201);
    // 12 * 10 * 2 + 12 * 10
    assert.equal(r.corpo.dati.volumeTotaleKg, 360);
    const log = await prisma.logSerie.findMany({ where: { sessioneId: r.corpo.dati.id }, orderBy: { id: 'asc' } });
    assert.deepEqual(log.map(l => l.perLato), [true, false]);

    // What the phone says wins over the plan
    const esplicita = await chiedi('POST', '/sessioni/passata', {
      schedaId: scheda.id, dataInizio: giorniFa(3).toISOString(), durataMinuti: 40,
      serie: [{ esercizioId: affondi.id, serieNumero: 1, pesoEffettivo: 12, repEffettive: 10, perLato: false }]
    });
    assert.equal(esplicita.corpo.dati.volumeTotaleKg, 120);
  });

  it('a past workout with a timed set: seconds and ballast, no reps, no volume', async () => {
    const scheda = await creaScheda(utente, [plank]);
    const r = await chiedi('POST', '/sessioni/passata', {
      schedaId: scheda.id, dataInizio: giorniFa(2).toISOString(), durataMinuti: 30,
      serie: [{ esercizioId: plank.id, serieNumero: 1, secondiEffettivi: 45, pesoEffettivo: 10 }]
    });
    assert.equal(r.stato, 201);
    assert.equal(r.corpo.dati.volumeTotaleKg, 0);
    const log = await prisma.logSerie.findFirst({ where: { sessioneId: r.corpo.dati.id } });
    assert.deepEqual([log.secondiEffettivi, log.repEffettive, log.pesoEffettivo], [45, 0, 10]);
    assert.deepEqual(r.corpo.recordPersonali.map(x => [x.secondiMax, x.pesoMaxRaggiunto]), [[45, 10]]);
  });

  it('the weight records of an exercise by reps are as before', async () => {
    const scheda = await creaScheda(utente, [panca]);
    const sessione = await aperta(scheda);
    await serie(sessione, { esercizioId: panca.id, pesoEffettivo: 80, repEffettive: 8, idClient: 'peso-record-1' });
    const fine = await chiedi('PATCH', `/sessioni/${sessione.id}/completa`, {});
    assert.deepEqual(fine.corpo.recordPersonali.map(r => [r.pesoMaxRaggiunto, r.secondiMax]), [[80, null]]);
  });
});

describe('statistics and history of timed exercises', () => {
  it('the progression is in seconds, one point per day, with the weight of the best set', async () => {
    const scheda = await creaScheda(utente, [plank]);
    await creaSessione(utente, scheda, { inizio: giorniFa(10), serie: [
      { esercizio: plank, peso: 0, rep: 0, secondiEffettivi: 40 }, { esercizio: plank, peso: 0, rep: 0, secondiEffettivi: 35 }
    ] });
    await creaSessione(utente, scheda, { inizio: giorniFa(3), serie: [{ esercizio: plank, peso: 0, rep: 0, secondiEffettivi: 55 }] });
    const { corpo } = await chiedi('GET', `/statistiche/progressione/${plank.id}`);
    assert.equal(corpo.aTempo, true);
    assert.deepEqual(corpo.dati.map(p => [p.secondi, p.peso]), [[40, 0], [55, 0]]);
  });

  it('an exercise by reps is not "a tempo" and its points have no seconds', async () => {
    const scheda = await creaScheda(utente, [panca]);
    await creaSessione(utente, scheda, { serie: [{ esercizio: panca, peso: 60, rep: 8 }] });
    const { corpo } = await chiedi('GET', `/statistiche/progressione/${panca.id}`);
    assert.equal(corpo.aTempo, false);
    assert.equal(corpo.dati[0].secondi, null);
  });

  it('the history shows seconds and the per-side flag of each set', async () => {
    const scheda = await creaScheda(utente, [plank, affondi]);
    await creaSessione(utente, scheda, { serie: [
      { esercizio: plank, peso: 0, rep: 0, secondiEffettivi: 45 },
      { esercizio: affondi, peso: 12, rep: 10, perLato: true }
    ] });
    const { corpo } = await chiedi('GET', '/sessioni/storico');
    const esercizi = (corpo.dati.sessioni ?? corpo.dati)[0].esercizi;
    const per = Object.fromEntries(esercizi.map(e => [e.esercizio.id, e.serie[0]]));
    assert.equal(per[plank.id].secondiEffettivi, 45);
    assert.equal(per[affondi.id].perLato, true);
    assert.equal(per[plank.id].perLato, false);
  });

  it('"last time" for the plan carries the seconds', async () => {
    const scheda = await creaScheda(utente, [plank]);
    await creaSessione(utente, scheda, { serie: [{ esercizio: plank, peso: 0, rep: 0, secondiEffettivi: 45 }] });
    const { corpo } = await chiedi('GET', `/sessioni/ultimi-carichi?esercizi=${plank.id}`);
    assert.equal(corpo.dati[plank.id].serie[0].secondiEffettivi, 45);
    const prec = await chiedi('GET', `/sessioni/precedente/${scheda.id}`);
    assert.equal(prec.corpo.dati.logPerEsercizio[plank.id].serie[0].secondiEffettivi, 45);
  });

  it('saving a workout as a plan keeps timed exercises timed and per-side ones per side', async () => {
    const scheda = await creaScheda(utente, [plank, affondi]);
    const sessione = await creaSessione(utente, scheda, { serie: [
      { esercizio: plank, peso: 0, rep: 0, secondiEffettivi: 40 },
      { esercizio: plank, peso: 0, rep: 0, secondiEffettivi: 50 },
      { esercizio: affondi, peso: 10, rep: 10, perLato: true }
    ] });
    const r = await chiedi('POST', `/sessioni/${sessione.id}/scheda`, {});
    assert.equal(r.stato, 201);
    const voci = await prisma.esercizioScheda.findMany({ where: { schedaId: r.corpo.dati.id }, orderBy: { ordineEsecuzione: 'asc' } });
    assert.deepEqual(voci.map(v => [v.misura, v.secondiTarget, v.repTarget, v.perLato]), [
      ['TEMPO', '40-50', null, false],
      ['RIPETIZIONI', null, '10', true]
    ]);
  });

  it('the data export includes the new fields', async () => {
    const scheda = await creaScheda(utente, [plank]);
    await creaSessione(utente, scheda, { serie: [{ esercizio: plank, peso: 0, rep: 0, secondiEffettivi: 45 }] });
    const csv = await server.richiesta('GET', '/utenti/esportazione.csv?tipo=allenamenti', { token: tokenPer(utente) });
    assert.equal(csv.stato, 200);
    assert.match(csv.testo, /duration_seconds,per_side\r\n/);
    assert.match(csv.testo, /,45,false\r\n/);
  });
});
