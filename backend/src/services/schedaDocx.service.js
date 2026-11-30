// ============================================
// GymMaster — Workout plan export to .docx
// A Word document that opens offline (Word, Google Docs, LibreOffice)
// ============================================

import {
  Document, Packer, Paragraph, TextRun, AlignmentType, LevelFormat,
  Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType
} from 'docx';
import { preparaDocumento } from './schedaDocumento.js';

// The file name is shared with the PDF export
export { nomeFileDocumento } from './schedaDocumento.js';

// Palette and sizes copied from the template the user provided: navy blue
// for headers and session titles, neutral grays for the body.
const C = {
  titolo: '0F2038',
  sottotitolo: '666666',
  sezione: '2C5282',
  sessione: '1B365D',
  intestazioneSfondo: '1B365D',
  intestazioneTesto: 'FFFFFF',
  cellaForte: '111827',
  cellaNormale: '374151',
  bordo: 'D5D5E0'
};

const FONT = 'Arial';

// Four columns of equal width. They must be declared both on the table and on
// every cell, in DXA: with percentages Google Docs gets the layout wrong.
const LARGHEZZA_COLONNA = 2484;
const COLONNE = [LARGHEZZA_COLONNA, LARGHEZZA_COLONNA, LARGHEZZA_COLONNA, LARGHEZZA_COLONNA];

const bordoSottile = { style: BorderStyle.SINGLE, size: 1, color: C.bordo };
const BORDI = { top: bordoSottile, bottom: bordoSottile, left: bordoSottile, right: bordoSottile };

function cella(testo, { grassetto = false, sfondo = 'FFFFFF', colore = C.cellaNormale, dimensione = 18, sottotitolo = null } = {}) {
  const paragrafi = [
    new Paragraph({
      spacing: { before: 0, after: sottotitolo ? 30 : 0 },
      children: [new TextRun({ text: String(testo ?? ''), bold: grassetto, color: colore, size: dimensione, font: FONT })]
    })
  ];
  if (sottotitolo) {
    paragrafi.push(new Paragraph({
      spacing: { before: 0, after: 0 },
      children: [new TextRun({ text: sottotitolo, italics: true, color: C.sottotitolo, size: 15, font: FONT })]
    }));
  }
  return new TableCell({
    borders: BORDI,
    width: { size: LARGHEZZA_COLONNA, type: WidthType.DXA },
    shading: { type: ShadingType.CLEAR, color: 'auto', fill: sfondo },
    margins: { top: 70, bottom: 70, left: 110, right: 110 },
    children: paragrafi
  });
}

function tabellaEsercizi(righe, intestazioni) {
  return new Table({
    columnWidths: COLONNE,
    width: { size: 9936, type: WidthType.DXA },
    rows: [
      new TableRow({
        tableHeader: true,
        children: intestazioni.map(testo => cella(testo, {
          grassetto: true,
          sfondo: C.intestazioneSfondo,
          colore: C.intestazioneTesto,
          dimensione: 19
        }))
      }),
      ...righe.map(riga => new TableRow({
        children: [
          cella(riga.esercizio, { grassetto: true, colore: C.cellaForte, sottotitolo: riga.riserva }),
          cella(riga.serieReps),
          cella(riga.recupero),
          cella(riga.note)
        ]
      }))
    ]
  });
}

function paragrafoTitolo(testo) {
  return new Paragraph({
    spacing: { after: 60 },
    children: [new TextRun({ text: testo, bold: true, size: 40, color: C.titolo, font: FONT })]
  });
}

function paragrafoSottotitolo(testo) {
  return new Paragraph({
    spacing: { after: 240 },
    children: [new TextRun({ text: testo, italics: true, size: 22, color: C.sottotitolo, font: FONT })]
  });
}

function paragrafoSezione(testo) {
  return new Paragraph({
    spacing: { before: 280, after: 120 },
    children: [new TextRun({ text: testo, bold: true, size: 25, color: C.sezione, font: FONT })]
  });
}

function paragrafoSessione(testo) {
  return new Paragraph({
    spacing: { before: 360, after: 140 },
    children: [new TextRun({ text: testo, bold: true, size: 30, color: C.sessione, font: FONT })]
  });
}

/** One description: a paragraph, or a bulleted list when it has several items. */
function lineeGuida({ elenco, voci }) {
  if (!elenco) {
    return [new Paragraph({
      spacing: { after: 120 },
      children: [new TextRun({ text: voci[0], size: 20, color: C.cellaNormale, font: FONT })]
    })];
  }

  return voci.map(v => new Paragraph({
    numbering: { reference: 'elenco-guida', level: 0 },
    spacing: { after: 80 },
    children: [new TextRun({ text: v, size: 20, color: C.cellaNormale, font: FONT })]
  }));
}

/** Blank lines to write down loads by hand: the document is used at the gym. */
function spazioNote(titolo) {
  const righe = [paragrafoSezione(titolo)];
  for (let i = 0; i < 4; i++) {
    righe.push(new Paragraph({
      spacing: { after: 80 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 1, color: C.bordo, space: 8 } },
      children: [new TextRun({ text: '', size: 20, font: FONT })]
    }));
  }
  return righe;
}

/**
 * Generates the Word document for one or more workout plans: the content
 * comes from `preparaDocumento` (schedaDocumento.js), shared with the PDF.
 *
 * @param {object[]} schede - Plans with `esercizi[].esercizio` included
 * @param {{titolo?: string, sottotitolo?: string, scalaSforzo?: string | null}} [opzioni]
 * @returns {Promise<Buffer>}
 */
export async function generaDocxSchede(schede, opzioni = {}) {
  const documento = preparaDocumento(schede, opzioni);
  const { titolo, sottotitolo, testi } = documento;

  const corpo = [paragrafoTitolo(titolo), paragrafoSottotitolo(sottotitolo)];

  if (documento.lineeGuida.length > 0) {
    corpo.push(paragrafoSezione(testi.lineeGuida));
    for (const blocco of documento.lineeGuida) corpo.push(...lineeGuida(blocco));
  }

  for (const sessione of documento.sessioni) {
    corpo.push(paragrafoSessione(sessione.titolo));

    if (sessione.righe.length === 0) {
      corpo.push(new Paragraph({
        children: [new TextRun({ text: testi.schedaVuota, italics: true, size: 20, color: C.sottotitolo, font: FONT })]
      }));
    } else {
      corpo.push(tabellaEsercizi(sessione.righe, testi.intestazioni));
    }
  }

  corpo.push(...spazioNote(testi.note));

  corpo.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 400 },
    children: [new TextRun({ text: testi.esportataIl, size: 16, color: '9999AA', font: FONT })]
  }));

  const word = new Document({
    creator: 'GymMaster',
    title: titolo,
    description: sottotitolo,
    styles: { default: { document: { run: { font: FONT, size: 20 } } } },
    numbering: {
      config: [{
        reference: 'elenco-guida',
        levels: [{
          level: 0,
          format: LevelFormat.BULLET,
          text: '•',
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 460, hanging: 240 } } }
        }]
      }]
    },
    sections: [{ properties: {}, children: corpo }]
  });

  return Packer.toBuffer(word);
}
