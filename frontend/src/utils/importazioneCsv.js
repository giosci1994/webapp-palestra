const MASSIMO_TESTO = 1000;
const MASSIMO_DURATA_SEDUTA = 600;
const MASSIMO_SERIE = 300;
const MASSIMO_BYTES_LOTTO = 800 * 1024;

const INTESTAZIONI = {
  strong: ['date', 'workout name', 'duration', 'exercise name', 'set order', 'weight', 'reps', 'distance', 'seconds', 'notes', 'workout notes', 'rpe'],
  hevy: ['title', 'start_time', 'end_time', 'description', 'exercise_title', 'superset_id', 'exercise_notes', 'set_index', 'set_type', 'reps', 'duration_seconds', 'rpe'],
  fitnotes: ['date', 'exercise', 'category', 'reps', 'distance', 'distance unit', 'time']
};

const MESI = {
  jan: 1, january: 1, gen: 1, gennaio: 1,
  feb: 2, february: 2, febbraio: 2,
  mar: 3, march: 3, marzo: 3,
  apr: 4, april: 4, aprile: 4,
  may: 5, mag: 5, maggio: 5,
  jun: 6, june: 6, giu: 6, giugno: 6,
  jul: 7, july: 7, lug: 7, luglio: 7,
  aug: 8, august: 8, ago: 8, agosto: 8,
  sep: 9, sept: 9, september: 9, set: 9, sett: 9, settembre: 9,
  oct: 10, october: 10, ott: 10, ottobre: 10,
  nov: 11, november: 11, novembre: 11,
  dec: 12, december: 12, dic: 12, dicembre: 12
};

class ErroreRiga extends Error {
  constructor(codice) {
    super(codice);
    this.codice = codice;
  }
}

function errore(codice) {
  throw new ErroreRiga(codice);
}

function limitaTesto(valore) {
  if (valore == null || valore === '') return null;
  return String(valore).slice(0, MASSIMO_TESTO);
}

function nomeObbligatorio(valore) {
  return limitaTesto(String(valore ?? '').trim()) ?? errore('esercizioMancante');
}

function separatoreDellaPrimaRiga(testo) {
  let virgole = 0;
  let puntiEVirgola = 0;
  let virgolette = false;
  for (let i = 0; i < testo.length; i++) {
    const c = testo[i];
    if (c === '"') {
      if (virgolette && testo[i + 1] === '"') i++;
      else virgolette = !virgolette;
    } else if (!virgolette && (c === '\n' || c === '\r')) {
      break;
    } else if (!virgolette && c === ',') {
      virgole++;
    } else if (!virgolette && c === ';') {
      puntiEVirgola++;
    }
  }
  return puntiEVirgola > virgole ? ';' : ',';
}

/** Returns records with their physical starting line in the source file. */
export function leggiCsv(testo) {
  const sorgente = String(testo ?? '').replace(/^\uFEFF/, '');
  if (!sorgente) return [];
  const separatore = separatoreDellaPrimaRiga(sorgente);
  const record = [];
  let valori = [];
  let valore = '';
  let riga = 1;
  let inizioRecord = 1;
  let fraVirgolette = false;

  const chiudiRiga = () => {
    valori.push(valore);
    record.push({ riga: inizioRecord, valori });
    valori = [];
    valore = '';
  };

  for (let i = 0; i < sorgente.length; i++) {
    const c = sorgente[i];
    if (fraVirgolette) {
      if (c === '"' && sorgente[i + 1] === '"') {
        valore += '"';
        i++;
      } else if (c === '"') {
        fraVirgolette = false;
      } else if (c === '\r' || c === '\n') {
        if (c === '\r' && sorgente[i + 1] === '\n') i++;
        valore += '\n';
        riga++;
      } else {
        valore += c;
      }
    } else if (c === '"' && valore === '') {
      fraVirgolette = true;
    } else if (c === separatore) {
      valori.push(valore);
      valore = '';
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && sorgente[i + 1] === '\n') i++;
      chiudiRiga();
      riga++;
      inizioRecord = riga;
    } else {
      valore += c;
    }
  }
  if (valore !== '' || valori.length > 0 || !/[\r\n]$/.test(sorgente)) chiudiRiga();
  return record;
}

