import { describe, it, expect } from 'vitest';
import { voceAccodata, accodaVoci, schedeDaAccodare, indiceNelAllenamento, vociDellaScelta } from './accodaScheda.js';
import { statoDaSessione, leggiProgressi, scriviProgressi, togliProgressi, eserciziIniziali, chiaveProgressi, serieDiOggi } from './ripresa.js';
import { propostaCarico, regolaDellaVoce } from './progressione.js';
import { gruppiDi } from './superset.js';

// The workout in progress: its plan has bench press and squat
const PANCA = { id: 11, schedaId: 1, ordineEsecuzione: 0, esercizioId: 1, esercizio: { id: 1, nome: 'Bench Press', gruppoMuscoloPrimario: 'Petto' }, serieTarget: 3, repTarget: '8-12', recuperoSecondi: 120 };
const SQUAT = { id: 12, schedaId: 1, ordineEsecuzione: 1, esercizioId: 2, esercizio: { id: 2, nome: 'Squat', gruppoMuscoloPrimario: 'Gambe' }, serieTarget: 2, repTarget: '5', recuperoSecondi: 180 };
const SCHEDA_OGGI = { id: 1, titolo: 'Push', creatoreId: 7, esercizi: [PANCA, SQUAT] };

// The plan appended: a curl with the triple rule, a timed plank per side, a
// superset of two cable exercises
const CURL = {
  id: 21, schedaId: 2, ordineEsecuzione: 0, esercizioId: 5, esercizio: { id: 5, nome: 'Curl', gruppoMuscoloPrimario: 'Bicipiti' },
  serieTarget: 3, repTarget: '8-12', recuperoSecondi: 75, regolaProgressione: 'TRIPLA', serieMax: 5, note: 'Slow down',
  alternative: [{ id: 1, ordine: 0, esercizioId: 9, esercizio: { id: 9, nome: 'Hammer curl' } }]
};
const PLANK = {
  id: 22, schedaId: 2, ordineEsecuzione: 1, esercizioId: 6, esercizio: { id: 6, nome: 'Side plank', gruppoMuscoloPrimario: 'Addome' },
  serieTarget: 2, repTarget: null, misura: 'TEMPO', secondiTarget: '30-45', perLato: true, recuperoSecondi: 60
};
const PUSHDOWN = { id: 23, schedaId: 2, ordineEsecuzione: 2, esercizioId: 7, esercizio: { id: 7, nome: 'Pushdown' }, serieTarget: 3, repTarget: '10-15', recuperoSecondi: 0, gruppo: 1 };
const FACE_PULL = { id: 24, schedaId: 2, ordineEsecuzione: 3, esercizioId: 8, esercizio: { id: 8, nome: 'Face pull' }, serieTarget: 3, repTarget: '12-15', recuperoSecondi: 90, gruppo: 1 };
const SCHEDA_BRACCIA = { id: 2, titolo: 'Arms', creatoreId: 7, esercizi: [CURL, PLANK, PUSHDOWN, FACE_PULL] };

/** A localStorage stand-in */
function archivioFinto() {
  const dati = new Map();
  return {
    getItem: k => (dati.has(k) ? dati.get(k) : null),
    setItem: (k, v) => dati.set(k, String(v)),
    removeItem: k => dati.delete(k),
    dati
  };
}

let prossimoId = 500;
const serieDi = (esercizioId, altro = {}) => ({
  id: ++prossimoId, esercizioId, completato: true, tipo: 'LAVORO', esercizio: { id: esercizioId, nome: `Exercise ${esercizioId}` }, ...altro
});

