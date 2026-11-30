// ============================================
// GymMaster — Workout plan export to PDF
// The same content and look as the Word export (schedaDocumento.js), drawn
// with pdfkit: pure JavaScript, no browser, the PDF opens on any phone.
// ============================================

import { readFileSync } from 'node:fs';
import PDFDocument from 'pdfkit';
import { create as apriFont } from 'fontkit';
import { t, linguaCorrente } from '../i18n/index.js';
import { preparaDocumento } from './schedaDocumento.js';

// The Word export's navy palette
const C = {
  titolo: '#0F2038',
  sottotitolo: '#666666',
  sezione: '#2C5282',
  sessione: '#1B365D',
  intestazioneSfondo: '#1B365D',
  intestazioneTesto: '#FFFFFF',
  cellaForte: '#111827',
  cellaNormale: '#374151',
  bordo: '#D5D5E0',
  piede: '#9999AA'
};

// Noto Sans (SIL Open Font License, assets/fonts/OFL.txt), embedded in the
// PDF: Latin, Greek and Cyrillic, so any name or note prints as written.
// pdfkit embeds only the glyphs a document uses.
const FONT = { normale: 'NotoSans-Regular', grassetto: 'NotoSans-Bold', corsivo: 'NotoSans-Italic' };
const DATI_FONT = Object.fromEntries(Object.values(FONT).map(nome =>
  [nome, readFileSync(new URL(`../assets/fonts/${nome}.ttf`, import.meta.url))]));
const FONT_APERTI = Object.values(DATI_FONT).map(dati => apriFont(dati));

// A4 in points, with room at the bottom for the footer
const MARGINI = { top: 50, bottom: 62, left: 48, right: 48 };
const LARGHEZZA_UTILE = 595.28 - MARGINI.left - MARGINI.right;

// Exercise, Sets x Reps, Rest, Technical Notes: the notes get the most room
const COLONNE = [0.30, 0.15, 0.17, 0.38].map(quota => quota * LARGHEZZA_UTILE);
const CELLA = { orizzontale: 5.5, verticale: 4, interlinea: 1 };
const RIGHE_NOTE_A_MANO = 4;

// Plain equivalents for a few symbols Noto Sans lacks
const SOSTITUTI = {
  '\u2190': '<-', '\u2192': '->', '\u2194': '<->', '\u2264': '<=', '\u2265': '>=', '\u2248': '~'
};
// Invisible joiners and selectors of emoji sequences: dropped with the emoji
const INVISIBILI = /[\u200b-\u200d\u2060\ufe00-\ufe0f\ufeff]/u;

/** A character every one of the three fonts can draw */
const supportato = punto => FONT_APERTI.every(font => font.hasGlyphForCodePoint(punto));

/**
 * The text as the fonts can draw it, with no empty boxes: letters of the
 * Latin, Greek and Cyrillic alphabets stay; a few symbols get a plain
 * equivalent; a letter the fonts lack loses its accent when it has one;
 * what is left (emoji, other scripts) is dropped, with the space it leaves.
 */
export function testoPdf(testo) {
  let risultato = '';
  let tolto = false;
  for (const carattere of String(testo ?? '')) {
    const punto = carattere.codePointAt(0);
    let sostituto = null;
    if (carattere === '\n') sostituto = '\n';
    else if (carattere === '\t') sostituto = ' ';
    else if (punto < 0x20 || INVISIBILI.test(carattere)) sostituto = null;
    else if (supportato(punto)) sostituto = carattere;
    else if (SOSTITUTI[carattere]) sostituto = SOSTITUTI[carattere];
    else if (/\s/u.test(carattere)) sostituto = ' ';
    else {
      const base = carattere.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
      if (base && [...base].every(b => supportato(b.codePointAt(0)))) sostituto = base;
    }

    if (sostituto === null) { tolto = true; continue; }
    // A dropped emoji must not leave a double space behind ("Push 💪 A")
    if (tolto && sostituto === ' ' && (risultato === '' || /[ \n]$/.test(risultato))) continue;
    tolto = false;
    risultato += sostituto;
  }
  return risultato.replace(/ +$/gm, '');
}

