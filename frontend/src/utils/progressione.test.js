import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  leggiForbice,
  incrementoPer,
  propostaCarico,
  regolaDellaVoce,
  regolePerMisura,
  conRegola,
  conMisura,
  applicaRegolaATutte,
  campiRegolaPerInvio,
  testoRegola,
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

describe('regolaDellaVoce', () => {
  it('la regola della voce, o niente (doppia) se la voce non può seguirla', () => {
    expect(regolaDellaVoce({})).toBeNull();
    expect(regolaDellaVoce({ regolaProgressione: null })).toBeNull();
    expect(regolaDellaVoce({ regolaProgressione: 'DOPPIA' })).toBeNull();
    expect(regolaDellaVoce({ regolaProgressione: 'LINEARE', misura: 'RIPETIZIONI' })).toBe('LINEARE');
    expect(regolaDellaVoce({ regolaProgressione: 'TRIPLA', serieTarget: 3, serieMax: 5 })).toBe('TRIPLA');
    expect(regolaDellaVoce({ regolaProgressione: 'TEMPO', misura: 'TEMPO' })).toBe('TEMPO');
  });

  it('una regola che la voce non può seguire torna alla doppia', () => {
    expect(regolaDellaVoce({ regolaProgressione: 'TRIPLA', serieTarget: 3, serieMax: 3 })).toBeNull();
    expect(regolaDellaVoce({ regolaProgressione: 'TRIPLA', serieTarget: 3 })).toBeNull();
    expect(regolaDellaVoce({ regolaProgressione: 'TEMPO', misura: 'RIPETIZIONI' })).toBeNull();
    expect(regolaDellaVoce({ regolaProgressione: 'LINEARE', misura: 'TEMPO' })).toBeNull();
  });
});

describe('doppia progressione con una regola vuota', () => {
  const storici = [
    [seduta([60, 12], [60, 12], [60, 12])],
    [seduta([60, 12], [60, 11], [60, 9])],
    [seduta([60, 7], [60, 6], [60, 6]), seduta([60, 7], [60, 7], [60, 6]), seduta([60, 8], [60, 7], [60, 6])],
    [seduta([60, 12], [60, 12])]
  ];

  it('regola null, DOPPIA o assente danno la stessa proposta di prima', () => {
    for (const storico of storici) {
      const base = proposta(storico);
      expect(proposta(storico, { regola: null })).toEqual(base);
      expect(proposta(storico, { regola: 'DOPPIA', serieMax: 6 })).toEqual(base);
      expect(base).not.toHaveProperty('serie');
      expect(base).not.toHaveProperty('secondi');
    }
  });
});

describe('progressione lineare', () => {
  const lineare = (storico, altro = {}) => proposta(storico, { repTarget: '5', regola: 'LINEARE', ...altro });

  it('tutte le serie fatte con le ripetizioni fisse: si sale di un gradino', () => {
    expect(lineare([seduta([80, 5], [80, 5], [80, 5])])).toEqual({
      peso: 82.5, ripetizioni: { min: 5, max: 5 }, esito: 'sali',
      motivo: "Tutte le serie fatte con 5 ripetizioni (l'ultima volta 5-5-5 ripetizioni a 80 kg): si sale di 2,5 kg"
    });
  });

  it('le ripetizioni fisse sono il minimo della forbice, anche se la scheda ne ha una', () => {
    expect(lineare([seduta([80, 6], [80, 6], [80, 6])], { repTarget: '5-8' })).toMatchObject({
      peso: 82.5, esito: 'sali', ripetizioni: { min: 5, max: 5 }
    });
  });

  it('una serie sotto le ripetizioni: stesso peso', () => {
    expect(lineare([seduta([80, 5], [80, 5], [80, 4])])).toMatchObject({
      peso: 80, esito: 'resta', ripetizioni: { min: 5, max: 5 },
      motivo: "Stesso peso (l'ultima volta 5-5-4 ripetizioni a 80 kg): punta ad almeno 5 ripetizioni in ogni serie"
    });
  });

  it('meno serie del previsto non basta per salire', () => {
    expect(lineare([seduta([80, 5], [80, 5])])).toMatchObject({ peso: 80, esito: 'resta' });
  });

  it('tre volte sotto: scarico del 10% come nella doppia', () => {
    const sotto = seduta([80, 5], [80, 4], [80, 4]);
    const p = lineare([sotto, sotto, sotto]);
    expect(p).toMatchObject({ peso: 70, esito: 'scarico', ripetizioni: { min: 5, max: 5 } });
    expect(p.motivo).toContain('Oggi usa 70 kg e fai 5 ripetizioni.');
    expect(p.motivo).toContain('Perché: 3 volte di fila sotto le 5 ripetizioni a 80 kg.');
    expect(p).not.toHaveProperty('serie');
  });

  it('il carico fermo con sforzo al limite scarica come nella doppia (7B)', () => {
    const limite = data => sedutaSforzo(9.5, [5, 5, 5], 80, data);
    const p = lineare([limite('2026-12-06'), limite('2026-12-04'), limite('2026-12-02')]);
    expect(p).toMatchObject({ peso: 70, esito: 'scarico' });
    expect(p.motivo).toContain('sforzo al limite');
  });

  it('in inglese', () => {
    scegli('en');
    expect(lineare([seduta([80, 5], [80, 5], [80, 5])]).motivo)
      .toBe('Every set done with 5 reps (last time 5-5-5 reps at 80 kg): go up 2.5 kg');
  });
});

