// Reading back the PDFs made by pdfkit, for the tests of the PDF export.
import { inflateSync } from 'node:zlib';

/** UTF-16BE hex to text: "0416", or "0066 0066" for the "ff" ligature */
const daUtf16 = esadecimale => {
  const byte = Buffer.from(esadecimale.replace(/\s+/g, ''), 'hex');
  let testo = '';
  for (let i = 0; i + 1 < byte.length; i += 2) testo += String.fromCharCode(byte.readUInt16BE(i));
  return testo;
};

/** The ToUnicode map of an embedded font: glyph code → text */
function leggiCmap(cmap) {
  const mappa = new Map();
  for (const blocco of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const voce of blocco[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(\[[^\]]*\]|<[0-9a-f]+>)/gi)) {
      const inizio = parseInt(voce[1], 16);
      const fine = parseInt(voce[2], 16);
      if (voce[3].startsWith('[')) {
        [...voce[3].matchAll(/<([0-9a-f ]+)>/gi)].forEach((m, k) => mappa.set(inizio + k, daUtf16(m[1])));
      } else {
        const primo = parseInt(voce[3].slice(1, -1), 16);
        for (let codice = inizio; codice <= fine; codice++) mappa.set(codice, String.fromCodePoint(primo + codice - inizio));
      }
    }
  }
  for (const blocco of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const voce of blocco[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>/gi)) mappa.set(parseInt(voce[1], 16), daUtf16(voce[2]));
  }
  return mappa;
}

/**
 * The text drawn in a pdfkit PDF. The fonts are embedded (Identity-H): the
 * page streams write glyph codes, turned back into text through each font's
 * ToUnicode map, following the font chosen with Tf.
 */
export function testoDelPdf(buffer) {
  const binario = buffer.toString('latin1');
  // Each object from the cross-reference table: a regular expression over the
  // whole file would trip on the binary font data
  const oggetti = new Map();
  const xref = parseInt(/startxref\s+(\d+)/.exec(binario.slice(-64))[1], 10);
  const [, primo, quanti] = /^xref\s+(\d+) (\d+)\s+/.exec(binario.slice(xref));
  const voci = binario.slice(xref).split(/\r?\n/).slice(2, 2 + Number(quanti));
  voci.forEach((voce, k) => {
    const [posizione, , stato] = voce.trim().split(' ');
    if (stato !== 'n') return;
    const inizio = Number(posizione);
    const intestazione = binario.slice(inizio, binario.indexOf('endobj', inizio));
    const dizionario = intestazione.split(/\bstream\r?\n/)[0];
    let contenuto = null;
    const lunghezza = /\/Length (\d+)/.exec(dizionario);
    if (lunghezza && intestazione.includes('stream')) {
      const dati = inizio + dizionario.length + /^stream\r?\n/.exec(binario.slice(inizio + dizionario.length))[0].length;
      const grezzo = Buffer.from(binario.slice(dati, dati + Number(lunghezza[1])), 'latin1');
      try {
        contenuto = (/FlateDecode/.test(dizionario) ? inflateSync(grezzo) : grezzo).toString('latin1');
      } catch {
        contenuto = null;
      }
    }
    oggetti.set(String(Number(primo) + k), { dizionario, contenuto });
  });

  // Resource name (F1, F2...) → the font's ToUnicode map
  const font = new Map();
  for (const risorse of binario.matchAll(/\/Font\s*<<([^>]*)>>/g)) {
    for (const voce of risorse[1].matchAll(/\/(\w+)\s+(\d+) 0 R/g)) {
      if (font.has(voce[1])) continue;
      const verso = /\/ToUnicode (\d+) 0 R/.exec(oggetti.get(voce[2])?.dizionario || '');
      font.set(voce[1], verso ? leggiCmap(oggetti.get(verso[1])?.contenuto || '') : new Map());
    }
  }

  const pezzi = [];
  for (const { contenuto } of oggetti.values()) {
    if (!contenuto || !contenuto.includes('TJ')) continue;
    let mappa = new Map();
    for (const op of contenuto.matchAll(/\/(\w+)\s+[\d.]+\s+Tf|\[([^\]]*)\]\s*TJ/g)) {
      if (op[1]) { mappa = font.get(op[1]) || new Map(); continue; }
      const esadecimale = [...op[2].matchAll(/<([0-9a-fA-F]*)>/g)].map(m => m[1]).join('');
      let testo = '';
      for (let i = 0; i + 3 < esadecimale.length; i += 4) testo += mappa.get(parseInt(esadecimale.slice(i, i + 4), 16)) ?? '�';
      pezzi.push(testo);
    }
  }
  return pezzi.join(' ').replace(/\s+/g, ' ');
}

/** The number of pages of a PDF. */
export function pagineDelPdf(buffer) {
  return (buffer.toString('latin1').match(/\/Type \/Page\b/g) || []).length;
}