describe('accodaVoci: appending a plan', () => {
  it('appends only the exercises left ticked, in the plan order, and goes to the first', () => {
    const { eserciziLive, indice } = accodaVoci([PANCA, SQUAT], [CURL, PUSHDOWN]);
    expect(eserciziLive.map(e => e.esercizioId)).toEqual([1, 2, 5, 7]);
    expect(indice).toBe(2);
  });

  it('keeps the values of their plan: sets, range, rest, timed, per side, rule, notes, backups', () => {
    const { eserciziLive } = accodaVoci([PANCA, SQUAT], [CURL, PLANK]);
    const [curl, plank] = eserciziLive.slice(2);
    expect(curl).toMatchObject({
      esercizioId: 5, serieTarget: 3, repTarget: '8-12', recuperoSecondi: 75,
      regolaProgressione: 'TRIPLA', serieMax: 5, note: 'Slow down', alternative: CURL.alternative
    });
    expect(plank).toMatchObject({ esercizioId: 6, serieTarget: 2, misura: 'TEMPO', secondiTarget: '30-45', perLato: true, recuperoSecondi: 60 });
    // Not the 3x10 of an extra, and nothing of the other plan's own ids
    for (const voce of [curl, plank]) {
      expect(voce).not.toHaveProperty('id');
      expect(voce).not.toHaveProperty('schedaId');
      expect(voce).not.toHaveProperty('ordineEsecuzione');
    }
  });

  it('the load proposal of an appended exercise follows its own rule', () => {
    const { eserciziLive } = accodaVoci([PANCA], [CURL]);
    const curl = eserciziLive[1];
    const storico = [{ data: '2026-12-01', serie: [12, 12, 12].map(repEffettive => ({ pesoEffettivo: 14, repEffettive })) }];
    const proposta = propostaCarico({
      storico, serieTarget: curl.serieTarget, repTarget: curl.repTarget, incremento: 2,
      regola: regolaDellaVoce(curl), serieMax: curl.serieMax
    });
    // Triple progression: all at the top of the range, one more set at the same weight
    expect(proposta).toMatchObject({ peso: 14, serie: 4, esito: 'sali' });
  });

  it('keeps a superset of the appended plan, apart from the groups already in the workout', () => {
    const inCorso = [{ ...PANCA, gruppo: 1 }, { ...SQUAT, gruppo: 1 }];
    const { eserciziLive } = accodaVoci(inCorso, [PUSHDOWN, FACE_PULL]);
    expect(gruppiDi(eserciziLive).map(g => g?.etichetta ?? null)).toEqual(['A1', 'A2', 'B1', 'B2']);
  });

  it('a superset member left alone is done on its own', () => {
    const { eserciziLive } = accodaVoci([PANCA], [PUSHDOWN]);
    expect(gruppiDi(eserciziLive)).toEqual([null, null]);
  });

  it('an exercise already in the workout is not added twice: its slot gets the sets', () => {
    // Bench press done (3 sets), then the same plan appended for another round
    const { eserciziLive, indice } = accodaVoci([PANCA, SQUAT], [PANCA, SQUAT]);
    expect(eserciziLive).toHaveLength(2);
    expect(eserciziLive.map(serieDiOggi)).toEqual([6, 4]);
    expect(indice).toBe(0);
  });

  it('an exercise done as a backup in the workout counts as that slot', () => {
    const conRiserva = { ...PANCA, esercizioId: 9, esercizio: { id: 9, nome: 'Machine press' }, esercizioOriginale: { esercizioId: 1, esercizio: PANCA.esercizio } };
    expect(indiceNelAllenamento([conRiserva], 1)).toBe(0);
    expect(accodaVoci([conRiserva], [PANCA]).eserciziLive).toHaveLength(1);
  });

  it('never more sets of today than the limit', () => {
    const tante = { ...PANCA, serieOggi: 19 };
    expect(serieDiOggi(accodaVoci([tante], [PANCA]).eserciziLive[0])).toBe(20);
  });

  it('a workout without additions stays exactly as it is', () => {
    const lista = [PANCA, SQUAT];
    expect(accodaVoci(lista, [])).toEqual({ eserciziLive: lista, indice: null });
    expect(accodaVoci(lista, []).eserciziLive).toBe(lista);
    expect(voceAccodata(CURL).esercizioId).toBe(5);
  });
});

