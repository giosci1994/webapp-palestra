import { describe, it, expect } from 'vitest';
import { statoDaSessione, eserciziIncompleti, completaEsercizi, serieDiOggi, limitaSerieOggi, SERIE_MAX_OGGI, ESERCIZIO_EXTRA, formDaProgressiSalvati } from './ripresa.js';

const PANCA = { esercizioId: 1, esercizio: { id: 1, nome: 'Panca' }, serieTarget: 3 };
const SQUAT = { esercizioId: 2, esercizio: { id: 2, nome: 'Squat' }, serieTarget: 2 };
let prossimoId = 100;
const serie = (esercizioId, completato = true, tipo = 'LAVORO') =>
  ({ id: ++prossimoId, esercizioId, completato, tipo, esercizio: { id: esercizioId, nome: `Esercizio ${esercizioId}` } });
const sessione = (...logSerie) => ({ dataInizio: '2026-10-11T16:00:00.000Z', scheda: { esercizi: [PANCA, SQUAT] }, logSerie });

describe('formDaProgressiSalvati', () => {
  it('clears only the automatic RPE 7 from sessions saved before PR 7A', () => {
    const vecchio = { tempoInizio: Date.parse('2026-11-30T15:00:00.000Z'), form: { peso: '80', rpe: 7 } };
    const recente = { tempoInizio: Date.parse('2026-12-01T09:00:00.000Z'), form: { peso: '80', rpe: 7 } };
    expect(formDaProgressiSalvati(vecchio)).toMatchObject({ peso: '80', rpe: null });
    expect(formDaProgressiSalvati(recente)).toMatchObject({ peso: '80', rpe: 7 });
  });
});

describe('statoDaSessione', () => {
  it('an exercise added during the workout is resumed as timed and per side if its sets were', () => {
    const tenuta = { id: 501, esercizioId: 9, completato: true, tipo: 'LAVORO', secondiEffettivi: 45, perLato: true, esercizio: { id: 9, nome: 'Side plank' } };
    const extra = statoDaSessione(sessione(tenuta)).eserciziLive.find(e => e.esercizioId === 9);
    expect(extra).toMatchObject({ misura: 'TEMPO', perLato: true });
    const normale = statoDaSessione(sessione(serie(9))).eserciziLive.find(e => e.esercizioId === 9);
    expect(normale).not.toHaveProperty('misura');
  });

  it('senza serie: primo esercizio, prima serie, cronometro dall\'inizio vero', () => {
    expect(statoDaSessione(sessione())).toEqual({
      eserciziLive: [PANCA, SQUAT], serieCompletate: [], esercizioIdx: 0, serieCorrente: 1,
      tempoInizio: Date.parse('2026-10-11T16:00:00.000Z')
    });
  });

  it('riparte dalla serie dopo l\'ultima registrata', () => {
    const stato = statoDaSessione(sessione(serie(1), serie(1)));
    expect([stato.esercizioIdx, stato.serieCorrente, stato.serieCompletate.length]).toEqual([0, 3, 2]);
  });

  it('finito un esercizio passa al primo con serie da fare; le saltate contano come fatte ma non come completate', () => {
    const stato = statoDaSessione(sessione(serie(1), serie(1, false), serie(1), serie(2)));
    expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([1, 2]);
    expect(stato.serieCompletate.map(s => s.esercizioId)).toEqual([1, 1, 2]);
  });

  it('riscaldamento e drop non contano come serie fatte, ma restano fra le completate', () => {
    const stato = statoDaSessione(sessione(serie(1, true, 'RISCALDAMENTO'), serie(1), serie(1, true, 'DROP')));
    expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([0, 2]);
    expect(stato.serieCompletate.map(s => s.tipo)).toEqual(['RISCALDAMENTO', 'LAVORO', 'DROP']);
  });

  it('un esercizio saltato del tutto resta da fare: si torna li\'', () => {
    const stato = statoDaSessione(sessione(serie(2), serie(2)));
    expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([0, 1]);
  });

  it('gli esercizi aggiunti durante l\'allenamento tornano in coda, una volta sola', () => {
    const stato = statoDaSessione(sessione(serie(1), serie(9), serie(9)));
    expect(stato.eserciziLive.map(e => e.esercizioId)).toEqual([1, 2, 9]);
    expect(stato.eserciziLive[2]).toEqual({ esercizioId: 9, esercizio: { id: 9, nome: 'Esercizio 9' }, ...ESERCIZIO_EXTRA });
  });

  it('tutto fatto: resta sull\'ultimo esercizio, oltre l\'ultima serie', () => {
    const stato = statoDaSessione(sessione(serie(1), serie(1), serie(1), serie(2), serie(2)));
    expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([1, 3]);
  });

  it('l\'ordine delle serie e\' quello di registrazione, anche se arrivano raggruppate per esercizio', () => {
    const [a, b] = [serie(9), serie(8)];
    expect(statoDaSessione(sessione(b, a)).eserciziLive.map(e => e.esercizioId)).toEqual([1, 2, 9, 8]);
  });
});

