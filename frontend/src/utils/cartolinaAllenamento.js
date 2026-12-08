// ============================================
// GymMaster — Workout card to share
// ============================================
//
// At the end of a workout (and later from the history) the user can share a
// picture of it, the way social apps are used: a story (9:16) or a square
// post (1:1), drawn on a canvas in the app's theme or over a photo from the
// gallery, with the details they keep ticked and, at the bottom, a QR code
// and the address of the app for whoever sees it outside GymMaster.
// Only what is drawn leaves the phone, and only after they see the preview
// and tap: never notes, body weight, email, ids or anything about the
// account. The background photo never leaves the phone on its own: it is
// only painted into the picture.

import qrcode from 'qrcode-generator';
import { formattaData, formattaDurata, formattaNumero, giornoLocaleDi, nomeEsercizio } from './formattatori.js';
import { formattaCarico } from './carico.js';
import { diLavoro } from './tipiSerie.js';
import { minutiDiAllenamento } from './fineAllenamento.js';
import { formattaRecord, formattaSecondi, zavorraDi } from './serieATempo.js';
import { traduci } from '../i18n/index.js';

/** The details the user can tick, in the order they are drawn */
export const DETTAGLI = ['titolo', 'data', 'durata', 'volume', 'serie', 'esercizi', 'record'];
/** The two formats: a story and a square post */
export const FORMATI = {
  storia: { larghezza: 1080, altezza: 1920 },
  quadrato: { larghezza: 1080, altezza: 1080 }
};
export const MARCHIO = 'GymMaster';
/** Where the QR code leads: the sign-up page */
export const ROTTA_INVITO = '/registrazione';

const numero = valore => (Number.isFinite(Number(valore)) ? Number(valore) : 0);
const soloNome = esercizio => ({ nome: esercizio?.nome || '', nomeIt: esercizio?.nomeIt || '' });

/**
 * The exercises of a workout in the order they were first done, each with its
 * sets: [{ esercizio, serie }].
 * @param {object[]} serie - sets with esercizioId (and esercizio, or found with esercizioDi)
 * @param {(id: number) => object | undefined} esercizioDi
 */
export function gruppiDaSerie(serie = [], esercizioDi = () => undefined) {
  const gruppi = new Map();
  for (const s of serie) {
    const id = s.esercizioId ?? s.esercizio?.id;
    if (id == null) continue;
    if (!gruppi.has(id)) gruppi.set(id, { esercizio: s.esercizio ?? esercizioDi(id), serie: [] });
    gruppi.get(id).serie.push(s);
  }
  return [...gruppi.values()].filter(g => g.esercizio);
}

/**
 * The exercises of a workout from History in the order they were done: the
 * server groups them by exercise, and a set's id grows as sets are logged.
 * @param {{ serie: { id?: number }[] }[]} esercizi
 */
export function inOrdineDiEsecuzione(esercizi = []) {
  const primo = g => Math.min(...(g.serie || []).map(s => s.id ?? Infinity));
  return [...esercizi].sort((a, b) => primo(a) - primo(b));
}

/**
 * The best working set of an exercise: the heaviest (the most reps at the same
 * weight), or the minutes in total for cardio. null without working sets.
 * @param {{ esercizio: object, serie: object[] }} gruppo
 */
