// The crowd reports' aggregates: level → percentage, a cell's threshold
// (15 reports from 2 people in 12 weeks, 2 of them each in 3 different
// weeks), the live one (2 reports from 2
// people in 45 minutes) and the weights of the averages.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  percentualeDi, aggregaCelle, aggregaLive, LIVELLI_AFFLUENZA,
  MIN_SEGNALAZIONI_CELLA, MIN_UTENTI_CELLA, SETTIMANE_CELLA, MINUTI_LIVE, MIN_SEGNALAZIONI_LIVE, MIN_UTENTI_LIVE,
  MIN_PERSONE_COSTANTI_CELLA, SETTIMANE_DIVERSE_PER_PERSONA, settimanaDi,
  uniscifonti, riepilogoFonti, ultimoAggiornamentoDi, risolviLive, LIMITE_FRESCHEZZA_GOOGLE_LIVE_MS
} from '../../src/utils/affluenzaSegnalata.js';

const MINUTO = 60 * 1000;
const SETTIMANA = 7 * 24 * 60 * MINUTO;
const ADESSO = new Date('2026-11-27T17:00:00Z');
const fa = ms => new Date(ADESSO.getTime() - ms);

/** n reports in one cell (Tuesday 18:00), from the given users in turn */
const reports = (n, { utenti = [1, 2], livello = 2, istante = fa(SETTIMANA), giornoSettimana = 1, ora = 18 } = {}) =>
  Array.from({ length: n }, (_, i) => ({ giornoSettimana, ora, livello, utenteId: utenti[i % utenti.length], istante }));

/** n reports spread over the last weeks: report i is i % settimane weeks before the first */
const sparse = (n, { settimane = 3, ...altro } = {}) =>
  reports(n, altro).map((r, i) => ({ ...r, istante: fa(SETTIMANA * (1 + (Math.floor(i / 2) % settimane))) }));

describe('the thresholds Giovanni chose', () => {
  it('are the agreed numbers', () => {
    assert.deepEqual([MIN_SEGNALAZIONI_CELLA, MIN_UTENTI_CELLA, SETTIMANE_CELLA], [15, 2, 12]);
    assert.deepEqual([MIN_PERSONE_COSTANTI_CELLA, SETTIMANE_DIVERSE_PER_PERSONA], [2, 3]);
    assert.deepEqual([MIN_SEGNALAZIONI_LIVE, MIN_UTENTI_LIVE, MINUTI_LIVE], [2, 2, 45]);
  });
});

describe('percentualeDi', () => {
  it('converts the four levels, refuses anything else', () => {
    assert.deepEqual([0, 1, 2, 3].map(percentualeDi), LIVELLI_AFFLUENZA);
    assert.deepEqual(LIVELLI_AFFLUENZA, [5, 25, 55, 85]);
    for (const sbagliato of [-1, 4, 1.5, '2', null, undefined]) assert.equal(percentualeDi(sbagliato), null);
  });
});

