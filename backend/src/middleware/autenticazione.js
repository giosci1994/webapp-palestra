// ============================================
// GymMaster — JWT authentication middleware
// Verifies the token and attaches the user to the request
// ============================================

import path from 'node:path';
import jwt from 'jsonwebtoken';
import prisma from '../config/database.js';
import { ErroreNonAutenticato, ErroreNonAutorizzato } from '../utils/errori.js';
import logger from '../utils/logger.js';
import { linguaSupportata, linguaCorrente, t } from '../i18n/index.js';
import { conFuso, fusoDi, fusoValido } from '../utils/date.js';
import { improntaToken } from '../utils/token.js';
import {
  PREFISSO_TOKEN_LETTURA,
  PREFISSO_TOKEN_SCRITTURA
} from '../services/tokenPersonali.service.js';

const TOKEN_VERIFICATO = Symbol('tokenVerificato');
const INTERVALLO_ULTIMO_USO_MS = 60 * 1000;

const SELEZIONE_UTENTE = {
  id: true,
  email: true,
  nome: true,
  ruolo: true,
  stato: true,
  palestraId: true,
  chatRetentionGiorni: true,
  lingua: true,
  linguaApp: true,
  fusoOrario: true,
  scalaSforzo: true
};

const ROTTE_ESATTE_SOLO_LETTURA = new Set([
  '/utenti/dati-allenamento',
  '/utenti/profilo',
  '/attrezzature'
]);

const PREFISSI_SOLO_LETTURA = [
  '/schede',
  '/sessioni',
  '/pianificazione',
  '/statistiche',
  '/esercizi'
];

const PREFISSI_SCRITTURA_TOKEN = [
  '/pianificazione',
  '/sessioni',
  '/schede'
];

function percorsoSottoApi(req) {
  const combinato = `${req.baseUrl || ''}${req.path || ''}` || (req.originalUrl ? req.originalUrl.split('?')[0] : '');
  let decodificato = combinato;
  try {
    decodificato = decodeURIComponent(combinato);
  } catch {
    return '';
  }
  const normalizzato = path.posix.normalize(decodificato);
  const senzaPrefisso = normalizzato.startsWith('/api/v1/')
    ? normalizzato.slice('/api/v1'.length)
    : normalizzato === '/api/v1'
      ? '/'
      : normalizzato;
  return senzaPrefisso.length > 1 && senzaPrefisso.endsWith('/')
    ? senzaPrefisso.slice(0, -1)
    : senzaPrefisso;
}

function rottaConsentitaSoloLettura(rotta) {
  if (!rotta) return false;
  if (ROTTE_ESATTE_SOLO_LETTURA.has(rotta)) return true;
  if (rotta === '/misurazioni') return true;
  if (rotta.startsWith('/misurazioni/')) {
    return rotta !== '/misurazioni/cliente' && !rotta.startsWith('/misurazioni/cliente/');
  }
  return PREFISSI_SOLO_LETTURA.some(prefisso => rotta === prefisso || rotta.startsWith(`${prefisso}/`));
}

function rottaConsentitaScrittura(rotta) {
  if (!rotta) return false;
  if (rotta === '/misurazioni') return true;
  if (rotta.startsWith('/misurazioni/')) {
    return rotta !== '/misurazioni/cliente' && !rotta.startsWith('/misurazioni/cliente/');
  }
  return PREFISSI_SCRITTURA_TOKEN.some(prefisso => rotta === prefisso || rotta.startsWith(`${prefisso}/`));
}

function verificaStatoAttivo(utente, lingua = linguaCorrente()) {
  if (utente.stato !== 'ATTIVO') {
    throw new ErroreNonAutenticato(
      utente.stato === 'BANNATO'
        ? t('autenticazione.accountSospeso', {}, lingua)
        : t('autenticazione.accountInAttesa', {}, lingua)
    );
  }
}

