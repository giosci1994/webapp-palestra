import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  leggiForbice,
  incrementoPer,
  propostaCarico,
  propostaAggiustamentoSessione,
  aggiornaAggiustamentiPerEsercizio,
  FALLIMENTI_PRIMA_DELLO_SCARICO
} from './progressione.js';
import { scegli } from '../i18n/index.js';

beforeEach(() => scegli('it'));
afterEach(() => scegli('it'));

/** A session with the sets [weight, reps] */
const seduta = (...serie) => ({ data: '2026-10-01', serie: serie.map(([pesoEffettivo, repEffettive]) => ({ pesoEffettivo, repEffettive })) });
const proposta = (storico, altro = {}) => propostaCarico({ storico, serieTarget: 3, repTarget: '8-12', incremento: 2.5, ...altro });
const sedutaSforzo = (rpe, ripetizioni = [8, 8, 8], peso = 62.5, data = '2026-12-02') => ({
  data,
  serie: ripetizioni.map(repEffettive => ({ pesoEffettivo: peso, repEffettive, rpe }))
});

describe('leggiForbice', () => {
  it('legge forbici e numeri singoli, anche con spazi o trattini lunghi', () => {
    expect(leggiForbice('8-12')).toEqual({ min: 8, max: 12 });
    expect(leggiForbice(' 6 – 8 ')).toEqual({ min: 6, max: 8 });
    expect(leggiForbice('12-8')).toEqual({ min: 8, max: 12 });
    expect(leggiForbice('10')).toEqual({ min: 10, max: 10 });
    expect(leggiForbice(10)).toEqual({ min: 10, max: 10 });
  });

  it('niente forbice per il cardio o le indicazioni a parole', () => {
    for (const valore of [null, undefined, '', 'AMRAP', 'max', '0', '30s']) expect(leggiForbice(valore), String(valore)).toBeNull();
  });
});

describe('incrementoPer', () => {
  const con = (nome, categoria = 'PESI_LIBERI') => ({ attrezzatura: { nome, categoria } });

  it('il gradino dell\'attrezzo', () => {
    expect(incrementoPer(con('Bilanciere Olimpico'))).toBe(2.5);
    expect(incrementoPer(con('Manubri (Set)'))).toBe(2);
    expect(incrementoPer(con('Kettlebell'))).toBe(4);
    expect(incrementoPer(con('Lat Machine', 'MACCHINE'))).toBe(5);
    expect(incrementoPer(con('Cavo alto', 'CAVI'))).toBe(5);
    expect(incrementoPer({})).toBe(2.5);
  });
});