describe('aggregaCelle', () => {
  it('14 reports are not enough, 15 are (2 people, each in 3 different weeks)', () => {
    assert.equal(aggregaCelle(sparse(14), ADESSO)[0].sufficiente, false);
    const [cella] = aggregaCelle(sparse(15), ADESSO);
    assert.equal(cella.sufficiente, true);
    assert.deepEqual([cella.giornoSettimana, cella.ora, cella.segnalazioni, cella.utenti, cella.personeCostanti, cella.livelloPercentuale], [1, 18, 15, 2, 2, 55]);
  });

  it('15 reports from 2 people, but only one of them in 3 different weeks: not enough', () => {
    const costante = sparse(10, { utenti: [1] }); // weeks 1, 2, 3
    const unaSettimana = reports(5, { utenti: [2], istante: fa(SETTIMANA) });
    const [cella] = aggregaCelle([...costante, ...unaSettimana], ADESSO);
    assert.deepEqual([cella.segnalazioni, cella.utenti, cella.personeCostanti, cella.sufficiente], [15, 2, 1, false]);
  });

  it('3 reports in the same week count as 1 week', () => {
    // Person 2: three reports inside one calendar week (Wednesday, Thursday, Friday) and one more week
    const mercoledi = new Date('2026-11-18T17:00:00Z');
    const settimana = [0, 1, 2].map(g => new Date(mercoledi.getTime() + g * 24 * 60 * MINUTO));
    assert.equal(new Set(settimana.map(settimanaDi)).size, 1);
    const persona2 = [...settimana, fa(3 * SETTIMANA)].map(istante => ({ giornoSettimana: 1, ora: 18, livello: 2, utenteId: 2, istante }));
    const persona1 = sparse(11, { utenti: [1] });
    const [cella] = aggregaCelle([...persona1, ...persona2], ADESSO);
    assert.deepEqual([cella.segnalazioni, cella.personeCostanti, cella.sufficiente], [15, 1, false]);
    // One more week for person 2, and the cell passes
    const [poi] = aggregaCelle([...persona1, ...persona2, { ...persona2[0], istante: fa(5 * SETTIMANA) }], ADESSO);
    assert.deepEqual([poi.personeCostanti, poi.sufficiente], [2, true]);
  });

  it("everyone's reports go into the average, not only the regulars'", () => {
    const regolari = sparse(16, { livello: 0 }); // 5%
    const occasionale = reports(1, { utenti: [9], livello: 3 }); // 85%
    const [cella] = aggregaCelle([...regolari, ...occasionale], ADESSO);
    assert.deepEqual([cella.utenti, cella.personeCostanti, cella.sufficiente], [3, 2, true]);
    assert.equal(cella.livelloPercentuale, Math.round((16 * 5 + 85) / 17));
  });

  it('a week is the calendar week, Monday to Sunday, in the gym\'s time zone', () => {
    // Sunday 23:30 in Copenhagen is still the week before Monday 00:30
    assert.notEqual(settimanaDi(new Date('2026-11-22T22:30:00Z')), settimanaDi(new Date('2026-11-22T23:30:00Z')));
    assert.equal(settimanaDi(new Date('2026-11-16T00:30:00Z')), settimanaDi(new Date('2026-11-22T22:30:00Z')));
  });

  it('15 reports from one person are not enough', () => {
    const [cella] = aggregaCelle(reports(30, { utenti: [7] }), ADESSO);
    assert.deepEqual([cella.segnalazioni, cella.utenti, cella.sufficiente], [30, 1, false]);
  });

  it('only the last 12 weeks count', () => {
    const vecchie = reports(10, { istante: fa(SETTIMANE_CELLA * SETTIMANA + MINUTO) });
    const [cella] = aggregaCelle([...vecchie, ...reports(10)], ADESSO);
    assert.deepEqual([cella.segnalazioni, cella.sufficiente], [10, false]);
    assert.deepEqual(aggregaCelle(vecchie, ADESSO), []);
  });

  it('reports older than 4 weeks weigh half', () => {
    const recenti = reports(1, { livello: 3, istante: fa(SETTIMANA) }); // 85, weight 1
    const vecchie = reports(2, { livello: 0, istante: fa(6 * SETTIMANA) }); // 5, weight 0.5 each
    assert.equal(aggregaCelle([...recenti, ...vecchie], ADESSO)[0].livelloPercentuale, Math.round((85 + 5 * 0.5 * 2) / 2));
  });

  it('one cell per weekday and hour, sorted, with the last report; no user ids', () => {
    const celle = aggregaCelle([
      ...reports(2, { giornoSettimana: 3, ora: 9 }),
      ...reports(1, { giornoSettimana: 1, ora: 18, istante: fa(MINUTO) }),
      ...reports(1, { giornoSettimana: 1, ora: 7 })
    ], ADESSO);
    assert.deepEqual(celle.map(c => [c.giornoSettimana, c.ora]), [[1, 7], [1, 18], [3, 9]]);
    assert.equal(celle[1].ultimaSegnalazione.getTime(), fa(MINUTO).getTime());
    assert.ok(celle.every(c => !('utenteId' in c)));
  });

  it('skips levels out of range and reports in the future', () => {
    assert.deepEqual(aggregaCelle([...reports(1, { livello: 9 }), ...reports(1, { istante: new Date(ADESSO.getTime() + MINUTO) })], ADESSO), []);
  });
});