function numero(valore) {
  const testo = String(valore ?? '').trim();
  if (!testo) return null;
  if (!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(testo)) errore('numeroNonValido');
  const risultato = Number(testo.replace(',', '.'));
  if (!Number.isFinite(risultato)) errore('numeroNonValido');
  return risultato;
}

function arrotonda(valore, decimali) {
  if (valore == null) return null;
  const fattore = 10 ** decimali;
  return Math.round((valore + Number.EPSILON) * fattore) / fattore;
}

function pesoInKg(valore, unita) {
  const n = numero(valore);
  if (n == null) return null;
  const u = String(unita ?? 'kg').trim().toLowerCase();
  if (['kg', 'kgs'].includes(u)) return arrotonda(n, 2);
  if (['lb', 'lbs'].includes(u)) return arrotonda(n * 0.45359237, 2);
  errore('numeroNonValido');
}

function distanzaInKm(valore, unita) {
  const n = numero(valore);
  if (!n) return null; // Strong writes 0 for exercises without a distance
  const u = String(unita ?? 'km').trim().toLowerCase();
  if (['km', 'kms', 'chilometro', 'chilometri', 'kilometer', 'kilometers'].includes(u)) return arrotonda(n, 3);
  if (['m', 'metri', 'meter', 'meters'].includes(u)) return arrotonda(n / 1000, 3);
  if (['mi', 'mile', 'miles', 'miglia'].includes(u)) return arrotonda(n * 1.609344, 3);
  errore('numeroNonValido');
}

function rpeValido(valore) {
  const n = numero(valore);
  if (n == null) return null;
  const intero = Math.round(n);
  return intero >= 1 && intero <= 10 ? intero : null;
}

function dataLocale(anno, mese, giorno, ora, minuto, secondo, millisecondi) {
  const data = new Date(0);
  data.setFullYear(anno, mese - 1, giorno);
  data.setHours(ora, minuto, secondo, millisecondi);
  if (data.getFullYear() !== anno || data.getMonth() !== mese - 1 || data.getDate() !== giorno ||
      data.getHours() !== ora || data.getMinutes() !== minuto || data.getSeconds() !== secondo) {
    errore('dataNonValida');
  }
  return data;
}

function dataUtc(anno, mese, giorno, ora, minuto, secondo, millisecondi, scostamento) {
  const data = new Date(0);
  data.setUTCFullYear(anno, mese - 1, giorno);
  data.setUTCHours(ora, minuto, secondo, millisecondi);
  if (data.getUTCFullYear() !== anno || data.getUTCMonth() !== mese - 1 || data.getUTCDate() !== giorno ||
      data.getUTCHours() !== ora || data.getUTCMinutes() !== minuto || data.getUTCSeconds() !== secondo) {
    errore('dataNonValida');
  }
  return new Date(data.getTime() - scostamento * 60000);
}

function leggiDataIso(valore) {
  const testo = String(valore ?? '').trim();
  const parti = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(?:\s*(Z)|([+-])(\d{2}):?(\d{2}))?)?$/i.exec(testo);
  if (!parti) return null;
  const [, a, m, g, h = '0', min = '0', sec = '0', ms = '', z, segno, oreFuso, minutiFuso] = parti;
  const componenti = [a, m, g, h, min, sec].map(Number);
  if (componenti[4] > 59 || componenti[5] > 59 || Number(minutiFuso ?? 0) > 59) return null;
  const millisecondi = Number(ms.padEnd(3, '0') || 0);
  if (!z && !segno) return dataLocale(...componenti, millisecondi);
  let scostamento = Number(oreFuso ?? 0) * 60 + Number(minutiFuso ?? 0);
  if (segno === '-') scostamento = -scostamento;
  return dataUtc(...componenti, millisecondi, scostamento);
}

function controllaFutura(data) {
  if (data.getTime() > Date.now()) errore('dataFutura');
  return data;
}

function leggiDataStrong(valore) {
  const data = leggiDataIso(valore);
  if (!data) errore('dataNonValida');
  return controllaFutura(data);
}

