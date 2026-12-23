// ============================================
// GymMaster — Progress photos service
// ============================================
//
// The most private thing the app keeps. Every query is filtered by the
// owner's id, someone else's photo answers "not found", and the images never
// go anywhere else: not in the logs, not in the JSON export (only dates and
// notes), not to the personal trainer or an API token.
//
// The phone resizes them (frontend utils/riduciFoto.js); here only the limits
// are checked, since the server has no image library.

import JSZip from 'jszip';
import prisma from '../config/database.js';
import { ErroreConflitto, ErroreNonTrovato, ErroreValidazione } from '../utils/errori.js';
import { chiaveGiorno } from '../utils/date.js';
import { t } from '../i18n/index.js';

/** Photos a user can keep: each one is in every copy of the database */
export const FOTO_MASSIME = 100;
/** The largest photo and gallery version, in bytes */
export const IMMAGINE_MASSIMA = 400 * 1024;
export const MINIATURA_MASSIMA = 40 * 1024;

const PREFISSO = 'data:image/jpeg;base64,';
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const comeDataUrl = byte => PREFISSO + Buffer.from(byte).toString('base64');
const giorno = data => data.toISOString().slice(0, 10);

/** The bytes of a JPEG data URL; refuses anything else, and what is too large */
function leggiJpeg(valore, massimo) {
  if (typeof valore !== 'string' || !valore.startsWith(PREFISSO)) {
    throw new ErroreValidazione(t('fotoProgressi.immagineNonValida'));
  }
  const base64 = valore.slice(PREFISSO.length);
  // Before decoding: 4 characters every 3 bytes
  if (base64.length > Math.ceil(massimo / 3) * 4) {
    throw new ErroreValidazione(t('fotoProgressi.immagineTroppoGrande', { max: massimo / 1024 }));
  }
  const byte = BASE64.test(base64) ? Buffer.from(base64, 'base64') : Buffer.alloc(0);
  // What the file says it is does not count: a JPEG starts with FF D8 FF and ends with FF D9
  const jpeg = byte.length > 4 && byte[0] === 0xff && byte[1] === 0xd8 && byte[2] === 0xff
    && byte.at(-2) === 0xff && byte.at(-1) === 0xd9;
  if (!jpeg) throw new ErroreValidazione(t('fotoProgressi.immagineNonValida'));
  return byte;
}

/** The day of the photo ("YYYY-MM-DD"), not after today in the user's time zone */
function leggiGiorno(valore) {
  const data = typeof valore === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valore) ? new Date(`${valore}T00:00:00Z`) : null;
  // 30 February would become 2 March
  if (!data || Number.isNaN(data.getTime()) || giorno(data) !== valore || valore < '1900-01-01') {
    throw new ErroreValidazione(t('fotoProgressi.dataNonValida'));
  }
  if (valore > chiaveGiorno(new Date())) throw new ErroreValidazione(t('fotoProgressi.dataNelFuturo'));
  return data;
}

/** The user's photos, newest first, with the small image only */
export async function elencoFoto(utenteId) {
  const foto = await prisma.fotoProgresso.findMany({
    where: { utenteId },
    orderBy: [{ data: 'desc' }, { id: 'desc' }],
    select: { id: true, data: true, nota: true, miniatura: true }
  });
  return foto.map(f => ({ ...f, data: giorno(f.data), miniatura: comeDataUrl(f.miniatura) }));
}

/** One photo in full size */
export async function leggiFoto(utenteId, id) {
  const foto = await prisma.fotoProgresso.findFirst({
    where: { id, utenteId },
    select: { id: true, data: true, nota: true, immagine: true }
  });
  if (!foto) throw new ErroreNonTrovato(t('fotoProgressi.nonTrovata'));
  return { ...foto, data: giorno(foto.data), immagine: comeDataUrl(foto.immagine) };
}

export async function aggiungiFoto(utenteId, corpo) {
  const dati = {
    utenteId,
    data: leggiGiorno(corpo.data),
    nota: corpo.nota || null,
    immagine: leggiJpeg(corpo.immagine, IMMAGINE_MASSIMA),
    miniatura: leggiJpeg(corpo.miniatura, MINIATURA_MASSIMA)
  };
  const foto = await prisma.$transaction(async tx => {
    // One upload at a time for each user: two together could both be the last allowed
    await tx.$queryRaw`SELECT id FROM utenti WHERE id = ${utenteId} FOR UPDATE`;
    if (await tx.fotoProgresso.count({ where: { utenteId } }) >= FOTO_MASSIME) {
      throw new ErroreConflitto(t('fotoProgressi.troppe', { max: FOTO_MASSIME }), { codice: 'TROPPE_FOTO' });
    }
    return tx.fotoProgresso.create({ data: dati, select: { id: true, data: true, nota: true } });
  });
  return { ...foto, data: giorno(foto.data), miniatura: corpo.miniatura };
}

export async function eliminaFoto(utenteId, id) {
  const { count } = await prisma.fotoProgresso.deleteMany({ where: { id, utenteId } });
  if (count === 0) throw new ErroreNonTrovato(t('fotoProgressi.nonTrovata'));
}

/** Every photo in a ZIP file, one JPEG each, named after its day */
export async function zipFoto(utenteId) {
  const foto = await prisma.fotoProgresso.findMany({
    where: { utenteId },
    orderBy: [{ data: 'asc' }, { id: 'asc' }],
    select: { data: true, immagine: true }
  });
  if (foto.length === 0) throw new ErroreNonTrovato(t('fotoProgressi.nessuna'));
  const zip = new JSZip();
  const perGiorno = new Map();
  for (const { data, immagine } of foto) {
    const nome = giorno(data);
    const numero = (perGiorno.get(nome) ?? 0) + 1;
    perGiorno.set(nome, numero);
    zip.file(`${nome}${numero > 1 ? `-${numero}` : ''}.jpg`, immagine, { date: data });
  }
  // JPEGs are already compressed
  return zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
}