export function serieMigliore({ esercizio, serie = [] }) {
  const lavoro = serie.filter(s => s.completato !== false && diLavoro(s));
  if (!lavoro.length) return null;
  const tipoCarico = esercizio?.tipoCarico || null;
  if (lavoro.some(s => numero(s.durataMinuti) > 0)) {
    return { esercizio: soloNome(esercizio), minuti: lavoro.reduce((m, s) => m + numero(s.durataMinuti), 0), tipoCarico };
  }
  // A timed exercise (plank): the longest time held, with its ballast
  if (lavoro.some(s => s.secondiEffettivi != null)) {
    const piuLunga = lavoro.filter(s => s.secondiEffettivi != null)
      .reduce((a, b) => (numero(b.secondiEffettivi) > numero(a.secondiEffettivi) ? b : a));
    return { esercizio: soloNome(esercizio), secondi: numero(piuLunga.secondiEffettivi), peso: numero(piuLunga.pesoEffettivo), tipoCarico };
  }
  const migliore = lavoro.reduce((a, b) => {
    const [pa, pb] = [numero(a.pesoEffettivo), numero(b.pesoEffettivo)];
    if (pb !== pa) return pb > pa ? b : a;
    return numero(b.repEffettive) > numero(a.repEffettive) ? b : a;
  });
  return {
    esercizio: soloNome(esercizio),
    peso: numero(migliore.pesoEffettivo),
    rep: numero(migliore.repEffettive),
    ...(migliore.perLato && { perLato: true }),
    tipoCarico
  };
}

/**
 * The public model of a workout: only what the card may show.
 * @param {{ titolo?: string, inizio?: string|number|Date, durataMinuti?: number,
 *   volumeKg?: number, serie?: number, esercizi?: { esercizio: object, serie: object[] }[],
 *   record?: { esercizio?: { nome?: string, nomeIt?: string, tipoCarico?: string }, pesoMaxRaggiunto?: number }[] }} dati
 */
export function modelloCartolina({ titolo, inizio, durataMinuti, volumeKg, serie, esercizi = [], record = [] } = {}) {
  const data = inizio != null && !Number.isNaN(new Date(inizio).getTime()) ? new Date(inizio).toISOString() : null;
  return {
    titolo: String(titolo || ''),
    data,
    durataMinuti: Math.max(0, Math.round(numero(durataMinuti))),
    volumeKg: Math.max(0, numero(volumeKg)),
    serie: Math.max(0, Math.round(numero(serie))),
    esercizi: (esercizi || []).filter(g => g?.esercizio).map(serieMigliore).filter(Boolean),
    record: (record || [])
      .filter(r => r?.esercizio)
      .map(r => ({
        esercizio: soloNome(r.esercizio),
        peso: numero(r.pesoMaxRaggiunto),
        ...(r.secondiMax != null && { secondi: numero(r.secondiMax) }),
        tipoCarico: r.esercizio.tipoCarico || null
      }))
  };
}

/**
 * The card's data at the end of a workout: the server's numbers once
 * "Termina" is sent, the phone's while it is still queued offline (no
 * records then: the server finds them).
 * @param {{ titolo: string, inizio: number, fine: number|null, risposta?: object|null,
 *   volumeLocale: number, serie: number, esercizi?: object[] }} riepilogo
 */
export function datiDalRiepilogo({ titolo, inizio, fine, risposta, volumeLocale, serie, esercizi = [] }) {
  return {
    titolo,
    inizio,
    durataMinuti: risposta?.dati?.durataMinuti ?? (fine != null ? minutiDiAllenamento(fine, inizio) : 0),
    volumeKg: risposta?.dati?.volumeTotaleKg ?? volumeLocale,
    serie,
    esercizi,
    record: risposta?.recordPersonali ?? []
  };
}

/**
 * The model as text: the same for two objects with the same content, so a
 * component can tell when the workout really changed.
 */
export const chiaveCartolina = dati => JSON.stringify(modelloCartolina(dati));

/** The details this workout has something for: no records line without records */
export function dettagliDisponibili(modello) {
  return DETTAGLI.filter(d => {
    if (d === 'titolo') return Boolean(modello.titolo);
    if (d === 'data') return Boolean(modello.data);
    if (d === 'durata') return modello.durataMinuti > 0;
    if (d === 'esercizi') return modello.esercizi.length > 0;
    if (d === 'record') return modello.record.length > 0;
    return true;
  });
}

