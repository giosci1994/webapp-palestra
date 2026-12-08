// ============================================
// GymMaster — Workout plans controller
// ============================================

import prisma from '../config/database.js';
import { ErroreNonTrovato, ErroreNonAutorizzato, ErroreValidazione } from '../utils/errori.js';
import { generaDocxSchede } from '../services/schedaDocx.service.js';
import { generaPdfSchede } from '../services/schedaPdf.service.js';
import { nomeFileDocumento } from '../services/schedaDocumento.js';
import { t } from '../i18n/index.js';
import { ID_MASSIMO } from '../middleware/validazione.js';
import {
  eliminaScheda as eliminaSchedaTenendoAllenamenti, mappaEsercizioScheda, copiaEserciziScheda, conPerLatoDiBase,
  INCLUDI_ALTERNATIVE, verificaAlternativeScheda, mappaAlternative
} from '../services/schede.service.js';
import { normalizzaGruppi } from '../utils/superset.js';
import { tagliaTitolo } from '../validators/schede.schema.js';
import { campiRegolaProgressione, erroreRegolaProgressione } from '../utils/regolaProgressione.js';

/**
 * Throws a 404 if one of the exercises does not exist: without the check the
 * foreign key of the exercises in a plan made the database answer with an
 * error, and the client a 500.
 */
async function verificaEserciziEsistenti(ids) {
  const richiesti = [...new Set(ids)];
  if (richiesti.length === 0) return;
  const esistenti = new Set((await prisma.esercizio.findMany({
    where: { id: { in: richiesti } },
    select: { id: true }
  })).map(e => e.id));
  const mancante = richiesti.find(id => !esistenti.has(id));
  if (mancante !== undefined) throw new ErroreNonTrovato(t('schedeController.esercizioNonTrovato', { id: mancante }));
}

/** List of the user's plans + global plans */
export async function listaSchede(req, res, next) {
  try {
    const schede = await prisma.schedaAllenamento.findMany({
      where: {
        OR: [
          { creatoreId: req.utente.id, assegnataDaPTId: null },
          { visibilita: 'GLOBALE' }
        ]
      },
      include: {
        creatore: { select: { id: true, nome: true, ruolo: true } },
        esercizi: {
          include: {
            esercizio: { select: { id: true, nome: true, nomeIt: true, gruppoMuscoloPrimario: true, tipoCarico: true } },
            alternative: INCLUDI_ALTERNATIVE
          },
          orderBy: { ordineEsecuzione: 'asc' }
        },
        _count: { select: { sessioni: true } }
      },
      orderBy: { creatoIl: 'desc' }
    });

    res.json({ successo: true, dati: schede });
  } catch (errore) { next(errore); }
}

/** Details of a single plan */
export async function dettaglioScheda(req, res, next) {
  try {
    const scheda = await prisma.schedaAllenamento.findUnique({
      where: { id: parseInt(req.params.id) },
      include: {
        creatore: { select: { id: true, nome: true } },
        esercizi: {
          include: {
            esercizio: {
              include: {
                attrezzatura: { select: { id: true, nome: true, categoria: true } }
              }
            },
            alternative: INCLUDI_ALTERNATIVE
          },
          orderBy: { ordineEsecuzione: 'asc' }
        }
      }
    });

    if (!scheda) throw new ErroreNonTrovato(t('schedeController.schedaNonTrovata'));

    // Check access: owner or global plan
    if (scheda.creatoreId !== req.utente.id && scheda.visibilita !== 'GLOBALE') {
      throw new ErroreNonAutorizzato(t('schedeController.schedaNonAccessibile'));
    }

    res.json({ successo: true, dati: scheda });
  } catch (errore) { next(errore); }
}

