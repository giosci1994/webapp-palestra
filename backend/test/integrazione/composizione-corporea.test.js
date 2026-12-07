// The six scale values added in migration 20261207_campi_bilancia_massa
// (fat, skeletal muscle, water and protein mass in kg, muscle and bone
// percentage) and GET /statistiche/composizione, the series behind the body
// composition section of the statistics page.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, tokenPer } from '../supporto/dati.js';

const CAMPI_NUOVI = {
  massaGrassaKg: 12.3,
  muscoloScheletricoKg: 30.1,
  massaAcquaKg: 41.2,
  massaProteicaKg: 11.4,
  massaMuscolarePct: 72.5,
  massaOsseaPct: 4.1
};

let server;
let utente;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  utente = await creaUtente({ altezzaCm: 180, pesoKg: 75 });
});

const chiedi = (metodo, percorso, corpo, { chi = utente, lingua = 'it', fuso, token } = {}) =>
  server.richiesta(metodo, percorso, { token: token ?? tokenPer(chi), corpo, lingua, fuso });

const misura = (dati) => prisma.misurazioneCorporea.create({ data: { utenteId: utente.id, ...dati } });

describe('the six new scale values', () => {
  it('are stored, read back and accept the form\'s text numbers and empty values', async () => {
    const res = await chiedi('POST', '/misurazioni', { peso: 75, ...CAMPI_NUOVI });
    assert.equal(res.stato, 201);
    for (const [campo, valore] of Object.entries(CAMPI_NUOVI)) assert.equal(res.corpo.dati[campo], valore, campo);

    const testo = await chiedi('POST', '/misurazioni', { peso: '75', massaGrassaKg: '12.5', massaOsseaPct: '' });
    assert.equal(testo.stato, 201);
    assert.equal(testo.corpo.dati.massaGrassaKg, 12.5);
    assert.equal(testo.corpo.dati.massaOsseaPct, null);
    assert.equal(testo.corpo.dati.massaAcquaKg, null);

    const lista = await chiedi('GET', '/misurazioni');
    assert.equal(lista.corpo.dati.length, 2);
  });

  it('are optional: an old-style measurement still works', async () => {
    const res = await chiedi('POST', '/misurazioni', { peso: 80, grassoCorporeoPct: 20 });
    assert.equal(res.stato, 201);
    for (const campo of Object.keys(CAMPI_NUOVI)) assert.equal(res.corpo.dati[campo], null, campo);
  });

  it('refuse values that are not numbers or out of range, naming the field', async () => {
    const attesi = {
      massaGrassaKg: ['Massa grassa', 1000],
      muscoloScheletricoKg: ['Massa muscolo-scheletrica', 1000],
      massaAcquaKg: ["Massa d'acqua", 1000],
      massaProteicaKg: ['Massa proteica', 1000],
      massaMuscolarePct: ['Percentuale muscolare', 100],
      massaOsseaPct: ['Percentuale ossea', 100]
    };
    for (const [campo, [nome, massimo]] of Object.entries(attesi)) {
      const oltre = await chiedi('POST', '/misurazioni', { [campo]: massimo + 1 });
      assert.equal(oltre.stato, 400, campo);
      assert.equal(oltre.corpo.messaggio, `${nome} deve essere compreso tra 0 e ${massimo}`);
      const negativo = await chiedi('POST', '/misurazioni', { [campo]: -1 });
      assert.equal(negativo.stato, 400, campo);
      const oggetto = await chiedi('POST', '/misurazioni', { [campo]: { x: 1 } });
      assert.equal(oggetto.corpo.messaggio, `${nome} deve essere un numero`);
    }
    const inglese = await chiedi('POST', '/misurazioni', { massaOsseaPct: 101 }, { lingua: 'en' });
    assert.equal(inglese.corpo.messaggio, 'Bone percentage must be between 0 and 100');
    assert.equal(await prisma.misurazioneCorporea.count(), 0);
  });

  it('a personal trainer can add them for a client', async () => {
    const trainer = await creaUtente({ ruolo: 'PERSONAL_TRAINER' });
    await prisma.iscrizionePT.create({ data: { trainerId: trainer.id, utenteId: utente.id, stato: 'ATTIVA' } });
    const res = await chiedi('POST', `/misurazioni/cliente/${utente.id}`, { peso: 75, ...CAMPI_NUOVI }, { chi: trainer });
    assert.equal(res.stato, 201);
    assert.equal(res.corpo.dati.massaProteicaKg, CAMPI_NUOVI.massaProteicaKg);
    assert.equal(res.corpo.dati.inseritaDaPTId, trainer.id);
  });

  it('a read-write personal token can write them', async () => {
    const { dati: rw } = (await chiedi('POST', '/utenti/token-personali', {
      nome: 'Assistente', permessi: 'LETTURA_SCRITTURA', durataGiorni: 30
    })).corpo;
    const res = await chiedi('POST', '/misurazioni', { peso: 70, ...CAMPI_NUOVI }, { token: rw.token });
    assert.equal(res.stato, 201);
    assert.equal(res.corpo.dati.muscoloScheletricoKg, CAMPI_NUOVI.muscoloScheletricoKg);
    // ...and a read-only one can read the statistics series
    const { dati: ro } = (await chiedi('POST', '/utenti/token-personali', { nome: 'Lettura' })).corpo;
    const serie = await chiedi('GET', '/statistiche/composizione', undefined, { token: ro.token });
    assert.equal(serie.stato, 200);
    assert.equal(serie.corpo.dati[0].massaAcquaKg, CAMPI_NUOVI.massaAcquaKg);
  });

  it('are in the data export and in the CSV export, with English headers', async () => {
    await misura({ data: new Date('2020-01-01T00:00:00.000Z'), peso: 75, ...CAMPI_NUOVI });

    const json = await chiedi('GET', '/utenti/esportazione');
    assert.equal(json.stato, 200);
    assert.equal(json.corpo.misurazioni[0].massaGrassaKg, CAMPI_NUOVI.massaGrassaKg);
    assert.equal(json.corpo.misurazioni[0].massaOsseaPct, CAMPI_NUOVI.massaOsseaPct);

    const csv = await server.richiesta('GET', '/utenti/esportazione.csv?tipo=misurazioni', { token: tokenPer(utente) });
    assert.equal(csv.stato, 200);
    const [header, riga] = csv.testo.split('\r\n');
    assert.ok(header.includes('protein_pct,bmr_kcal'));
    assert.ok(header.endsWith('created_at,fat_mass_kg,skeletal_muscle_kg,water_mass_kg,protein_mass_kg,muscle_pct,bone_pct'));
    assert.ok(riga.endsWith(',12.3,30.1,41.2,11.4,72.5,4.1'));
  });
});