describe('propostaCarico', () => {
  it('tutte le serie in cima alla forbice: si sale di un gradino', () => {
    expect(proposta([seduta([60, 12], [60, 12], [60, 12])])).toMatchObject({
      peso: 62.5, esito: 'sali', ripetizioni: { min: 8, max: 12 },
      motivo: "Tutte le serie in cima alla forbice (l'ultima volta 12-12-12 ripetizioni a 60 kg): si sale di 2,5 kg"
    });
  });

  it('dentro la forbice: stesso peso, una ripetizione in piu\'', () => {
    expect(proposta([seduta([60, 12], [60, 11], [60, 9])])).toMatchObject({
      peso: 60, esito: 'resta',
      motivo: "Stesso peso, una ripetizione in piu' (l'ultima volta 12-11-9 ripetizioni a 60 kg): quando tutte arrivano a 12 si sale"
    });
  });

  it('le serie di riscaldamento, piu\' leggere, non contano', () => {
    expect(proposta([seduta([40, 12], [60, 12], [60, 12], [60, 12])])).toMatchObject({ peso: 62.5, esito: 'sali' });
  });

  it('meno serie del previsto al peso di lavoro non bastano per salire', () => {
    expect(proposta([seduta([60, 12], [60, 12], [50, 12])])).toMatchObject({ peso: 60, esito: 'resta' });
  });

  it('sotto la forbice: stesso peso, puntando al minimo', () => {
    expect(proposta([seduta([60, 9], [60, 7], [60, 6])])).toMatchObject({
      peso: 60, esito: 'resta',
      motivo: "Stesso peso (l'ultima volta 9-7-6 ripetizioni a 60 kg): punta ad almeno 8 ripetizioni in ogni serie"
    });
  });

  it(`${FALLIMENTI_PRIMA_DELLO_SCARICO} volte di fila sotto la forbice allo stesso peso: scarico del 10%`, () => {
    const difficile = seduta([62.5, 7], [62.5, 6], [62.5, 6]);
    expect(proposta([difficile, difficile, difficile])).toMatchObject({
      peso: 55, esito: 'scarico',
      motivo: 'Oggi usa 55 kg e fai 8-12 ripetizioni. Quando ne fai 12 in tutte le serie sali di 2,5 kg, fino a tornare a 62,5 kg. '
        + 'Perché: 3 volte di fila sotto le 8 ripetizioni a 62,5 kg.'
    });
  });

  it('the deload leads with today\'s weight and says when the old one comes back', () => {
    const difficile = seduta([14, 9], [14, 8], [14, 8]);
    expect(proposta([difficile, difficile, difficile], { repTarget: '10-12', incremento: 2 })).toMatchObject({
      peso: 12, esito: 'scarico',
      motivo: 'Oggi usa 12 kg e fai 10-12 ripetizioni. Torni a 14 kg quando ne fai 12 in tutte le serie. '
        + 'Perché: 3 volte di fila sotto le 10 ripetizioni a 14 kg.'
    });
    const fisse = seduta([14, 4], [14, 4], [14, 4]);
    expect(proposta([fisse, fisse, fisse], { repTarget: '5', incremento: 2 }).motivo)
      .toMatch(/^Oggi usa 12 kg e fai 5 ripetizioni\. Torni a 14 kg quando ne fai 5 in tutte le serie\./);
  });

  it('due volte non bastano, e una seduta buona in mezzo azzera il conto', () => {
    const difficile = seduta([62.5, 7], [62.5, 6], [62.5, 6]);
    const buona = seduta([62.5, 8], [62.5, 8], [62.5, 8]);
    expect(proposta([difficile, difficile]).esito).toBe('resta');
    expect(proposta([difficile, difficile, buona, difficile]).esito).toBe('resta');
  });

  it('il conto riparte quando cambia il peso', () => {
    const difficile = peso => seduta([peso, 6], [peso, 6], [peso, 6]);
    expect(proposta([difficile(62.5), difficile(62.5), difficile(60)]).esito).toBe('resta');
  });

  it('lo scarico non scende sotto un gradino', () => {
    const difficile = seduta([2, 5], [2, 5], [2, 5]);
    expect(proposta([difficile, difficile, difficile], { incremento: 2 }).peso).toBe(2);
  });

  it('ripetizioni fisse: si sale quando tutte le serie le raggiungono', () => {
    expect(proposta([seduta([80, 5], [80, 5], [80, 5])], { repTarget: '5' })).toMatchObject({ peso: 82.5, esito: 'sali' });
    expect(proposta([seduta([80, 5], [80, 5], [80, 4])], { repTarget: 5 })).toMatchObject({ peso: 80, esito: 'resta' });
  });

  it('il gradino dipende dall\'attrezzo', () => {
    expect(proposta([seduta([20, 12], [20, 12], [20, 12])], { incremento: 2 }).peso).toBe(22);
  });

  it('deloads after three sessions with no rep progress and rising effort, using the RIR scale', () => {
    expect(proposta([sedutaSforzo(9), sedutaSforzo(8), sedutaSforzo(7)], { scalaSforzo: 'rir' })).toMatchObject({
      peso: 55,
      esito: 'scarico',
      motivo: 'Oggi usa 55 kg e fai 8-12 ripetizioni. Quando ne fai 12 in tutte le serie sali di 2,5 kg, fino a tornare a 62,5 kg. '
        + 'Perché: 3 sedute di fila a 62,5 kg senza progredire, con sforzo in aumento (RIR 3 → RIR 2 → RIR 1).'
    });
  });

  it('deloads after three sessions with no progress and effort fixed at the limit', () => {
    expect(proposta([sedutaSforzo(9), sedutaSforzo(9), sedutaSforzo(9)])).toMatchObject({
      peso: 55,
      esito: 'scarico',
      motivo: 'Oggi usa 55 kg e fai 8-12 ripetizioni. Quando ne fai 12 in tutte le serie sali di 2,5 kg, fino a tornare a 62,5 kg. '
        + 'Perché: 3 sedute di fila a 62,5 kg senza progredire, con sforzo al limite (RPE 9 → RPE 9 → RPE 9).'
    });
  });

  it('accepts declining reps and prioritises effort drift over increasing the weight', () => {
    expect(proposta([
      sedutaSforzo(9, [7, 7, 7]), sedutaSforzo(8, [8, 8, 8]), sedutaSforzo(7, [8, 8, 8])
    ]).esito).toBe('scarico');
    expect(proposta([
      sedutaSforzo(9, [12, 12, 12]), sedutaSforzo(8, [12, 12, 12]), sedutaSforzo(7, [12, 12, 12])
    ]).esito).toBe('scarico');
  });

  it('does not deload for effort when reps progress, weight changes or one measurement is missing', () => {
    expect(proposta([
      sedutaSforzo(9, [9, 9, 9]), sedutaSforzo(8, [8, 8, 8]), sedutaSforzo(7, [7, 7, 7])
    ]).esito).not.toBe('scarico');
    expect(proposta([
      sedutaSforzo(9, [8, 8, 8], 65), sedutaSforzo(8), sedutaSforzo(7)
    ]).esito).not.toBe('scarico');
    expect(proposta([sedutaSforzo(9), sedutaSforzo(8)]).esito).not.toBe('scarico');
    expect(proposta([sedutaSforzo(9), sedutaSforzo(8), seduta([62.5, 8], [62.5, 8], [62.5, 8])]).esito).not.toBe('scarico');
  });

  it('ignores pre-cutoff RPE 7 values for effort-based deloading', () => {
    const vecchia = rpe => sedutaSforzo(rpe, [8, 8, 8], 62.5, '2026-11-30T16:01:00.000Z');
    expect(proposta([vecchia(9), vecchia(8), vecchia(7)]).esito).toBe('resta');
  });

  it('does not deload for stable effort below the limit', () => {
    expect(proposta([sedutaSforzo(8), sedutaSforzo(8), sedutaSforzo(8)]).esito).toBe('resta');
  });

  it('translates the effort-drift reason and uses the RPE scale', () => {
    scegli('en');
    expect(proposta([sedutaSforzo(9), sedutaSforzo(8), sedutaSforzo(7)]).motivo)
      .toBe('Today use 55 kg for 8-12 reps. Once you get 12 reps on every set, go up 2.5 kg at a time until you are back at 62.5 kg. '
        + 'Why: 3 sessions in a row at 62.5 kg with no progress and rising effort (RPE 7 → RPE 8 → RPE 9).');
  });

  it('in inglese il motivo e il numero seguono la lingua', () => {
    scegli('en');
    const difficile = seduta([62.5, 7], [62.5, 6], [62.5, 6]);
    expect(proposta([seduta([60, 12], [60, 12], [60, 12])]).motivo)
      .toBe('Every set at the top of the range (last time 12-12-12 reps at 60 kg): go up 2.5 kg');
    expect(proposta([seduta([60, 12], [60, 11], [60, 9])]).motivo)
      .toBe('Same weight, one more rep (last time 12-11-9 reps at 60 kg): once every set reaches 12, go up');
    expect(proposta([seduta([60, 9], [60, 7], [60, 6])]).motivo)
      .toBe('Same weight (last time 9-7-6 reps at 60 kg): aim for at least 8 reps on every set');
    expect(proposta([difficile, difficile, difficile]).motivo)
      .toBe('Today use 55 kg for 8-12 reps. Once you get 12 reps on every set, go up 2.5 kg at a time until you are back at 62.5 kg. '
        + 'Why: 3 times in a row under 8 reps at 62.5 kg.');
    expect(proposta([seduta([14, 9], [14, 8], [14, 8]), seduta([14, 9], [14, 8], [14, 8]), seduta([14, 9], [14, 8], [14, 8])],
      { repTarget: '10-12', incremento: 2 }).motivo)
      .toBe('Today use 12 kg for 10-12 reps. Go back to 14 kg once you get 12 reps on every set. Why: 3 times in a row under 10 reps at 14 kg.');
  });

  it('niente proposta la prima volta, a corpo libero o senza forbice', () => {
    expect(proposta([])).toBeNull();
    expect(proposta([seduta([0, 15], [0, 15], [0, 15])])).toBeNull();
    expect(proposta([seduta([60, 12])], { repTarget: null })).toBeNull();
  });
});

