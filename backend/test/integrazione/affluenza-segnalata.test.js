// POST /sessioni/:id/affluenza: how busy the gym is, said during a workout.
// One per workout, only on one's own open and recent workout, the gym taken
// by the server, the gym's day and hour; and nothing the app shows changes.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { avviaServer } from '../supporto/server.js';
import { prisma, svuotaDatabase } from '../supporto/database.js';
import { creaUtente, tokenPer, creaScheda, creaSessione, MINUTO } from '../supporto/dati.js';
import { FUSO_ORARIO, giornoLocale, orarioLocale } from '../../src/utils/date.js';
import { limitatoreSegnalazioni } from '../../src/middleware/limitatore.js';
import { eliminaAccount } from '../../src/services/eliminazioneAccount.service.js';
import { celleNostre, liveSegnalato, RICHIESTE_SEGNALAZIONE_ORA } from '../../src/utils/affluenzaSegnalata.js';
import { riepilogoDiOggi } from '../../src/controllers/pianificazione.controller.js';

let server;
let palestra;
let altraPalestra;
let utente;
let scheda;

before(async () => { server = await avviaServer(); });
after(() => server.chiudi());
beforeEach(async () => {
  await svuotaDatabase();
  // The ids start again from 1 in every test: so does the rate limit
  for (let id = 1; id <= 10; id++) await limitatoreSegnalazioni.resetKey(`user:${id}`);
  palestra = await prisma.palestra.create({ data: { nomeCatena: 'FitClub', citta: 'Copenaghen', indirizzo: 'Via 1' } });
  altraPalestra = await prisma.palestra.create({ data: { nomeCatena: 'Altra', citta: 'Roma', indirizzo: 'Via 2' } });
  utente = await creaUtente({ palestraId: palestra.id });
  scheda = await creaScheda(utente);
});

const aperta = (chi = utente, inizio = new Date(Date.now() - 10 * MINUTO)) => creaSessione(chi, scheda, { inizio, conclusa: false });
const segnala = (sessione, corpo = { livello: 2 }, opzioni = {}) =>
  server.richiesta('POST', `/sessioni/${sessione.id ?? sessione}/affluenza`, { token: tokenPer(opzioni.chi ?? utente), corpo, ...opzioni });

