// ============================================
// GymMaster — Personal read-only API tokens
// ============================================
//
// Long-lived bearer tokens (prefixed with gm_ro_) for external assistants and
// scripts. Only the SHA-256 fingerprint and a short prefix are stored in the
// database; the full token is returned once when created.

import prisma from '../config/database.js';
import { ErroreNonTrovato, ErroreValidazione } from '../utils/errori.js';
import { nuovoToken, improntaToken } from '../utils/token.js';
import { t } from '../i18n/index.js';
import logger from '../utils/logger.js';

export const PREFISSO_TOKEN_LETTURA = 'gm_ro_';
export const PREFISSO_TOKEN_SCRITTURA = 'gm_rw_';
export const DURATA_DEFAULT_SCRITTURA_GIORNI = 90;
export const DURATA_MAX_GIORNI = 365;
export const PREFISSO_TOKEN_PERSONALE = PREFISSO_TOKEN_LETTURA;
export const LUNGHEZZA_PREFISSO_VISIBILE = 14;
export const MAX_TOKEN_PERSONALI = 5;

const SELEZIONE_METADATI = {
  id: true,
  nome: true,
  prefisso: true,
  creatoIl: true,
  ultimoUso: true,
  permessi: true,
  scadeIl: true
};

/** Lists all read-only tokens of a user (metadata only, never the fingerprint). */
export function elencaTokenPersonali(utenteId) {
  return prisma.tokenPersonale.findMany({
    where: { utenteId },
    orderBy: [{ creatoIl: 'desc' }, { id: 'desc' }],
    select: SELEZIONE_METADATI
  });
}

/** Creates a new read-only token, enforcing the per-user ceiling. */
export async function creaTokenPersonale(utenteId, nome, { permessi = 'SOLA_LETTURA', durataGiorni } = {}) {
  const prefissoTipo = permessi === 'LETTURA_SCRITTURA' ? PREFISSO_TOKEN_SCRITTURA : PREFISSO_TOKEN_LETTURA;
  const token = `${prefissoTipo}${nuovoToken(32)}`;
  const prefisso = token.slice(0, LUNGHEZZA_PREFISSO_VISIBILE);
  const impronta = improntaToken(token);

  let scadeIl = null;
  if (typeof durataGiorni === 'number') {
    scadeIl = new Date(Date.now() + durataGiorni * 24 * 60 * 60 * 1000);
  } else if (durataGiorni === undefined && permessi === 'LETTURA_SCRITTURA') {
    scadeIl = new Date(Date.now() + DURATA_DEFAULT_SCRITTURA_GIORNI * 24 * 60 * 60 * 1000);
  }

  const creato = await prisma.$transaction(async (tx) => {
    // Serialize token creation per user so concurrent requests cannot exceed MAX_TOKEN_PERSONALI
    await tx.$queryRaw`SELECT id FROM utenti WHERE id = ${utenteId} FOR UPDATE`;
    const esistenti = await tx.tokenPersonale.count({ where: { utenteId } });
    if (esistenti >= MAX_TOKEN_PERSONALI) {
      throw new ErroreValidazione(t('utentiService.troppiTokenPersonali', { max: MAX_TOKEN_PERSONALI }));
    }
    return tx.tokenPersonale.create({
      data: { utenteId, nome, prefisso, impronta, permessi, scadeIl },
      select: SELEZIONE_METADATI
    });
  });

  logger.info({ utenteId, tokenId: creato.id }, 'Token API di sola lettura creato');
  return { ...creato, token };
}

/** Revokes one token belonging to the user; throws 404 if not found or not theirs. */
export async function revocaTokenPersonale(utenteId, tokenId) {
  const { count } = await prisma.tokenPersonale.deleteMany({
    where: { id: tokenId, utenteId }
  });
  if (count === 0) {
    throw new ErroreNonTrovato(t('utentiService.tokenPersonaleNonTrovato'));
  }
  logger.info({ utenteId, tokenId }, 'Token API di sola lettura revocato');
}

/** Revokes all read-only tokens of a user (e.g. on password change or reset). */
export async function revocaTuttiITokenPersonali(utenteId) {
  const { count } = await prisma.tokenPersonale.deleteMany({ where: { utenteId } });
  if (count > 0) {
    logger.info({ utenteId, righe: count }, 'Token API di sola lettura revocati');
  }
  return count;
}