describe('aggiornaAggiustamentiPerEsercizio', () => {
  it('keeps a pending proposal when a superset moves to another exercise and back', () => {
    const propostaA = { peso: 77.5, direzione: 'scendi' };
    const iniziale = {};
    const conA = aggiornaAggiustamentiPerEsercizio(iniziale, 0, propostaA);
    const conB = aggiornaAggiustamentiPerEsercizio(conA, 1, null);
    expect(iniziale).toEqual({});
    expect(conB[0]).toBe(propostaA);
    expect(conB[1]).toBeUndefined();
    expect(aggiornaAggiustamentiPerEsercizio(conB, 0, null)).toEqual({});
  });
});

describe('propostaAggiustamentoSessione', () => {
  it('propone di scendere quando lo sforzo supera il target di almeno 2 punti', () => {
    expect(propostaAggiustamentoSessione({
      peso: 80, rpeFatto: 10, rpeTarget: 8, incremento: 2.5, tipoCarico: 'NORMALE', scalaSforzo: 'rir'
    })).toEqual({
      peso: 77.5,
      delta: -2.5,
      direzione: 'scendi',
      motivo: "Serie più dura dell'obiettivo (RIR 0 vs RIR 2)"
    });
  });

  it('propone di salire quando lo sforzo è sotto il target di almeno 2 punti', () => {
    expect(propostaAggiustamentoSessione({
      peso: 80, rpeFatto: 6, rpeTarget: 8, incremento: 2.5, tipoCarico: 'NORMALE', scalaSforzo: 'rpe'
    })).toEqual({
      peso: 82.5,
      delta: 2.5,
      direzione: 'sali',
      motivo: "Serie più facile dell'obiettivo (RPE 6 vs RPE 8)"
    });
  });

  it('gestisce CORPO_LIBERO e ASSISTITO anche intorno a zero e con segno negativo', () => {
    expect(propostaAggiustamentoSessione({
      peso: 0, rpeFatto: 10, rpeTarget: 8, incremento: 2.5, tipoCarico: 'CORPO_LIBERO', scalaSforzo: 'rir'
    })).toMatchObject({ peso: -2.5, delta: -2.5, direzione: 'scendi' });

    expect(propostaAggiustamentoSessione({
      peso: -20, rpeFatto: 10, rpeTarget: 8, incremento: 5, tipoCarico: 'ASSISTITO', scalaSforzo: 'rir'
    })).toMatchObject({ peso: -25, delta: -5, direzione: 'scendi' });

    expect(propostaAggiustamentoSessione({
      peso: -20, rpeFatto: 6, rpeTarget: 8, incremento: 5, tipoCarico: 'ASSISTITO', scalaSforzo: 'rir'
    })).toMatchObject({ peso: -15, delta: 5, direzione: 'sali' });
  });

  it('non propone nulla se manca sforzo/target, lo scarto è < 2, il peso non è finito o NORMALE è già a 0 kg in discesa', () => {
    expect(propostaAggiustamentoSessione({ peso: 80, rpeFatto: null, rpeTarget: 8 })).toBeNull();
    expect(propostaAggiustamentoSessione({ peso: 80, rpeFatto: 9, rpeTarget: null })).toBeNull();
    expect(propostaAggiustamentoSessione({ peso: 80, rpeFatto: 9, rpeTarget: 8 })).toBeNull();
    expect(propostaAggiustamentoSessione({ peso: 80, rpeFatto: 7, rpeTarget: 8 })).toBeNull();
    expect(propostaAggiustamentoSessione({ peso: NaN, rpeFatto: 10, rpeTarget: 8 })).toBeNull();
    expect(propostaAggiustamentoSessione({ peso: 0, rpeFatto: 10, rpeTarget: 8, tipoCarico: 'NORMALE' })).toBeNull();
    expect(propostaAggiustamentoSessione({ peso: 1, rpeFatto: 10, rpeTarget: 8, incremento: 2.5, tipoCarico: 'NORMALE' }))
      .toMatchObject({ peso: 0, delta: -1, direzione: 'scendi' });
  });

  it('traduce il motivo in inglese quando la lingua è impostata su en', () => {
    scegli('en');
    expect(propostaAggiustamentoSessione({
      peso: 80, rpeFatto: 10, rpeTarget: 8, incremento: 2.5, scalaSforzo: 'rir'
    })?.motivo).toBe('Set harder than target (RIR 0 vs RIR 2)');
    expect(propostaAggiustamentoSessione({
      peso: 80, rpeFatto: 6, rpeTarget: 8, incremento: 2.5, scalaSforzo: 'rpe'
    })?.motivo).toBe('Set easier than target (RPE 6 vs RPE 8)');
  });
});