/** "80 kg × 8", "Bodyweight × 12", "20 min", "45 s", "12 kg × 10 per side" */
function caricoEsercizio(e, t) {
  if (e.minuti != null) return `${formattaNumero(e.minuti)} min`;
  if (e.secondi != null) return [formattaSecondi(e.secondi), zavorraDi(e.peso)].filter(Boolean).join(' · ');
  const reps = `${formattaCarico(e.peso, e.tipoCarico, t)} × ${formattaNumero(e.rep)}`;
  return e.perLato ? `${reps} ${traduci('serieATempo.perLato')}` : reps;
}

/**
 * The texts drawn on the card, in the current language, for the ticked details.
 * The lists (exercises, records) are complete: how many rows fit depends on
 * the format, and the drawing says "+N more" for the others.
 * @param {ReturnType<typeof modelloCartolina>} modello
 * @param {Iterable<string>} scelti - the ticked details
 * @param {(chiave: string, valori?: object) => string} t
 * @param {{ indirizzo?: string }} [app] - the app's address, written under the QR code
 */
export function righeCartolina(modello, scelti, t, { indirizzo = '' } = {}) {
  const si = new Set(scelti);
  const disponibili = new Set(dettagliDisponibili(modello));
  const mostra = d => si.has(d) && disponibili.has(d);

  const numeri = [];
  if (mostra('durata')) numeri.push({ valore: formattaDurata(modello.durataMinuti), etichetta: t('cartolinaAllenamento.cartolina.durata') });
  if (mostra('volume')) numeri.push({ valore: `${formattaNumero(Math.round(modello.volumeKg))} kg`, etichetta: t('cartolinaAllenamento.cartolina.volume') });
  if (mostra('serie')) numeri.push({ valore: formattaNumero(modello.serie), etichetta: t('cartolinaAllenamento.cartolina.serie', { count: modello.serie }) });

  const liste = [];
  if (mostra('esercizi')) {
    liste.push({
      tipo: 'esercizi',
      titolo: t('cartolinaAllenamento.cartolina.esercizi'),
      voci: modello.esercizi.map(e => ({ nome: nomeEsercizio(e.esercizio), valore: caricoEsercizio(e, t) })),
      altri: n => t('cartolinaAllenamento.cartolina.altriEsercizi', { count: n })
    });
  }
  if (mostra('record')) {
    liste.push({
      tipo: 'record',
      titolo: t('cartolinaAllenamento.cartolina.nuoviRecord'),
      voci: modello.record.map(r => ({ nome: nomeEsercizio(r.esercizio), valore: formattaRecord({ pesoMaxRaggiunto: r.peso, secondiMax: r.secondi, esercizio: { tipoCarico: r.tipoCarico } }, t) })),
      altri: n => t('cartolinaAllenamento.cartolina.altriRecord', { count: n })
    });
  }

  return {
    marchio: MARCHIO,
    titolo: mostra('titolo') ? modello.titolo : null,
    data: mostra('data') ? formattaData(modello.data) : null,
    numeri,
    liste,
    invito: t('cartolinaAllenamento.cartolina.invito'),
    indirizzo
  };
}

/**
 * How many rows of each list fit in `righe` rows: each list takes a row for
 * its title, and one for "+N more" when cut. A list shows at least two
 * entries (or its only one): when they do not fit for all, the last lists
 * are left out and the first ones get their rows.
 * @param {number[]} lunghezze - entries of each list
 * @param {number} righe - rows available
 * @returns {number[]} entries shown of each list (0 = list left out)
 */
export function adattaListe(lunghezze, righe) {
  const costo = mostrate => mostrate.reduce((s, m, i) =>
    s + (m > 0 ? 1 + m + (m < lunghezze[i] ? 1 : 0) : 0), 0);
  // All the lists, then without the last one, and so on
  for (let attive = lunghezze.length; attive > 0; attive--) {
    const mostrate = lunghezze.map((n, i) => (i < attive ? Math.max(0, n) : 0));
    while (costo(mostrate) > righe) {
      // Shorten the longest list shown, down to two entries each
      let piuLunga = -1;
      mostrate.forEach((m, i) => { if (m > 2 && (piuLunga < 0 || m > mostrate[piuLunga])) piuLunga = i; });
      if (piuLunga < 0) break;
      mostrate[piuLunga]--;
    }
    if (costo(mostrate) <= righe) return mostrate;
  }
  return lunghezze.map(() => 0);
}

