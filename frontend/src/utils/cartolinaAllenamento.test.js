import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  modelloCartolina, dettagliDisponibili, righeCartolina, disegnaCartolina, pngDaCanvas,
  condividiOScarica, scaricaPng, puoCondividereFile, nomeFileCartolina, recordDellaSessione,
  coloriCartolina, aCapo, taglia, datiDalRiepilogo, chiaveCartolina, gruppiDaSerie, serieMigliore,
  adattaListe, matriceQr, indirizzoApp, inOrdineDiEsecuzione, DETTAGLI, FORMATI, COLORI_SU_FOTO, REVOCA_DOPO_MS
} from './cartolinaAllenamento.js';
import { traduci, scegli } from '../i18n/index.js';

const t = traduci;

/** A workout as the summary has it, with fields that must never reach the card */
const datiCompleti = () => ({
  titolo: 'Push A',
  inizio: '2026-12-08T17:30:00.000Z',
  durataMinuti: 65,
  volumeKg: 12450.4,
  serie: 18,
  esercizi: [
    { esercizio: { id: 11, nome: 'Bench Press', nomeIt: 'Panca piana', tipoCarico: 'NORMALE' },
      serie: [
        { tipo: 'RISCALDAMENTO', pesoEffettivo: 120, repEffettive: 1 },
        { tipo: 'LAVORO', pesoEffettivo: 80, repEffettive: 8, rpe: 8, noteSerie: 'nota privata' },
        { tipo: 'LAVORO', pesoEffettivo: 80, repEffettive: 10 },
        { tipo: 'DROP', pesoEffettivo: 90, repEffettive: 5 }
      ] },
    { esercizio: { id: 12, nome: 'Dips', nomeIt: 'Dip', tipoCarico: 'CORPO_LIBERO' },
      serie: [{ tipo: 'LAVORO', pesoEffettivo: 0, repEffettive: 12 }] }
  ],
  record: [
    { id: 7, utenteId: 3, esercizioId: 11, dataRecord: '2026-12-08T18:35:00.000Z', pesoMaxRaggiunto: 100,
      esercizio: { id: 11, nome: 'Bench Press', nomeIt: 'Panca piana', tipoCarico: 'STANDARD' } },
    { id: 8, utenteId: 3, esercizioId: 12, pesoMaxRaggiunto: 20,
      esercizio: { id: 12, nome: 'Dips', nomeIt: 'Dip', tipoCarico: 'CORPO_LIBERO' } }
  ],
  // never on the card
  noteFinali: 'nota privata', pesoKg: 82, email: 'a@b.c', utenteId: 3, id: 99, foto: 'x.jpg'
});

/** A 2D context that records what is drawn; text is 20 px per character */
function ctxFinto() {
  const testi = [];
  const ctx = {
    testi,
    rettangoli: 0,
    immagini: [],
    font: '', fillStyle: '', textAlign: 'left', textBaseline: '', globalAlpha: 1,
    measureText: s => ({ width: String(s).length * 20 }),
    fillText: (s, x, y) => testi.push({ s, x, y, fillStyle: ctx.fillStyle }),
    fillRect: () => { ctx.rettangoli++; },
    drawImage: (img, ...pos) => ctx.immagini.push({ img, pos }),
    beginPath: () => {}, roundRect: () => {}, rect: () => {}, fill: () => {},
    createRadialGradient: () => ({ addColorStop: () => {} }),
    createLinearGradient: () => ({ addColorStop: () => {} })
  };
  return ctx;
}

const COLORI = { sfondo: '#000', piastra: '#111', testo: '#fff', secondario: '#999', accento: '#a0f', successo: '#0b8', font: 'sans-serif' };

afterEach(() => {
  scegli('en');
  vi.useRealTimers();
});