describe('GET /statistiche/composizione', () => {
  it('requires authentication', async () => {
    assert.equal((await server.richiesta('GET', '/statistiche/composizione')).stato, 401);
  });

  it('is empty without measurements', async () => {
    const res = await chiedi('GET', '/statistiche/composizione');
    assert.equal(res.stato, 200);
    assert.deepEqual(res.corpo.dati, []);
  });

  it('gives one entry per day, oldest first, only the user\'s own and only scale values', async () => {
    const altro = await creaUtente();
    await prisma.misurazioneCorporea.create({ data: { utenteId: altro.id, peso: 99, data: new Date('2026-03-01T10:00:00Z') } });
    await misura({ data: new Date('2026-03-05T08:00:00Z'), peso: 76, massaGrassaKg: 13, note: 'testo' });
    await misura({ data: new Date('2026-03-01T08:00:00Z'), peso: 77, acquaPct: 55 });
    // Only a circumference: not a scale reading
    await misura({ data: new Date('2026-03-03T08:00:00Z'), vitaCm: 80 });

    const res = await chiedi('GET', '/statistiche/composizione', undefined, { fuso: 'Europe/Copenhagen' });
    assert.equal(res.stato, 200);
    const dati = res.corpo.dati;
    assert.deepEqual(dati.map(d => d.giorno), ['2026-03-01', '2026-03-05']);
    assert.deepEqual(dati.map(d => d.peso), [77, 76]);
    assert.equal(dati[0].acquaPct, 55);
    assert.equal(dati[0].massaGrassaKg, null);
    assert.equal(dati[1].massaGrassaKg, 13);
    assert.equal(dati[1].note, undefined);
    assert.equal(dati[1].vitaCm, undefined);
  });

  it('merges a day\'s measurements: each value is the last one given that day', async () => {
    await misura({ data: new Date('2026-03-01T07:00:00Z'), peso: 76, massaGrassaKg: 13, massaOsseaPct: 4 });
    await misura({ data: new Date('2026-03-01T18:00:00Z'), peso: 77.5 });
    const { corpo } = await chiedi('GET', '/statistiche/composizione', undefined, { fuso: 'Europe/Copenhagen' });
    assert.equal(corpo.dati.length, 1);
    assert.equal(corpo.dati[0].peso, 77.5);
    assert.equal(corpo.dati[0].massaGrassaKg, 13);
    assert.equal(corpo.dati[0].massaOsseaPct, 4);
  });

  it('groups by the day of the user\'s time zone', async () => {
    // 23:30 UTC on 1 March is already 2 March in Copenhagen, still 1 March in New York
    await misura({ data: new Date('2026-03-01T23:30:00Z'), peso: 76 });
    await misura({ data: new Date('2026-03-01T12:00:00Z'), peso: 75 });
    const cph = await chiedi('GET', '/statistiche/composizione', undefined, { fuso: 'Europe/Copenhagen' });
    assert.deepEqual(cph.corpo.dati.map(d => [d.giorno, d.peso]), [['2026-03-01', 75], ['2026-03-02', 76]]);
    const ny = await chiedi('GET', '/statistiche/composizione', undefined, { fuso: 'America/New_York' });
    assert.deepEqual(ny.corpo.dati.map(d => [d.giorno, d.peso]), [['2026-03-01', 76]]);
  });

  it('leaves out measurements before the statistics reset', async () => {
    await misura({ data: new Date('2026-01-10T08:00:00Z'), peso: 80 });
    await misura({ data: new Date('2026-03-10T08:00:00Z'), peso: 76 });
    await prisma.utente.update({ where: { id: utente.id }, data: { dataResetStatistiche: new Date('2026-02-01T00:00:00Z') } });
    const { corpo } = await chiedi('GET', '/statistiche/composizione');
    assert.deepEqual(corpo.dati.map(d => d.peso), [76]);
  });
});