/** Draws the document; every drawing helper shares the pdfkit instance. */
function disegna(doc, documento) {
  const { testi } = documento;
  const fondo = () => doc.page.height - MARGINI.bottom;

  const scrivi = (testo, { font = FONT.normale, dimensione = 10, colore = C.cellaNormale, x = MARGINI.left, larghezza = LARGHEZZA_UTILE, ...altro } = {}) => {
    doc.font(font).fontSize(dimensione).fillColor(colore)
      .text(testoPdf(testo), x, doc.y, { width: larghezza, lineGap: CELLA.interlinea, ...altro });
  };

  const altezza = (testo, font, dimensione, larghezza) => {
    doc.font(font).fontSize(dimensione);
    return doc.heightOfString(testoPdf(testo), { width: larghezza, lineGap: CELLA.interlinea });
  };

  /** A new page when what follows (a block that must stay together) does not fit. */
  const tieniInsieme = (spazio) => {
    if (doc.y + spazio > fondo()) doc.addPage();
  };

  const sezione = (testo, { dimensione = 12.5, colore = C.sezione, prima = 14, dopo = 6, poi = 0 } = {}) => {
    const alta = altezza(testo, FONT.grassetto, dimensione, LARGHEZZA_UTILE);
    // Never a heading alone at the bottom of a page
    if (doc.y > MARGINI.top) doc.y += prima;
    tieniInsieme(alta + dopo + poi);
    scrivi(testo, { font: FONT.grassetto, dimensione, colore });
    doc.y += dopo;
  };

  // --- Table ---
  const larghezzaTesto = indice => COLONNE[indice] - 2 * CELLA.orizzontale;

  const altezzaIntestazione = () =>
    Math.max(...testi.intestazioni.map((testo, i) => altezza(testo, FONT.grassetto, 9.5, larghezzaTesto(i)))) + 2 * CELLA.verticale;

  // A row taller than a whole page would break the table: its text is cut
  // with an ellipsis (it only happens with very long notes).
  const massimoCella = () => fondo() - MARGINI.top - altezzaIntestazione() - 2 * CELLA.verticale;

  const misuraRiga = riga => {
    const limite = massimoCella();
    const nome = Math.min(altezza(riga.esercizio, FONT.grassetto, 9, larghezzaTesto(0)), limite);
    const riserva = riga.riserva ? Math.min(altezza(riga.riserva, FONT.corsivo, 7.5, larghezzaTesto(0)) + 1.5, limite - nome) : 0;
    const altre = [riga.serieReps, riga.recupero, riga.note]
      .map((testo, k) => Math.min(altezza(testo, FONT.normale, 9, larghezzaTesto(k + 1)), limite));
    return { nome, riserva, contenuto: Math.max(nome + riserva, ...altre) };
  };

  const bordiCelle = (y, alta, sfondo = null) => {
    let x = MARGINI.left;
    for (const larghezza of COLONNE) {
      doc.rect(x, y, larghezza, alta);
      if (sfondo) doc.fillAndStroke(sfondo, C.bordo);
      else doc.stroke(C.bordo);
      x += larghezza;
    }
  };

  const intestazione = () => {
    const y = doc.y;
    const alta = altezzaIntestazione();
    doc.lineWidth(0.5);
    bordiCelle(y, alta, C.intestazioneSfondo);
    let x = MARGINI.left;
    testi.intestazioni.forEach((testo, i) => {
      doc.y = y + CELLA.verticale;
      scrivi(testo, { font: FONT.grassetto, dimensione: 9.5, colore: C.intestazioneTesto, x: x + CELLA.orizzontale, larghezza: larghezzaTesto(i) });
      x += COLONNE[i];
    });
    doc.y = y + alta;
  };

  const riga = (voce, misura) => {
    const y = doc.y;
    const alta = misura.contenuto + 2 * CELLA.verticale;
    doc.lineWidth(0.5);
    bordiCelle(y, alta);

    const sopra = y + CELLA.verticale;
    let x = MARGINI.left + CELLA.orizzontale;
    doc.y = sopra;
    scrivi(voce.esercizio, { font: FONT.grassetto, dimensione: 9, colore: C.cellaForte, x, larghezza: larghezzaTesto(0), height: misura.nome + 1, ellipsis: true });
    if (voce.riserva) {
      doc.y = sopra + misura.nome + 1.5;
      scrivi(voce.riserva, { font: FONT.corsivo, dimensione: 7.5, colore: C.sottotitolo, x, larghezza: larghezzaTesto(0), height: misura.riserva + 1, ellipsis: true });
    }
    [voce.serieReps, voce.recupero, voce.note].forEach((testo, k) => {
      x += COLONNE[k];
      doc.y = sopra;
      scrivi(testo, { dimensione: 9, x, larghezza: larghezzaTesto(k + 1), height: misura.contenuto + 1, ellipsis: true });
    });
    doc.y = y + alta;
  };

  const tabella = righe => {
    intestazione();
    for (const voce of righe) {
      const misura = misuraRiga(voce);
      // The row goes to the next page whole, under a repeated header
      if (doc.y + misura.contenuto + 2 * CELLA.verticale > fondo()) {
        doc.addPage();
        intestazione();
      }
      riga(voce, misura);
    }
  };

  // --- Title, guidelines, sessions, notes ---
  doc.y = MARGINI.top;
  scrivi(documento.titolo, { font: FONT.grassetto, dimensione: 20, colore: C.titolo });
  doc.y += 3;
  scrivi(documento.sottotitolo, { font: FONT.corsivo, dimensione: 11, colore: C.sottotitolo });
  doc.y += 8;

  if (documento.lineeGuida.length > 0) {
    sezione(testi.lineeGuida, { poi: 14 });
    for (const blocco of documento.lineeGuida) {
      if (!blocco.elenco) {
        scrivi(blocco.voci[0]);
        doc.y += 6;
        continue;
      }
      for (const voce of blocco.voci) {
        tieniInsieme(altezza(voce, FONT.normale, 10, LARGHEZZA_UTILE - 14));
        const y = doc.y;
        scrivi('•', { x: MARGINI.left + 2, larghezza: 10 });
        doc.y = y;
        scrivi(voce, { x: MARGINI.left + 14, larghezza: LARGHEZZA_UTILE - 14 });
        doc.y += 4;
      }
    }
  }

  for (const sessione of documento.sessioni) {
    // The session title stays with the header and the first row
    const primaRiga = sessione.righe[0] ? misuraRiga(sessione.righe[0]).contenuto + 2 * CELLA.verticale : 14;
    sezione(sessione.titolo, { dimensione: 15, colore: C.sessione, prima: 18, dopo: 7, poi: altezzaIntestazione() + primaRiga });
    if (sessione.righe.length === 0) scrivi(testi.schedaVuota, { font: FONT.corsivo, colore: C.sottotitolo });
    else tabella(sessione.righe);
  }

  // Blank lines to write down loads by hand: the document is used at the gym
  const passoRiga = 22;
  sezione(testi.note, { poi: RIGHE_NOTE_A_MANO * passoRiga });
  doc.lineWidth(0.5);
  for (let i = 0; i < RIGHE_NOTE_A_MANO; i++) {
    doc.y += passoRiga;
    doc.moveTo(MARGINI.left, doc.y).lineTo(MARGINI.left + LARGHEZZA_UTILE, doc.y).stroke(C.bordo);
  }

  // Footer on every page: export date and page number
  const pagine = doc.bufferedPageRange();
  for (let i = pagine.start; i < pagine.start + pagine.count; i++) {
    doc.switchToPage(i);
    // Writing inside the bottom margin would otherwise open a new page
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 38;
    doc.font(FONT.normale).fontSize(8).fillColor(C.piede);
    doc.text(testoPdf(testi.esportataIl), MARGINI.left, y, { width: LARGHEZZA_UTILE / 2, lineBreak: false });
    doc.text(testoPdf(t('schedaDocxService.pagina', { numero: i + 1, totale: pagine.count })),
      MARGINI.left + LARGHEZZA_UTILE / 2, y, { width: LARGHEZZA_UTILE / 2, align: 'right', lineBreak: false });
    doc.page.margins.bottom = MARGINI.bottom;
  }
}