describe('gruppiDaSerie and serieMigliore', () => {
  it('the exercises in the order they were first done', () => {
    const panca = { id: 1, nome: 'Bench Press' };
    const lat = { id: 2, nome: 'Lat Pulldown' };
    const perId = new Map([[1, panca], [2, lat]]);
    const gruppi = gruppiDaSerie([
      { esercizioId: 2, pesoEffettivo: 50, repEffettive: 10 },
      { esercizioId: 1, pesoEffettivo: 80, repEffettive: 8 },
      { esercizioId: 2, pesoEffettivo: 55, repEffettive: 8 },
      { esercizioId: 9, pesoEffettivo: 10, repEffettive: 10 } // unknown exercise: left out
    ], id => perId.get(id));
    expect(gruppi.map(g => g.esercizio.nome)).toEqual(['Lat Pulldown', 'Bench Press']);
    expect(gruppi[0].serie).toHaveLength(2);
  });

  it('the heaviest working set, the most reps at the same weight; no warm-up or drop sets', () => {
    expect(serieMigliore(datiCompleti().esercizi[0])).toMatchObject({ peso: 80, rep: 10 });
  });

  it('cardio: the minutes in total', () => {
    const cardio = { esercizio: { nome: 'Rowing' }, serie: [{ tipo: 'LAVORO', durataMinuti: 10 }, { tipo: 'LAVORO', durataMinuti: 5 }] };
    expect(serieMigliore(cardio)).toEqual({ esercizio: { nome: 'Rowing', nomeIt: '' }, minuti: 15, tipoCarico: null });
  });

  it('History: the exercises in the order their first set was logged', () => {
    const esercizi = [
      { esercizio: { nome: 'A' }, serie: [{ id: 30 }, { id: 31 }] },
      { esercizio: { nome: 'B' }, serie: [{ id: 12 }, { id: 40 }] },
      { esercizio: { nome: 'C' }, serie: [{ id: 20 }] }
    ];
    expect(inOrdineDiEsecuzione(esercizi).map(e => e.esercizio.nome)).toEqual(['B', 'C', 'A']);
    expect(inOrdineDiEsecuzione(undefined)).toEqual([]);
  });

  it('no working sets: nothing', () => {
    expect(serieMigliore({ esercizio: { nome: 'X' }, serie: [{ tipo: 'RISCALDAMENTO', pesoEffettivo: 20, repEffettive: 10 }] })).toBeNull();
  });
});

describe('modelloCartolina', () => {
  it('keeps only what the card may show', () => {
    const m = modelloCartolina(datiCompleti());
    expect(Object.keys(m).sort()).toEqual(['data', 'durataMinuti', 'esercizi', 'record', 'serie', 'titolo', 'volumeKg']);
    expect(m.esercizi[0]).toEqual({ esercizio: { nome: 'Bench Press', nomeIt: 'Panca piana' }, peso: 80, rep: 10, tipoCarico: 'NORMALE' });
    expect(m.record[0]).toEqual({ esercizio: { nome: 'Bench Press', nomeIt: 'Panca piana' }, peso: 100, tipoCarico: 'STANDARD' });
    const testo = JSON.stringify(m);
    for (const vietato of ['nota privata', 'a@b.c', 'x.jpg', 'utenteId', 'esercizioId', '"id"', '82']) {
      expect(testo).not.toContain(vietato);
    }
  });

  it('copes with missing data', () => {
    const m = modelloCartolina({});
    expect(m).toEqual({ titolo: '', data: null, durataMinuti: 0, volumeKg: 0, serie: 0, esercizi: [], record: [] });
    expect(modelloCartolina({ inizio: 'non è una data', durataMinuti: -3, volumeKg: 'x' }))
      .toMatchObject({ data: null, durataMinuti: 0, volumeKg: 0 });
  });
});

describe('timed and per-side exercises on the card', () => {
  it('the best set of a plank is the longest time with its ballast; lunges say per side', () => {
    scegli('it');
    const modello = modelloCartolina({
      esercizi: [
        { esercizio: { nome: 'Plank', nomeIt: 'Plank', tipoCarico: 'NORMALE' },
          serie: [
            { tipo: 'LAVORO', pesoEffettivo: 0, repEffettive: 0, secondiEffettivi: 45 },
            { tipo: 'LAVORO', pesoEffettivo: 10, repEffettive: 0, secondiEffettivi: 30 },
            { tipo: 'LAVORO', pesoEffettivo: 0, repEffettive: 0, secondiEffettivi: 65 }
          ] },
        { esercizio: { nome: 'Lunges', nomeIt: 'Affondi', tipoCarico: 'NORMALE' },
          serie: [{ tipo: 'LAVORO', pesoEffettivo: 12, repEffettive: 10, perLato: true }] }
      ],
      record: [{ esercizio: { nome: 'Plank', nomeIt: 'Plank' }, pesoMaxRaggiunto: 0, secondiMax: 65 }]
    });
    expect(modello.esercizi[0]).toMatchObject({ secondi: 65, peso: 0 });
    const righe = righeCartolina(modello, ['esercizi', 'record'], t, { indirizzo: 'palestra.example' });
    expect(righe.liste[0].voci).toEqual([{ nome: 'Plank', valore: '1:05' }, { nome: 'Affondi', valore: '12 kg × 10 per lato' }]);
    expect(righe.liste[1].voci).toEqual([{ nome: 'Plank', valore: '1:05' }]);
  });
});