function leggiDataHevy(valore) {
  const iso = leggiDataIso(valore);
  if (iso) return controllaFutura(iso);
  const parti = /^(\d{1,2})\s+([\p{L}]+)\s+(\d{4})(?:,|\s)\s*(\d{1,2}):(\d{2})(?::(\d{2}))?$/u.exec(String(valore ?? '').trim());
  const mese = parti ? MESI[parti[2].toLowerCase()] : null;
  if (!parti || !mese || Number(parti[4]) > 23 || Number(parti[5]) > 59 || Number(parti[6] ?? 0) > 59) {
    errore('dataNonValida');
  }
  return controllaFutura(dataLocale(Number(parti[3]), mese, Number(parti[1]), Number(parti[4]), Number(parti[5]), Number(parti[6] ?? 0), 0));
}

function leggiDataFitNotes(valore) {
  const parti = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(valore ?? '').trim());
  if (!parti) errore('dataNonValida');
  const giorno = [Number(parti[1]), Number(parti[2]), Number(parti[3])];
  const mezzogiorno = dataLocale(...giorno, 12, 0, 0, 0);
  // Today's workout imported before noon: midnight, which is never in the future
  return mezzogiorno.getTime() <= Date.now() ? mezzogiorno : controllaFutura(dataLocale(...giorno, 0, 0, 0, 0));
}

function durataSeduta(minuti) {
  if (minuti == null || minuti === 0) return null;
  if (minuti < 0 || !Number.isFinite(minuti)) errore('numeroNonValido');
  return Math.min(MASSIMO_DURATA_SEDUTA, Math.max(1, Math.round(minuti)));
}

function durataStrong(valore) {
  const testo = String(valore ?? '').trim();
  if (!testo) return null;
  const parti = /^(?:(\d+)\s*h)?(?:\s*(\d+)\s*m)?(?:\s*(\d+)\s*s)?$/i.exec(testo);
  if (!parti || (!parti[1] && !parti[2] && !parti[3])) errore('numeroNonValido');
  return durataSeduta(Number(parti[1] ?? 0) * 60 + Number(parti[2] ?? 0) + Number(parti[3] ?? 0) / 60);
}

function durataHevy(inizio, fine) {
  if (fine == null) return null;
  const differenza = fine.getTime() - inizio.getTime();
  if (differenza < 0) errore('dataNonValida');
  return durataSeduta(Math.round(differenza / 60000));
}

function secondiFitNotes(valore) {
  const testo = String(valore ?? '').trim();
  if (!testo) return null;
  const parti = /^(\d+):([0-5]\d):([0-5]\d)$/.exec(testo);
  if (!parti) errore('numeroNonValido');
  return Number(parti[1]) * 3600 + Number(parti[2]) * 60 + Number(parti[3]);
}

function datiDurataSerie(secondi, note) {
  if (secondi == null) return { durataMinuti: null, noteSerie: limitaTesto(note) };
  if (secondi < 0) errore('numeroNonValido');
  const durataMinuti = secondi < 30 ? null : Math.round(secondi / 60);
  let noteSerie = limitaTesto(note);
  if (secondi % 60 !== 0) {
    const arrotondati = Math.round(secondi);
    const minuti = String(Math.floor(arrotondati / 60)).padStart(2, '0');
    const resto = String(arrotondati % 60).padStart(2, '0');
    noteSerie = limitaTesto([noteSerie, `${minuti}:${resto}`].filter(Boolean).join('\n'));
  }
  return { durataMinuti, noteSerie };
}

function riconosciFormato(valori) {
  const presenti = new Set(valori.map(v => String(v).trim().toLowerCase()));
  const ciSono = nomi => nomi.every(n => presenti.has(n));
  if (ciSono(INTESTAZIONI.strong)) return 'strong';
  if (ciSono(INTESTAZIONI.hevy) &&
      (presenti.has('weight_kg') || presenti.has('weight_lbs')) &&
      (presenti.has('distance_km') || presenti.has('distance_miles'))) return 'hevy';
  const pesoUnita = presenti.has('weight') && presenti.has('weight unit');
  const pesoNellIntestazione = presenti.has('weight (kg)') || presenti.has('weight (lbs)');
  if (ciSono(INTESTAZIONI.fitnotes) && (pesoUnita || pesoNellIntestazione)) return 'fitnotes';
  return null;
}