describe('progressione tripla', () => {
  const tripla = (storico, altro = {}) => proposta(storico, { regola: 'TRIPLA', serieMax: 5, ...altro });

  it('dentro la forbice: stesso peso e stesse serie', () => {
    expect(tripla([seduta([60, 12], [60, 11], [60, 9])])).toMatchObject({
      peso: 60, esito: 'resta', serie: 3, ripetizioni: { min: 8, max: 12 }
    });
  });

  it('tutte in cima: una serie in più, stesso peso', () => {
    expect(tripla([seduta([60, 12], [60, 12], [60, 12])])).toEqual({
      peso: 60, ripetizioni: { min: 8, max: 12 }, serie: 4, esito: 'sali',
      motivo: "Tutte le serie in cima alla forbice (l'ultima volta 12-12-12 ripetizioni a 60 kg): stesso peso e una serie in più, 4 in tutto"
    });
  });

  it('con 4 serie fatte la proposta guarda tutte e quattro', () => {
    const quattro = (ultima) => seduta([60, 12], [60, 12], [60, 12], [60, ultima]);
    expect(tripla([quattro(10)])).toMatchObject({ peso: 60, esito: 'resta', serie: 4 });
    expect(tripla([quattro(12)])).toMatchObject({ peso: 60, esito: 'sali', serie: 5 });
  });

  it('alle serie massime e tutte in cima: sale il peso e si riparte dalle serie previste', () => {
    const p = tripla([seduta([60, 12], [60, 12], [60, 12], [60, 12], [60, 12])]);
    expect(p).toEqual({
      peso: 62.5, ripetizioni: { min: 8, max: 12 }, serie: 3, esito: 'sali',
      motivo: "Tutte le serie in cima alla forbice, anche l'ultima in più (l'ultima volta 12-12-12-12-12 ripetizioni a 60 kg): si sale di 2,5 kg e si riparte da 3 serie"
    });
  });

  it('più serie del massimo fatte a mano: il tetto resta serieMax', () => {
    const sei = seduta(...Array.from({ length: 6 }, () => [60, 12]));
    expect(tripla([sei])).toMatchObject({ peso: 62.5, serie: 3, esito: 'sali' });
  });

  it('una serie in meno del previsto: sotto la forbice, stesso peso e stesse serie', () => {
    expect(tripla([seduta([60, 12], [60, 12])])).toMatchObject({ peso: 60, esito: 'resta', serie: 3 });
  });

  it('tre volte sotto il minimo: scarico, e si riparte dalle serie previste', () => {
    const sotto = seduta([60, 7], [60, 7], [60, 6], [60, 6]);
    const p = tripla([sotto, sotto, sotto]);
    expect(p).toMatchObject({ peso: 52.5, esito: 'scarico', serie: 3 });
  });

  it('senza serieMax sopra le serie previste torna alla doppia, senza serie', () => {
    const storico = [seduta([60, 12], [60, 12], [60, 12])];
    for (const serieMax of [null, 3, 2]) {
      const p = tripla(storico, { serieMax });
      expect(p).toMatchObject({ peso: 62.5, esito: 'sali' });
      expect(p).not.toHaveProperty('serie');
    }
  });

  it('in inglese', () => {
    scegli('en');
    expect(tripla([seduta([60, 12], [60, 12], [60, 12])]).motivo)
      .toBe('Every set at the top of the range (last time 12-12-12 reps at 60 kg): same weight and one more set, 4 in all');
  });
});