describe('aggregaLive', () => {
  it('needs 2 reports from 2 different people in the last 45 minutes', () => {
    assert.equal(aggregaLive(reports(1, { istante: fa(MINUTO) }), ADESSO), null);
    assert.equal(aggregaLive(reports(5, { utenti: [1], istante: fa(MINUTO) }), ADESSO), null);
    const live = aggregaLive(reports(2, { istante: fa(10 * MINUTO) }), ADESSO);
    assert.deepEqual([live.segnalazioni, live.livelloPercentuale], [2, 55]);
  });

  it('a report older than 45 minutes does not count', () => {
    const righe = [...reports(1, { utenti: [1], istante: fa(5 * MINUTO) }), ...reports(1, { utenti: [2], istante: fa(MINUTI_LIVE * MINUTO + 1) })];
    assert.equal(aggregaLive(righe, ADESSO), null);
    const alLimite = [...reports(1, { utenti: [1], istante: fa(5 * MINUTO) }), ...reports(1, { utenti: [2], istante: fa(MINUTI_LIVE * MINUTO) })];
    assert.equal(aggregaLive(alLimite, ADESSO).segnalazioni, 2);
  });

  it('the newest report weighs more, and gives the time of the last one', () => {
    const righe = [
      ...reports(1, { utenti: [1], livello: 3, istante: fa(0) }), // 85, weight 1
      ...reports(1, { utenti: [2], livello: 0, istante: fa(MINUTI_LIVE * MINUTO) }) // 5, weight 0.5
    ];
    const live = aggregaLive(righe, ADESSO);
    assert.equal(live.livelloPercentuale, Math.round((85 + 5 * 0.5) / 1.5));
    assert.equal(live.ultimaSegnalazione.getTime(), ADESSO.getTime());
    assert.deepEqual(Object.keys(live).sort(), ['livelloPercentuale', 'segnalazioni', 'ultimaSegnalazione']);
  });
});