const COLORI_SCURI = {
  sfondo: '#030308', piastra: '#111122', testo: '#F8FAFC', secondario: '#94A3B8',
  accento: '#9A6EF8', successo: '#10B981', font: "'Archivo', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
};

/** Over a photo: light text on a darkened picture, whatever the theme */
export const COLORI_SU_FOTO = {
  testo: '#FFFFFF', secondario: '#E2E8F0', accento: '#C4B5FD', successo: '#6EE7B7', piastra: 'rgba(0, 0, 0, 0.45)'
};

/**
 * The card's colours and font: the app's, read from the page in the theme
 * shown now (index.css), the dark ones where the page has none.
 */
export function coloriCartolina(doc = globalThis.document) {
  let stile = null;
  try {
    stile = doc?.documentElement && globalThis.getComputedStyle?.(doc.documentElement);
  } catch {
    stile = null;
  }
  const leggi = (nome, riserva) => stile?.getPropertyValue(nome)?.trim() || riserva;
  return {
    sfondo: leggi('--bg-primario', COLORI_SCURI.sfondo),
    piastra: leggi('--bg-terziario', COLORI_SCURI.piastra),
    testo: leggi('--testo-primario', COLORI_SCURI.testo),
    secondario: leggi('--testo-secondario', COLORI_SCURI.secondario),
    accento: leggi('--accent', COLORI_SCURI.accento),
    successo: leggi('--successo', COLORI_SCURI.successo),
    font: leggi('--font-titoli', COLORI_SCURI.font)
  };
}

/** The QR code of a text: its size in modules and which ones are dark */
export function matriceQr(testo) {
  const qr = qrcode(0, 'M');
  qr.addData(testo);
  qr.make();
  return { moduli: qr.getModuleCount(), scuro: (riga, colonna) => qr.isDark(riga, colonna) };
}

