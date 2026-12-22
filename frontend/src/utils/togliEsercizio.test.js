// An exercise taken out of the live workout: what leaves with it, where the
// workout goes on, and what reaches the server, offline too.
import { describe, it, expect } from 'vitest';
import { togliEsercizio, puoTogliere, serieDaTogliere, indiceDopo, indicePrima } from './togliEsercizio.js';
import { gruppiDi, passoDopoSerie } from './superset.js';
import { scambiaConRiserva } from './riserva.js';
import { accoda, sessionePassataDa, leggiCoda } from './codaSerie.js';
import { scriviProgressi, leggiProgressi, eserciziIniziali } from './ripresa.js';

const voce = (esercizioId, dati = {}) => ({
  id: esercizioId * 10, esercizioId, esercizio: { id: esercizioId, nome: `E${esercizioId}` }, serieTarget: 2, repTarget: 8, recuperoSecondi: 90, ...dati
});
let chiave = 0;
const serie = (esercizioId, serieNumero, dati = {}) => ({
  esercizioId, serieNumero, tipo: 'LAVORO', pesoEffettivo: 50, repEffettive: 8, completato: true, idClient: `k${++chiave}`, ...dati
});
const ids = lista => lista.map(e => e.esercizioId);
const stato = dati => ({ eserciziLive: [voce(1), voce(2), voce(3)], serieCompletate: [], esercizioIdx: 0, ...dati });

const archivioFinto = () => {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
};