describe('progressione a tempo', () => {
  /** A timed session: the seconds of each set, with the ballast */
  const tenuta = (peso, ...secondi) => ({
    data: '2026-12-01',
    serie: secondi.map(secondiEffettivi => ({ pesoEffettivo: peso, repEffettive: 0, secondiEffettivi }))
  });
  const tempo = (storico, altro = {}) =>
    propostaCarico({ storico, serieTarget: 3, secondiTarget: '30-60', incremento: 2.5, regola: 'TEMPO', ...altro });

  it('raggiunto il tempo: la volta dopo 5 secondi in più', () => {
    expect(tempo([tenuta(0, 30, 30, 30)])).toEqual({
      peso: 0, ripetizioni: null, secondi: 35, esito: 'sali',
      motivo: "Tempo raggiunto (l'ultima volta 30 s / 30 s / 30 s): oggi punta a 35 s, 5 s in più"
    });
    expect(tempo([tenuta(0, 45, 45, 45)])).toMatchObject({ peso: 0, secondi: 50, esito: 'sali' });
  });

  it('parte dalla serie più corta: tutte devono aver tenuto il tempo', () => {
    expect(tempo([tenuta(0, 45, 45, 38)])).toMatchObject({ secondi: 43, esito: 'sali' });
  });

  it('il tempo non supera il massimo della forbice', () => {
    expect(tempo([tenuta(0, 57, 58, 58)])).toMatchObject({ peso: 0, secondi: 60, esito: 'sali' });
  });

  it('raggiunto il massimo: un gradino di zavorra e si riparte dal minimo', () => {
    expect(tempo([tenuta(0, 60, 60, 60)])).toEqual({
      peso: 2.5, ripetizioni: null, secondi: 30, esito: 'sali',
      motivo: "Massimo di 60 s raggiunto (l'ultima volta 60 s / 60 s / 60 s): si aggiungono 2,5 kg e si riparte da 30 s"
    });
    expect(tempo([tenuta(5, 61, 60, 62)], { incremento: 2 })).toMatchObject({ peso: 7, secondi: 30 });
  });

  it('con la zavorra il motivo la nomina', () => {
    expect(tempo([tenuta(5, 30, 31, 30)]).motivo)
      .toBe("Tempo raggiunto (l'ultima volta 30 s / 31 s / 30 s con 5 kg): oggi punta a 35 s, 5 s in più");
    scegli('en');
    expect(tempo([tenuta(5, 60, 60, 60)]).motivo)
      .toBe('Longest time of 60 s reached (last time 60 s / 60 s / 60 s with 5 kg): add 2.5 kg and start again from 30 s');
  });

  it('con la zavorra la progressione riparte dal suo carico', () => {
    expect(tempo([tenuta(2.5, 30, 31, 30), tenuta(0, 60, 60, 60)])).toMatchObject({ peso: 2.5, secondi: 35 });
  });

  it('sotto il minimo o con meno serie del previsto: stesso carico, punta al minimo', () => {
    expect(tempo([tenuta(0, 30, 30, 22)])).toMatchObject({ peso: 0, secondi: 30, esito: 'resta' });
    expect(tempo([tenuta(0, 40, 40)])).toMatchObject({ peso: 0, secondi: 30, esito: 'resta' });
  });

  it('tre volte di fila sotto il minimo con zavorra: scarico del 10% e si riparte dal minimo', () => {
    const sotto = tenuta(20, 25, 28, 22);
    const p = tempo([sotto, sotto, sotto], { incremento: 2.5 });
    expect(p).toEqual({
      peso: 17.5, ripetizioni: null, secondi: 30, esito: 'scarico',
      motivo: 'Oggi usa 17,5 kg di zavorra e punta a 30 s. Perché: 3 volte di fila sotto i 30 s con 20 kg.'
    });
    // Also with fewer sets than planned, and the streak must be at the same ballast
    expect(tempo([tenuta(20, 40, 40), tenuta(20, 40, 40), tenuta(20, 40, 40)])).toMatchObject({ esito: 'scarico' });
    scegli('en');
    expect(tempo([sotto, sotto, sotto]).motivo).toBe('Today use 17.5 kg of ballast and aim for 30 s. Why: 3 times in a row under 30 s with 20 kg.');
  });

  it('con un solo gradino di zavorra lo scarico scende a zero, solo per la regola a tempo', () => {
    const sotto = tenuta(2.5, 25, 28, 22);
    const p = tempo([sotto, sotto, sotto], { incremento: 2.5 });
    expect(p).toMatchObject({ peso: 0, secondi: 30, esito: 'scarico', ripetizioni: null });
    expect(p.motivo).toBe('Oggi senza zavorra e punta a 30 s. Perché: 3 volte di fila sotto i 30 s con 2,5 kg.');
    expect(tempo([tenuta(5, 25, 25, 25), tenuta(5, 25, 25, 25), tenuta(5, 25, 25, 25)])).toMatchObject({ peso: 2.5, esito: 'scarico' });
    scegli('en');
    expect(tempo([sotto, sotto, sotto]).motivo).toBe('Today no ballast, aim for 30 s. Why: 3 times in a row under 30 s with 2.5 kg.');
    // The reps' deload keeps its floor of one step
    scegli('it');
    const sottoReps = seduta([2.5, 4], [2.5, 4], [2.5, 4]);
    expect(proposta([sottoReps, sottoReps, sottoReps])).toMatchObject({ peso: 2.5, esito: 'scarico' });
  });

  it('meno di tre volte, o con un altro carico in mezzo: ancora nessuno scarico', () => {
    const sotto = tenuta(20, 25, 28, 22);
    expect(tempo([sotto, sotto])).toMatchObject({ esito: 'resta', peso: 20, secondi: 30 });
    expect(tempo([sotto, sotto, tenuta(15, 25, 25, 25), sotto])).toMatchObject({ esito: 'resta', peso: 20 });
    expect(tempo([sotto, sotto, tenuta(20, 40, 40, 40)])).toMatchObject({ esito: 'resta' });
  });

  it('senza zavorra non c\'è nulla da togliere: resta e punta al minimo', () => {
    const sotto = tenuta(0, 25, 28, 22);
    expect(tempo([sotto, sotto, sotto, sotto])).toMatchObject({ peso: 0, secondi: 30, esito: 'resta' });
  });

  it('un tempo fisso ("45") passa subito al gradino di zavorra', () => {
    expect(tempo([tenuta(0, 45, 46, 45)], { secondiTarget: '45' })).toMatchObject({ peso: 2.5, secondi: 45, esito: 'sali' });
  });

  it('niente da proporre la prima volta, con sedute a ripetizioni o senza tempo previsto', () => {
    expect(tempo([])).toBeNull();
    expect(tempo([seduta([60, 10], [60, 10], [60, 10])])).toBeNull();
    expect(tempo([tenuta(0, 40, 40, 40)], { secondiTarget: null })).toBeNull();
    expect(tempo([tenuta(0, 40, 40, 40)], { secondiTarget: 'a vista' })).toBeNull();
  });

  it('in inglese', () => {
    scegli('en');
    expect(tempo([tenuta(0, 30, 30, 30)]).motivo)
      .toBe('Time reached (last time 30 s / 30 s / 30 s): today aim for 35 s, 5 s more');
  });
});