/** Creates a new plan */
export async function creaScheda(req, res, next) {
  try {
    const { titolo, descrizione, livello, visibilita, esercizi } = req.body;

    if (!titolo) throw new ErroreValidazione(t('schedeController.titoloObbligatorio'));

    // Only admins/personal trainers can create global plans (never via personal API tokens)
    const vis = visibilita || 'PERSONALE';
    if (vis === 'GLOBALE' && (req.utente.tokenPersonale || !['SUPERADMIN', 'PERSONAL_TRAINER'].includes(req.utente.ruolo))) {
      throw new ErroreNonAutorizzato(t('schedeController.soloAdminPtGlobali'));
    }
    await verificaEserciziEsistenti((esercizi || []).map(e => e.esercizioId));
    await verificaAlternativeScheda(esercizi || []);
    const conLato = await conPerLatoDiBase(esercizi || []);

    const scheda = await prisma.schedaAllenamento.create({
      data: {
        titolo,
        descrizione,
        livello: livello || 'BASE',
        visibilita: vis,
        creatoreId: req.utente.id,
        esercizi: esercizi?.length ? {
          create: normalizzaGruppi(conLato).map((e, i) => mappaEsercizioScheda(e, i + 1))
        } : undefined
      },
      include: {
        esercizi: {
          include: {
            esercizio: { select: { id: true, nome: true, nomeIt: true, gruppoMuscoloPrimario: true, tipoCarico: true } },
            alternative: INCLUDI_ALTERNATIVE
          },
          orderBy: { ordineEsecuzione: 'asc' }
        }
      }
    });

    res.status(201).json({ successo: true, dati: scheda });
  } catch (errore) { next(errore); }
}

/** Clones a plan (global or one's own) as a new personal plan of the user */
export async function clonaScheda(req, res, next) {
  try {
    const id = parseInt(req.params.id);
    const sorgente = await prisma.schedaAllenamento.findUnique({
      where: { id },
      include: {
        esercizi: {
          include: { alternative: { orderBy: { ordine: 'asc' } } },
          orderBy: { ordineEsecuzione: 'asc' }
        }
      }
    });
    if (!sorgente) throw new ErroreNonTrovato(t('schedeController.schedaNonTrovata'));

    // Access: can be cloned only if global or owned by the user
    if (sorgente.visibilita !== 'GLOBALE' && sorgente.creatoreId !== req.utente.id) {
      throw new ErroreNonAutorizzato(t('schedeController.nonPuoiClonare'));
    }

    const nuova = await prisma.schedaAllenamento.create({
      data: {
        titolo: tagliaTitolo(t('schedeController.copiaTitolo', { titolo: sorgente.titolo })),
        descrizione: sorgente.descrizione,
        livello: sorgente.livello,
        visibilita: 'PERSONALE',
        creatoreId: req.utente.id,
        esercizi: sorgente.esercizi.length ? {
          create: copiaEserciziScheda(sorgente.esercizi)
        } : undefined
      },
      include: {
        esercizi: {
          include: {
            esercizio: { select: { id: true, nome: true, nomeIt: true, gruppoMuscoloPrimario: true, tipoCarico: true } },
            alternative: INCLUDI_ALTERNATIVE
          },
          orderBy: { ordineEsecuzione: 'asc' }
        }
      }
    });

    res.status(201).json({ successo: true, dati: nuova });
  } catch (errore) { next(errore); }
}

