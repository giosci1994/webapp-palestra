// ============================================
// GymMaster — Workouts recorded afterwards
// Shared validation and persistence for past and imported workouts
// ============================================

import prisma from '../config/database.js';
import { ErroreNonTrovato, ErroreNonAutorizzato, ErroreValidazione } from '../utils/errori.js';
import { t } from '../i18n/index.js';
import { giornoLocale } from '../utils/date.js';
import { controllaRecord, STATI_DA_CHIUDERE } from './conclusioneSessione.service.js';
import { volumeDi, leggiTipo } from '../utils/tipiSerie.js';
import { pesoCorporeoDi, supportaCaricoConSegno } from '../utils/carico.js';
import { ID_MASSIMO, TESTO_LIBERO_MASSIMO } from '../middleware/validazione.js';
import { gruppiPerEsercizio } from '../utils/superset.js';
import logger from '../utils/logger.js';
import { SECONDI_MAX } from '../utils/misuraSerie.js';

const DURATA_MIN = 1;
export const DURATA_MAX = 600;
const ANNI_INDIETRO_MAX = 2;
export const TOLLERANZA_FUTURO_MS = 5 * 60 * 1000;
const SEDUTE_IMPORT_MAX = 25;
const SERIE_IMPORT_MAX = 300;

function parseIdFacoltativo(valore) {
  if (valore === undefined || valore === null) return null;
  if (typeof valore === 'string' && !/^\d+$/.test(valore)) return NaN;
  if (typeof valore !== 'number' && typeof valore !== 'string') return NaN;
  const id = Number(valore);
  return Number.isInteger(id) && id >= 1 && id <= ID_MASSIMO ? id : NaN;
}

/** Validates optional `esercizioPrevistoId` shape and guarantees it differs from `esercizioId`. */
export function leggiEsercizioPrevistoId(valore, esercizioId) {
  const id = parseIdFacoltativo(valore);
  if (Number.isNaN(id) || (id !== null && id === esercizioId)) {
    throw new ErroreValidazione(t('sessioniController.esercizioPrevistoNonValido'));
  }
  return id;
}

/** Verifies every non-null `esercizioPrevistoId` exists in `Esercizio`. */
export async function verificaEserciziPrevistiEsistenti(ids) {
  const richiesti = [...new Set(ids.filter(id => id != null))];
  if (richiesti.length === 0) return;
  const esistenti = new Set((await prisma.esercizio.findMany({
    where: { id: { in: richiesti } },
    select: { id: true }
  })).map(e => e.id));
  if (richiesti.some(id => !esistenti.has(id))) {
    throw new ErroreValidazione(t('sessioniController.esercizioPrevistoNonValido'));
  }
}

/** The superset group of each exercise in a plan, as it is now. */
export async function gruppiDellaScheda(schedaId) {
  if (schedaId == null) return new Map();
  const esercizi = await prisma.esercizioScheda.findMany({
    where: { schedaId },
    orderBy: { ordineEsecuzione: 'asc' }
  });
  return gruppiPerEsercizio(esercizi);
}

/** Whether each exercise of a plan counts its reps per side, as the plan is now. */
export async function perLatoDellaScheda(schedaId) {
  if (schedaId == null) return new Map();
  const esercizi = await prisma.esercizioScheda.findMany({
    where: { schedaId },
    select: { esercizioId: true, perLato: true }
  });
  return new Map(esercizi.map(e => [e.esercizioId, e.perLato]));
}

/**
 * The seconds of a timed set stated by the client: whole, from 1 to
 * SECONDI_MAX. Missing or null means the set is by reps (null).
 */
export function leggiSecondiSerie(grezzo, n) {
  if (grezzo == null || grezzo === '') return null;
  const secondi = typeof grezzo === 'string' && /^\d+$/.test(grezzo) ? Number(grezzo) : grezzo;
  if (!Number.isInteger(secondi) || secondi < 1 || secondi > SECONDI_MAX) {
    throw new ErroreValidazione(n === undefined
      ? t('sessioniController.campoNonValido', { campo: 'secondiEffettivi' })
      : t('sessioniController.serie.secondiNonValidi', { n }));
  }
  return secondi;
}

/** The `perLato` flag stated by the client: only a real boolean, anything else is "not stated" (undefined). */
export const leggiPerLato = grezzo => (typeof grezzo === 'boolean' ? grezzo : undefined);

/** A number from a set or workout body, with the same parsing as the live routes. */
export function leggiNumero(grezzo, campo, { intero = false, n } = {}) {
  const v = intero ? parseInt(grezzo) : parseFloat(grezzo);
  if (Number.isNaN(v)) return null;
  if (!Number.isFinite(v) || (intero && Math.abs(v) > ID_MASSIMO)) throw erroreCampo(campo, n);
  return v;
}

