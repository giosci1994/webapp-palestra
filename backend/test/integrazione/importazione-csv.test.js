// Workout import, duplicate-detection starts and the two CSV downloads.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, tokenPer, creaEsercizio, giorniFa } from '../supporto/dati.js';

let server;
let utente;
let altro;
let panca;
let assistito;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());

beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente({ nome: 'Giulia' });
  altro = await creaUtente({ nome: 'Marco' });
  panca = await creaEsercizio({ nome: 'Bench Press', nomeIt: 'Panca piana' });
  assistito = await creaEsercizio({ nome: 'Assisted Dip', nomeIt: 'Dip assistito', tipoCarico: 'ASSISTITO' });
});

const serie = (altro = {}) => ({
  esercizioId: panca.id,
  serieNumero: 1,
  tipo: 'LAVORO',
  pesoEffettivo: 80,
  repEffettive: 8,
  rpe: 8,
  distanzaKm: null,
  durataMinuti: null,
  noteSerie: null,
  gruppo: null,
  ...altro
});

const seduta = (chiave, altro = {}) => ({
  chiave,
  titolo: `Seduta ${chiave}`,
  dataInizio: giorniFa(1).toISOString(),
  durataMinuti: 45,
  noteFinali: null,
  serie: [serie()],
  ...altro
});

const importa = (sedute, chi = utente, lingua = 'it') => server.richiesta('POST', '/sessioni/importa', {
  token: tokenPer(chi), corpo: { sedute }, lingua
});
const inizi = (chi = utente) => server.richiesta('GET', '/sessioni/inizi', { token: tokenPer(chi) });
const esporta = (tipo, chi = utente, token) => server.richiesta(
  'GET', `/utenti/esportazione.csv${tipo === undefined ? '' : `?tipo=${tipo}`}`,
  { token: token === undefined ? tokenPer(chi) : token }
);

async function sessioneDiretta(proprietario, { inizio = giorniFa(2), titolo = 'Diretta', conSerie = true } = {}) {
  return prisma.sessioneAllenamento.create({
    data: {
      utenteId: proprietario.id,
      titolo,
      dataInizio: inizio,
      dataFine: new Date(inizio.getTime() + 45 * 60000),
      durataMinuti: 45,
      ...(conSerie && {
        logSerie: {
          create: [{ esercizioId: panca.id, serieNumero: 1, pesoEffettivo: 70, repEffettive: 5 }]
        }
      })
    },
    include: { logSerie: true }
  });
}

describe('permessi di importazione ed esportazione CSV', () => {
  it('richiede login e una sessione utente, non un token personale di sola lettura', async () => {
    assert.equal((await server.richiesta('POST', '/sessioni/importa', { corpo: { sedute: [seduta('a')] } })).stato, 401);
    assert.equal((await server.richiesta('GET', '/sessioni/inizi')).stato, 401);
    assert.equal((await esporta('allenamenti', utente, '')).stato, 401);

    const creato = await server.richiesta('POST', '/utenti/token-personali', {
      token: tokenPer(utente), corpo: { nome: 'Sola lettura' }
    });
    assert.equal(creato.stato, 201);
    const csv = await esporta('allenamenti', utente, creato.corpo.dati.token);
    assert.equal(csv.stato, 403);
  });

  it('rifiuta un tipo assente o sconosciuto e lascia invariato il JSON', async () => {
    for (const tipo of [undefined, 'sconosciuto']) {
      const risposta = await esporta(tipo);
      assert.equal(risposta.stato, 400);
      assert.match(risposta.corpo.messaggio, /allenamenti o misurazioni/);
    }
    const json = await server.richiesta('GET', '/utenti/esportazione', { token: tokenPer(utente) });
    assert.equal(json.stato, 200);
    assert.equal(json.corpo.formato, 'gymmaster-esportazione-dati');
    assert.match(json.intestazioni.get('content-type'), /^application\/json/);
  });
});