function oggettoRiga(record) {
  const intestazioni = record[0].valori;
  return record.slice(1).map(r => ({
    riga: r.riga,
    dati: Object.fromEntries(intestazioni.map((h, i) => [String(h).trim().toLowerCase(), r.valori[i] ?? '']))
  }));
}

function chiaveSeduta(dataInizio, titolo) {
  return `${dataInizio}|${titolo ?? ''}`;
}

function sedutaPer(contesto, inizio, titolo, durataMinuti, noteFinali, riga) {
  const dataInizio = inizio.toISOString();
  const titoloLimitato = limitaTesto(titolo);
  const chiave = chiaveSeduta(dataInizio, titoloLimitato);
  let seduta = contesto.perChiave.get(chiave);
  if (!seduta) {
    seduta = { chiave, titolo: titoloLimitato, dataInizio, durataMinuti, noteFinali: limitaTesto(noteFinali), serie: [] };
    contesto.perChiave.set(chiave, seduta);
    contesto.sedute.push(seduta);
    contesto.righe.set(chiave, riga);
    contesto.gruppi.set(chiave, new Map());
  } else {
    if (seduta.durataMinuti == null && durataMinuti != null) seduta.durataMinuti = durataMinuti;
    if (seduta.noteFinali == null && noteFinali) seduta.noteFinali = limitaTesto(noteFinali);
  }
  return seduta;
}

function tipoStrong(valore) {
  const tipo = String(valore ?? '').trim().toLowerCase();
  if (tipo === 'w') return 'RISCALDAMENTO';
  if (tipo === 'd') return 'DROP';
  if (tipo === 'f') return 'CEDIMENTO';
  return 'LAVORO';
}

function tipoHevy(valore) {
  return ({ normal: 'LAVORO', warmup: 'RISCALDAMENTO', dropset: 'DROP', failure: 'CEDIMENTO' })[String(valore ?? '').trim().toLowerCase()] || 'LAVORO';
}

function analizzaStrong(r, contesto, opzioni) {
  const d = r.dati;
  const ordine = String(d['set order'] ?? '').trim().toLowerCase();
  if (ordine === 'rest timer' || ordine === 'note') return;
  const inizio = leggiDataStrong(d.date);
  const durata = durataStrong(d.duration);
  const peso = pesoInKg(d.weight, opzioni.unitaPeso);
  const ripetizioni = numero(d.reps);
  const distanza = distanzaInKm(d.distance, opzioni.unitaDistanza);
  const secondi = numero(d.seconds);
  const rpe = rpeValido(d.rpe);
  const seduta = sedutaPer(contesto, inizio, d['workout name'], durata, d['workout notes'], r.riga);
  seduta.serie.push({
    nomeEsercizio: nomeObbligatorio(d['exercise name']),
    serieNumero: 0,
    tipo: tipoStrong(ordine),
    pesoEffettivo: peso,
    repEffettive: ripetizioni,
    rpe,
    distanzaKm: distanza,
    ...datiDurataSerie(secondi, d.notes),
    gruppo: null
  });
}

function analizzaHevy(r, contesto) {
  const d = r.dati;
  const inizio = leggiDataHevy(d.start_time);
  const fine = String(d.end_time ?? '').trim() ? leggiDataHevy(d.end_time) : null;
  const durata = durataHevy(inizio, fine);
  const inLbs = !String(d.weight_kg ?? '').trim() && String(d.weight_lbs ?? '').trim();
  const inMiglia = !String(d.distance_km ?? '').trim() && String(d.distance_miles ?? '').trim();
  const peso = pesoInKg(inLbs ? d.weight_lbs : d.weight_kg, inLbs ? 'lbs' : 'kg');
  const ripetizioni = numero(d.reps);
  const distanza = distanzaInKm(inMiglia ? d.distance_miles : d.distance_km, inMiglia ? 'miles' : 'km');
  const secondi = numero(d.duration_seconds);
  const rpe = rpeValido(d.rpe);
  const seduta = sedutaPer(contesto, inizio, d.title, durata, d.description, r.riga);
  const gruppi = contesto.gruppi.get(seduta.chiave);
  const idGruppo = String(d.superset_id ?? '').trim();
  let gruppo = null;
  if (idGruppo) {
    if (!gruppi.has(idGruppo)) gruppi.set(idGruppo, gruppi.size + 1);
    gruppo = gruppi.get(idGruppo);
  }
  seduta.serie.push({
    nomeEsercizio: nomeObbligatorio(d.exercise_title),
    serieNumero: 0,
    tipo: tipoHevy(d.set_type),
    pesoEffettivo: peso,
    repEffettive: ripetizioni,
    rpe,
    distanzaKm: distanza,
    ...datiDurataSerie(secondi, d.exercise_notes),
    gruppo
  });
}