describe('dettagliDisponibili', () => {
  it('all of them for a complete workout', () => {
    expect(dettagliDisponibili(modelloCartolina(datiCompleti()))).toEqual(DETTAGLI);
  });

  it('no records line without records, no duration under a minute', () => {
    const m = modelloCartolina({ ...datiCompleti(), record: [], esercizi: [], durataMinuti: 0 });
    expect(dettagliDisponibili(m)).toEqual(['titolo', 'data', 'volume', 'serie']);
  });
});

describe('righeCartolina', () => {
  it('draws only the ticked details, in the current language', () => {
    scegli('it');
    const m = modelloCartolina(datiCompleti());
    const tutte = righeCartolina(m, DETTAGLI, t, { indirizzo: 'palestra.example' });
    expect(tutte.titolo).toBe('Push A');
    expect(tutte.data).toBe('08 dic 2026');
    expect(tutte.numeri.map(n => n.valore)).toEqual(['1h 5min', '12.450 kg', '18']);
    expect(tutte.liste.map(l => l.tipo)).toEqual(['esercizi', 'record']);
    expect(tutte.liste[0].voci).toEqual([{ nome: 'Panca piana', valore: '80 kg × 10' }, { nome: 'Dip', valore: 'Corpo libero × 12' }]);
    expect(tutte.liste[1].voci).toEqual([{ nome: 'Panca piana', valore: '100 kg' }, { nome: 'Dip', valore: '+20 kg' }]);
    expect(tutte.liste[0].altri(2)).toBe('+2 altri esercizi');
    expect(tutte.marchio).toBe('GymMaster');
    expect(tutte.invito).toBe('Inquadra e allenati con GymMaster');
    expect(tutte.indirizzo).toBe('palestra.example');

    const poche = righeCartolina(m, ['volume'], t);
    expect(poche.titolo).toBeNull();
    expect(poche.data).toBeNull();
    expect(poche.numeri).toHaveLength(1);
    expect(poche.liste).toEqual([]);
  });

  it('English numbers and plurals', () => {
    const m = modelloCartolina({ ...datiCompleti(), serie: 1 });
    const r = righeCartolina(m, DETTAGLI, t);
    expect(r.numeri[1].valore).toBe('12,450 kg');
    expect(r.numeri[2].etichetta).toBe('set');
    expect(r.liste[1].voci[0].nome).toBe('Bench Press');
    expect(r.liste[1].altri(1)).toBe('+1 more record');
  });
});

describe('adattaListe', () => {
  it('everything when it fits: a row for each title and entry', () => {
    expect(adattaListe([3, 2], 7)).toEqual([3, 2]);
  });

  it('shortens the longest list first, with a row for "+N more"', () => {
    // 8 exercises and 2 records in 9 rows: 1+4+1 and 1+2
    expect(adattaListe([8, 2], 9)).toEqual([4, 2]);
    expect(adattaListe([8, 2], 8)).toEqual([3, 2]);
  });

  it('two entries each at least, otherwise the first list gets the rows', () => {
    expect(adattaListe([5, 5], 8)).toEqual([2, 2]);
    expect(adattaListe([5, 5], 6)).toEqual([5, 0]);
    expect(adattaListe([5, 5], 4)).toEqual([2, 0]);
    expect(adattaListe([1, 1], 4)).toEqual([1, 1]);
    expect(adattaListe([5, 5], 2)).toEqual([0, 0]);
  });
});