describe('importazione di allenamenti', () => {
  it('importa una seduta valida e isola quella con un esercizio inesistente', async () => {
    const eserciziPrima = await prisma.esercizio.count();
    const risposta = await importa([
      seduta('valida', { utenteId: altro.id, schedaId: 123 }),
      seduta('sbagliata', { serie: [serie({ esercizioId: 2147483647 })] })
    ], utente, 'en');

    assert.equal(risposta.stato, 200);
    assert.equal(risposta.corpo.successo, true);
    assert.deepEqual(risposta.corpo.dati.risultati.map(r => [r.chiave, r.importata]), [['valida', true], ['sbagliata', false]]);
    assert.equal(risposta.corpo.dati.risultati[1].errore, "Set 1: the exercise doesn't exist");
    const salvate = await prisma.sessioneAllenamento.findMany({ include: { logSerie: true } });
    assert.equal(salvate.length, 1);
    assert.equal(salvate[0].id, risposta.corpo.dati.risultati[0].id);
    assert.deepEqual(
      [salvate[0].utenteId, salvate[0].schedaId, salvate[0].titolo, salvate[0].logSerie.length],
      [utente.id, null, 'Seduta valida', 1]
    );
    assert.equal(await prisma.esercizio.count(), eserciziPrima);
    assert.equal(await prisma.allenamentoNotifica.count(), 0);
  });

  it('accetta cinque anni fa, rifiuta il futuro e le date prima del 1970', async () => {
    const cinqueAnniFa = new Date();
    cinqueAnniFa.setFullYear(cinqueAnniFa.getFullYear() - 5);
    const risposta = await importa([
      seduta('vecchia', { dataInizio: cinqueAnniFa.toISOString() }),
      seduta('futura', { dataInizio: new Date(Date.now() + 3600000).toISOString() }),
      seduta('epoch', { dataInizio: '1969-12-31T23:59:59.000Z' })
    ]);

    assert.equal(risposta.stato, 200);
    assert.deepEqual(risposta.corpo.dati.risultati.map(r => r.importata), [true, false, false]);
    assert.match(risposta.corpo.dati.risultati[1].errore, /futuro/);
    assert.match(risposta.corpo.dati.risultati[2].errore, /1970/);
    assert.equal(await prisma.sessioneAllenamento.count(), 1);
    assert.equal((await prisma.sessioneAllenamento.findFirst()).dataInizio.toISOString(), cinqueAnniFa.toISOString());
  });

  it('durata null chiude la seduta con fine uguale all\'inizio', async () => {
    const inizio = giorniFa(3);
    const risposta = await importa([seduta('senza-durata', { dataInizio: inizio.toISOString(), durataMinuti: null })]);
    assert.equal(risposta.corpo.dati.risultati[0].importata, true);
    const salvata = await prisma.sessioneAllenamento.findUnique({ where: { id: risposta.corpo.dati.risultati[0].id } });
    assert.equal(salvata.durataMinuti, null);
    assert.equal(salvata.dataFine.toISOString(), inizio.toISOString());
    assert.equal((await server.richiesta('GET', '/sessioni/in-corso', { token: tokenPer(utente) })).corpo.dati, null);
  });

  it('calcola volume e record alla data dell\'allenamento e conserva tipi e gruppi', async () => {
    const inizio = giorniFa(10);
    const risposta = await importa([seduta('completa', {
      dataInizio: inizio.toISOString(),
      serie: [
        serie({ gruppo: 7 }),
        serie({ serieNumero: 0, tipo: 'RISCALDAMENTO', pesoEffettivo: 100, repEffettive: 10 }),
        serie({ tipo: 'DROP', pesoEffettivo: 60, repEffettive: 5, gruppo: 7 }),
        serie({ serieNumero: 2, tipo: 'CEDIMENTO', pesoEffettivo: 90, repEffettive: 3 })
      ]
    })]);
    assert.equal(risposta.corpo.dati.risultati[0].importata, true);
    const id = risposta.corpo.dati.risultati[0].id;
    const salvata = await prisma.sessioneAllenamento.findUnique({
      where: { id }, include: { logSerie: { orderBy: { id: 'asc' } } }
    });
    assert.equal(salvata.volumeTotaleKg, 1210);
    assert.deepEqual(salvata.logSerie.map(s => [s.tipo, s.gruppo]), [
      ['LAVORO', 7], ['RISCALDAMENTO', null], ['DROP', 7], ['CEDIMENTO', null]
    ]);
    const record = await prisma.recordPersonale.findFirst({ where: { utenteId: utente.id, esercizioId: panca.id } });
    assert.equal(record.pesoMaxRaggiunto, 90);
    assert.equal(record.dataRecord.toISOString(), inizio.toISOString());
  });

  it('applica i limiti di 25 sedute e 300 serie senza fermare le altre sedute', async () => {
    const venticinque = await importa(Array.from({ length: 25 }, (_, i) => seduta(`s${i}`)));
    assert.equal(venticinque.stato, 200);
    assert.ok(venticinque.corpo.dati.risultati.every(r => r.importata));
    assert.equal(await prisma.sessioneAllenamento.count(), 25);

    const troppeSedute = await importa(Array.from({ length: 26 }, (_, i) => seduta(`x${i}`)));
    assert.equal(troppeSedute.stato, 400);
    assert.equal(await prisma.sessioneAllenamento.count(), 25);

    const trecento = await importa([
      seduta('trecento', { serie: Array.from({ length: 300 }, () => serie()) }),
      seduta('trecentouno', { serie: Array.from({ length: 301 }, () => serie()) }),
      seduta('ancora-valida')
    ]);
    assert.equal(trecento.stato, 200);
    assert.deepEqual(trecento.corpo.dati.risultati.map(r => r.importata), [true, false, true]);
    assert.match(trecento.corpo.dati.risultati[1].errore, /300/);
    assert.equal(await prisma.sessioneAllenamento.count(), 27);
    assert.equal(await prisma.logSerie.count(), 326);
  });

  it('restituisce solo gli inizi del proprietario in ISO UTC', async () => {
    const proprio = giorniFa(4);
    await sessioneDiretta(utente, { inizio: proprio });
    await sessioneDiretta(altro, { inizio: giorniFa(5), titolo: 'Di Marco' });
    const risposta = await inizi();
    assert.equal(risposta.stato, 200);
    assert.deepEqual(risposta.corpo, { successo: true, dati: [proprio.toISOString()] });
    assert.equal((await inizi(altro)).corpo.dati.length, 1);
  });
});