describe('reporting how busy the gym is', () => {
  it('saves the level with the gym of the user, never the one sent', async () => {
    const sessione = await aperta();
    const prima = orarioLocale(new Date(), FUSO_ORARIO);
    const { stato, corpo } = await segnala(sessione, { livello: 3, palestraId: altraPalestra.id }, { fuso: 'Pacific/Auckland' });
    const dopo = orarioLocale(new Date(), FUSO_ORARIO);
    assert.equal(stato, 201);
    assert.deepEqual(corpo.dati, { affluenzaSegnalata: true });

    const righe = await prisma.segnalazioneAffluenza.findMany();
    assert.equal(righe.length, 1);
    assert.deepEqual([righe[0].utenteId, righe[0].palestraId, righe[0].sessioneId, righe[0].livello], [utente.id, palestra.id, sessione.id, 3]);
    // The gym's weekday and hour, whatever the phone's time zone
    assert.ok([prima, dopo].some(o => o.ora === righe[0].ora && o.giornoSettimana === righe[0].giornoSettimana));
  });

  it('only once per workout', async () => {
    const sessione = await aperta();
    assert.equal((await segnala(sessione)).stato, 201);
    const seconda = await segnala(sessione, { livello: 0 });
    assert.equal(seconda.stato, 409);
    assert.equal(seconda.corpo.codice, 'GIA_SEGNALATA');
    assert.equal(seconda.corpo.messaggio, "Hai già detto quanta gente c'è durante questo allenamento");
    assert.equal(await prisma.segnalazioneAffluenza.count(), 1);
  });

  it("not on someone else's workout, nor on one that does not exist", async () => {
    const altro = await creaUtente({ palestraId: palestra.id });
    const sua = await aperta(altro);
    assert.equal((await segnala(sua)).stato, 403);
    assert.equal((await segnala(99999)).stato, 404);
    assert.equal(await prisma.segnalazioneAffluenza.count(), 0);
  });

  it('not on a finished workout, nor after the first 3 hours', async () => {
    const conclusa = await creaSessione(utente, scheda, { inizio: new Date(Date.now() - 60 * MINUTO) });
    const finita = await segnala(conclusa);
    assert.equal(finita.stato, 400);
    assert.equal(finita.corpo.messaggio, "L'allenamento è già concluso");
    const vecchia = await segnala(await aperta(utente, new Date(Date.now() - 181 * MINUTO)), { livello: 1 }, { lingua: 'en' });
    assert.equal(vecchia.stato, 400);
    assert.equal(vecchia.corpo.messaggio, 'You can only say how busy the gym is in the first 3 hours of a workout');
  });

  it('not without a gym', async () => {
    await prisma.utente.update({ where: { id: utente.id }, data: { palestraId: null } });
    const { stato, corpo } = await segnala(await aperta());
    assert.equal(stato, 400);
    assert.equal(corpo.messaggio, 'Prima scegli la tua palestra nel Profilo');
  });

  it('at most once every 30 minutes, even on different workouts', async () => {
    const prima = await aperta(utente, new Date(Date.now() - 100 * MINUTO));
    await prisma.sessioneAllenamento.update({ where: { id: prima.id }, data: { dataFine: new Date() } });
    const seconda = await aperta();
    await prisma.segnalazioneAffluenza.create({
      data: { utenteId: utente.id, palestraId: palestra.id, sessioneId: prima.id, livello: 1, giornoSettimana: 0, ora: 0, istante: new Date(Date.now() - 20 * MINUTO) }
    });
    const troppoPresto = await segnala(seconda);
    assert.equal(troppoPresto.stato, 409);
    assert.equal(troppoPresto.corpo.codice, 'SEGNALAZIONE_RECENTE');

    await prisma.segnalazioneAffluenza.updateMany({ data: { istante: new Date(Date.now() - 31 * MINUTO) } });
    assert.equal((await segnala(seconda)).stato, 201);
  });

  it('the level must be 0, 1, 2 or 3', async () => {
    const sessione = await aperta();
    for (const corpo of [{ livello: 4 }, { livello: -1 }, { livello: 1.5 }, { livello: 'tanta' }, {}, [2]]) {
      const { stato } = await segnala(sessione, corpo);
      assert.equal(stato, 400, JSON.stringify(corpo));
    }
    assert.equal((await segnala(sessione, { livello: '0' })).stato, 201);
  });

  it(`at most ${RICHIESTE_SEGNALAZIONE_ORA} requests an hour per user`, async () => {
    const sessione = await aperta();
    for (let i = 0; i < RICHIESTE_SEGNALAZIONE_ORA; i++) assert.notEqual((await segnala(sessione)).stato, 429);
    const oltre = await segnala(sessione);
    assert.equal(oltre.stato, 429);
    assert.equal(oltre.corpo.codice, 'TROPPE_SEGNALAZIONI');
  });

  it('needs to be signed in', async () => {
    const sessione = await aperta();
    assert.equal((await server.richiesta('POST', `/sessioni/${sessione.id}/affluenza`, { corpo: { livello: 1 } })).stato, 401);
  });
});

describe('affluenzaSegnalata in the workout', () => {
  it('false when it starts, true once reported, and the report itself never shows', async () => {
    const avviata = await server.richiesta('POST', '/sessioni', { token: tokenPer(utente), corpo: { schedaId: scheda.id } });
    assert.equal(avviata.stato, 201);
    assert.equal(avviata.corpo.dati.affluenzaSegnalata, false);

    const dettaglio = () => server.richiesta('GET', `/sessioni/${avviata.corpo.dati.id}`, { token: tokenPer(utente) });
    assert.equal((await dettaglio()).corpo.dati.affluenzaSegnalata, false);
    await segnala(avviata.corpo.dati);
    const { corpo } = await dettaglio();
    assert.equal(corpo.dati.affluenzaSegnalata, true);
    assert.ok(!('segnalazioneAffluenza' in corpo.dati));
  });
});