describe('disegnaCartolina', () => {
  const qr = matriceQr('https://palestra.example/registrazione');

  it('draws the ticked texts, the brand and the invitation, nothing private', () => {
    const ctx = ctxFinto();
    const m = modelloCartolina(datiCompleti());
    disegnaCartolina(ctx, righeCartolina(m, DETTAGLI, t, { indirizzo: 'palestra.example' }), COLORI, { formato: 'storia', qr });
    const scritti = ctx.testi.map(x => x.s);
    expect(scritti).toContain('GymMaster');
    expect(scritti).toContain('Push A');
    expect(scritti).toContain('80 kg × 10');
    expect(scritti).toContain('100 kg');
    expect(scritti).toContain('Scan and train with GymMaster');
    expect(scritti).toContain('palestra.example');
    expect(scritti.join(' ')).not.toContain('nota privata');
    // Everything inside the story
    for (const { y } of ctx.testi) expect(y).toBeLessThanOrEqual(FORMATI.storia.altezza);
  });

  it('only the brand and the invitation when every detail is unticked', () => {
    const ctx = ctxFinto();
    disegnaCartolina(ctx, righeCartolina(modelloCartolina(datiCompleti()), [], t), COLORI);
    expect(ctx.testi.map(x => x.s)).toEqual(['GymMaster', 'Scan and train with GymMaster']);
  });

  it('the square fits fewer exercises, and says how many are left', () => {
    const esercizi = Array.from({ length: 12 }, (_, i) => ({
      esercizio: { nome: `Exercise ${i}` }, serie: [{ tipo: 'LAVORO', pesoEffettivo: 20 + i, repEffettive: 10 }]
    }));
    const righe = righeCartolina(modelloCartolina({ ...datiCompleti(), esercizi }), DETTAGLI, t, { indirizzo: 'palestra.example' });
    const conta = formato => {
      const ctx = ctxFinto();
      disegnaCartolina(ctx, righe, COLORI, { formato, qr });
      const scritti = ctx.testi.map(x => x.s);
      for (const { y } of ctx.testi) expect(y).toBeLessThanOrEqual(FORMATI[formato].altezza);
      return { voci: scritti.filter(s => /^Exercise \d+$/.test(s)).length, altri: scritti.find(s => /more exercises/.test(s)) };
    };
    const storia = conta('storia');
    const quadrato = conta('quadrato');
    expect(quadrato.voci).toBeLessThan(storia.voci);
    expect(quadrato.voci).toBeGreaterThan(0);
    expect(quadrato.altri).toBe(`+${12 - quadrato.voci} more exercises`);
  });

  it('the QR code is painted, black modules on white', () => {
    const senza = ctxFinto();
    const con = ctxFinto();
    const righe = righeCartolina(modelloCartolina(datiCompleti()), [], t);
    disegnaCartolina(senza, righe, COLORI);
    disegnaCartolina(con, righe, COLORI, { qr });
    expect(con.rettangoli - senza.rettangoli).toBeGreaterThan(qr.moduli * 4);
  });

  it('over a photo: the photo covers the card and the text turns light', () => {
    const ctx = ctxFinto();
    const foto = { width: 3000, height: 2000 };
    disegnaCartolina(ctx, righeCartolina(modelloCartolina(datiCompleti()), DETTAGLI, t), COLORI, { formato: 'quadrato', sfondo: foto });
    expect(ctx.immagini).toHaveLength(1);
    const [x, y, l, a] = ctx.immagini[0].pos;
    // Scaled to cover 1080×1080, centred
    expect(a).toBe(1080);
    expect(l).toBe(1620);
    expect(x).toBe(-270);
    expect(y).toBe(0);
    expect(ctx.testi.find(x => x.s === 'Push A').fillStyle).toBe(COLORI_SU_FOTO.testo);
  });

  it('long titles wrap on two lines and are cut', () => {
    const ctx = ctxFinto();
    const linee = aCapo(ctx, 'uno due tre quattro cinque sei sette otto nove dieci undici dodici', 300, 2);
    expect(linee).toHaveLength(2);
    expect(linee[1].endsWith('…')).toBe(true);
    expect(taglia(ctx, 'corto', 300)).toBe('corto');
  });
});