describe('download CSV', () => {
  it('esporta solo gli allenamenti del proprietario, con righe anche senza serie', async () => {
    const inizio = new Date('2021-01-02T10:00:00.000Z');
    await importa([seduta('csv', {
      dataInizio: inizio.toISOString(),
      titolo: '=Push, "speciale"',
      noteFinali: 'Note finali',
      serie: [serie({ pesoEffettivo: 80.5, noteSerie: '+nota', gruppo: 2 })]
    })]);
    await sessioneDiretta(utente, { inizio: new Date('2021-01-03T10:00:00.000Z'), titolo: 'Senza serie', conSerie: false });
    await sessioneDiretta(altro, { inizio: new Date('2021-01-01T10:00:00.000Z'), titolo: 'Privato di Marco' });

    const risposta = await esporta('allenamenti');
    assert.equal(risposta.stato, 200);
    assert.match(risposta.intestazioni.get('content-type'), /^text\/csv; charset=utf-8/);
    assert.match(risposta.intestazioni.get('content-disposition'), /gymmaster-dati-\d{4}-\d{2}-\d{2}-allenamenti\.csv/);
    assert.equal(risposta.intestazioni.get('cache-control'), 'no-store');
    // text() drops the BOM: the unit tests check it
    assert.ok(risposta.testo.endsWith('\r\n'));
    assert.ok(risposta.testo.startsWith('workout_start,workout_end,workout_title,exercise_name,exercise_name_it,set_number,set_type,completed,weight,weight_unit,reps,rpe,distance_km,duration_minutes,set_notes,workout_notes,superset_group,duration_seconds,per_side\r\n'));
    assert.ok(risposta.testo.includes('"\'=Push, ""speciale""",Bench Press,Panca piana,1,LAVORO,true,80.5,kg,8,8,,,\'+nota,Note finali,2'));
    assert.ok(risposta.testo.includes('2021-01-03T10:00:00.000Z,2021-01-03T10:45:00.000Z,Senza serie,'));
    assert.ok(!risposta.testo.includes('Privato di Marco'));
  });

  it('esporta tutti i campi delle misurazioni con header inglesi e solo quelle proprie', async () => {
    await prisma.misurazioneCorporea.create({
      data: {
        utenteId: utente.id,
        data: new Date('2020-01-01T00:00:00.000Z'),
        peso: 62.5,
        bmi: 22.1,
        grassoCorporeoPct: 21.5,
        vitaCm: 80,
        braccioSxCm: 31,
        bmr: 1400,
        etaMetabolica: 30,
        note: '@personale'
      }
    });
    await prisma.misurazioneCorporea.create({ data: { utenteId: altro.id, peso: 90, note: 'Segreto di Marco' } });

    const risposta = await esporta('misurazioni');
    assert.equal(risposta.stato, 200);
    assert.match(risposta.intestazioni.get('content-disposition'), /-misurazioni\.csv/);
    const [header, riga] = risposta.testo.split('\r\n');
    assert.ok(header.startsWith('date,weight_kg,bmi,body_fat_pct,skeletal_muscle_pct'));
    assert.ok(header.includes('waist_cm,hips_cm,left_arm_cm,right_arm_cm'));
    assert.ok(header.includes('bmr_kcal,metabolic_age_years'));
    assert.ok(!/(^|,)(id|utente_id|inserita_da_pt_id)(,|$)/.test(header));
    assert.ok(riga.startsWith('2020-01-01T00:00:00.000Z,62.5,22.1,21.5,'));
    assert.ok(riga.includes(',1400,30,'));
    assert.ok(riga.includes(",'@personale,"));
    assert.ok(!risposta.testo.includes('Segreto di Marco'));
    assert.ok(!risposta.testo.includes(',90,'));
  });

  it('mantiene i pesi assistiti negativi come numeri CSV', async () => {
    await importa([seduta('assistita', {
      serie: [serie({ esercizioId: assistito.id, pesoEffettivo: -20 })]
    })]);
    const risposta = await esporta('allenamenti');
    assert.ok(risposta.testo.includes(',LAVORO,true,-20,kg,'));
    assert.ok(!risposta.testo.includes(",'-20,kg,"));
  });
});
