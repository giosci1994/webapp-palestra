import { describe, expect, it } from 'vitest';
import {
  leggiCsv, analizzaFile, normalizzaNome, abbinaEsercizi,
  preparaInvio, dividiInLotti, segnaDuplicati
} from './importazioneCsv.js';

const STRONG = ['Date', 'Workout Name', 'Duration', 'Exercise Name', 'Set Order', 'Weight', 'Reps', 'Distance', 'Seconds', 'Notes', 'Workout Notes', 'RPE'];
const HEVY = ['title', 'start_time', 'end_time', 'description', 'exercise_title', 'superset_id', 'exercise_notes', 'set_index', 'set_type', 'weight_lbs', 'reps', 'distance_miles', 'duration_seconds', 'rpe'];

function cella(valore) {
  const testo = String(valore ?? '');
  return /[",\r\n]/.test(testo) ? `"${testo.replaceAll('"', '""')}"` : testo;
}

function rigaStrong({
  data = '2024-01-31 18:05:00', titolo = 'Push', durata = '45m', esercizio = 'Panca',
  ordine = '1', peso = '80', ripetizioni = '10', distanza = '', secondi = '',
  note = '', noteFinali = 'Chiusura', rpe = ''
} = {}) {
  return [data, titolo, durata, esercizio, ordine, peso, ripetizioni, distanza, secondi, note, noteFinali, rpe].map(cella).join(',');
}

function csvStrong(righe) {
  return [STRONG.join(','), ...righe].join('\r\n');
}

function rigaHevy({
  titolo = 'Sera', inizio = '31 Jan 2024, 18:05', fine = '2024-01-31T18:35:00Z',
  descrizione = 'Descrizione', esercizio = 'Bench Press', superset = 'abc', note = '',
  indice = '0', tipo = 'normal', peso = '100', ripetizioni = '10', distanza = '', secondi = '', rpe = ''
} = {}) {
  return [titolo, inizio, fine, descrizione, esercizio, superset, note, indice, tipo, peso, ripetizioni, distanza, secondi, rpe].map(cella).join(',');
}

const inizioLocale = new Date(2024, 0, 31, 18, 5).toISOString();

describe('leggiCsv', () => {
  it('gestisce BOM, punto e virgola, CRLF, virgolette raddoppiate e a capo nelle celle', () => {
    const risultato = leggiCsv('\uFEFFa;b\r\n1;"primo\r\nsecondo"\r\n2;"dice ""ciao"""\r\n');
    expect(risultato).toEqual([
      { riga: 1, valori: ['a', 'b'] },
      { riga: 2, valori: ['1', 'primo\nsecondo'] },
      { riga: 4, valori: ['2', 'dice "ciao"'] }
    ]);
  });

  it('non scambia separatori fra virgolette per quello del file', () => {
    expect(leggiCsv('a,"b;c"\n1,2')[0].valori).toEqual(['a', 'b;c']);
  });
});

describe('analizzaFile Strong', () => {
  it('legge una seduta, i tipi, i decimali e la numerazione fra blocchi ripetuti', () => {
    const risultato = analizzaFile(csvStrong([
      rigaStrong({ durata: '12h', ordine: 'W', peso: '20,5', secondi: '20', note: 'breve' }),
      rigaStrong({ ordine: '1', distanza: '0,5', secondi: '60' }),
      rigaStrong({ ordine: 'D', secondi: '90', note: 'parziale', rpe: '8,6' }),
      rigaStrong({ ordine: '1' }),
      rigaStrong({ ordine: 'F', rpe: '11' }),
      rigaStrong({ esercizio: 'Squat', ordine: '1' }),
      rigaStrong({ ordine: '1' }),
      rigaStrong({ data: 'non una data', ordine: 'Rest Timer' }),
      rigaStrong({ data: 'non una data', ordine: 'Note' })
    ]));
    expect(risultato.formato).toBe('strong');
    expect(risultato.unitaDaScegliere).toBe(true);
    expect(risultato.errori).toEqual([]);
    expect(risultato.sedute).toHaveLength(1);
    const seduta = risultato.sedute[0];
    expect(seduta).toMatchObject({
      chiave: `${inizioLocale}|Push`, titolo: 'Push', dataInizio: inizioLocale,
      durataMinuti: 600, noteFinali: 'Chiusura'
    });
    expect(seduta.serie.map(s => [s.tipo, s.serieNumero])).toEqual([
      ['RISCALDAMENTO', 1], ['LAVORO', 1], ['DROP', 1], ['LAVORO', 2],
      ['CEDIMENTO', 3], ['LAVORO', 1], ['LAVORO', 4]
    ]);
    expect(seduta.serie[0]).toMatchObject({ pesoEffettivo: 20.5, durataMinuti: null, noteSerie: 'breve\n00:20' });
    expect(seduta.serie[1]).toMatchObject({ distanzaKm: 0.5, durataMinuti: 1, noteSerie: null });
    expect(seduta.serie[2]).toMatchObject({ rpe: 9, durataMinuti: 2, noteSerie: 'parziale\n01:30' });
    expect(seduta.serie[4].rpe).toBeNull();
  });

  it('converte libbre e miglia scelte fuori dal file', () => {
    const { sedute } = analizzaFile(csvStrong([
      rigaStrong({ peso: '100', distanza: '1' })
    ]), { unitaPeso: 'lbs', unitaDistanza: 'miles' });
    expect(sedute[0].serie[0]).toMatchObject({ pesoEffettivo: 45.36, distanzaKm: 1.609 });
  });

  it('isola date impossibili o future e numeri ambigui con la riga fisica', () => {
    const risultato = analizzaFile(csvStrong([
      rigaStrong(),
      rigaStrong({ data: '2024-02-31 18:05:00' }),
      rigaStrong({ data: '2099-01-31 18:05:00' }),
      rigaStrong({ peso: '1.234,5' })
    ]));
    expect(risultato.sedute).toHaveLength(1);
    expect(risultato.sedute[0].serie).toHaveLength(1);
    expect(risultato.errori).toEqual([
      { riga: 3, codice: 'dataNonValida' },
      { riga: 4, codice: 'dataFutura' },
      { riga: 5, codice: 'numeroNonValido' }
    ]);
  });

  it('lascia fuori una seduta con troppe serie', () => {
    const risultato = analizzaFile(csvStrong(Array.from({ length: 301 }, () => rigaStrong())));
    expect(risultato.sedute).toEqual([]);
    expect(risultato.errori).toEqual([{ riga: 2, codice: 'troppeSerie' }]);
  });

  it('riconosce un formato sconosciuto senza inventare sedute', () => {
    expect(analizzaFile('a,b\n1,2')).toEqual({ formato: null, unitaDaScegliere: false, sedute: [], errori: [] });
  });
});

describe('analizzaFile Hevy', () => {
  it('accetta mesi inglesi e italiani e ISO, conversioni, tipi e superset', () => {
    const testo = [HEVY.join(','),
      rigaHevy({ distanza: '1', secondi: '60', rpe: '7.6' }),
      rigaHevy({ inizio: '31 gennaio 2024, 18:05', tipo: 'dropset', peso: '50' }),
      rigaHevy({ esercizio: 'Squat', superset: 'xyz', tipo: 'warmup', peso: '40' }),
      rigaHevy({ esercizio: 'Squat', superset: 'xyz', tipo: 'failure', peso: '90' })
    ].join('\n');
    const risultato = analizzaFile(testo);
    expect(risultato.formato).toBe('hevy');
    expect(risultato.unitaDaScegliere).toBe(false);
    expect(risultato.errori).toEqual([]);
    expect(risultato.sedute).toHaveLength(1);
    const seduta = risultato.sedute[0];
    expect(seduta).toMatchObject({ dataInizio: inizioLocale, durataMinuti: 90, noteFinali: 'Descrizione' });
    expect(seduta.serie[0]).toMatchObject({ pesoEffettivo: 45.36, distanzaKm: 1.609, rpe: 8, durataMinuti: 1 });
    expect(seduta.serie.map(s => [s.tipo, s.serieNumero, s.gruppo])).toEqual([
      ['LAVORO', 1, 1], ['DROP', 1, 1], ['RISCALDAMENTO', 1, 2], ['CEDIMENTO', 1, 2]
    ]);
  });
});

describe('analizzaFile FitNotes', () => {
  it('raggruppa per giorno a mezzogiorno e legge unita e tempi', () => {
    const testo = '\uFEFFDate;Exercise;Category;Weight (lbs);Reps;Distance;Distance Unit;Time;Comment\r\n' +
      '2024-01-31;Panca;Petto;100;10;1;mi;0:01:30;parziale\r\n' +
      '2024-01-31;Squat;Gambe;80,5;5;;;0:00:20;breve';
    const risultato = analizzaFile(testo);
    expect(risultato.formato).toBe('fitnotes');
    expect(risultato.errori).toEqual([]);
    expect(risultato.sedute).toHaveLength(1);
    const seduta = risultato.sedute[0];
    expect(seduta).toMatchObject({
      titolo: null, dataInizio: new Date(2024, 0, 31, 12).toISOString(),
      durataMinuti: null, noteFinali: null, chiave: `${new Date(2024, 0, 31, 12).toISOString()}|`
    });
    expect(seduta.serie[0]).toMatchObject({ pesoEffettivo: 45.36, distanzaKm: 1.609, durataMinuti: 2, noteSerie: 'parziale\n01:30' });
    expect(seduta.serie[1]).toMatchObject({ pesoEffettivo: 36.51, durataMinuti: null, noteSerie: 'breve\n00:20' });
  });

  it('accetta anche Weight (kg) senza colonna Weight Unit', () => {
    const testo = 'Date,Exercise,Category,Weight (kg),Reps,Distance,Distance Unit,Time\n2024-01-31,Panca,Petto,60,10,0,km,';
    const { sedute, errori } = analizzaFile(testo);
    expect(errori).toEqual([]);
    expect(sedute[0].serie[0].pesoEffettivo).toBe(60);
  });
});

describe('abbinamento esercizi', () => {
  it('normalizza spazi, maiuscole e accenti', () => {
    expect(normalizzaNome('  PÀNCA\t  Piana ')).toBe('panca piana');
  });

  it('sceglie solo una corrispondenza esatta unica e suggerisce nomi simili', () => {
    const catalogo = [
      { id: 1, nome: 'Barbell Bench Press', nomeIt: 'Panca piana' },
      { id: 2, nome: 'Back Squat', nomeIt: 'Squat' },
      { id: 3, nome: 'Bench Press', nomeIt: null },
      { id: 4, nome: 'Barbell Row', nomeIt: null },
      { id: 5, nome: 'Bench Dip', nomeIt: null },
      { id: 6, nome: 'Press', nomeIt: null }
    ];
    const risultato = abbinaEsercizi([' pànca  piana ', 'Bench Press (Barbell)'], catalogo);
    expect(risultato.get(' pànca  piana ')).toEqual({ id: 1, suggerimenti: [] });
    const simile = risultato.get('Bench Press (Barbell)');
    expect(simile.id).toBeNull();
    expect(simile.suggerimenti[0]).toBe(catalogo[0]);
    expect(simile.suggerimenti.length).toBeLessThanOrEqual(5);
  });

  it('non sceglie automaticamente fra due corrispondenze esatte', () => {
    const catalogo = [{ id: 1, nome: 'Panca', nomeIt: null }, { id: 2, nome: 'Panca', nomeIt: null }];
    expect(abbinaEsercizi(['Panca'], catalogo).get('Panca').id).toBeNull();
  });
});

function sedutaManuale(chiave, serie) {
  return { chiave, titolo: chiave, dataInizio: inizioLocale, durataMinuti: 45, noteFinali: null, serie };
}

function serieManuale(nomeEsercizio, serieNumero = 1, tipo = 'LAVORO') {
  return { nomeEsercizio, serieNumero, tipo, pesoEffettivo: 10, repEffettive: 5, rpe: null, distanzaKm: null, durataMinuti: null, noteSerie: null, gruppo: null };
}

describe('preparazione invio', () => {
  it('sostituisce i nomi con gli id, esclude i null e rinumera gli esercizi uniti', () => {
    const origine = [sedutaManuale('a', [
      serieManuale('A'), serieManuale('B'), serieManuale('A', 1, 'RISCALDAMENTO'), serieManuale('C')
    ]), sedutaManuale('vuota', [serieManuale('C')])];
    const risultato = preparaInvio(origine, new Map([['A', 7], ['B', 7], ['C', null]]));
    expect(risultato).toHaveLength(1);
    expect(risultato[0].serie.map(s => [s.esercizioId, s.serieNumero, s.tipo])).toEqual([
      [7, 1, 'LAVORO'], [7, 2, 'LAVORO'], [7, 1, 'RISCALDAMENTO']
    ]);
    expect(risultato[0].serie.every(s => !('nomeEsercizio' in s))).toBe(true);
    expect(origine[0].serie).toHaveLength(4);
    expect(origine[0].serie[0].esercizioId).toBeUndefined();
  });

  it('divide in lotti per numero, bytes ed esclude le sedute oltre 300 serie', () => {
    const piccole = Array.from({ length: 26 }, (_, i) => sedutaManuale(String(i), [serieManuale('A')]));
    const enorme = sedutaManuale('grande', Array.from({ length: 301 }, () => serieManuale('A')));
    const lotti = dividiInLotti([...piccole, enorme], 25);
    expect(lotti.map(l => l.length)).toEqual([25, 1]);

    const pesanti = ['a', 'b'].map(chiave => ({ ...sedutaManuale(chiave, [serieManuale('A')]), noteFinali: 'x'.repeat(450 * 1024) }));
    expect(dividiInLotti(pesanti, 25)).toHaveLength(2);
  });
});

describe('segnaDuplicati', () => {
  it('confronta al minuto il server e le sedute precedenti senza mutare gli originali', () => {
    const sedute = ['2024-01-31T17:05:00.000Z', '2024-01-31T17:05:59.000Z', '2024-01-31T17:06:00.000Z', '2024-01-31T17:07:00.000Z']
      .map((dataInizio, i) => ({ ...sedutaManuale(String(i), [serieManuale('A')]), dataInizio }));
    const risultato = segnaDuplicati(sedute, ['2024-01-31T17:06:10.000Z']);
    expect(risultato.map(s => s.duplicata)).toEqual([false, true, true, false]);
    expect(sedute[0].duplicata).toBeUndefined();
  });
});