describe('the reports go away', () => {
  it('with the workout and with the account', async () => {
    await creaUtente({ ruolo: 'SUPERADMIN' });
    const una = await aperta();
    await segnala(una);
    assert.equal((await server.richiesta('DELETE', `/sessioni/${una.id}`, { token: tokenPer(utente) })).stato, 200);
    assert.equal(await prisma.segnalazioneAffluenza.count(), 0);

    const due = await aperta();
    await prisma.segnalazioneAffluenza.create({
      data: { utenteId: utente.id, palestraId: palestra.id, sessioneId: due.id, livello: 2, giornoSettimana: 0, ora: 0 }
    });
    await eliminaAccount(utente.id);
    assert.equal(await prisma.segnalazioneAffluenza.count(), 0);
  });
});

describe('the aggregates from the database', () => {
  it('celleNostre and liveSegnalato read only this gym, and give no user ids', async () => {
    const altro = await creaUtente({ palestraId: palestra.id });
    const adesso = new Date();
    for (const [chi, palestraId] of [[utente, palestra.id], [altro, palestra.id], [altro, altraPalestra.id]]) {
      const sessione = await aperta(chi);
      await prisma.segnalazioneAffluenza.create({
        data: { utenteId: chi.id, palestraId, sessioneId: sessione.id, livello: 2, giornoSettimana: 1, ora: 18, istante: new Date(adesso - 5 * MINUTO) }
      });
    }
    const celle = await celleNostre(palestra.id, adesso);
    assert.deepEqual(celle.map(c => [c.giornoSettimana, c.ora, c.segnalazioni, c.utenti, c.sufficiente]), [[1, 18, 2, 2, false]]);
    const live = await liveSegnalato(palestra.id, adesso);
    assert.deepEqual([live.segnalazioni, live.livelloPercentuale], [2, 55]);
    assert.equal(await liveSegnalato(altraPalestra.id, adesso), null);
  });
});