/** The link in the QR code and the address written under it, from the app's origin */
export function indirizzoApp(origine = globalThis.location?.origin || '') {
  if (!origine) return { url: '', testo: '' };
  return { url: `${origine}${ROTTA_INVITO}`, testo: origine.replace(/^https?:\/\//, '') };
}

/** A text cut with "…" so that it fits in `larghezza` pixels */
export function taglia(ctx, testo, larghezza) {
  if (ctx.measureText(testo).width <= larghezza) return testo;
  let fine = testo.length;
  while (fine > 0 && ctx.measureText(`${testo.slice(0, fine)}…`).width > larghezza) fine--;
  return `${testo.slice(0, fine).trimEnd()}…`;
}

/** The words of a text in at most `righe` lines of `larghezza` pixels, the last one cut */
export function aCapo(ctx, testo, larghezza, righe = 2) {
  const parole = testo.split(/\s+/).filter(Boolean);
  const linee = [];
  let corrente = '';
  for (let i = 0; i < parole.length; i++) {
    const prova = corrente ? `${corrente} ${parole[i]}` : parole[i];
    if (ctx.measureText(prova).width <= larghezza || !corrente) {
      corrente = prova;
      continue;
    }
    if (linee.length === righe - 1) {
      linee.push(taglia(ctx, `${corrente} ${parole.slice(i).join(' ')}`, larghezza));
      return linee;
    }
    linee.push(taglia(ctx, corrente, larghezza));
    corrente = parole[i];
  }
  if (corrente) linee.push(taglia(ctx, corrente, larghezza));
  return linee;
}

/** Paints an image so that it covers the whole card, centred and cropped */
function dipingiCoprente(ctx, immagine, larghezza, altezza) {
  const scala = Math.max(larghezza / immagine.width, altezza / immagine.height);
  const [l, a] = [immagine.width * scala, immagine.height * scala];
  ctx.drawImage(immagine, (larghezza - l) / 2, (altezza - a) / 2, l, a);
}

const rettangoloTondo = (ctx, x, y, l, a, raggio) => {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, l, a, raggio);
  else ctx.rect(x, y, l, a);
};

/**
 * Draws the card: brand at the top, QR code and address at the bottom, and in
 * between title, date, the numbers in tiles and the lists, centred in the
 * space left; the lists get the rows that fit.
 * @param {CanvasRenderingContext2D} ctx
 * @param {ReturnType<typeof righeCartolina>} righe
 * @param {ReturnType<typeof coloriCartolina>} coloriTema
 * @param {{ formato?: keyof FORMATI, sfondo?: CanvasImageSource & { width: number, height: number } | null,
 *   qr?: ReturnType<typeof matriceQr> | null }} [opzioni]
 */
export function disegnaCartolina(ctx, righe, coloriTema, { formato = 'storia', sfondo = null, qr = null } = {}) {
  const { larghezza: L, altezza: A } = FORMATI[formato] ?? FORMATI.storia;
  const quadrato = formato === 'quadrato';
  const k = quadrato ? 0.8 : 1; // everything smaller on the square
  const M = Math.round(88 * k);
  const utile = L - M * 2;
  const colori = sfondo ? { ...coloriTema, ...COLORI_SU_FOTO } : coloriTema;
  const font = (peso, px) => `${peso} ${Math.round(px * k)}px ${colori.font}`;
  const px = n => Math.round(n * k);

  // Background: the photo, darkened so the text stays readable, or the theme
  // with a soft glow of the accent in a corner
  if (sfondo) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, L, A);
    dipingiCoprente(ctx, sfondo, L, A);
    const velo = ctx.createLinearGradient(0, 0, 0, A);
    velo.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
    velo.addColorStop(0.5, 'rgba(0, 0, 0, 0.35)');
    velo.addColorStop(1, 'rgba(0, 0, 0, 0.75)');
    ctx.fillStyle = velo;
    ctx.fillRect(0, 0, L, A);
  } else {
    ctx.fillStyle = colori.sfondo;
    ctx.fillRect(0, 0, L, A);
    const alone = ctx.createRadialGradient(L, 0, 0, L, 0, L);
    alone.addColorStop(0, colori.accento);
    alone.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = alone;
    ctx.fillRect(0, 0, L, A);
    ctx.globalAlpha = 1;
  }
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // Brand
  const altoMarchio = px(quadrato ? 80 : 120);
  ctx.fillStyle = colori.accento;
  ctx.fillRect(M, altoMarchio, px(14), px(56));
  ctx.font = font(800, 52);
  ctx.fillText(righe.marchio, M + px(34), altoMarchio + px(48));
  const sottoMarchio = altoMarchio + px(56);

  // Footer: invitation and address on the left, QR code on the right
  const latoQr = qr ? px(quadrato ? 150 : 190) : 0;
  const altezzaPiede = Math.max(latoQr, px(90));
  const piede = A - M - altezzaPiede;
  if (qr) {
    const x = L - M - latoQr;
    ctx.fillStyle = '#FFFFFF';
    rettangoloTondo(ctx, x, piede, latoQr, latoQr, px(18));
    ctx.fill();
    const margine = px(12);
    const modulo = (latoQr - margine * 2) / qr.moduli;
    ctx.fillStyle = '#000000';
    for (let r = 0; r < qr.moduli; r++) {
      for (let c = 0; c < qr.moduli; c++) {
        if (qr.scuro(r, c)) ctx.fillRect(x + margine + c * modulo, piede + margine + r * modulo, Math.ceil(modulo), Math.ceil(modulo));
      }
    }
  }
  const testoPiede = utile - (qr ? latoQr + px(32) : 0);
  const centroPiede = piede + altezzaPiede / 2;
  ctx.font = font(700, 36);
  ctx.fillStyle = colori.testo;
  ctx.fillText(taglia(ctx, righe.invito, testoPiede), M, righe.indirizzo ? centroPiede - px(6) : centroPiede + px(12));
  if (righe.indirizzo) {
    ctx.font = font(500, 30);
    ctx.fillStyle = colori.secondario;
    ctx.fillText(taglia(ctx, righe.indirizzo, testoPiede), M, centroPiede + px(40));
  }

  // The blocks between brand and footer
  const spazio = px(28);
  const blocchi = [];
  if (righe.titolo) {
    ctx.font = font(800, 84);
    const linee = aCapo(ctx, righe.titolo, utile, quadrato ? 1 : 2);
    blocchi.push({
      altezza: linee.length * px(96),
      disegna: y => {
        ctx.font = font(800, 84);
        ctx.fillStyle = colori.testo;
        linee.forEach((l, i) => ctx.fillText(l, M, y + px(80) + i * px(96)));
      }
    });
  }
  if (righe.data) {
    blocchi.push({
      altezza: px(56),
      disegna: y => {
        ctx.font = font(500, 40);
        ctx.fillStyle = colori.secondario;
        ctx.fillText(righe.data, M, y + px(42));
      }
    });
  }
  if (righe.numeri.length) {
    blocchi.push({
      altezza: px(200),
      disegna: y => {
        const tra = px(24);
        const larga = (utile - tra * (righe.numeri.length - 1)) / righe.numeri.length;
        righe.numeri.forEach((n, i) => {
          const x = M + i * (larga + tra);
          ctx.fillStyle = colori.piastra;
          rettangoloTondo(ctx, x, y, larga, px(190), px(32));
          ctx.fill();
          ctx.textAlign = 'center';
          ctx.font = font(800, righe.numeri.length > 2 ? 60 : 72);
          ctx.fillStyle = colori.accento;
          ctx.fillText(taglia(ctx, n.valore, larga - px(32)), x + larga / 2, y + px(106));
          ctx.font = font(500, 32);
          ctx.fillStyle = colori.secondario;
          ctx.fillText(taglia(ctx, n.etichetta, larga - px(32)), x + larga / 2, y + px(160));
          ctx.textAlign = 'left';
        });
      }
    });
  }

  // The lists take the rows left: as many entries as fit, then "+N more"
  const riga = px(62);
  const fisse = blocchi.reduce((s, b) => s + b.altezza, 0) + blocchi.length * spazio;
  const disponibile = piede - spazio - sottoMarchio - spazio - fisse - righe.liste.length * spazio;
  const mostrate = adattaListe(righe.liste.map(l => l.voci.length), Math.floor(disponibile / riga));
  righe.liste.forEach((lista, i) => {
    const quante = mostrate[i];
    if (!quante) return;
    const altre = lista.voci.length - quante;
    const colore = lista.tipo === 'record' ? colori.successo : colori.accento;
    blocchi.push({
      altezza: (1 + quante + (altre > 0 ? 1 : 0)) * riga,
      disegna: y => {
        ctx.font = font(700, 38);
        ctx.fillStyle = colore;
        ctx.fillText(lista.titolo, M, y + px(44));
        lista.voci.slice(0, quante).forEach((v, j) => {
          const base = y + px(44) + (j + 1) * riga;
          ctx.font = font(800, 40);
          ctx.fillStyle = colore;
          ctx.textAlign = 'right';
          ctx.fillText(v.valore, L - M, base);
          const larghezzaValore = ctx.measureText(v.valore).width;
          ctx.textAlign = 'left';
          ctx.font = font(600, 40);
          ctx.fillStyle = colori.testo;
          ctx.fillText(taglia(ctx, v.nome, utile - larghezzaValore - px(32)), M, base);
        });
        if (altre > 0) {
          ctx.font = font(500, 34);
          ctx.fillStyle = colori.secondario;
          ctx.fillText(lista.altri(altre), M, y + px(44) + (quante + 1) * riga);
        }
      }
    });
  });

  const totale = blocchi.reduce((s, b) => s + b.altezza, 0) + Math.max(0, blocchi.length - 1) * spazio;
  const inizio = sottoMarchio + spazio;
  let y = inizio + Math.max(0, (piede - spazio - inizio - totale) / 2);
  for (const b of blocchi) {
    b.disegna(y);
    y += b.altezza + spazio;
  }
}