/** Updates a plan */
export async function aggiornaScheda(req, res, next) {
  try {
    const id = parseInt(req.params.id);
    const schedaEsistente = await prisma.schedaAllenamento.findUnique({ where: { id } });
    if (!schedaEsistente) throw new ErroreNonTrovato(t('schedeController.schedaNonTrovata'));
    if (schedaEsistente.creatoreId !== req.utente.id && (req.utente.tokenPersonale || req.utente.ruolo !== 'SUPERADMIN')) {
      throw new ErroreNonAutorizzato(t('schedeController.nonPuoiModificare'));
    }
    if (req.utente.tokenPersonale && (schedaEsistente.visibilita === 'GLOBALE' || schedaEsistente.assegnataDaPTId !== null)) {
      throw new ErroreNonAutorizzato(t('schedeController.nonPuoiModificare'));
    }

    const { titolo, descrizione, livello, visibilita, esercizi } = req.body;
    if (req.utente.tokenPersonale && visibilita === 'GLOBALE') {
      throw new ErroreNonAutorizzato(t('schedeController.soloAdminPtGlobali'));
    }
    await verificaEserciziEsistenti((esercizi || []).map(e => e.esercizioId));
    await verificaAlternativeScheda(esercizi || []);
    const conLato = Array.isArray(esercizi) ? await conPerLatoDiBase(esercizi) : esercizi;

    const scheda = await prisma.$transaction(async (tx) => {
      // 1. Update the base data
      await tx.schedaAllenamento.update({
        where: { id },
        data: { titolo, descrizione, livello, visibilita }
      });

      // 2. If exercises are given, recreate them (delete the old ones and add the new ones).
      // Entries omitting `alternative` (undefined) keep the backups already saved
      // for that exercise, while null or [] clears them.
      if (conLato && Array.isArray(conLato)) {
        const esistenti = await tx.esercizioScheda.findMany({
          where: { schedaId: id },
          orderBy: { ordineEsecuzione: 'asc' },
          select: {
            esercizioId: true,
            alternative: { orderBy: { ordine: 'asc' }, select: { esercizioId: true } }
          }
        });
        const codeAlternative = new Map();
        for (const es of esistenti) {
          if (!codeAlternative.has(es.esercizioId)) codeAlternative.set(es.esercizioId, []);
          codeAlternative.get(es.esercizioId).push(es.alternative.map(a => a.esercizioId));
        }

        await tx.esercizioScheda.deleteMany({ where: { schedaId: id } });

        for (const [i, e] of normalizzaGruppi(conLato).entries()) {
          const coda = codeAlternative.get(e.esercizioId);
          const precedenti = coda?.length ? coda.shift() : undefined;
          const voce = e.alternative === undefined && precedenti?.length
            ? { ...e, alternative: precedenti }
            : e;
          await tx.esercizioScheda.create({
            data: { schedaId: id, ...mappaEsercizioScheda(voce, i + 1) }
          });
        }
      }

      // 3. Return the updated plan
      return tx.schedaAllenamento.findUnique({
        where: { id },
        include: {
          esercizi: {
            include: {
              esercizio: { select: { id: true, nome: true, nomeIt: true, gruppoMuscoloPrimario: true, tipoCarico: true } },
              alternative: INCLUDI_ALTERNATIVE
            },
            orderBy: { ordineEsecuzione: 'asc' }
          }
        }
      });
    });

    res.json({ successo: true, dati: scheda });
  } catch (errore) { next(errore); }
}

/** Deletes a plan */
export async function eliminaScheda(req, res, next) {
  try {
    const id = parseInt(req.params.id);
    const scheda = await prisma.schedaAllenamento.findUnique({ where: { id } });
    if (!scheda) throw new ErroreNonTrovato(t('schedeController.schedaNonTrovata'));
    if (scheda.creatoreId !== req.utente.id && (req.utente.tokenPersonale || req.utente.ruolo !== 'SUPERADMIN')) {
      throw new ErroreNonAutorizzato(t('schedeController.nonPuoiEliminare'));
    }
    if (req.utente.tokenPersonale && (scheda.visibilita === 'GLOBALE' || scheda.assegnataDaPTId !== null)) {
      throw new ErroreNonAutorizzato(t('schedeController.nonPuoiEliminare'));
    }

    // The workouts done with it stay, as free workouts
    await eliminaSchedaTenendoAllenamenti(id);

    res.json({ successo: true, messaggio: t('schedeController.schedaEliminata') });
  } catch (errore) { next(errore); }
}

// --- Favourite plans: the star, for each user ---

/** The plans a user sees in the lists: their own and the global ones */
const visibilePer = utenteId => ({ OR: [{ creatoreId: utenteId }, { visibilita: 'GLOBALE' }] });

/** GET /api/v1/schede/preferite — The ids of the favourite plans, most recent first */
export async function listaPreferite(req, res, next) {
  try {
    // A global plan that went back to personal is no longer the user's to see
    const preferite = await prisma.schedaPreferita.findMany({
      where: { utenteId: req.utente.id, scheda: visibilePer(req.utente.id) },
      orderBy: { creatoIl: 'desc' },
      select: { schedaId: true }
    });
    res.json({ successo: true, dati: preferite.map(p => p.schedaId) });
  } catch (errore) { next(errore); }
}