describe('crowd endpoints and workout reminder integration', () => {
  const VECCHIA = new Date('2026-10-12T18:30:00Z');
  const SETTIMANA = 7 * 24 * 60 * MINUTO;

  const popolaGoogle = (valore = 20, opzioni = {}) => prisma.afluenzaPalestra.createMany({
    data: Array.from({ length: 7 * 24 }, (_, i) => ({
      palestraId: palestra.id,
      giornoSettimana: Math.floor(i / 24),
      ora: i % 24,
      livelloPercentuale: typeof valore === 'function' ? valore(Math.floor(i / 24), i % 24) : valore,
      aggiornatoIl: opzioni.aggiornatoIl ?? VECCHIA,
      ...(opzioni.liveLivello != null ? { liveLivello: opzioni.liveLivello, liveDescrizione: opzioni.liveDescrizione ?? null } : {})
    }))
  });

  const creaSegnalazioni = async (n, { utenti = [utente], giornoSettimana, ora, livello = 3, settimane = 3, istanteBase = new Date(Date.now() - 2 * 60 * MINUTO) } = {}) => {
    for (let i = 0; i < n; i++) {
      const chi = utenti[i % utenti.length];
      const sessione = await aperta(chi);
      const settimana = Math.floor(i / utenti.length) % settimane;
      await prisma.segnalazioneAffluenza.create({
        data: {
          utenteId: chi.id,
          palestraId: palestra.id,
          sessioneId: sessione.id,
          livello,
          giornoSettimana,
          ora,
          istante: new Date(istanteBase.getTime() - settimana * SETTIMANA - i * 1000)
        }
      });
    }
  };

  it('below threshold leaves existing Google values unchanged on /affluenza, /migliori-orari and /pianificazione/oggi', async () => {
    await popolaGoogle((g, o) => (g * 24 + o) % 80 + 10);
    const oggi = giornoLocale(new Date(), FUSO_ORARIO);
    await prisma.allenamentoPianificato.create({ data: { utenteId: utente.id, schedaId: scheda.id, data: oggi } });

    const leggi = async () => [
      (await server.richiesta('GET', `/palestre/${palestra.id}/affluenza`)).corpo.dati,
      (await server.richiesta('GET', `/palestre/${palestra.id}/affluenza/migliori-orari`)).corpo.dati,
      (await server.richiesta('GET', '/pianificazione/oggi', { token: tokenPer(utente) })).corpo.dati.orario
    ];
    const [primaAff, primaMig, primaOrario] = await leggi();
    assert.deepEqual([primaAff.fonte, primaAff.segnalazioni, primaAff.liveFonte, primaAff.liveSegnalazioni], ['google', 0, null, 0]);
    assert.deepEqual([primaMig.fonte, primaMig.segnalazioni], ['google', 0]);
    assert.deepEqual([primaOrario.fonte, primaOrario.segnalazioni, primaOrario.adesso.live], ['google', 0, false]);

    // 14 reports over 3 weeks (below MIN_SEGNALAZIONI_CELLA = 15) and older than 45 min (no live)
    const altro = await creaUtente({ palestraId: palestra.id });
    const { ora, giornoSettimana } = orarioLocale(new Date(), FUSO_ORARIO);
    await creaSegnalazioni(14, { utenti: [utente, altro], giornoSettimana, ora, livello: 3 });

    const [dopoAff, dopoMig, dopoOrario] = await leggi();
    assert.deepEqual(dopoAff, primaAff);
    assert.deepEqual(dopoMig, primaMig);
    assert.deepEqual(dopoOrario, primaOrario);
  });

  it('above cell threshold switches the matching cell to users, updates ultimoAggiornamento, and keeps user ids private', async () => {
    await popolaGoogle(20);
    const { ora, giornoSettimana } = orarioLocale(new Date(), FUSO_ORARIO);
    const altro = await creaUtente({ palestraId: palestra.id });
    await creaSegnalazioni(15, { utenti: [utente, altro], giornoSettimana, ora, livello: 3 }); // 85%

    const affluenza = (await server.richiesta('GET', `/palestre/${palestra.id}/affluenza`)).corpo.dati;
    assert.equal(affluenza.fonte, 'misto');
    assert.equal(affluenza.segnalazioni, 15);
    assert.equal(affluenza.livelloPercentuale, 85);
    assert.equal(affluenza.livelloColore, 'rosso');
    assert.equal(affluenza.liveFonte, null);
    assert.equal(affluenza.liveSegnalazioni, 0);
    assert.ok(Date.parse(affluenza.ultimoAggiornamento) > VECCHIA.getTime());
    assert.equal(affluenza.graficoGiornata.find(d => d.ora === ora).livello, 85);

    // The whole day: the cell is at the current hour, which can be outside the default 6-22 window
    const migliori = (await server.richiesta('GET', `/palestre/${palestra.id}/affluenza/migliori-orari?da=0&a=23`)).corpo.dati;
    assert.equal(migliori.fonte, 'misto');
    assert.equal(migliori.segnalazioni, 15);
    assert.ok(Date.parse(migliori.ultimoAggiornamento) > VECCHIA.getTime());

    // Deterministic noon check on the reminder's time suggestion (isolated from today's test clock)
    await prisma.segnalazioneAffluenza.deleteMany({ where: { palestraId: palestra.id } });
    const mezzogiorno = new Date('2026-11-29T11:00:00Z'); // 12:00 in Europe/Copenhagen
    const { ora: oraMezzogiorno, giornoSettimana: giornoDom } = orarioLocale(mezzogiorno, FUSO_ORARIO);
    const giornoDomData = new Date(Date.UTC(2026, 10, 29));
    await prisma.allenamentoPianificato.create({ data: { utenteId: utente.id, schedaId: scheda.id, data: giornoDomData } });
    // Put 15 quiet (0 -> 5%) user reports at 14:00 and make Google 50% everywhere except 12:00 at 20%
    await prisma.afluenzaPalestra.updateMany({ where: { palestraId: palestra.id }, data: { livelloPercentuale: 50 } });
    await prisma.afluenzaPalestra.updateMany({ where: { palestraId: palestra.id, ora: oraMezzogiorno }, data: { livelloPercentuale: 20 } });
    await creaSegnalazioni(15, {
      utenti: [utente, altro],
      giornoSettimana: giornoDom,
      ora: 14,
      livello: 0,
      istanteBase: new Date(mezzogiorno.getTime() - 2 * 60 * MINUTO)
    });
    const riepilogo = await riepilogoDiOggi(utente.id, mezzogiorno);
    assert.equal(riepilogo.orario.fonte, 'misto');
    assert.equal(riepilogo.orario.segnalazioni, 15);
    assert.deepEqual(riepilogo.orario.consigliato, { ora: 14, livello: 5 });

    const rispostaTesto = JSON.stringify({ affluenza, migliori, riepilogo });
    assert.ok(!rispostaTesto.includes('utenteId'));
    assert.ok(!rispostaTesto.includes('personeCostanti'));
  });

  it('works with user cells alone (no Google data) and reports source "utenti"', async () => {
    const { ora, giornoSettimana } = orarioLocale(new Date(), FUSO_ORARIO);
    const altro = await creaUtente({ palestraId: palestra.id });
    const oraUsata = ora >= 6 && ora <= 22 ? ora : 10;
    await creaSegnalazioni(16, { utenti: [utente, altro], giornoSettimana, ora: oraUsata, livello: 1 }); // 25%

    const affluenza = (await server.richiesta('GET', `/palestre/${palestra.id}/affluenza`)).corpo.dati;
    assert.equal(affluenza.fonte, 'utenti');
    assert.equal(affluenza.segnalazioni, 16);
    assert.equal(affluenza.graficoGiornata.length, 1);
    assert.equal(affluenza.graficoGiornata[0].livello, 25);

    const migliori = (await server.richiesta('GET', `/palestre/${palestra.id}/affluenza/migliori-orari`)).corpo.dati;
    assert.equal(migliori.disponibile, true);
    assert.equal(migliori.fonte, 'utenti');
    assert.equal(migliori.segnalazioni, 16);
    assert.deepEqual(migliori.migliori, [{ giornoSettimana, ora: oraUsata, livello: 25 }]);
  });

  it('user live activates on /affluenza and reminder with >=2 reports from >=2 users in 45 min, unless Google live is fresh', async () => {
    await popolaGoogle(50);
    const { ora, giornoSettimana } = orarioLocale(new Date(), FUSO_ORARIO);
    const altro = await creaUtente({ palestraId: palestra.id });
    const oggi = giornoLocale(new Date(), FUSO_ORARIO);
    await prisma.allenamentoPianificato.create({ data: { utenteId: utente.id, schedaId: scheda.id, data: oggi } });

    await creaSegnalazioni(2, {
      utenti: [utente, altro],
      giornoSettimana,
      ora,
      livello: 0, // 5%
      settimane: 1,
      istanteBase: new Date(Date.now() - 5 * MINUTO)
    });

    const affluenza = (await server.richiesta('GET', `/palestre/${palestra.id}/affluenza`)).corpo.dati;
    assert.equal(affluenza.fonte, 'google');
    assert.equal(affluenza.segnalazioni, 0);
    assert.equal(affluenza.liveLivello, 5);
    assert.equal(affluenza.liveDescrizione, null);
    assert.equal(affluenza.liveFonte, 'utenti');
    assert.equal(affluenza.liveSegnalazioni, 2);
    assert.equal(affluenza.livelloColore, 'verde');
    assert.equal(affluenza.graficoGiornata.find(d => d.ora === ora).live, 5);
    assert.ok(Date.now() - Date.parse(affluenza.ultimoAggiornamento) < 15 * MINUTO);

    const orario = (await server.richiesta('GET', '/pianificazione/oggi', { token: tokenPer(utente) })).corpo.dati.orario;
    assert.equal(orario.adesso.live, true);
    assert.equal(orario.adesso.livello, 5);
    assert.equal(orario.adesso.liveFonte, 'utenti');
    assert.equal(orario.adesso.liveSegnalazioni, 2);

    // When Google live is fresh, Google live wins
    await prisma.afluenzaPalestra.updateMany({
      where: { palestraId: palestra.id, giornoSettimana, ora },
      data: { liveLivello: 85, liveDescrizione: 'Più affollata del solito', aggiornatoIl: new Date() }
    });
    const conGoogleLive = (await server.richiesta('GET', `/palestre/${palestra.id}/affluenza`)).corpo.dati;
    assert.equal(conGoogleLive.liveFonte, 'google');
    assert.equal(conGoogleLive.liveSegnalazioni, 0);
    assert.equal(conGoogleLive.liveLivello, 85);
    assert.equal(conGoogleLive.liveDescrizione, 'Più affollata del solito');
  });
  it('a users\' live value with no row for the current hour adds no bar to the chart', async () => {
    const { ora, giornoSettimana } = orarioLocale(new Date(), FUSO_ORARIO);
    const altro = await creaUtente({ palestraId: palestra.id });
    await creaSegnalazioni(2, { utenti: [utente, altro], giornoSettimana, ora, livello: 0, settimane: 1, istanteBase: new Date(Date.now() - 5 * MINUTO) });

    const affluenza = (await server.richiesta('GET', `/palestre/${palestra.id}/affluenza`)).corpo.dati;
    assert.deepEqual([affluenza.liveFonte, affluenza.liveLivello, affluenza.liveSegnalazioni], ['utenti', 5, 2]);
    assert.equal(affluenza.fonte, 'utenti');
    assert.deepEqual(affluenza.graficoGiornata, []);
    assert.equal(affluenza.ultimoAggiornamentoGoogle, null);
  });

  it('keeps Google\'s own date apart from the users\' on /affluenza and /migliori-orari', async () => {
    await popolaGoogle(20);
    const { ora, giornoSettimana } = orarioLocale(new Date(), FUSO_ORARIO);
    const altro = await creaUtente({ palestraId: palestra.id });
    await creaSegnalazioni(15, { utenti: [utente, altro], giornoSettimana, ora, livello: 3 });

    const affluenza = (await server.richiesta('GET', `/palestre/${palestra.id}/affluenza`)).corpo.dati;
    assert.equal(affluenza.fonte, 'misto');
    assert.ok(Date.parse(affluenza.ultimoAggiornamento) > VECCHIA.getTime());
    assert.equal(affluenza.ultimoAggiornamentoGoogle, VECCHIA.toISOString());

    // The whole day: the cell is at the current hour, which can be outside the default 6-22 window
    const migliori = (await server.richiesta('GET', `/palestre/${palestra.id}/affluenza/migliori-orari?da=0&a=23`)).corpo.dati;
    assert.ok(Date.parse(migliori.ultimoAggiornamento) > VECCHIA.getTime());
    assert.equal(migliori.ultimoAggiornamentoGoogle, VECCHIA.toISOString());
  });

  it('the aggregates are cached per gym, and a new report of the gym drops them at once', async () => {
    const { ora, giornoSettimana } = orarioLocale(new Date(), FUSO_ORARIO);
    const altro = await creaUtente({ palestraId: palestra.id });
    const terzo = await creaUtente({ palestraId: palestra.id });
    const leggi = async () => (await server.richiesta('GET', `/palestre/${palestra.id}/affluenza`)).corpo.dati;
    assert.equal((await leggi()).liveFonte, null);

    // Two recent reports from two people, enough for a live value, written
    // straight into the database: the cached value stays
    await creaSegnalazioni(2, { utenti: [altro, terzo], giornoSettimana, ora, livello: 0, settimane: 1, istanteBase: new Date(Date.now() - 5 * MINUTO) });
    assert.equal((await leggi()).liveFonte, null);

    // A report through the app drops the gym's cache: the live value shows at once
    assert.equal((await segnala(await aperta(), { livello: 0 })).stato, 201);
    const dopo = await leggi();
    assert.deepEqual([dopo.liveFonte, dopo.liveSegnalazioni, dopo.liveLivello], ['utenti', 3, 5]);
    assert.ok(!JSON.stringify(dopo).includes('utenteId'));
  });
});