describe('le regole nell\'editor della scheda', () => {
  const panca = { serieTarget: 3, misura: 'RIPETIZIONI', regolaProgressione: null, serieMax: null };
  const plank = { serieTarget: 3, misura: 'TEMPO', regolaProgressione: null, serieMax: null };

  it('quali regole offre ogni misura: la regola a tempo solo agli esercizi a tempo', () => {
    expect(regolePerMisura('RIPETIZIONI')).toEqual(['DOPPIA', 'LINEARE', 'TRIPLA']);
    expect(regolePerMisura('TEMPO')).toEqual(['DOPPIA', 'TEMPO']);
    expect(regolePerMisura(undefined)).toEqual(['DOPPIA', 'LINEARE', 'TRIPLA']);
  });

  it('conRegola: la tripla parte con due serie in più, DOPPIA toglie la regola e le serie massime', () => {
    expect(conRegola(panca, 'LINEARE')).toMatchObject({ regolaProgressione: 'LINEARE', serieMax: null });
    expect(conRegola(panca, 'TRIPLA')).toMatchObject({ regolaProgressione: 'TRIPLA', serieMax: 5 });
    expect(conRegola(panca, 'TRIPLA', 6)).toMatchObject({ serieMax: 6 });
    const tripla = conRegola(panca, 'TRIPLA', 6);
    expect(conRegola(tripla, 'LINEARE')).toMatchObject({ regolaProgressione: 'LINEARE', serieMax: null });
    expect(conRegola(tripla, 'DOPPIA')).toMatchObject({ regolaProgressione: null, serieMax: null });
    expect(conRegola(tripla, '')).toMatchObject({ regolaProgressione: null, serieMax: null });
  });

  it('conRegola: una regola che la misura non può seguire lascia la voce com\'era', () => {
    expect(conRegola(panca, 'TEMPO')).toBe(panca);
    expect(conRegola(plank, 'TRIPLA')).toBe(plank);
    expect(conRegola(plank, 'TEMPO')).toMatchObject({ regolaProgressione: 'TEMPO' });
  });

  it('conMisura: cambiare misura toglie la regola che non vale più', () => {
    expect(conMisura(conRegola(panca, 'TRIPLA'), 'TEMPO')).toMatchObject({ misura: 'TEMPO', regolaProgressione: null, serieMax: null });
    expect(conMisura(conRegola(plank, 'TEMPO'), 'RIPETIZIONI')).toMatchObject({ misura: 'RIPETIZIONI', regolaProgressione: null });
    expect(conMisura(conRegola(panca, 'LINEARE'), 'RIPETIZIONI')).toMatchObject({ regolaProgressione: 'LINEARE' });
    expect(conMisura(panca, 'TEMPO')).toMatchObject({ misura: 'TEMPO', regolaProgressione: null });
  });

  it('applica a tutti: la regola va a chi può seguirla, il cardio resta fuori', () => {
    const cardio = { serieTarget: 1, misura: 'RIPETIZIONI', cardio: true };
    const voci = [panca, plank, { ...panca, serieTarget: 5 }, cardio];
    const esclusa = v => v.cardio === true;

    expect(applicaRegolaATutte(voci, 'LINEARE', undefined, esclusa).map(v => v.regolaProgressione)).toEqual(['LINEARE', null, 'LINEARE', undefined]);
    expect(applicaRegolaATutte(voci, 'TEMPO', undefined, esclusa).map(v => v.regolaProgressione)).toEqual([null, 'TEMPO', null, undefined]);
    // The triple rule: the chosen maximum, or one above the exercise's own sets
    expect(applicaRegolaATutte(voci, 'TRIPLA', 4, esclusa).map(v => v.serieMax)).toEqual([4, null, 6, undefined]);
    // Back to double for everyone
    const tutte = applicaRegolaATutte(voci, 'LINEARE', undefined, esclusa);
    expect(applicaRegolaATutte(tutte, 'DOPPIA', undefined, esclusa).map(v => v.regolaProgressione)).toEqual([null, null, null, undefined]);
  });

  it('campiRegolaPerInvio: null per la doppia, le serie massime solo per la tripla, niente regole che la misura non segue', () => {
    expect(campiRegolaPerInvio(panca)).toEqual({ regolaProgressione: null, serieMax: null });
    expect(campiRegolaPerInvio({ ...panca, regolaProgressione: 'DOPPIA', serieMax: 5 })).toEqual({ regolaProgressione: null, serieMax: null });
    expect(campiRegolaPerInvio({ ...panca, regolaProgressione: 'LINEARE', serieMax: 5 })).toEqual({ regolaProgressione: 'LINEARE', serieMax: null });
    expect(campiRegolaPerInvio({ ...panca, regolaProgressione: 'TRIPLA', serieMax: '5' })).toEqual({ regolaProgressione: 'TRIPLA', serieMax: 5 });
    expect(campiRegolaPerInvio({ ...plank, regolaProgressione: 'TRIPLA', serieMax: 5 })).toEqual({ regolaProgressione: null, serieMax: null });
    expect(campiRegolaPerInvio({ ...plank, regolaProgressione: 'TEMPO' })).toEqual({ regolaProgressione: 'TEMPO', serieMax: null });
  });

  it('testoRegola: la riga della scheda, in italiano e in inglese, vuota per la doppia', () => {
    expect(testoRegola(panca)).toBe('');
    expect(testoRegola({ ...panca, regolaProgressione: 'LINEARE' })).toBe('Progressione: lineare');
    expect(testoRegola({ ...panca, regolaProgressione: 'TRIPLA', serieMax: 5 })).toBe('Progressione: tripla, fino a 5 serie');
    expect(testoRegola({ ...plank, regolaProgressione: 'TEMPO' })).toBe('Progressione: a tempo');
    scegli('en');
    expect(testoRegola({ ...panca, regolaProgressione: 'TRIPLA', serieMax: 5 })).toBe('Progression: triple, up to 5 sets');
  });
});