/** PUT /api/v1/schede/:id/preferita — Adds the star (repeating it changes nothing) */
export async function aggiungiPreferita(req, res, next) {
  try {
    const schedaId = parseInt(req.params.id, 10);
    const scheda = await prisma.schedaAllenamento.findUnique({ where: { id: schedaId }, select: { creatoreId: true, visibilita: true } });
    if (!scheda) throw new ErroreNonTrovato(t('schedeController.schedaNonTrovata'));
    if (scheda.creatoreId !== req.utente.id && scheda.visibilita !== 'GLOBALE') {
      throw new ErroreNonAutorizzato(t('schedeController.schedaNonAccessibile'));
    }
    await prisma.schedaPreferita.upsert({
      where: { utenteId_schedaId: { utenteId: req.utente.id, schedaId } },
      create: { utenteId: req.utente.id, schedaId },
      update: {}
    });
    res.json({ successo: true });
  } catch (errore) { next(errore); }
}

/** DELETE /api/v1/schede/:id/preferita — Removes the star (even if it was not there, or the plan is gone) */
export async function togliPreferita(req, res, next) {
  try {
    await prisma.schedaPreferita.deleteMany({ where: { utenteId: req.utente.id, schedaId: parseInt(req.params.id, 10) } });
    res.json({ successo: true });
  } catch (errore) { next(errore); }
}

/** Adds an exercise to a plan */
export async function aggiungiEsercizio(req, res, next) {
  try {
    const schedaId = parseInt(req.params.id);
    const { esercizioId, serieTarget, repTarget, recuperoSecondi, rpeTarget, alternative } = req.body;

    // Check ownership
    const scheda = await prisma.schedaAllenamento.findUnique({ where: { id: schedaId } });
    if (!scheda) throw new ErroreNonTrovato(t('schedeController.schedaNonTrovata'));
    if (scheda.creatoreId !== req.utente.id && req.utente.ruolo !== 'SUPERADMIN') {
      throw new ErroreNonAutorizzato(t('schedeController.nonPuoiModificare'));
    }
    await verificaEserciziEsistenti([esercizioId]);
    await verificaAlternativeScheda([{ esercizioId, alternative }]);
    const [voce] = await conPerLatoDiBase([{ esercizioId, misura: req.body.misura, secondiTarget: req.body.secondiTarget, perLato: req.body.perLato }]);
    const aTempo = voce.misura === 'TEMPO';

    // Find the current highest order
    const ultimo = await prisma.esercizioScheda.findFirst({
      where: { schedaId },
      orderBy: { ordineEsecuzione: 'desc' }
    });

    const alt = mappaAlternative(alternative);
    const esercizioScheda = await prisma.esercizioScheda.create({
      data: {
        schedaId,
        esercizioId,
        serieTarget: serieTarget || 3,
        repTarget: aTempo ? null : (repTarget || '8-12'),
        misura: aTempo ? 'TEMPO' : 'RIPETIZIONI',
        secondiTarget: aTempo ? (voce.secondiTarget || '30-60') : null,
        perLato: voce.perLato,
        ...campiRegolaProgressione({ ...req.body, serieTarget: serieTarget || 3, misura: voce.misura }),
        // 0 is a valid rest: no pause
        recuperoSecondi: recuperoSecondi ?? 90,
        rpeTarget: rpeTarget ?? null,
        ordineEsecuzione: (ultimo?.ordineEsecuzione || 0) + 1,
        ...(alt ? { alternative: alt } : {})
      },
      include: {
        esercizio: { select: { id: true, nome: true, nomeIt: true, gruppoMuscoloPrimario: true, tipoCarico: true } },
        alternative: INCLUDI_ALTERNATIVE
      }
    });

    res.status(201).json({ successo: true, dati: esercizioScheda });
  } catch (errore) { next(errore); }
}