function analizzaFitNotes(r, contesto, opzioni, intestazioni) {
  const d = r.dati;
  const inizio = leggiDataFitNotes(d.date);
  const colonnaPeso = intestazioni.has('weight (kg)') ? 'weight (kg)' : intestazioni.has('weight (lbs)') ? 'weight (lbs)' : 'weight';
  const unitaPeso = colonnaPeso === 'weight (kg)' ? 'kg' : colonnaPeso === 'weight (lbs)' ? 'lbs' : d['weight unit'] || opzioni.unitaPeso;
  const peso = pesoInKg(d[colonnaPeso], unitaPeso);
  const ripetizioni = numero(d.reps);
  const distanza = distanzaInKm(d.distance, d['distance unit'] || opzioni.unitaDistanza);
  const secondi = secondiFitNotes(d.time);
  const seduta = sedutaPer(contesto, inizio, null, null, null, r.riga);
  seduta.serie.push({
    nomeEsercizio: nomeObbligatorio(d.exercise),
    serieNumero: 0,
    tipo: 'LAVORO',
    pesoEffettivo: peso,
    repEffettive: ripetizioni,
    rpe: null,
    distanzaKm: distanza,
    ...datiDurataSerie(secondi, d.comment),
    gruppo: null
  });
}

function identitaEsercizio(serie) {
  return serie.esercizioId != null ? `id:${serie.esercizioId}` : `nome:${normalizzaNome(serie.nomeEsercizio)}`;
}

function numeraSerie(seduta) {
  const lavoro = new Map();
  const riscaldamento = new Map();
  const serie = seduta.serie.map(s => {
    const chiave = identitaEsercizio(s);
    if (s.tipo === 'RISCALDAMENTO') {
      const n = (riscaldamento.get(chiave) ?? 0) + 1;
      riscaldamento.set(chiave, n);
      return { ...s, serieNumero: n };
    }
    // A drop set carries the number of the work set it follows
    if (s.tipo === 'DROP') return { ...s, serieNumero: lavoro.get(chiave) ?? 1 };
    const n = (lavoro.get(chiave) ?? 0) + 1;
    lavoro.set(chiave, n);
    return { ...s, serieNumero: n };
  });
  return { ...seduta, serie };
}

/** Parses one of the supported exports without changing the caller's data. */
export function analizzaFile(testo, { unitaPeso = 'kg', unitaDistanza = 'km' } = {}) {
  const record = leggiCsv(testo);
  const vuoto = { formato: null, unitaDaScegliere: false, sedute: [], errori: [] };
  if (record.length === 0) return vuoto;
  const formato = riconosciFormato(record[0].valori);
  if (!formato) return vuoto;
  const intestazioni = new Set(record[0].valori.map(v => String(v).trim().toLowerCase()));
  const contesto = { sedute: [], perChiave: new Map(), righe: new Map(), gruppi: new Map(), errori: [] };
  const opzioni = { unitaPeso, unitaDistanza };

  for (const r of oggettoRiga(record)) {
    if (Object.values(r.dati).every(v => String(v).trim() === '')) continue;
    try {
      if (formato === 'strong') analizzaStrong(r, contesto, opzioni);
      else if (formato === 'hevy') analizzaHevy(r, contesto);
      else analizzaFitNotes(r, contesto, opzioni, intestazioni);
    } catch (e) {
      if (!(e instanceof ErroreRiga)) throw e;
      contesto.errori.push({ riga: r.riga, codice: e.codice });
    }
  }

  const sedute = [];
  for (const seduta of contesto.sedute) {
    if (seduta.serie.length > MASSIMO_SERIE) {
      contesto.errori.push({ riga: contesto.righe.get(seduta.chiave), codice: 'troppeSerie' });
    } else if (seduta.serie.length > 0) {
      sedute.push(numeraSerie(seduta));
    }
  }
  return { formato, unitaDaScegliere: formato === 'strong', sedute, errori: contesto.errori };
}

