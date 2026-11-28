// ============================================
// GymMaster — Workout plan export to .docx
// A Word document that opens offline (Word, Google Docs, LibreOffice)
// ============================================

import {
  Document, Packer, Paragraph, TextRun, AlignmentType, LevelFormat,
  Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType
} from 'docx';
import { t, linguaCorrente, localeDi } from '../i18n/index.js';
import { fusoCorrente } from '../utils/date.js';
import { gruppiDi } from '../utils/superset.js';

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

/** The muscle group in the current language; a name with no translation stays as it is. */
function nomeGruppo(nome) {
  const chiave = `gruppi.${nome}`;
  const testo = t(chiave);
  return testo !== chiave ? testo : nome;
}

/**
 * The exercise name in the current language (the same rule as the app): the
 * imported catalogue has English names and `nomeIt` with the translation; the
 * curated one has the Italian name in `nome`, often with the English one in
 * brackets ("Lat Machine (Lat Pulldown)"), and an empty `nomeIt`.
 */
function nomeEsercizio(esercizio) {
  if (!esercizio) return '';
  if (linguaCorrente() === 'it') return esercizio.nomeIt || esercizio.nome || '';
  if (esercizio.nomeIt) return esercizio.nome || '';
  const traParentesi = esercizio.nome?.match(/\(([^)]+)\)\s*$/);
  return traParentesi ? traParentesi[1].trim() : esercizio.nome || '';
}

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

/** Backup exercises line under the exercise name, in the document's language */
function notaAlternative(voce) {
  if (!voce.alternative?.length) return null;
  const nomi = [...voce.alternative]
    .sort((a, b) => (a.ordine ?? 0) - (b.ordine ?? 0))
    .map(a => nomeEsercizio(a.esercizio))
    .filter(Boolean);
  return nomi.length ? t('schedaDocxService.riserva', { nomi: nomi.join(', ') }) : null;
}

/** "4 x 8-10", or the description of the cardio entry, which has no sets. */
function serieEReps(voce) {
  const cardio = [];
  if (voce.durataMinuti) cardio.push(`${voce.durataMinuti} min`);
  if (voce.distanzaKm) cardio.push(`${voce.distanzaKm} km`);
  if (cardio.length > 0) return cardio.join(' · ');

  if (voce.serieTarget && voce.repTarget) return `${voce.serieTarget} x ${voce.repTarget}`;
  if (voce.serieTarget) return t('schedaDocxService.numeroSerie', { count: voce.serieTarget });
  return voce.repTarget || '—';
}

/**
 * Rest in the template's notation: 90" instead of 90s. In a superset or
 * circuit a member's rest is the pause before the next member (often none:
 * "—"), and the last member's is the rest after the round.
 */
function recupero(voce, posto) {
  if (!voce.recuperoSecondi) return '—';
  if (posto?.ultimo) return t('schedaDocxService.recuperoDopoGiro', { secondi: voce.recuperoSecondi });
  return `${voce.recuperoSecondi}"`;
}

/**
 * On the first member of a superset or circuit: "Superset with A2 Rows,
 * 4 rounds". The rounds are the members' sets, when they are all the same.
 */
function notaGruppo(posto, esercizi) {
  if (!posto?.primo) return null;
  const altri = posto.indici.slice(1)
    .map((indice, k) => `${posto.lettera}${k + 2} ${nomeEsercizio(esercizi[indice].esercizio)}`)
    .join(', ');
  const serie = new Set(posto.indici.map(indice => esercizi[indice].serieTarget));
  const giri = serie.size === 1 ? [...serie][0] : null;
  const testo = t(`schedaDocxService.${posto.tipo}`, { altri });
  return giri ? `${testo}, ${t('schedaDocxService.giri', { count: giri })}` : testo;
}

/**
 * The "Technical Notes" column.
 *
 * First the superset or circuit the exercise opens, if any. Then, in order
 * of precedence: the note written for this exercise in this plan,
 * then the exercise's generic description, finally muscle group and
 * equipment. Plus the cardio parameters where needed.
 */
function note(voce, notaDelGruppo = null) {
  const parti = [];

  if (notaDelGruppo) parti.push(notaDelGruppo);

  if (voce.riscaldamento) parti.push(t('schedaDocxService.riscaldamento'));

  const cardio = [];
  if (voce.velocitaKmh) cardio.push(`${voce.velocitaKmh} km/h`);
  if (voce.inclinazione) cardio.push(t('schedaDocxService.pendenza', { valore: voce.inclinazione }));
  if (voce.livelloResistenza) cardio.push(t('schedaDocxService.resistenza', { valore: voce.livelloResistenza }));
  if (cardio.length > 0) parti.push(cardio.join(', '));

  // The note written for this plan takes precedence: it is the specific
  // instruction, while the exercise's description is generic.
  const nota = voce.note?.trim();
  const descrizione = voce.esercizio?.descrizione?.trim();
  if (nota) {
    parti.push(nota);
  } else if (descrizione) {
    parti.push(descrizione);
  } else {
    const gruppo = voce.esercizio?.gruppoMuscoloPrimario;
    const contesto = [gruppo && nomeGruppo(gruppo), voce.esercizio?.attrezzatura?.nome]
      .filter(Boolean).join(' · ');
    if (contesto) parti.push(contesto);
  }

  return parti.join(' — ') || '—';
}