/** The PNG of a canvas */
export function pngDaCanvas(canvas) {
  return new Promise((risolvi, rifiuta) => {
    canvas.toBlob(blob => (blob ? risolvi(blob) : rifiuta(new Error('png'))), 'image/png');
  });
}

/**
 * The PNG's file name: gymmaster-workout-2026-12-08.png, without the day
 * when the date is unticked (the name travels with the file).
 */
export function nomeFileCartolina(modello, prefisso = 'gymmaster', conData = true) {
  return conData && modello.data ? `${prefisso}-${giornoLocaleDi(modello.data)}.png` : `${prefisso}.png`;
}

/** Can this browser share a picture file (Web Share with files)? */
export function puoCondividereFile(amb = globalThis) {
  const nav = amb.navigator;
  if (!nav?.share || !nav?.canShare || !amb.File) return false;
  try {
    return nav.canShare({ files: [new amb.File([''], 'prova.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}

/** How long the download link lives before its URL is revoked */
export const REVOCA_DOPO_MS = 10000;

/**
 * Saves the PNG on the device through a temporary link, revoked after a
 * moment. Throws Error('nonSupportato') where the browser cannot.
 */
export function scaricaPng(blob, nomeFile, amb = globalThis) {
  const doc = amb.document;
  const url = amb.URL?.createObjectURL ? amb.URL.createObjectURL(blob) : null;
  if (!doc?.createElement || !doc.body || !url) throw new Error('nonSupportato');
  try {
    const link = doc.createElement('a');
    link.href = url;
    link.download = nomeFile;
    link.rel = 'noopener';
    doc.body.appendChild(link);
    link.click();
    link.remove();
  } catch (errore) {
    amb.URL.revokeObjectURL(url);
    throw errore;
  }
  (amb.setTimeout || setTimeout)(() => amb.URL.revokeObjectURL(url), REVOCA_DOPO_MS);
  return 'scaricata';
}

/**
 * Shares the PNG with the phone's share sheet where the browser can share
 * files, otherwise downloads it. Called only from a tap.
 * @returns {Promise<'condivisa'|'annullata'|'scaricata'>}
 */
export async function condividiOScarica(blob, { nomeFile, titolo, testo }, amb = globalThis) {
  if (puoCondividereFile(amb)) {
    const file = new amb.File([blob], nomeFile, { type: 'image/png' });
    const dati = { files: [file], title: titolo, text: testo };
    if (amb.navigator.canShare(dati)) {
      try {
        await amb.navigator.share(dati);
        return 'condivisa';
      } catch (errore) {
        // Closed by the user: nothing else to do. Any other refusal: download it
        if (errore?.name === 'AbortError') return 'annullata';
      }
    }
  }
  return scaricaPng(blob, nomeFile, amb);
}

/**
 * The records a past workout set, among the user's (GET /statistiche/record):
 * they are dated at its end when it is closed live, at its start when it is
 * added afterwards or corrected, and belong to one of its exercises.
 */
export function recordDellaSessione(record, sessione) {
  if (!sessione) return [];
  const istanti = new Set([sessione.dataInizio, sessione.dataFine]
    .filter(Boolean).map(d => new Date(d).getTime()));
  const esercizi = new Set((sessione.esercizi || []).map(e => e.esercizio?.id ?? e.esercizioId).filter(v => v != null));
  return (record || []).filter(r =>
    istanti.has(new Date(r.dataRecord).getTime()) &&
    (esercizi.size === 0 || esercizi.has(r.esercizioId ?? r.esercizio?.id)));
}