/** Case-, accent- and whitespace-insensitive exercise name. */
export function normalizzaNome(nome) {
  return String(nome ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function parole(nome) {
  return new Set(normalizzaNome(nome).split(/[^a-z0-9]+/).filter(Boolean));
}

/** Exact matches are automatic; word-overlap matches are suggestions only. */
export function abbinaEsercizi(nomi, catalogo) {
  const risultato = new Map();
  const voci = catalogo.map((voce, posizione) => ({
    voce,
    posizione,
    nomi: [normalizzaNome(voce.nome), normalizzaNome(voce.nomeIt)].filter(Boolean),
    parole: new Set([...parole(voce.nome), ...parole(voce.nomeIt)])
  }));
  for (const nome of nomi) {
    const normalizzato = normalizzaNome(nome);
    const trovati = new Map();
    for (const { voce, nomi: nomiVoce } of voci) {
      if (nomiVoce.includes(normalizzato) && typeof voce.id === 'number') trovati.set(voce.id, voce);
    }
    if (trovati.size === 1) {
      risultato.set(nome, { id: [...trovati.keys()][0], suggerimenti: [] });
      continue;
    }
    const cercate = parole(nome);
    const suggerimenti = voci.map(v => ({
      ...v,
      punteggio: [...cercate].filter(p => v.parole.has(p)).length
    })).filter(v => v.punteggio > 0)
      .sort((a, b) => b.punteggio - a.punteggio || a.parole.size - b.parole.size || a.posizione - b.posizione)
      .slice(0, 5).map(v => v.voce);
    risultato.set(nome, { id: null, suggerimenti });
  }
  return risultato;
}

/** Maps chosen catalog IDs onto sets and renumbers merged exercises. */
export function preparaInvio(sedute, scelte) {
  const risultato = [];
  for (const seduta of sedute) {
    const serie = [];
    for (const s of seduta.serie) {
      const esercizioId = scelte.get(s.nomeEsercizio) ?? null;
      if (esercizioId == null) continue;
      const copia = { ...s, esercizioId };
      delete copia.nomeEsercizio;
      serie.push(copia);
    }
    if (serie.length > 0) risultato.push(numeraSerie({ ...seduta, serie }));
  }
  return risultato;
}

function bytesJson(valore) {
  return new TextEncoder().encode(JSON.stringify(valore)).length;
}

/** Splits sessions without splitting a session itself. Oversized sessions are omitted. */
export function dividiInLotti(sedute, massimoSedute = 25) {
  const lotti = [];
  let corrente = [];
  let bytes = 2;
  for (const seduta of sedute) {
    if (!Array.isArray(seduta.serie) || seduta.serie.length === 0 || seduta.serie.length > MASSIMO_SERIE) continue;
    const bytesSeduta = bytesJson(seduta);
    const extra = corrente.length > 0 ? 1 : 0;
    if (corrente.length > 0 && (corrente.length >= massimoSedute || bytes + extra + bytesSeduta > MASSIMO_BYTES_LOTTO)) {
      lotti.push(corrente);
      corrente = [];
      bytes = 2;
    }
    corrente.push(seduta);
    bytes += (corrente.length > 1 ? 1 : 0) + bytesSeduta;
  }
  if (corrente.length > 0) lotti.push(corrente);
  return lotti;
}

function minutoIso(valore) {
  let data;
  try {
    data = leggiDataIso(valore);
  } catch {
    return null;
  }
  return data ? Math.floor(data.getTime() / 60000) : null;
}

/** Marks matches with server starts and earlier sessions in the same list. */
export function segnaDuplicati(sedute, inizi) {
  const visti = new Set(inizi.map(minutoIso).filter(v => v != null));
  return sedute.map(seduta => {
    const minuto = minutoIso(seduta.dataInizio);
    const duplicata = minuto != null && visti.has(minuto);
    if (minuto != null) visti.add(minuto);
    return { ...seduta, duplicata };
  });
}