describe('the exercises added are saved on the phone', () => {
  const sessione = { id: 42, dataInizio: '2026-12-12T09:00:00.000Z', scheda: SCHEDA_OGGI, logSerie: [] };

  it('come back after a reload with their values, even without sets', () => {
    const archivio = archivioFinto();
    const { eserciziLive } = accodaVoci([PANCA, SQUAT], [CURL, PLANK]);
    scriviProgressi(42, { esercizioIdx: 2, serieCorrente: 1, serieCompletate: [], eserciziLive }, archivio);

    const salvati = leggiProgressi(42, archivio);
    const riaperti = eserciziIniziali(salvati, sessione);
    expect(riaperti.map(e => e.esercizioId)).toEqual([1, 2, 5, 6]);
    expect(riaperti[2]).toMatchObject({ regolaProgressione: 'TRIPLA', serieMax: 5, recuperoSecondi: 75 });
    expect(riaperti[3]).toMatchObject({ misura: 'TEMPO', perLato: true, secondiTarget: '30-45' });
  });

  it('are bound to the workout: another workout does not see them', () => {
    const archivio = archivioFinto();
    scriviProgressi(42, { eserciziLive: accodaVoci([PANCA], [CURL]).eserciziLive }, archivio);
    expect(leggiProgressi(43, archivio)).toBe(false);
    expect([...archivio.dati.keys()]).toEqual([chiaveProgressi(42)]);
  });

  it('are cleared when the workout ends or is thrown away', () => {
    const archivio = archivioFinto();
    scriviProgressi(42, { eserciziLive: accodaVoci([PANCA, SQUAT], [CURL]).eserciziLive }, archivio);
    togliProgressi(42, archivio);
    expect(leggiProgressi(42, archivio)).toBe(false);
    expect(eserciziIniziali(leggiProgressi(42, archivio), sessione)).toEqual([PANCA, SQUAT]);
  });

  it('a progress that cannot be read is ignored', () => {
    const archivio = archivioFinto();
    archivio.setItem(chiaveProgressi(42), '{not json');
    expect(leggiProgressi(42, archivio)).toBe(false);
    expect(() => scriviProgressi(42, {}, { setItem: () => { throw new Error('full'); } })).not.toThrow();
  });

  it('an appended exercise with sets on the server comes back once', () => {
    // Nothing on the phone (another device): the workout is rebuilt from the sets
    const conSerie = { ...sessione, logSerie: [serieDi(1), serieDi(1), serieDi(1), serieDi(5), serieDi(5)] };
    const stato = statoDaSessione(conSerie);
    expect(stato.eserciziLive.filter(e => e.esercizioId === 5)).toHaveLength(1);
    expect(stato.eserciziLive.map(e => e.esercizioId)).toEqual([1, 2, 5]);
  });

  it('another round of the plan comes back as more sets of the same slots', () => {
    const quattro = [1, 1, 1, 1].map(id => serieDi(id));
    const stato = statoDaSessione({ ...sessione, logSerie: quattro });
    expect(stato.eserciziLive).toHaveLength(2);
    expect(serieDiOggi(stato.eserciziLive[0])).toBe(4);
  });
});

describe('schedeDaAccodare', () => {
  const PT = { id: 3, titolo: 'From the coach', creatoreId: 7, assegnataDaPTId: 99, esercizi: [CURL] };
  const GLOBALE = { id: 4, titolo: 'Full body', creatoreId: 1, visibilita: 'GLOBALE', esercizi: [SQUAT] };
  const VUOTA = { id: 5, titolo: 'Empty', creatoreId: 7, esercizi: [] };

  it('this workout\'s plan first, then own, personal trainer\'s and global ones, each once', () => {
    const elenco = schedeDaAccodare({
      inCorso: SCHEDA_OGGI, schede: [GLOBALE, SCHEDA_BRACCIA, SCHEDA_OGGI, VUOTA], daPT: [PT], utenteId: 7
    });
    expect(elenco.map(v => [v.scheda.id, v.tipo])).toEqual([[1, 'questa'], [2, 'mia'], [3, 'pt'], [4, 'globale']]);
  });

  it('favorites come right after this workout\'s plan', () => {
    const elenco = schedeDaAccodare({
      inCorso: SCHEDA_OGGI, schede: [SCHEDA_BRACCIA, GLOBALE], utenteId: 7, preferite: new Set([4])
    });
    expect(elenco.map(v => v.scheda.id)).toEqual([1, 4, 2]);
  });

  it('offline or in a free workout: what there is, without errors', () => {
    expect(schedeDaAccodare({ inCorso: SCHEDA_OGGI }).map(v => v.tipo)).toEqual(['questa']);
    expect(schedeDaAccodare({ inCorso: null })).toEqual([]);
    expect(schedeDaAccodare()).toEqual([]);
  });
});