/** Free text shared by workouts and sets; empty text means none. */
export function leggiTesto(grezzo, campo, n) {
  if (!grezzo) return null;
  if (typeof grezzo !== 'string') throw erroreCampo(campo, n);
  controllaLunghezza(grezzo, campo, n);
  return grezzo;
}

/** 400 for text beyond the common free-text limit. */
export function controllaLunghezza(testo, campo, n) {
  if (testo.length <= TESTO_LIBERO_MASSIMO) return;
  const variabili = { campo, n, max: TESTO_LIBERO_MASSIMO };
  throw new ErroreValidazione(n === undefined
    ? t('sessioniController.testoTroppoLungo', variabili)
    : t('sessioniController.serie.testoTroppoLungo', variabili));
}

/** 400 for an invalid field; with `n`, the message identifies the set. */
export function erroreCampo(campo, n) {
  return new ErroreValidazione(n === undefined
    ? t('sessioniController.campoNonValido', { campo })
    : t('sessioniController.serie.campoNonValido', { campo, n }));
}

/** The start of a set's error message ("Set 3: "). */
export const prefissoSerie = n => `${t('sessioniController.prefissoSerie', { n })} `;

/** Start stated by the client; imports accept any date from the Unix epoch onwards. */
export function leggiInizio(valore, { importazione = false } = {}) {
  if (importazione && (typeof valore !== 'string' || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(valore))) {
    throw new ErroreValidazione(t('sessioniController.dataNonValida'));
  }
  const inizio = new Date(valore);
  if (Number.isNaN(inizio.getTime())) throw new ErroreValidazione(t('sessioniController.dataNonValida'));
  if (inizio.getTime() > Date.now() + TOLLERANZA_FUTURO_MS) {
    throw new ErroreValidazione(t('sessioniController.inizioNelFuturo'));
  }
  if (importazione) {
    if (inizio.getTime() < 0) throw new ErroreValidazione(t('sessioniController.importazione.primaDel1970'));
    return inizio;
  }
  const limite = new Date();
  limite.setFullYear(limite.getFullYear() - ANNI_INDIETRO_MAX);
  if (inizio < limite) {
    throw new ErroreValidazione(t('sessioniController.troppoVecchio', { count: ANNI_INDIETRO_MAX }));
  }
  return inizio;
}

/** Duration in minutes of a workout stated by the client. */
export function leggiDurata(valore) {
  const durata = parseInt(valore);
  if (Number.isNaN(durata) || durata < DURATA_MIN || durata > DURATA_MAX) {
    throw new ErroreValidazione(t('sessioniController.durataFuoriLimiti', { min: DURATA_MIN, max: DURATA_MAX }));
  }
  return durata;
}

/**
 * Validates and normalizes sets without writing anything. `perLatoScheda`
 * (esercizioId → per side, from perLatoDellaScheda) is what the plan says
 * for a set that does not state it, as when a set is logged live.
 */
export function preparaSeriePassate(righe, { importazione = false, perLatoScheda = new Map() } = {}) {
  return righe.map((r, i) => {
    const n = i + 1;
    if (!r || typeof r !== 'object') throw new ErroreValidazione(t('sessioniController.serie.nonValida', { n }));
    const esercizioId = parseInt(r.esercizioId);
    const serieNumero = parseInt(r.serieNumero);
    if (Number.isNaN(esercizioId) || Number.isNaN(serieNumero)) {
      throw new ErroreValidazione(t('sessioniController.serie.obbligatori', { n }));
    }
    if (!(esercizioId >= 1 && esercizioId <= ID_MASSIMO)) throw erroreCampo('esercizioId', n);
    if (!(serieNumero >= 0 && serieNumero <= ID_MASSIMO)) throw erroreCampo('serieNumero', n);
    const peso = r.pesoEffettivo != null ? parseFloat(r.pesoEffettivo) : 0;
    const rep = r.repEffettive != null ? parseInt(r.repEffettive) : 0;
    if (!Number.isFinite(peso)) throw new ErroreValidazione(t('sessioniController.serie.pesoNonValido', { n }));
    if (Number.isNaN(rep) || Math.abs(rep) > ID_MASSIMO) {
      throw new ErroreValidazione(t('sessioniController.serie.ripetizioniNonValide', { n }));
    }
    if (rep < 0) throw new ErroreValidazione(t('sessioniController.serie.negativi', { n }));
    if (peso < -500 || peso > 1000) throw new ErroreValidazione(t('sessioniController.serie.pesoNonValido', { n }));
    const esercizioPrevistoId = importazione ? null : leggiEsercizioPrevistoId(r.esercizioPrevistoId, esercizioId);
    const opzionale = (campo, intero) => (r[campo] != null ? leggiNumero(r[campo], campo, { intero, n }) : null);
    const secondiEffettivi = leggiSecondiSerie(r.secondiEffettivi, n);
    const preparata = {
      esercizioId,
      esercizioPrevistoId,
      serieNumero,
      tipo: leggiTipo(r.tipo, prefissoSerie(n)),
      pesoEffettivo: peso,
      // A timed set has no reps
      repEffettive: secondiEffettivi === null ? rep : 0,
      rpe: opzionale('rpe', true),
      secondiEffettivi,
      perLato: leggiPerLato(r.perLato) ?? perLatoScheda.get(esercizioPrevistoId ?? esercizioId) ?? false,
      completato: importazione ? true : r.completato !== false,
      noteSerie: leggiTesto(r.noteSerie, 'noteSerie', n),
      distanzaKm: opzionale('distanzaKm', false),
      durataMinuti: opzionale('durataMinuti', true)
    };
    if (!importazione) {
      Object.assign(preparata, {
        livelloResistenza: opzionale('livelloResistenza', true),
        velocitaKmh: opzionale('velocitaKmh', false),
        inclinazione: opzionale('inclinazione', false)
      });
    }
    return preparata;
  });
}