describe('indirizzoApp and matriceQr', () => {
  it('the sign-up page of the app it runs on, and its address without the scheme', () => {
    expect(indirizzoApp('https://palestra.example')).toEqual({ url: 'https://palestra.example/registrazione', testo: 'palestra.example' });
    expect(indirizzoApp('')).toEqual({ url: '', testo: '' });
  });

  it('a square QR code with the finder pattern in the corner', () => {
    const qr = matriceQr('https://palestra.example/registrazione');
    expect(qr.moduli).toBeGreaterThanOrEqual(21);
    expect(qr.scuro(0, 0)).toBe(true);
    expect(qr.scuro(0, 7)).toBe(false);
  });
});

describe('coloriCartolina', () => {
  it('dark colours when the page has none', () => {
    expect(coloriCartolina(undefined).sfondo).toBe('#030308');
  });
});

describe('pngDaCanvas', () => {
  it('gives the PNG of the canvas', async () => {
    const blob = { type: 'image/png' };
    const canvas = { toBlob: vi.fn((cb, tipo) => { expect(tipo).toBe('image/png'); cb(blob); }) };
    await expect(pngDaCanvas(canvas)).resolves.toBe(blob);
  });

  it('fails when the canvas gives nothing', async () => {
    await expect(pngDaCanvas({ toBlob: cb => cb(null) })).rejects.toThrow('png');
  });
});

describe('nomeFileCartolina', () => {
  it('the local day of the workout', () => {
    expect(nomeFileCartolina(modelloCartolina({ inizio: '2026-12-08T23:30:00.000Z' }), 'gymmaster-workout'))
      .toBe('gymmaster-workout-2026-12-09.png');
  });

  it('no day in the name when the date is unticked, or unknown', () => {
    const m = modelloCartolina({ inizio: '2026-12-08T17:30:00.000Z' });
    expect(nomeFileCartolina(m, 'gymmaster-workout', false)).toBe('gymmaster-workout.png');
    expect(nomeFileCartolina(modelloCartolina({}), 'gymmaster-workout')).toBe('gymmaster-workout.png');
  });
});

describe('chiaveCartolina', () => {
  it('the same for a new object with the same workout, so the picture is not redrawn', () => {
    const a = datiCompleti();
    const b = { ...datiCompleti(), record: datiCompleti().record.map(r => ({ ...r })) };
    expect(a).not.toBe(b);
    expect(chiaveCartolina(a)).toBe(chiaveCartolina(b));
    expect(chiaveCartolina({ ...a, volumeKg: 1 })).not.toBe(chiaveCartolina(a));
  });
});

/** A browser: share sheet, File, links and object URLs, all fake */
function ambiente({ condivide = true, accetta = true, share } = {}) {
  const link = { click: vi.fn(), remove: vi.fn() };
  const amb = {
    File: class { constructor(parti, nome, opzioni) { this.nome = nome; this.type = opzioni.type; } },
    navigator: condivide ? { canShare: vi.fn(() => accetta), share: share || vi.fn(async () => {}) } : {},
    document: { createElement: vi.fn(() => link), body: { appendChild: vi.fn() } },
    URL: { createObjectURL: vi.fn(() => 'blob:uno'), revokeObjectURL: vi.fn() },
    setTimeout: vi.fn(fn => fn())
  };
  return { amb, link };
}
const OPZIONI = { nomeFile: 'gm.png', titolo: 'Push A', testo: 'My workout' };