/**
 * Generates the PDF for one or more workout plans: the same content as the
 * Word document (`preparaDocumento`), on A4 pages.
 *
 * @param {object[]} schede - Plans with `esercizi[].esercizio` included
 * @param {{titolo?: string, sottotitolo?: string, scalaSforzo?: string | null}} [opzioni]
 * @returns {Promise<Buffer>}
 */
export function generaPdfSchede(schede, opzioni = {}) {
  // Every text is ready before drawing starts, in the language of the request
  const documento = preparaDocumento(schede, opzioni);

  return new Promise((risolvi, rifiuta) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: MARGINI,
      bufferPages: true,
      lang: linguaCorrente(),
      displayTitle: true,
      info: { Title: testoPdf(documento.titolo), Subject: testoPdf(documento.sottotitolo), Creator: 'GymMaster', Producer: 'GymMaster' }
    });
    for (const [nome, dati] of Object.entries(DATI_FONT)) doc.registerFont(nome, dati);
    const pezzi = [];
    doc.on('data', pezzo => pezzi.push(pezzo));
    doc.on('end', () => risolvi(Buffer.concat(pezzi)));
    doc.on('error', rifiuta);

    try {
      disegna(doc, documento);
      doc.end();
    } catch (errore) {
      rifiuta(errore);
    }
  });
}