/**
 * Checks that the user of a verified access token still exists and is active,
 * and that their session (the login's refresh token family) is still open: if
 * it was closed from another device, by a logout or because of a theft, the
 * access token stops working right away instead of staying valid until it
 * expires. Used by the REST API (verificaToken) and by the WebSocket.
 * @returns the user's data; throws ErroreNonAutenticato otherwise
 */
export async function controllaSessione(payload, lingua = linguaCorrente()) {
  const utente = await prisma.utente.findUnique({
    where: { id: payload.utenteId },
    select: {
      ...SELEZIONE_UTENTE,
      ...(payload.famiglia && {
        refreshTokens: { where: { famiglia: payload.famiglia, revocato: false }, select: { id: true }, take: 1 }
      })
    }
  });

  if (!utente) {
    throw new ErroreNonAutenticato(t('autenticazione.utenteNonTrovato', {}, lingua));
  }

  // Access tokens from before families existed have none: they expire on their own
  const { refreshTokens, ...datiUtente } = utente;
  if (payload.famiglia && refreshTokens.length === 0) {
    throw new ErroreNonAutenticato(t('autenticazione.sessioneChiusa', {}, lingua));
  }

  verificaStatoAttivo(utente, lingua);

  return datiUtente;
}

async function verificaTokenPersonale(token, req) {
  const record = await prisma.tokenPersonale.findUnique({
    where: { impronta: improntaToken(token) },
    select: {
      id: true,
      ultimoUso: true,
      permessi: true,
      scadeIl: true,
      utente: { select: SELEZIONE_UTENTE }
    }
  });

  if (!record?.utente) {
    throw new ErroreNonAutenticato(t('autenticazione.tokenNonValido'));
  }

  const adesso = new Date();
  if (record.scadeIl && record.scadeIl <= adesso) {
    throw new ErroreNonAutenticato(t('autenticazione.tokenScaduto'));
  }

  verificaStatoAttivo(record.utente);

  const rotta = percorsoSottoApi(req);
  const isLettura = req.method === 'GET' || req.method === 'HEAD';
  const isScrittura = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);

  if (record.permessi === 'LETTURA_SCRITTURA') {
    if (isLettura) {
      if (!rottaConsentitaSoloLettura(rotta)) {
        throw new ErroreNonAutorizzato(t('autenticazione.tokenSoloLetturaRotta'));
      }
    } else if (isScrittura) {
      if (!rottaConsentitaScrittura(rotta)) {
        throw new ErroreNonAutorizzato(t('autenticazione.tokenSoloLetturaRotta'));
      }
    } else {
      throw new ErroreNonAutorizzato(t('autenticazione.tokenSoloLetturaMetodo'));
    }
  } else {
    if (!isLettura) {
      throw new ErroreNonAutorizzato(t('autenticazione.tokenSoloLetturaMetodo'));
    }
    if (!rottaConsentitaSoloLettura(rotta)) {
      throw new ErroreNonAutorizzato(t('autenticazione.tokenSoloLetturaRotta'));
    }
  }

  const utenteIdQuery = req.query?.utenteId;
  if (utenteIdQuery !== undefined && utenteIdQuery !== null && utenteIdQuery !== '' && String(utenteIdQuery) !== String(record.utente.id)) {
    throw new ErroreNonAutorizzato(t('autenticazione.tokenSoloLetturaAltroUtente'));
  }

  const utenteIdBody = req.body?.utenteId;
  if (utenteIdBody !== undefined && utenteIdBody !== null && utenteIdBody !== '' && String(utenteIdBody) !== String(record.utente.id)) {
    throw new ErroreNonAutorizzato(t('autenticazione.tokenSoloLetturaAltroUtente'));
  }

  if (!record.ultimoUso || (adesso.getTime() - record.ultimoUso.getTime()) >= INTERVALLO_ULTIMO_USO_MS) {
    prisma.tokenPersonale.update({
      where: { id: record.id },
      data: { ultimoUso: adesso }
    }).catch(err => logger.warn({ tokenId: record.id, err: err.message }, 'Ultimo uso token non aggiornato'));
  }

  return { utente: record.utente, permessi: record.permessi };
}