describe('condividiOScarica', () => {
  it('shares the file where the browser can', async () => {
    const { amb } = ambiente();
    await expect(condividiOScarica({}, OPZIONI, amb)).resolves.toBe('condivisa');
    const dati = amb.navigator.share.mock.calls[0][0];
    expect(dati.files[0]).toMatchObject({ nome: 'gm.png', type: 'image/png' });
    expect(dati.title).toBe('Push A');
    expect(amb.URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('closing the share sheet is not an error and downloads nothing', async () => {
    const errore = Object.assign(new Error('chiuso'), { name: 'AbortError' });
    const { amb } = ambiente({ share: vi.fn(async () => { throw errore; }) });
    await expect(condividiOScarica({}, OPZIONI, amb)).resolves.toBe('annullata');
    expect(amb.URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('downloads it when sharing is refused', async () => {
    const errore = Object.assign(new Error('no'), { name: 'NotAllowedError' });
    const { amb, link } = ambiente({ share: vi.fn(async () => { throw errore; }) });
    await expect(condividiOScarica({}, OPZIONI, amb)).resolves.toBe('scaricata');
    expect(link.click).toHaveBeenCalled();
  });

  it('downloads it where files cannot be shared, and revokes the URL', async () => {
    const { amb, link } = ambiente({ accetta: false });
    await expect(condividiOScarica({}, OPZIONI, amb)).resolves.toBe('scaricata');
    expect(link.download).toBe('gm.png');
    expect(link.href).toBe('blob:uno');
    expect(link.click).toHaveBeenCalled();
    expect(link.remove).toHaveBeenCalled();
    expect(amb.setTimeout).toHaveBeenCalledWith(expect.any(Function), REVOCA_DOPO_MS);
    expect(amb.URL.revokeObjectURL).toHaveBeenCalledWith('blob:uno');
  });

  it('without Web Share at all: download', async () => {
    const { amb } = ambiente({ condivide: false });
    expect(puoCondividereFile(amb)).toBe(false);
    await expect(condividiOScarica({}, OPZIONI, amb)).resolves.toBe('scaricata');
  });
});

describe('scaricaPng', () => {
  it('neither sharing nor downloading: a clear error', () => {
    expect(() => scaricaPng({}, 'gm.png', { navigator: {} })).toThrow('nonSupportato');
  });

  it('a link that fails revokes the URL at once', () => {
    const { amb, link } = ambiente({ condivide: false });
    link.click.mockImplementation(() => { throw new Error('bloccato'); });
    expect(() => scaricaPng({}, 'gm.png', amb)).toThrow('bloccato');
    expect(amb.URL.revokeObjectURL).toHaveBeenCalledWith('blob:uno');
    expect(amb.setTimeout).not.toHaveBeenCalled();
  });
});

describe('recordDellaSessione', () => {
  const sessione = {
    dataInizio: '2026-12-08T17:30:00.000Z',
    dataFine: '2026-12-08T18:35:00.000Z',
    esercizi: [{ esercizio: { id: 11 } }, { esercizio: { id: 12 } }]
  };

  it('records dated at its end (closed live) or at its start (added later)', () => {
    const record = [
      { id: 1, esercizioId: 11, dataRecord: '2026-12-08T18:35:00.000Z' },
      { id: 2, esercizioId: 12, dataRecord: '2026-12-08T17:30:00.000Z' },
      { id: 3, esercizioId: 11, dataRecord: '2026-12-01T18:00:00.000Z' },
      { id: 4, esercizioId: 99, dataRecord: '2026-12-08T18:35:00.000Z' }
    ];
    expect(recordDellaSessione(record, sessione).map(r => r.id)).toEqual([1, 2]);
  });

  it('nothing without a workout or records', () => {
    expect(recordDellaSessione(null, sessione)).toEqual([]);
    expect(recordDellaSessione([{ dataRecord: sessione.dataFine }], null)).toEqual([]);
  });
});

describe('datiDalRiepilogo', () => {
  const base = { titolo: 'Push A', inizio: Date.parse('2026-12-08T17:30:00Z'), fine: Date.parse('2026-12-08T18:20:00Z'), volumeLocale: 9000, serie: 12 };

  it('offline, "Termina" still queued: the phone\'s numbers, no records', () => {
    expect(datiDalRiepilogo({ ...base, risposta: null })).toEqual({
      titolo: 'Push A', inizio: base.inizio, durataMinuti: 50, volumeKg: 9000, serie: 12, esercizi: [], record: []
    });
  });

  it('once sent: the server\'s duration, volume and records', () => {
    const record = [{ pesoMaxRaggiunto: 100, esercizio: { nome: 'Bench Press' } }];
    const dati = datiDalRiepilogo({ ...base, risposta: { dati: { durataMinuti: 48, volumeTotaleKg: 9100 }, recordPersonali: record } });
    expect(dati).toMatchObject({ durataMinuti: 48, volumeKg: 9100, record });
  });

  it('no end known: no duration', () => {
    expect(datiDalRiepilogo({ ...base, fine: null }).durataMinuti).toBe(0);
  });
});