/** Updates the parameters of an exercise in a plan */
export async function aggiornaEsercizioScheda(req, res, next) {
  try {
    const esId = parseInt(req.params.esercizioSchedaId);
    const { serieTarget, repTarget, recuperoSecondi, rpeTarget, ordineEsecuzione, alternative, misura, secondiTarget, perLato, regolaProgressione, serieMax } = req.body;

    // Check ownership through the parent plan
    const es = await prisma.esercizioScheda.findUnique({
      where: { id: esId },
      include: { scheda: { select: { creatoreId: true } } }
    });
    if (!es) throw new ErroreNonTrovato(t('schedeController.esercizioSchedaNonTrovato'));
    if (es.scheda.creatoreId !== req.utente.id && req.utente.ruolo !== 'SUPERADMIN') {
      throw new ErroreNonAutorizzato(t('schedeController.nonPuoiModificare'));
    }

    if (alternative !== undefined) {
      if (alternative?.includes(es.esercizioId)) {
        throw new ErroreValidazione(t('schedeSchema.alternativaUguale'));
      }
      await verificaAlternativeScheda([{ esercizioId: es.esercizioId, alternative }]);
    }

    // The rule the entry will have: what was sent, else what it has. Changing
    // the measure without a rule drops the old one (as it does the target time);
    // a rule sent together with a measure or sets it cannot follow is refused
    const dopo = {
      misura: misura ?? es.misura,
      serieTarget: serieTarget === undefined ? es.serieTarget : serieTarget,
      regolaProgressione: regolaProgressione === undefined ? es.regolaProgressione : regolaProgressione,
      serieMax: serieMax === undefined ? es.serieMax : serieMax
    };
    if (regolaProgressione === undefined && misura !== undefined && misura !== es.misura) dopo.regolaProgressione = null;
    const erroreRegola = regolaProgressione !== undefined || serieMax !== undefined ? erroreRegolaProgressione(dopo) : null;
    if (erroreRegola) throw new ErroreValidazione(t(erroreRegola));
    // Sets that change under a stored triple rule: it is dropped, not left broken
    const regola = campiRegolaProgressione(dopo);

    const aggiornato = await prisma.$transaction(async (tx) => {
      if (alternative !== undefined) {
        await tx.alternativaEsercizioScheda.deleteMany({ where: { esercizioSchedaId: esId } });
        if (alternative?.length) {
          await tx.alternativaEsercizioScheda.createMany({
            data: alternative.map((esercizioId, ordine) => ({ esercizioSchedaId: esId, esercizioId, ordine }))
          });
        }
      }
      return tx.esercizioScheda.update({
        where: { id: esId },
        data: {
          serieTarget, recuperoSecondi, rpeTarget, ordineEsecuzione, misura, perLato, ...regola,
          // To time: the target reps go. Back to reps: the target time goes, and
          // the reps get the usual default if none are given
          repTarget: misura === 'TEMPO'
            ? null
            : (misura === 'RIPETIZIONI' && es.misura === 'TEMPO' && repTarget === undefined ? '8-12' : repTarget),
          secondiTarget: misura === 'RIPETIZIONI' ? null : secondiTarget
        },
        include: { alternative: INCLUDI_ALTERNATIVE }
      });
    });

    res.json({ successo: true, dati: aggiornato });
  } catch (errore) { next(errore); }
}

/** Removes an exercise from a plan */
export async function rimuoviEsercizio(req, res, next) {
  try {
    const esId = parseInt(req.params.esercizioSchedaId);

    // Check ownership through the parent plan
    const es = await prisma.esercizioScheda.findUnique({
      where: { id: esId },
      include: { scheda: { select: { creatoreId: true } } }
    });
    if (!es) throw new ErroreNonTrovato(t('schedeController.esercizioSchedaNonTrovato'));
    if (es.scheda.creatoreId !== req.utente.id && req.utente.ruolo !== 'SUPERADMIN') {
      throw new ErroreNonAutorizzato(t('schedeController.nonPuoiModificare'));
    }

    await prisma.esercizioScheda.delete({ where: { id: esId } });
    res.json({ successo: true, messaggio: t('schedeController.esercizioRimosso') });
  } catch (errore) { next(errore); }
}

const INCLUDI_PER_DOCUMENTO = {
  creatore: { select: { id: true, nome: true } },
  esercizi: {
    include: {
      esercizio: { include: { attrezzatura: { select: { nome: true } } } },
      alternative: INCLUDI_ALTERNATIVE
    },
    orderBy: { ordineEsecuzione: 'asc' }
  }
};