/** Checks exercises and signed loads, returning the load type of each exercise. */
async function verificaEserciziSerie(preparate) {
  const tipoPerEsercizio = new Map();
  if (preparate.length === 0) return tipoPerEsercizio;
  const trovati = await prisma.esercizio.findMany({
    where: { id: { in: [...new Set(preparate.map(r => r.esercizioId))] } },
    select: { id: true, tipoCarico: true }
  });
  for (const e of trovati) tipoPerEsercizio.set(e.id, e.tipoCarico);
  const mancante = preparate.findIndex(r => !tipoPerEsercizio.has(r.esercizioId));
  if (mancante !== -1) {
    throw new ErroreValidazione(t('sessioniController.serie.esercizioNonTrovato', { n: mancante + 1 }));
  }
  const pesoNegativo = preparate.findIndex(
    r => !supportaCaricoConSegno(tipoPerEsercizio.get(r.esercizioId)) && r.pesoEffettivo < 0
  );
  if (pesoNegativo !== -1) {
    throw new ErroreValidazione(t('sessioniController.serie.pesoNonValido', { n: pesoNegativo + 1 }));
  }
  await verificaEserciziPrevistiEsistenti(preparate.map(r => r.esercizioPrevistoId));
  return tipoPerEsercizio;
}

async function volumeDelleSerie(utenteId, preparate, tipoPerEsercizio) {
  const pesoCorporeo = await pesoCorporeoDi(prisma, utenteId);
  return volumeDi(
    preparate.map(r => ({ ...r, tipoCarico: tipoPerEsercizio.get(r.esercizioId) })),
    pesoCorporeo
  );
}

/** Records a past workout exactly as the existing `/passata` endpoint does. */
export async function salvaSessionePassata(utenteId, corpo) {
  const { schedaId, dataInizio, durataMinuti, minutiRiscaldamento, noteFinali, serie } = corpo;
  const idScheda = schedaId == null ? null : parseInt(schedaId);
  if (idScheda !== null && !(idScheda >= 1 && idScheda <= ID_MASSIMO)) {
    throw new ErroreValidazione(t('sessioniController.schedaIdNonValido'));
  }

  const inizio = leggiInizio(dataInizio);
  const durata = leggiDurata(durataMinuti);
  const riscaldamento = minutiRiscaldamento != null
    ? leggiNumero(minutiRiscaldamento, 'minutiRiscaldamento', { intero: true })
    : null;
  const note = leggiTesto(noteFinali, 'noteFinali');

  if (idScheda != null) {
    const scheda = await prisma.schedaAllenamento.findUnique({
      where: { id: idScheda },
      select: { id: true, creatoreId: true, visibilita: true }
    });
    if (!scheda) throw new ErroreNonTrovato(t('sessioniController.schedaNonTrovata'));
    if (scheda.creatoreId !== utenteId && scheda.visibilita !== 'GLOBALE') {
      throw new ErroreNonAutorizzato(t('sessioniController.schedaNonAccessibile'));
    }
  }

  const preparate = preparaSeriePassate(Array.isArray(serie) ? serie : [], { perLatoScheda: await perLatoDellaScheda(idScheda) });
  const tipoPerEsercizio = await verificaEserciziSerie(preparate);
  const gruppi = await gruppiDellaScheda(idScheda);
  for (const r of preparate) r.gruppo = gruppi.get(r.esercizioPrevistoId ?? r.esercizioId) ?? null;
  const volume = await volumeDelleSerie(utenteId, preparate, tipoPerEsercizio);
  const fine = new Date(inizio.getTime() + durata * 60000);

  const sessione = await prisma.$transaction(async tx => {
    const creata = await tx.sessioneAllenamento.create({
      data: {
        utenteId,
        schedaId: idScheda,
        dataInizio: inizio,
        dataFine: fine,
        durataMinuti: durata,
        minutiRiscaldamento: riscaldamento,
        volumeTotaleKg: Math.round(volume * 10) / 10,
        noteFinali: note
      }
    });
    if (preparate.length > 0) {
      await tx.logSerie.createMany({ data: preparate.map(r => ({ ...r, sessioneId: creata.id })) });
    }
    if (idScheda != null) {
      await tx.allenamentoPianificato.updateMany({
        where: {
          utenteId, schedaId: idScheda, data: giornoLocale(inizio),
          stato: { in: STATI_DA_CHIUDERE }, sessioneId: null
        },
        data: { stato: 'COMPLETATO', sessioneId: creata.id }
      });
    }
    return creata;
  });

  const recordPersonali = await controllaRecord(utenteId, preparate.filter(r => r.completato), inizio);
  return { sessione, recordPersonali };
}