describe('uniscifonti', () => {
  const google = (giornoSettimana, ora, livelloPercentuale, aggiornatoIl = new Date('2026-10-12T18:30:00Z')) => ({
    giornoSettimana, ora, livelloPercentuale, aggiornatoIl
  });
  const cella = (giornoSettimana, ora, { livelloPercentuale = 25, segnalazioni = 18, sufficiente = true, ultimaSegnalazione = fa(MINUTO) } = {}) => ({
    giornoSettimana, ora, livelloPercentuale, segnalazioni, utenti: 3, personeCostanti: 2, ultimaSegnalazione, sufficiente
  });

  it('below threshold leaves Google rows unchanged and tags them as google with 0 reports', () => {
    const righeGoogle = [google(1, 18, 42), google(1, 19, 60)];
    const unite = uniscifonti(righeGoogle, [cella(1, 18, { sufficiente: false, livelloPercentuale: 85 })]);
    assert.deepEqual(unite, [
      { ...righeGoogle[0], fonte: 'google', segnalazioni: 0 },
      { ...righeGoogle[1], fonte: 'google', segnalazioni: 0 }
    ]);
    assert.deepEqual(riepilogoFonti(unite), { fonte: 'google', segnalazioni: 0 });
  });

  it('a sufficient cell replaces the matching Google slot and keeps others untouched (mixed)', () => {
    const dataUtenti = fa(10 * MINUTO);
    const righeGoogle = [google(1, 18, 42), google(1, 19, 60)];
    const unite = uniscifonti(righeGoogle, [cella(1, 18, { livelloPercentuale: 85, segnalazioni: 16, ultimaSegnalazione: dataUtenti })]);
    assert.deepEqual(unite, [
      { giornoSettimana: 1, ora: 18, livelloPercentuale: 85, aggiornatoIl: dataUtenti, fonte: 'utenti', segnalazioni: 16 },
      { ...righeGoogle[1], fonte: 'google', segnalazioni: 0 }
    ]);
    assert.deepEqual(riepilogoFonti(unite), { fonte: 'misto', segnalazioni: 16 });
  });

  it('adds sufficient user cells even when Google has no data, sorted by day and hour, without user ids', () => {
    const unite = uniscifonti([], [
      cella(3, 9, { livelloPercentuale: 55, segnalazioni: 20 }),
      cella(1, 18, { livelloPercentuale: 25, segnalazioni: 15 }),
      cella(1, 7, { sufficiente: false, segnalazioni: 4 })
    ]);
    assert.deepEqual(unite.map(r => [r.giornoSettimana, r.ora, r.fonte, r.segnalazioni]), [
      [1, 18, 'utenti', 15],
      [3, 9, 'utenti', 20]
    ]);
    assert.ok(unite.every(r => !('utenteId' in r) && !('utenti' in r) && !('personeCostanti' in r)));
    assert.deepEqual(riepilogoFonti(unite), { fonte: 'utenti', segnalazioni: 35 });
  });
});

describe('riepilogoFonti and ultimoAggiornamentoDi', () => {
  it('handles empty rows with or without an active user live reading', () => {
    assert.deepEqual(riepilogoFonti([], null), { fonte: 'google', segnalazioni: 0 });
    assert.deepEqual(riepilogoFonti([], { livelloPercentuale: 55, segnalazioni: 3, ultimaSegnalazione: ADESSO }), { fonte: 'utenti', segnalazioni: 0 });
    assert.equal(ultimoAggiornamentoDi([], null), null);
  });

  it('picks the newest timestamp across used cells and user live', () => {
    const vecchia = new Date('2026-10-12T18:30:00Z');
    const cellaData = fa(2 * 60 * MINUTO);
    const liveData = fa(5 * MINUTO);
    const righe = [
      { aggiornatoIl: vecchia, fonte: 'google', segnalazioni: 0 },
      { aggiornatoIl: cellaData, fonte: 'utenti', segnalazioni: 15 }
    ];
    assert.equal(ultimoAggiornamentoDi(righe).getTime(), cellaData.getTime());
    assert.equal(ultimoAggiornamentoDi(righe, { ultimaSegnalazione: liveData }).getTime(), liveData.getTime());
  });
});

describe('risolviLive', () => {
  const liveUtenti = { livelloPercentuale: 55, segnalazioni: 3, ultimaSegnalazione: fa(5 * MINUTO) };

  it('uses fresh Google live first', () => {
    const google = { liveLivello: 80, liveDescrizione: 'Busy', aggiornatoIl: fa(10 * MINUTO) };
    assert.deepEqual(risolviLive(google, liveUtenti, ADESSO), {
      livelloPercentuale: 80, descrizione: 'Busy', fonte: 'google', segnalazioni: 0
    });
  });

  it('falls back to user live when Google live is stale or absent', () => {
    const googleVecchio = { liveLivello: 80, liveDescrizione: 'Busy', aggiornatoIl: fa(LIMITE_FRESCHEZZA_GOOGLE_LIVE_MS + 1) };
    assert.deepEqual(risolviLive(googleVecchio, liveUtenti, ADESSO), {
      livelloPercentuale: 55, descrizione: null, fonte: 'utenti', segnalazioni: 3
    });
    assert.deepEqual(risolviLive(null, null, ADESSO), {
      livelloPercentuale: null, descrizione: null, fonte: null, segnalazioni: 0
    });
  });
});