describe('togliEsercizio', () => {
  it('takes out the exercise with all its sets, and touches neither the others nor the input', () => {
    const sue = [serie(2, 1, { tipo: 'RISCALDAMENTO' }), serie(2, 1), serie(2, 1, { tipo: 'DROP' })];
    const altra = serie(1, 1);
    const prima = stato({ serieCompletate: [altra, ...sue] });
    const copia = structuredClone(prima);
    const dopo = togliEsercizio(prima, 1);
    expect(ids(dopo.eserciziLive)).toEqual([1, 3]);
    expect(dopo.serieCompletate).toEqual([altra]);
    expect(dopo.idClient).toEqual(sue.map(s => s.idClient));
    expect(prima).toEqual(copia);
    expect(dopo.eserciziLive[0]).not.toHaveProperty('posto');
  });

  it('the exercise on screen stays the same, wherever it ends up', () => {
    expect(togliEsercizio(stato({ esercizioIdx: 2 }), 0).esercizioIdx).toBe(1);
    expect(togliEsercizio(stato({ esercizioIdx: 0 }), 2).esercizioIdx).toBe(0);
  });

  it('taking out the one on screen goes to the next with sets to do, then to a skipped one before it', () => {
    expect(togliEsercizio(stato({ esercizioIdx: 1 }), 1).esercizioIdx).toBe(1);
    const fatto3 = [serie(3, 1), serie(3, 2)];
    expect(togliEsercizio(stato({ esercizioIdx: 1, serieCompletate: fatto3 }), 1).esercizioIdx).toBe(0);
    const tutti = [serie(1, 1), serie(1, 2), ...fatto3];
    expect(togliEsercizio(stato({ esercizioIdx: 2, serieCompletate: tutti }), 2).esercizioIdx).toBe(1);
  });

  it('the last exercise left cannot be taken out, nor one with a set without its key', () => {
    expect(puoTogliere([voce(1)], [], 0)).toBe(false);
    expect(togliEsercizio(stato({ eserciziLive: [voce(1)] }), 0)).toBeNull();
    expect(togliEsercizio(stato({ serieCompletate: [serie(1, 1, { idClient: null })] }), 0)).toBeNull();
    expect(togliEsercizio(stato(), 7)).toBeNull();
  });

  it('the sets done with a backup go with the slot; those of the same exercise elsewhere stay', () => {
    const scambiato = scambiaConRiserva(voce(2), { id: 9, nome: 'E9' });
    const conRiserva = serie(9, 1, { esercizioPrevistoId: 2 });
    const originale = serie(2, 1);
    const altrove = serie(9, 1);
    const dopo = togliEsercizio(stato({
      eserciziLive: [voce(1), scambiato, voce(9)], serieCompletate: [conRiserva, originale, altrove]
    }), 1);
    expect(dopo.idClient).toEqual([conRiserva.idClient, originale.idClient]);
    expect(dopo.serieCompletate).toEqual([altrove]);
  });

  it('the same exercise twice in the workout: the sets stay with the other entry', () => {
    const fatta = serie(1, 1);
    const live = [voce(1), voce(2), voce(1)];
    expect(serieDaTogliere(live, [fatta], 2)).toEqual([]);
    const dopo = togliEsercizio(stato({ eserciziLive: live, serieCompletate: [fatta], saltatePerEsercizio: { '1:1': 1 } }), 2);
    expect(dopo.serieCompletate).toEqual([fatta]);
    expect(dopo.idClient).toEqual([]);
    expect(dopo.saltatePerEsercizio).toEqual({ '1:1': 1 });
  });

  it('the sets skipped go too, on the server and in the counts', () => {
    const saltata = { esercizioId: 2, esercizioPrevistoId: null, idClient: 'salto' };
    const altra = { esercizioId: 1, esercizioPrevistoId: null, idClient: 'altro' };
    const dopo = togliEsercizio(stato({
      serieSaltate: [saltata, altra], saltatePerEsercizio: { '2:2': 1, '2:9': 1, 2: 1, '1:1': 1, '22:22': 1 }
    }), 1);
    expect(dopo.idClient).toEqual(['salto']);
    expect(dopo.serieSaltate).toEqual([altra]);
    expect(dopo.saltatePerEsercizio).toEqual({ '1:1': 1, '22:22': 1 });
  });

  describe('supersets and circuits', () => {
    const g = (id, gruppo, dati) => voce(id, { gruppo, ...dati });

    it('two members: the other goes on alone, with the rest after the round', () => {
      const live = [g(1, 1, { recuperoSecondi: 0 }), g(2, 1, { recuperoSecondi: 120 }), voce(3)];
      const dopo = togliEsercizio(stato({ eserciziLive: live }), 1);
      expect(gruppiDi(dopo.eserciziLive)).toEqual([null, null]);
      expect(passoDopoSerie(dopo.eserciziLive, [1, 0], 0)).toEqual({ prossimoIdx: 0, recuperoSecondi: 120, fineGiro: false });
    });

    it('a middle member of a circuit: the others stay together, in order', () => {
      const live = [g(1, 1), g(2, 1), g(3, 1), voce(4)];
      const dopo = togliEsercizio(stato({ eserciziLive: live }), 1);
      expect(ids(dopo.eserciziLive)).toEqual([1, 3, 4]);
      expect(gruppiDi(dopo.eserciziLive).map(x => x?.etichetta ?? null)).toEqual(['A1', 'A2', null]);
    });

    it('taking out the member on screen goes on with the others, from the one behind', () => {
      const live = [g(1, 1), g(2, 1), g(3, 1), voce(4)];
      const dopo = togliEsercizio(stato({ eserciziLive: live, esercizioIdx: 2, serieCompletate: [serie(1, 1), serie(2, 1), serie(1, 2)] }), 2);
      expect(dopo.esercizioIdx).toBe(1);
      const finiti = [serie(1, 1), serie(1, 2), serie(2, 1), serie(2, 2)];
      expect(togliEsercizio(stato({ eserciziLive: live, esercizioIdx: 2, serieCompletate: finiti }), 2).esercizioIdx).toBe(2);
    });

    it('two groups that end up next to each other do not become one', () => {
      const live = [g(1, 1), g(2, 1), voce(3), g(4, 1), g(5, 1)];
      const dopo = togliEsercizio(stato({ eserciziLive: live }), 2);
      expect(gruppiDi(dopo.eserciziLive).map(x => x.etichetta)).toEqual(['A1', 'A2', 'B1', 'B2']);
    });
  });

  it('reopening the workout, the exercise taken out does not come back', () => {
    const archivio = archivioFinto();
    const dopo = togliEsercizio(stato(), 0);
    scriviProgressi(5, dopo, archivio);
    const scheda = { esercizi: stato().eserciziLive };
    expect(ids(eserciziIniziali(leggiProgressi(5, archivio), { scheda }))).toEqual([2, 3]);
    expect(ids(scheda.esercizi)).toEqual([1, 2, 3]);
  });

  it('offline: the deletions queue after the sets, and a workout rebuilt from the queue has none of them', () => {
    const archivio = archivioFinto();
    const sessione = { id: 5, schedaId: 1, dataInizio: '2026-01-10T10:00:00.000Z' };
    const registra = dati => {
      const senza = { ...dati };
      delete senza.idClient;
      return { ...senza, idClient: accoda(1, { tipo: 'serie', sessione, dati: senza }, archivio).id };
    };
    const fatte = [serie(1, 1), serie(2, 1), serie(2, 1, { tipo: 'DROP' }), serie(2, 2), serie(2, 3)].map(registra);
    const dopo = togliEsercizio(stato({ serieCompletate: fatte }), 1);
    dopo.idClient.forEach(idClient => accoda(1, { tipo: 'eliminaSerie', sessione, dati: { idClient } }, archivio));
    const coda = leggiCoda(1, archivio);
    expect(coda.map(v => v.tipo)).toEqual([...Array(5).fill('serie'), ...Array(4).fill('eliminaSerie')]);
    expect(sessionePassataDa(coda).serie.map(s => s.esercizioId)).toEqual([1]);
  });
});

describe('indiceDopo and indicePrima', () => {
  it('follow the places in the list, there and back', () => {
    expect([0, 1, 2, 3].map(i => indiceDopo(i, 1))).toEqual([0, null, 1, 2]);
    expect([0, 1, 2].map(i => indicePrima(i, 1))).toEqual([0, 2, 3]);
    expect(indiceDopo(null, 1)).toBeNull();
    expect(indicePrima(null, 1)).toBeNull();
  });
});