function gruppoImportato(valore, n) {
  if (valore === null || valore === undefined) return null;
  if (!Number.isInteger(valore) || valore < 1 || valore > ID_MASSIMO) throw erroreCampo('gruppo', n);
  return valore;
}

async function importaSeduta(utenteId, seduta) {
  if (!seduta || typeof seduta !== 'object' || Array.isArray(seduta)) {
    throw new ErroreValidazione(t('sessioniController.importazione.sedutaNonValida'));
  }
  const chiave = leggiTesto(seduta.chiave, 'chiave');
  if (!chiave) throw new ErroreValidazione(t('sessioniController.importazione.chiaveObbligatoria'));
  const titolo = leggiTesto(seduta.titolo, 'titolo');
  const inizio = leggiInizio(seduta.dataInizio, { importazione: true });
  const durata = seduta.durataMinuti == null ? null : leggiDurata(seduta.durataMinuti);
  const note = leggiTesto(seduta.noteFinali, 'noteFinali');
  if (!Array.isArray(seduta.serie) || seduta.serie.length < 1 || seduta.serie.length > SERIE_IMPORT_MAX) {
    throw new ErroreValidazione(t('sessioniController.importazione.serieFuoriLimiti', { max: SERIE_IMPORT_MAX }));
  }

  const preparate = preparaSeriePassate(seduta.serie, { importazione: true });
  preparate.forEach((r, i) => { r.gruppo = gruppoImportato(seduta.serie[i].gruppo, i + 1); });
  const tipoPerEsercizio = await verificaEserciziSerie(preparate);
  const volume = await volumeDelleSerie(utenteId, preparate, tipoPerEsercizio);
  const fine = durata === null ? inizio : new Date(inizio.getTime() + durata * 60000);

  return prisma.$transaction(async tx => {
    const creata = await tx.sessioneAllenamento.create({
      data: {
        utenteId,
        schedaId: null,
        titolo,
        dataInizio: inizio,
        dataFine: fine,
        durataMinuti: durata,
        volumeTotaleKg: Math.round(volume * 10) / 10,
        noteFinali: note
      }
    });
    await tx.logSerie.createMany({ data: preparate.map(r => ({ ...r, sessioneId: creata.id })) });
    await controllaRecord(utenteId, preparate, inizio, tx);
    return creata.id;
  });
}

/** Imports each workout independently; validation and unexpected errors stay per workout. */
export async function importaSessioni(utenteId, corpo) {
  const sedute = corpo?.sedute;
  if (!Array.isArray(sedute) || sedute.length < 1 || sedute.length > SEDUTE_IMPORT_MAX) {
    throw new ErroreValidazione(t('sessioniController.importazione.seduteFuoriLimiti', { max: SEDUTE_IMPORT_MAX }));
  }
  const risultati = [];
  for (const seduta of sedute) {
    const chiave = typeof seduta?.chiave === 'string' ? seduta.chiave : null;
    try {
      const id = await importaSeduta(utenteId, seduta);
      risultati.push({ chiave, importata: true, id });
    } catch (errore) {
      if (!(errore instanceof ErroreValidazione)) {
        logger.error({ utenteId, chiave, errore: errore.message, stack: errore.stack }, 'Importazione seduta fallita');
      }
      risultati.push({
        chiave,
        importata: false,
        errore: errore instanceof ErroreValidazione
          ? errore.message
          : t('sessioniController.importazione.erroreInterno')
      });
    }
  }
  return risultati;
}

/** Every workout start of one user, for client-side duplicate detection. */
export async function iniziSessioni(utenteId) {
  const sessioni = await prisma.sessioneAllenamento.findMany({
    where: { utenteId },
    select: { dataInizio: true },
    orderBy: [{ dataInizio: 'asc' }, { id: 'asc' }]
  });
  return sessioni.map(s => s.dataInizio);
}