/**
 * JWT / personal read-only token authentication middleware.
 * Extracts the token from the Authorization: Bearer <token> header,
 * verifies it and attaches the user to req.utente.
 */
export async function verificaToken(req, res, next) {
  if (req[TOKEN_VERIFICATO]) {
    return next();
  }

  try {
    const headerAuth = req.headers.authorization;

    if (!headerAuth || !headerAuth.startsWith('Bearer ')) {
      throw new ErroreNonAutenticato(t('autenticazione.tokenMancante'));
    }

    const token = headerAuth.split(' ')[1];

    if (token.startsWith(PREFISSO_TOKEN_LETTURA) || token.startsWith(PREFISSO_TOKEN_SCRITTURA)) {
      const { utente: datiUtente, permessi } = await verificaTokenPersonale(token, req);
      // Do not overwrite linguaApp or fusoOrario saved by the user's phone
      req.utente = {
        ...datiUtente,
        famiglia: null,
        soloLettura: permessi === 'SOLA_LETTURA',
        tokenPersonale: true
      };
      req[TOKEN_VERIFICATO] = true;
      return conFuso(fusoDi(datiUtente), next);
    }

    // Verify and decode the JWT
    const payload = jwt.verify(token, process.env.JWT_SEGRETO_ACCESS);

    const datiUtente = await controllaSessione(payload);

    // The app's language, remembered for the messages sent outside a request
    // (push, reminders). It changes rarely: a write only when it does
    if (req.lingua && linguaSupportata(req.headers['accept-language']) && datiUtente.linguaApp !== req.lingua) {
      prisma.utente.update({ where: { id: datiUtente.id }, data: { linguaApp: req.lingua } })
        .catch(err => logger.warn({ utenteId: datiUtente.id, err: err.message }, 'Lingua dell\'app non salvata'));
      datiUtente.linguaApp = req.lingua;
    }

    // The phone's time zone, for the user's days, weeks and reminder hour
    // (utils/date.js). Saved like the language: a write only when it changes
    const fuso = fusoValido(req.headers['x-fuso-orario']);
    if (fuso && datiUtente.fusoOrario !== fuso) {
      prisma.utente.update({ where: { id: datiUtente.id }, data: { fusoOrario: fuso } })
        .catch(err => logger.warn({ utenteId: datiUtente.id, err: err.message }, 'Fuso orario dell\'app non salvato'));
      datiUtente.fusoOrario = fuso;
    }

    // Attach the user to the request, with the session it comes from, and
    // run the rest of the request in their time zone
    req.utente = { ...datiUtente, famiglia: payload.famiglia ?? null };
    req[TOKEN_VERIFICATO] = true;
    conFuso(fusoDi(datiUtente), next);
  } catch (errore) {
    if (errore instanceof ErroreNonAutenticato || errore instanceof ErroreNonAutorizzato) {
      return next(errore);
    }

    if (errore.name === 'TokenExpiredError') {
      return next(new ErroreNonAutenticato(t('autenticazione.tokenScaduto')));
    }

    if (errore.name === 'JsonWebTokenError') {
      return next(new ErroreNonAutenticato(t('autenticazione.tokenNonValido')));
    }

    logger.error({ errore: errore.message }, 'Errore imprevisto nella verifica del token');
    return next(new ErroreNonAutenticato(t('autenticazione.erroreAutenticazione')));
  }
}

/**
 * Optional middleware: if the token is present it verifies it,
 * otherwise it goes on without an authenticated user.
 */
export async function verificaTokenOpzionale(req, res, next) {
  const headerAuth = req.headers.authorization;

  if (!headerAuth || !headerAuth.startsWith('Bearer ')) {
    req.utente = null;
    return next();
  }

  return verificaToken(req, res, next);
}