function tabellaEsercizi(esercizi) {
  // Superset or circuit of each entry: A1, A2... (null outside a group)
  const posti = gruppiDi(esercizi);
  const intestazioni = ['esercizio', 'serieReps', 'recupero', 'noteTecniche'];

  const righe = [
    new TableRow({
      tableHeader: true,
      children: intestazioni.map(chiave => cella(t(`schedaDocxService.intestazioni.${chiave}`), {
        grassetto: true,
        sfondo: C.intestazioneSfondo,
        colore: C.intestazioneTesto,
        dimensione: 19
      }))
    }),
    ...esercizi.map((voce, i) => {
      const nome = nomeEsercizio(voce.esercizio);
      return new TableRow({
        children: [
          cella(posti[i] ? `${posti[i].etichetta} · ${nome}` : nome, {
            grassetto: true,
            colore: C.cellaForte,
            sottotitolo: notaAlternative(voce)
          }),
          cella(serieEReps(voce)),
          cella(recupero(voce, posti[i])),
          cella(note(voce, notaGruppo(posti[i], esercizi)))
        ]
      });
    })
  ];

  return new Table({ columnWidths: COLONNE, width: { size: 9936, type: WidthType.DXA }, rows: righe });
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

/**
 * Builds the guidelines from the description: if it has several lines, or
 * items separated by a "." or ";" followed by two or more spaces, it becomes a
 * bulleted list; otherwise it stays a paragraph.
 */
function lineeGuida(testo) {
  if (!testo?.trim()) return [];
  const voci = testo.split(/\r?\n|(?<=[.;])\s{2,}/).map(v => v.trim()).filter(Boolean);

  if (voci.length <= 1) {
    return [new Paragraph({
      spacing: { after: 120 },
      children: [new TextRun({ text: testo.trim(), size: 20, color: C.cellaNormale, font: FONT })]
    })];
  }

  return voci.map(v => new Paragraph({
    numbering: { reference: 'elenco-guida', level: 0 },
    spacing: { after: 80 },
    children: [new TextRun({ text: v, size: 20, color: C.cellaNormale, font: FONT })]
  }));
}

/** Blank lines to write down loads by hand: the document is used at the gym. */
function spazioNote() {
  const righe = [paragrafoSezione(t('schedaDocxService.note'))];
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
 * Generates the document for one or more workout plans.
 *
 * With several plans each one becomes a numbered session, which is how a
 * weekly program is normally written: not one plan repeated every day, but
 * different sessions spread over the week.
 *
 * @param {object[]} schede - Plans with `esercizi[].esercizio` included
 * @param {{titolo?: string, sottotitolo?: string}} [opzioni]
 * @returns {Promise<Buffer>}
 */
export async function generaDocxSchede(schede, opzioni = {}) {
  const multipla = schede.length > 1;

  const titolo = opzioni.titolo?.trim()
    || (multipla ? t('schedaDocxService.titoloProgramma') : (schede[0]?.titolo || t('schedaDocxService.titoloScheda')));

  const totaleEsercizi = schede.reduce((somma, s) => somma + (s.esercizi?.length || 0), 0);
  const livello = schede[0]?.livello;
  const chiaveLivello = `schedaDocxService.livelli.${livello}`;
  const sottotitolo = opzioni.sottotitolo?.trim() || (multipla
    ? t('schedaDocxService.sottotitoloProgramma', { sedute: schede.length, count: totaleEsercizi })
    : [livello && t('schedaDocxService.livello', { livello: t(chiaveLivello) !== chiaveLivello ? t(chiaveLivello) : livello }),
       schede[0]?.creatore?.nome && t('schedaDocxService.creataDa', { nome: schede[0].creatore.nome }),
       t('schedaDocxService.conteggioEsercizi', { count: totaleEsercizi })].filter(Boolean).join('  ·  '));

  const corpo = [paragrafoTitolo(titolo), paragrafoSottotitolo(sottotitolo)];

  // The plans' descriptions become the guidelines at the top of the document.
  // The sessions of one program often share the same instructions: repeating
  // them once per plan would make the document unreadable.
  const descrizioni = [...new Set(schede.map(s => s.descrizione?.trim()).filter(Boolean))];
  if (descrizioni.length > 0) {
    corpo.push(paragrafoSezione(t('schedaDocxService.lineeGuida')));
    for (const d of descrizioni) corpo.push(...lineeGuida(d));
  }

  schede.forEach((scheda, i) => {
    const esercizi = scheda.esercizi || [];
    corpo.push(paragrafoSessione(multipla
      ? t('schedaDocxService.sessione', { numero: i + 1, titolo: scheda.titolo })
      : t('schedaDocxService.elencoEsercizi')));

    if (esercizi.length === 0) {
      corpo.push(new Paragraph({
        children: [new TextRun({ text: t('schedaDocxService.schedaVuota'), italics: true, size: 20, color: C.sottotitolo, font: FONT })]
      }));
    } else {
      corpo.push(tabellaEsercizi(esercizi));
    }
  });

  corpo.push(...spazioNote());

  corpo.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 400 },
    children: [new TextRun({
      text: t('schedaDocxService.esportataIl', { data: new Date().toLocaleDateString(localeDi(), { timeZone: fusoCorrente() }) }),
      size: 16, color: '9999AA', font: FONT
    })]
  }));

  const documento = new Document({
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

  return Packer.toBuffer(documento);
}

/** Safe file name: only harmless characters, so no title can tamper with the HTTP header. */
export function nomeFileDocumento(titolo) {
  const nomePredefinito = t('schedaDocxService.nomeFile');
  const base = (titolo || nomePredefinito)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')   // strips the accents
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .trim().replace(/\s+/g, '-')
    .slice(0, 60) || nomePredefinito;
  return `${base}.docx`;
}
