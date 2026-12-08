// ============================================
// GymMaster — Public workout-plan sharing and import
// ============================================

import prisma from '../config/database.js';
import { ErroreNonAutorizzato, ErroreNonTrovato } from '../utils/errori.js';
import { improntaToken, nuovoToken } from '../utils/token.js';
import { copiaEserciziScheda, INCLUDI_ALTERNATIVE } from '../services/schede.service.js';
import { tagliaTitolo } from '../validators/schede.schema.js';
import { t } from '../i18n/index.js';

const TRENTA_GIORNI = 30 * 24 * 60 * 60 * 1000;
const INCLUDE_ESERCIZI = {
  include: {
    esercizio: { select: { id: true, nome: true, nomeIt: true, gruppoMuscoloPrimario: true, gruppoMuscoloSecondario: true, tipoCarico: true } },
    alternative: INCLUDI_ALTERNATIVE
  },
  orderBy: { ordineEsecuzione: 'asc' }
};

function esercizioPubblico(esercizio) {
  return {
    nome: esercizio.nome,
    nomeIt: esercizio.nomeIt,
    gruppoMuscoloPrimario: esercizio.gruppoMuscoloPrimario,
    gruppoMuscoloSecondario: esercizio.gruppoMuscoloSecondario,
    tipoCarico: esercizio.tipoCarico
  };
}

// Explicit fields only: no owner, account, session, internal id or timestamp leaks.
function schedaPubblica(scheda) {
  return {
    titolo: scheda.titolo,
    descrizione: scheda.descrizione,
    livello: scheda.livello,
    esercizi: scheda.esercizi.map(e => ({
      serieTarget: e.serieTarget,
      repTarget: e.repTarget,
      misura: e.misura,
      secondiTarget: e.secondiTarget,
      perLato: e.perLato,
      regolaProgressione: e.regolaProgressione,
      serieMax: e.serieMax,
      recuperoSecondi: e.recuperoSecondi,
      rpeTarget: e.rpeTarget,
      ordineEsecuzione: e.ordineEsecuzione,
      gruppo: e.gruppo,
      note: e.note,
      riscaldamento: e.riscaldamento,
      durataMinuti: e.durataMinuti,
      velocitaKmh: e.velocitaKmh,
      inclinazione: e.inclinazione,
      livelloResistenza: e.livelloResistenza,
      distanzaKm: e.distanzaKm,
      esercizio: esercizioPubblico(e.esercizio),
      alternative: e.alternative.map(a => ({ ordine: a.ordine, esercizio: esercizioPubblico(a.esercizio) }))
    }))
  };
}

async function condivisioneValida(token) {
  if (typeof token !== 'string' || token.length < 32 || token.length > 256) return null;
  const voce = await prisma.schedaCondivisione.findUnique({
    where: { tokenHash: improntaToken(token) },
    include: { scheda: true }
  });
  if (!voce || voce.revocatoIl || voce.scadeIl <= new Date()) return null;
  voce.scheda.esercizi = await prisma.esercizioScheda.findMany({
    where: { schedaId: voce.schedaId },
    ...INCLUDE_ESERCIZI
  });
  return voce;
}

async function schedaDelProprietario(req, schedaId) {
  const scheda = await prisma.schedaAllenamento.findUnique({ where: { id: schedaId }, select: { creatoreId: true } });
  if (!scheda) throw new ErroreNonTrovato(t('schedeController.schedaNonTrovata'));
  if (scheda.creatoreId !== req.utente.id) throw new ErroreNonAutorizzato(t('condivisioniController.nonPuoiCondividere'));
  // A public link exposes the plan to anyone: personal API tokens cannot create or revoke it
  if (req.utente.tokenPersonale) throw new ErroreNonAutorizzato(t('condivisioniController.soloDallApp'));
  return scheda;
}

export async function creaCondivisione(req, res, next) {
  try {
    const schedaId = parseInt(req.params.id);
    await schedaDelProprietario(req, schedaId);
    const token = nuovoToken();
    const voce = await prisma.$transaction(async tx => {
      await tx.schedaCondivisione.updateMany({ where: { schedaId, revocatoIl: null }, data: { revocatoIl: new Date() } });
      return tx.schedaCondivisione.create({
        data: { schedaId, tokenHash: improntaToken(token), scadeIl: new Date(Date.now() + TRENTA_GIORNI) }
      });
    });
    res.status(201).json({
      successo: true,
      dati: { id: voce.id, link: `${req.protocol}://${req.get('host')}/condivisione/${token}`, scadeIl: voce.scadeIl }
    });
  } catch (errore) { next(errore); }
}

export async function revocaCondivisione(req, res, next) {
  try {
    await schedaDelProprietario(req, parseInt(req.params.id));
    const risultato = await prisma.schedaCondivisione.updateMany({
      where: { schedaId: parseInt(req.params.id), revocatoIl: null },
      data: { revocatoIl: new Date() }
    });
    res.json({ successo: true, dati: { revocati: risultato.count } });
  } catch (errore) { next(errore); }
}

export async function leggiCondivisione(req, res, next) {
  try {
    const voce = await condivisioneValida(req.params.token);
    if (!voce) throw new ErroreNonTrovato(t('condivisioniController.linkNonValido'));
    res.json({ successo: true, dati: schedaPubblica(voce.scheda), scadeIl: voce.scadeIl });
  } catch (errore) { next(errore); }
}

export async function importaCondivisione(req, res, next) {
  try {
    const voce = await condivisioneValida(req.params.token);
    if (!voce) throw new ErroreNonTrovato(t('condivisioniController.linkNonValido'));
    const sorgente = voce.scheda;
    const nuova = await prisma.schedaAllenamento.create({
      data: {
        titolo: tagliaTitolo(t('schedeController.copiaTitolo', { titolo: sorgente.titolo })),
        descrizione: sorgente.descrizione,
        livello: sorgente.livello,
        visibilita: 'PERSONALE',
        creatoreId: req.utente.id,
        esercizi: sorgente.esercizi.length ? { create: copiaEserciziScheda(sorgente.esercizi) } : undefined
      },
      include: { esercizi: { include: { alternative: INCLUDI_ALTERNATIVE }, orderBy: { ordineEsecuzione: 'asc' } } }
    });
    res.status(201).json({ successo: true, dati: nuova });
  } catch (errore) { next(errore); }
}