describe('serieDiOggi', () => {
  it('the sets set during the workout, otherwise the plan\'s', () => {
    expect(serieDiOggi(PANCA)).toBe(3);
    expect(serieDiOggi({ ...PANCA, serieOggi: 4 })).toBe(4);
    expect(serieDiOggi({ ...PANCA, serieOggi: 2 })).toBe(2);
    expect(serieDiOggi(undefined)).toBeUndefined();
  });

  it('rebuilt from the server, an exercise with sets added today keeps them as today\'s sets', () => {
    const stato = statoDaSessione(sessione(serie(1), serie(1), serie(1), serie(1)));
    expect(stato.eserciziLive[0]).toEqual({ ...PANCA, serieOggi: 4 });
    // The plan's number stays, for the load proposal
    expect(stato.eserciziLive[0].serieTarget).toBe(3);
    expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([1, 1]);
    // The others as they were
    expect(stato.eserciziLive[1]).toBe(SQUAT);
  });
});

describe('limitaSerieOggi', () => {
  it('one more or one less, as asked', () => {
    expect(limitaSerieOggi(4, 2)).toBe(4);
    expect(limitaSerieOggi(2, 1)).toBe(2);
  });

  it('never fewer than the sets already done, nor than one', () => {
    expect(limitaSerieOggi(1, 2)).toBe(2);
    expect(limitaSerieOggi(0, 0)).toBe(1);
  });

  it('never more than the limit', () => {
    expect(limitaSerieOggi(SERIE_MAX_OGGI + 1, 3)).toBe(SERIE_MAX_OGGI);
  });

  describe('in a superset', () => {
    // Squat, then superset A: Bench (A1, pause 0) and Row (A2, 90 s after the round), 3 rounds
    const PANCA_A1 = { ...PANCA, gruppo: 1, recuperoSecondi: 0 };
    const REMATORE_A2 = { esercizioId: 3, esercizio: { id: 3, nome: 'Rematore' }, serieTarget: 3, gruppo: 1, recuperoSecondi: 90 };
    const conSuperset = (...logSerie) =>
      ({ dataInizio: '2026-10-11T16:00:00.000Z', scheda: { esercizi: [SQUAT, PANCA_A1, REMATORE_A2] }, logSerie });

    it('half a round done: it goes on from the member whose turn it is, not from A1', () => {
      const stato = statoDaSessione(conSuperset(serie(2), serie(2), serie(1), serie(3), serie(1)));
      expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([2, 2]);
    });

    it('a round complete: back to A1 for the next round', () => {
      const stato = statoDaSessione(conSuperset(serie(2), serie(2), serie(1), serie(3)));
      expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([1, 2]);
    });

    it('a skipped set of a member counts for the turns and stays on the member (saltate)', () => {
      const stato = statoDaSessione(conSuperset(serie(2), serie(2), serie(1, false)));
      expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([2, 1]);
      expect(stato.eserciziLive[1].saltate).toBe(1);
      // outside a group nothing new on the exercise
      expect(statoDaSessione(sessione(serie(1, false))).eserciziLive[0]).toEqual(PANCA);
    });

    it('warm-up sets do not move the turn', () => {
      const stato = statoDaSessione(conSuperset(serie(2), serie(2), serie(1, true, 'RISCALDAMENTO'), serie(1)));
      expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([2, 1]);
    });
  });

  describe('con esercizio di riserva', () => {
    const serieRiserva = (esercizioId, esercizioPrevistoId, completato = true) => ({
      id: ++prossimoId,
      esercizioId,
      esercizioPrevistoId,
      completato,
      tipo: 'LAVORO',
      esercizio: { id: esercizioId, nome: `Esercizio ${esercizioId}` },
      esercizioPrevisto: { id: esercizioPrevistoId, nome: `Esercizio ${esercizioPrevistoId}` }
    });

    it('le serie fatte come riserva contano nello slot previsto, non creano un extra e riprendono la riserva attiva', () => {
      const stato = statoDaSessione(sessione(serie(1), serieRiserva(20, 1)));
      expect(stato.eserciziLive).toHaveLength(2);
      expect(stato.eserciziLive[0].esercizioId).toBe(20);
      expect(stato.eserciziLive[0].esercizioOriginale.esercizioId).toBe(1);
      expect(stato.eserciziLive[0].serieTarget).toBe(3);
      expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([0, 3]);
    });

    it('se dopo la riserva si e\' tornati all\'originale, lo slot riprende sull\'originale', () => {
      const stato = statoDaSessione(sessione(serieRiserva(20, 1), serie(1)));
      expect(stato.eserciziLive[0].esercizioId).toBe(1);
      expect(stato.eserciziLive[0].esercizioOriginale).toBeUndefined();
      expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([0, 3]);
    });

    it('finito lo slot con la riserva passa all\'esercizio successivo', () => {
      const stato = statoDaSessione(sessione(serie(1), serieRiserva(20, 1), serieRiserva(20, 1)));
      expect(stato.eserciziLive).toHaveLength(2);
      expect([stato.esercizioIdx, stato.serieCorrente]).toEqual([1, 1]);
    });

    describe('an extra exercise done with a backup', () => {
      // The server sends the exercise done with its muscle group and
      // equipment, the exercise it replaced with only its id and names
      const PIENO = id => ({ id, nome: `Esercizio ${id}`, gruppoMuscoloPrimario: 'Petto', attrezzatura: { id: 7, nome: 'Manubri' } });
      const conDati = s => ({ ...s, esercizio: PIENO(s.esercizioId) });

      it('takes the full data from a set of the extra itself, also when the backup came first', () => {
        const stato = statoDaSessione(sessione(conDati(serieRiserva(20, 30)), conDati(serie(30))));
        const extra = stato.eserciziLive[2];
        expect(extra.esercizioId).toBe(30);
        expect(extra.esercizioOriginale).toBeUndefined();
        expect(extra.esercizio).toEqual(PIENO(30));
        expect(eserciziIncompleti([extra])).toEqual([]);
      });

      it('done only as a backup: it is listed as incomplete and completed from the catalog', () => {
        const stato = statoDaSessione(sessione(conDati(serieRiserva(20, 30)), conDati(serieRiserva(20, 30))));
        const extra = stato.eserciziLive[2];
        expect(extra.esercizio).toEqual(PIENO(20));
        expect(extra.esercizioOriginale.esercizio).toEqual({ id: 30, nome: 'Esercizio 30' });
        expect(eserciziIncompleti([extra])).toEqual([{ id: 30, nome: 'Esercizio 30' }]);

        const completati = completaEsercizi(stato.eserciziLive, [PIENO(30), null]);
        expect(completati[2].esercizioOriginale).toEqual({ esercizioId: 30, esercizio: PIENO(30) });
        expect(completati[2].esercizio).toBe(extra.esercizio);
        expect(completati[0]).toBe(stato.eserciziLive[0]);
        expect(eserciziIncompleti([completati[2]])).toEqual([]);
      });

      it('nothing found: the exercises stay as they are', () => {
        const live = statoDaSessione(sessione(conDati(serieRiserva(20, 30)))).eserciziLive;
        expect(completaEsercizi(live, [null])).toBe(live);
        expect(completaEsercizi(live, [PIENO(99)])).toEqual(live);
      });
    });
  });
});