describe('vociDellaScelta: another plan is appended only with its full entries', () => {
  // The list (GET /schede) carries the exercise without its equipment
  const dallElenco = { ...SCHEDA_BRACCIA, esercizi: SCHEDA_BRACCIA.esercizi.map(v => ({ ...v, esercizio: { id: v.esercizio.id, nome: v.esercizio.nome } })) };
  const conAttrezzatura = SCHEDA_BRACCIA.esercizi.map(v => ({ ...v, esercizio: { ...v.esercizio, attrezzatura: { nome: 'Bilanciere', categoria: 'PESI_LIBERI' } } }));

  it('this workout\'s plan is ready at once', () => {
    expect(vociDellaScelta({ scheda: SCHEDA_OGGI, tipo: 'questa' })).toEqual({ voci: SCHEDA_OGGI.esercizi, stato: 'pronte' });
  });

  it('while GET /schede/:id is on its way: the list entries are shown, but not ready', () => {
    expect(vociDellaScelta({ scheda: dallElenco, tipo: 'mia' }, {})).toEqual({ voci: dallElenco.esercizi, stato: 'caricamento' });
  });

  it('when the full entries arrive they are the ones appended', () => {
    const { voci, stato } = vociDellaScelta({ scheda: dallElenco, tipo: 'mia' }, { 2: conAttrezzatura });
    expect(stato).toBe('pronte');
    expect(voci[0].esercizio.attrezzatura).toEqual({ nome: 'Bilanciere', categoria: 'PESI_LIBERI' });
  });

  it('when they do not load: an error, still not ready', () => {
    expect(vociDellaScelta({ scheda: dallElenco, tipo: 'pt' }, {}, new Set([2])).stato).toBe('errore');
  });

  it('nothing picked', () => {
    expect(vociDellaScelta(null)).toEqual({ voci: [], stato: 'pronte' });
  });
});

describe('a free workout that starts from an appended plan', () => {
  // No plan: schedaId and scheda are null
  const libera = (...logSerie) => ({ id: 77, schedaId: null, scheda: null, dataInizio: '2026-12-12T09:00:00.000Z', logSerie });

  it('starts from the first exercise appended, with its plan values', () => {
    const { eserciziLive, indice } = accodaVoci([], [CURL, PLANK]);
    expect(indice).toBe(0);
    expect(eserciziLive.map(e => e.esercizioId)).toEqual([5, 6]);
    expect(eserciziLive[0]).toMatchObject({ serieTarget: 3, repTarget: '8-12', regolaProgressione: 'TRIPLA' });
    expect(eserciziLive[0]).not.toHaveProperty('schedaId');
  });

  it('comes back from the phone with the appended exercises, even without sets', () => {
    const archivio = archivioFinto();
    scriviProgressi(77, { eserciziLive: accodaVoci([], [CURL, PLANK]).eserciziLive }, archivio);
    expect(eserciziIniziali(leggiProgressi(77, archivio), libera()).map(e => e.esercizioId)).toEqual([5, 6]);
    // Nothing saved and no sets: still empty, as today
    expect(eserciziIniziali(false, libera())).toEqual([]);
  });

  it('rebuilt from the server, the appended exercises with sets are extras of the free workout', () => {
    const stato = statoDaSessione(libera(serieDi(5), serieDi(5), serieDi(6, { secondiEffettivi: 40, perLato: true })));
    expect(stato.eserciziLive.map(e => e.esercizioId)).toEqual([5, 6]);
    expect(stato.eserciziLive[1]).toMatchObject({ misura: 'TEMPO', perLato: true });
    // Curl has 2 of its 3 sets: the workout resumes there, at the third
    expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([0, 3]);
  });
});