/** Loads the requested plans, checking access one by one. */
async function caricaSchedePerDocumento(ids, utente) {
  const schede = await prisma.schedaAllenamento.findMany({
    where: { id: { in: ids } },
    include: INCLUDI_PER_DOCUMENTO
  });

  const trovate = new Map(schede.map(s => [s.id, s]));

  // Keep the order requested by the client: it sets which plan becomes
  // session 1, session 2 and so on.
  const ordinate = [];
  for (const id of ids) {
    const scheda = trovate.get(id);
    if (!scheda) throw new ErroreNonTrovato(t('schedeController.schedaNumeroNonTrovata', { id }));
    // Same rule as the details: owner or global plan
    if (scheda.creatoreId !== utente.id && scheda.visibilita !== 'GLOBALE') {
      throw new ErroreNonAutorizzato(t('schedeController.schedaTitoloNonAccessibile', { titolo: scheda.titolo }));
    }
    ordinate.push(scheda);
  }
  return ordinate;
}

// The two export formats: same content, same rules, a different file
const FORMATI = {
  docx: { genera: generaDocxSchede, tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  pdf: { genera: generaPdfSchede, tipo: 'application/pdf' }
};

function inviaDocumento(res, buffer, titolo, formato) {
  const nomeFile = nomeFileDocumento(titolo, formato);
  res.setHeader('Content-Type', FORMATI[formato].tipo);
  res.setHeader('Content-Disposition', `attachment; filename="${nomeFile}"`);
  res.setHeader('Content-Length', buffer.length);
  res.send(buffer);
}

/** One plan as a document, if the user can see it. */
async function esportaScheda(req, res, formato) {
  const id = parseInt(req.params.id);
  if (Number.isNaN(id)) throw new ErroreValidazione(t('schedeController.idNonValido'));

  const schede = await caricaSchedePerDocumento([id], req.utente);
  const buffer = await FORMATI[formato].genera(schede, { scalaSforzo: req.utente?.scalaSforzo });
  inviaDocumento(res, buffer, schede[0].titolo, formato);
}

/**
 * Several plans in one document. A weekly program is not one plan repeated
 * every day but different sessions spread over the week: here each plan
 * becomes a numbered session of the same document, in the order it is
 * requested (`?ids=3,4,6&titolo=...`, at most 10 plans).
 */
async function esportaSchedeMultiplo(req, res, formato) {
  const grezzi = String(req.query.ids || '').split(',').map(v => v.trim()).filter(Boolean);
  const ids = grezzi.map(v => parseInt(v, 10));

  if (ids.length === 0) throw new ErroreValidazione(t('schedeController.indicareAlmenoUnaScheda'));
  if (ids.some(id => !(id >= 1 && id <= ID_MASSIMO))) throw new ErroreValidazione(t('schedeController.idsNonValido'));
  if (ids.length > 10) throw new ErroreValidazione(t('schedeController.massimoSchedePerDocumento'));
  if (new Set(ids).size !== ids.length) throw new ErroreValidazione(t('schedeController.stessaSchedaPiuVolte'));

  const schede = await caricaSchedePerDocumento(ids, req.utente);
  const titolo = req.query.titolo?.toString().slice(0, 120);

  const buffer = await FORMATI[formato].genera(schede, { titolo, scalaSforzo: req.utente?.scalaSforzo });
  inviaDocumento(res, buffer, titolo || t('schedeController.programmaSedute', { count: schede.length }), formato);
}

/**
 * GET /api/v1/schede/:id/docx — Downloads a plan as a Word document
 *
 * Useful to have the plan at hand in the gym even without a connection,
 * opening it with Word, Google Docs or LibreOffice.
 */
export async function esportaSchedaDocx(req, res, next) {
  try { await esportaScheda(req, res, 'docx'); } catch (errore) { next(errore); }
}

/** GET /api/v1/schede/docx?ids=3,4,6&titolo=... — Several plans in one Word document */
export async function esportaSchedeDocxMultiplo(req, res, next) {
  try { await esportaSchedeMultiplo(req, res, 'docx'); } catch (errore) { next(errore); }
}

/** GET /api/v1/schede/:id/pdf — Downloads a plan as a PDF, the same content as the Word document */
export async function esportaSchedaPdf(req, res, next) {
  try { await esportaScheda(req, res, 'pdf'); } catch (errore) { next(errore); }
}

/** GET /api/v1/schede/pdf?ids=3,4,6&titolo=... — Several plans in one PDF */
export async function esportaSchedePdfMultiplo(req, res, next) {
  try { await esportaSchedeMultiplo(req, res, 'pdf'); } catch (errore) { next(errore); }
}
