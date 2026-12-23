// ============================================
// GymMaster — Personal Trainer Routes
// /api/v1/pt/*
// Every route is reserved for the personal trainer and SUPERADMIN roles
// ============================================

import { Router } from 'express';
import { verificaToken } from '../middleware/autenticazione.js';
import { autorizza } from '../middleware/autorizzazione.js';
import prisma from '../config/database.js';
import { idNumerico, valida } from '../middleware/validazione.js';
import { ErroreNonAutorizzato, ErroreNonTrovato } from '../utils/errori.js';
import {
  schemaListaAppuntamenti, schemaNuovoAppuntamento, schemaModificaAppuntamento,
  schemaNuovaScheda, schemaAssegnaScheda, schemaAccettaRichiesta, schemaNuovoAnnuncio, schemaCommentoPT
} from '../validators/pt.schema.js';
import { schemaNuovaRotazione, schemaModificaRotazione } from '../validators/rotazioni.schema.js';
import * as rotazioni from '../services/rotazioni.service.js';
import { SOLO_LAVORO } from '../utils/tipiSerie.js';
import { isSerieDura, isSforzoAffidabile } from '../utils/massimali.js';
import { t, localeDi } from '../i18n/index.js';
import { fusoDiUtenteId, linguaDiUtenteId } from '../i18n/destinatario.js';
import { creaNotifica } from '../services/notifiche.service.js';
import { chiaveGiorno, fusoDi, inizioGiorno } from '../utils/date.js';
import { creaEsercizio } from '../services/esercizi.service.js';
import {
  eliminaScheda, copiaEserciziScheda, INCLUDI_ALTERNATIVE, verificaAlternativeScheda, mappaAlternative, campiMisura, conPerLatoDiBase
} from '../services/schede.service.js';
import { normalizzaGruppi } from '../utils/superset.js';
import { campiRegolaProgressione } from '../utils/regolaProgressione.js';
import { tagliaTitolo } from '../validators/schede.schema.js';

const router = Router();
const mediaUnDecimale = valori => valori.length
  ? Math.round((valori.reduce((totale, valore) => totale + valore, 0) / valori.length) * 10) / 10
  : null;

// Same thresholds as the 7A frontend statoRispettoTarget: 1 < |delta| < 2 has no state.
function statoScartoTarget(scarto) {
  if (scarto == null) return null;
  if (scarto >= 2) return 'duro';
  if (scarto <= -2) return 'leggero';
  return Math.abs(scarto) <= 1 ? 'in_linea' : null;
}
// Ids in the URL are positive integers (middleware/validazione.js)
router.param('id', idNumerico);
router.param('clienteId', idNumerico);
router.param('schedaId', idNumerico);
router.param('sessioneId', idNumerico);
router.param('rotazioneId', idNumerico);
router.use(verificaToken);
router.use(autorizza('PERSONAL_TRAINER', 'SUPERADMIN'));

// ============================
// DASHBOARD (personal trainer statistics)
// ============================

// GET /api/v1/pt/dashboard — General statistics for the personal trainer
router.get('/dashboard', async (req, res, next) => {
  try {
    const trainerId = req.utente.id;
    // Today in the trainer's time zone, from local midnight to local midnight
    // (a day of 23 or 25 hours when daylight saving time changes)
    const oggi = inizioGiorno();
    const domani = inizioGiorno(new Date(oggi.getTime() + 30 * 3600000));

    const [clientiAttivi, richiesteInAttesa, appuntamentiOggi, sessioniClienti] = await Promise.all([
      // No. of active clients
      prisma.iscrizionePT.count({
        where: { trainerId, stato: 'ATTIVA' }
      }),
      // No. of pending requests
      prisma.iscrizionePT.count({
        where: { trainerId, stato: 'IN_ATTESA' }
      }),
      // No. of appointments today
      prisma.appuntamentoPT.count({
        where: {
          trainerId,
          dataOra: { gte: oggi, lt: domani }
        }
      }),
      // No. of client sessions (all of them)
      prisma.sessioneAllenamento.count({
        where: {
          utente: {
            iscrizioniComeCliente: {
              some: { trainerId, stato: 'ATTIVA' }
            }
          }
        }
      })
    ]);

    res.json({
      successo: true,
      dati: { clientiAttivi, richiesteInAttesa, appuntamentiOggi, sessioniClienti }
    });
  } catch (errore) { next(errore); }
});

// ============================
// CLIENTS
// ============================

// GET /api/v1/pt/clienti — List of active enrolled clients
router.get('/clienti', async (req, res, next) => {
  try {
    const iscrizioni = await prisma.iscrizionePT.findMany({
      where: { trainerId: req.utente.id, stato: 'ATTIVA' },
      include: {
        utente: {
          select: {
            id: true, nome: true, email: true, immagineProfilo: true,
            obiettivoFitness: true, pesoKg: true, altezzaCm: true,
            dataRegistrazione: true, ultimoAccesso: true,
            _count: {
              select: { sessioni: true, schedeCreate: true, recordPersonali: true }
            }
          }
        }
      },
      orderBy: { dataRichiesta: 'desc' }
    });

    const clienti = iscrizioni.map(i => ({
      ...i.utente,
      dataIscrizione: i.dataRichiesta,
      notePT: i.notePT,
      iscrizioneId: i.id
    }));

    res.json({ successo: true, dati: clienti });
  } catch (errore) { next(errore); }
});

// GET /api/v1/pt/clienti/:id — Full detail of a client with statistics
router.get('/clienti/:id', async (req, res, next) => {
  try {
    const clienteId = parseInt(req.params.id);
    const trainerId = req.utente.id;
    const iscrizione = await prisma.iscrizionePT.findFirst({
      where: { utenteId: clienteId, trainerId, stato: 'ATTIVA' }
    });
    if (!iscrizione) {
      return res.status(403).json({ successo: false, messaggio: t('ptRoutes.nonUnTuoCliente') });
    }
    const da90g = new Date(); da90g.setDate(da90g.getDate() - 90);
    const da30g = new Date(); da30g.setDate(da30g.getDate() - 30);
    const [cliente, ultime5Sessioni, record, schedeAssegnate, tutteSessioni, logSerie] = await Promise.all([
      prisma.utente.findUnique({
        where: { id: clienteId },
        select: {
          id: true, nome: true, email: true, immagineProfilo: true,
          obiettivoFitness: true, pesoKg: true, altezzaCm: true,
          genere: true, bio: true, dataNascita: true,
          // The weight goal, yes; the progress photos never
          pesoObiettivoKg: true, ritmoSettimanaleKg: true,
          puntiEsperienza: true, dataRegistrazione: true, dataResetStatistiche: true, fusoOrario: true,
          _count: { select: { sessioni: true, recordPersonali: true } }
        }
      }),
      prisma.sessioneAllenamento.findMany({
        where: { utenteId: clienteId }, orderBy: { dataInizio: 'desc' }, take: 5,
        include: {
          scheda: { select: { titolo: true, esercizi: { select: { esercizioId: true, rpeTarget: true } } } },
          commentoPT: { include: { autore: { select: { id: true, nome: true } } } },
          _count: { select: { logSerie: { where: { completato: true, ...SOLO_LAVORO } } } }
        }
      }),
      prisma.recordPersonale.findMany({
        where: { utenteId: clienteId }, orderBy: { pesoMaxRaggiunto: 'desc' }, take: 10,
        include: { esercizio: { select: { nome: true, nomeIt: true, gruppoMuscoloPrimario: true, tipoCarico: true } } }
      }),
      prisma.schedaAllenamento.findMany({
        where: { creatoreId: clienteId, assegnataDaPTId: trainerId },
        include: {
          esercizi: {
            include: {
              esercizio: { select: { nome: true, nomeIt: true, gruppoMuscoloPrimario: true, tipoCarico: true } },
              alternative: INCLUDI_ALTERNATIVE
            },
            orderBy: { ordineEsecuzione: 'asc' }
          },
          _count: { select: { sessioni: true } }
        },
        orderBy: { creatoIl: 'desc' }
      }),
      prisma.sessioneAllenamento.findMany({
        where: { utenteId: clienteId, dataFine: { not: null } },
        select: { durataMinuti: true, volumeTotaleKg: true, dataInizio: true },
        orderBy: { dataInizio: 'asc' }
      }),
      prisma.logSerie.findMany({
        where: { sessione: { utenteId: clienteId }, completato: true, ...SOLO_LAVORO },
        include: {
          esercizio: { select: { gruppoMuscoloPrimario: true } },
          sessione: { select: { dataInizio: true } }
        }
      })
    ]);
    const resetDate = cliente?.dataResetStatistiche || new Date(0);
    const sv = tutteSessioni.filter(s => s.dataInizio >= resetDate);
    // The client's days, in the client's time zone (not sent to the trainer)
    const fusoCliente = fusoDi(cliente);
    if (cliente) delete cliente.fusoOrario;
    const perGiorno = {};
    sv.filter(s => s.dataInizio >= da90g).forEach(s => {
      const g = chiaveGiorno(s.dataInizio, fusoCliente);
      if (!perGiorno[g]) perGiorno[g] = { data: g, sessioni: 0, durata: 0, volume: 0 };
      perGiorno[g].sessioni++; perGiorno[g].durata += s.durataMinuti || 0; perGiorno[g].volume += s.volumeTotaleKg || 0;
    });
    const contGruppi = {};
    logSerie.forEach(l => {
      const gr = l.esercizio.gruppoMuscoloPrimario;
      if (!contGruppi[gr]) contGruppi[gr] = { nome: gr, serie: 0 };
      contGruppi[gr].serie++;
    });

    const ultime5ConSforzo = ultime5Sessioni.map(sessione => {
      const serie = logSerie.filter(l => l.sessioneId === sessione.id);
      const serieAffidabili = serie.filter(l => isSforzoAffidabile(l.sessione.dataInizio));
      const sforzi = serieAffidabili.map(l => l.rpe).filter(Number.isFinite);
      const target = new Map(sessione.scheda?.esercizi.map(e => [e.esercizioId, e.rpeTarget]) || []);
      const scarti = serieAffidabili.flatMap(l => {
        const rpeTarget = target.get(l.esercizioPrevistoId || l.esercizioId);
        return Number.isFinite(l.rpe) && Number.isFinite(rpeTarget) ? [l.rpe - rpeTarget] : [];
      });
      const scartoMedio = scarti.length ? scarti.reduce((totale, valore) => totale + valore, 0) / scarti.length : null;
      return {
        ...sessione,
        scheda: sessione.scheda ? { titolo: sessione.scheda.titolo } : null,
        rpeMedio: mediaUnDecimale(sforzi),
        serieConSforzo: sforzi.length,
        scartoTarget: statoScartoTarget(scartoMedio)
      };
    });
    const inizio30g = resetDate > da30g ? resetDate : da30g;
    const serie30g = logSerie.filter(l => l.sessione.dataInizio >= inizio30g);
    const sforzi30g = serie30g.filter(l => isSforzoAffidabile(l.sessione.dataInizio)).map(l => l.rpe).filter(Number.isFinite);

    res.json({
      successo: true,
      dati: {
        cliente, ultime5Sessioni: ultime5ConSforzo, record, schedeAssegnate, iscrizione,
        statistiche: {
          totaleSessioni: sv.length,
          totaleDurata: sv.reduce((s, x) => s + (x.durataMinuti || 0), 0),
          totaleVolume: Math.round(sv.reduce((s, x) => s + (x.volumeTotaleKg || 0), 0)),
          totaleRecord: record.length,
          rpeMedio30g: mediaUnDecimale(sforzi30g),
          serieDure30g: serie30g.filter(l => isSerieDura(l, l.sessione.dataInizio)).length,
          sessioni: Object.values(perGiorno),
          gruppiMuscolari: Object.values(contGruppi).sort((a, b) => b.serie - a.serie)
        }
      }
    });
  } catch (errore) { next(errore); }
});

// PUT /api/v1/pt/clienti/:id/sessioni/:sessioneId/commento — One editable comment per workout
router.put('/clienti/:id/sessioni/:sessioneId/commento', valida({ body: schemaCommentoPT }), async (req, res, next) => {
  try {
    const clienteId = parseInt(req.params.id);
    const sessioneId = parseInt(req.params.sessioneId);
    const iscrizione = await prisma.iscrizionePT.findFirst({
      where: { utenteId: clienteId, trainerId: req.utente.id, stato: 'ATTIVA' },
      select: { id: true }
    });
    if (!iscrizione) return res.status(403).json({ successo: false, messaggio: t('ptRoutes.nonUnTuoCliente') });

    const sessione = await prisma.sessioneAllenamento.findFirst({
      where: { id: sessioneId, utenteId: clienteId, dataFine: { not: null } },
      select: { id: true }
    });
    if (!sessione) throw new ErroreNonTrovato(t('ptRoutes.sessioneNonTrovata'));

    const testo = req.body.testo.trim();
    const includiAutore = { autore: { select: { id: true, nome: true } } };
    // The create wins on the unique key: two PUTs at the same instant both
    // pass the checks, but only one row is created (the other updates it),
    // and only the creation notifies the client
    let commento;
    let creato = false;
    try {
      commento = await prisma.commentoPT.create({
        data: { sessioneId, autoreId: req.utente.id, testo },
        include: includiAutore
      });
      creato = true;
    } catch (errore) {
      if (errore.code !== 'P2002') throw errore;
      commento = await prisma.commentoPT.update({ where: { sessioneId }, data: { testo }, include: includiAutore });
    }

    if (creato) {
      await creaNotifica(req.app.get('io'), clienteId, {
        tipo: 'RICHIESTA_PT',
        titolo: 'ptRoutes.commentoNuovoTitolo',
        messaggio: 'ptRoutes.commentoNuovoMessaggio',
        variabili: { nome: req.utente.nome },
        percorso: `/storico?sessione=${sessioneId}`
      });
    }
    res.json({ successo: true, dati: commento });
  } catch (errore) { next(errore); }
});

// DELETE /api/v1/pt/clienti/:clienteId/schede/:schedaId — Remove an assigned plan
router.delete('/clienti/:clienteId/schede/:schedaId', async (req, res, next) => {
  try {
    const clienteId = parseInt(req.params.clienteId);
    const schedaId = parseInt(req.params.schedaId);
    const trainerId = req.utente.id;
    const iscrizione = await prisma.iscrizionePT.findFirst({
      where: { utenteId: clienteId, trainerId, stato: 'ATTIVA' }
    });
    if (!iscrizione) return res.status(403).json({ successo: false, messaggio: t('ptRoutes.nonUnTuoCliente') });
    const scheda = await prisma.schedaAllenamento.findFirst({
      where: { id: schedaId, creatoreId: clienteId, assegnataDaPTId: trainerId }
    });
    if (!scheda) return res.status(404).json({ successo: false, messaggio: t('ptRoutes.schedaNonTrovata') });
    // The client's workouts done with it stay, as free workouts
    await eliminaScheda(schedaId);
    res.json({ successo: true, messaggio: t('ptRoutes.schedaRimossa') });
  } catch (errore) { next(errore); }
});

// DELETE /api/v1/pt/clienti/:id — End the relationship with a client
router.delete('/clienti/:id', async (req, res, next) => {
  try {
    const clienteId = parseInt(req.params.id);

    const iscrizione = await prisma.iscrizionePT.findFirst({
      where: { utenteId: clienteId, trainerId: req.utente.id, stato: 'ATTIVA' }
    });

    if (!iscrizione) {
      return res.status(404).json({ successo: false, messaggio: t('ptRoutes.iscrizioneNonTrovata') });
    }

    await prisma.iscrizionePT.update({
      where: { id: iscrizione.id },
      data: { stato: 'TERMINATA', dataRisposta: new Date() }
    });

    // Notify the client, in their language
    await creaNotifica(req.app.get('io'), clienteId, {
      tipo: 'RICHIESTA_PT',
      titolo: 'ptRoutes.iscrizioneTerminataTitolo',
      messaggio: 'ptRoutes.iscrizioneTerminataMessaggio',
      percorso: '/trova-pt'
    });

    res.json({ successo: true, messaggio: t('ptRoutes.rapportoTerminato') });
  } catch (errore) { next(errore); }
});

// ============================
// ENROLMENT REQUESTS
// ============================

// GET /api/v1/pt/richieste — List of pending requests
router.get('/richieste', async (req, res, next) => {
  try {
    const richieste = await prisma.iscrizionePT.findMany({
      where: { trainerId: req.utente.id, stato: 'IN_ATTESA' },
      include: {
        utente: {
          select: {
            id: true, nome: true, email: true, immagineProfilo: true,
            obiettivoFitness: true, pesoKg: true, altezzaCm: true,
            dataRegistrazione: true
          }
        }
      },
      orderBy: { dataRichiesta: 'desc' }
    });

    res.json({ successo: true, dati: richieste });
  } catch (errore) { next(errore); }
});

// PATCH /api/v1/pt/richieste/:id/accetta — Accept a request
router.patch('/richieste/:id/accetta', valida({ body: schemaAccettaRichiesta }), async (req, res, next) => {
  try {
    const richiestaId = parseInt(req.params.id);
    const { notePT } = req.body;

    const richiesta = await prisma.iscrizionePT.findFirst({
      where: { id: richiestaId, trainerId: req.utente.id, stato: 'IN_ATTESA' }
    });

    if (!richiesta) {
      return res.status(404).json({ successo: false, messaggio: t('ptRoutes.richiestaNonTrovata') });
    }

    const aggiornata = await prisma.iscrizionePT.update({
      where: { id: richiestaId },
      data: { stato: 'ATTIVA', dataRisposta: new Date(), notePT: notePT || null },
      include: { utente: { select: { id: true, nome: true } } }
    });

    // Notify the user, in their language
    await creaNotifica(req.app.get('io'), richiesta.utenteId, {
      tipo: 'RICHIESTA_PT',
      titolo: 'ptRoutes.richiestaAccettataTitolo',
      messaggio: 'ptRoutes.richiestaAccettataMessaggio',
      variabili: { nome: req.utente.nome },
      percorso: `/trainer/${req.utente.id}`
    });

    res.json({ successo: true, dati: aggiornata });
  } catch (errore) { next(errore); }
});

// PATCH /api/v1/pt/richieste/:id/rifiuta — Reject a request
router.patch('/richieste/:id/rifiuta', async (req, res, next) => {
  try {
    const richiestaId = parseInt(req.params.id);

    const richiesta = await prisma.iscrizionePT.findFirst({
      where: { id: richiestaId, trainerId: req.utente.id, stato: 'IN_ATTESA' }
    });

    if (!richiesta) {
      return res.status(404).json({ successo: false, messaggio: t('ptRoutes.richiestaNonTrovata') });
    }

    await prisma.iscrizionePT.update({
      where: { id: richiestaId },
      data: { stato: 'RIFIUTATA', dataRisposta: new Date() }
    });

    // Notify the user, in their language
    await creaNotifica(req.app.get('io'), richiesta.utenteId, {
      tipo: 'RICHIESTA_PT',
      titolo: 'ptRoutes.richiestaRifiutataTitolo',
      messaggio: 'ptRoutes.richiestaRifiutataMessaggio',
      percorso: '/trova-pt'
    });

    res.json({ successo: true, messaggio: t('ptRoutes.richiestaRifiutata') });
  } catch (errore) { next(errore); }
});

// ============================
// APPOINTMENTS
// ============================

// GET /api/v1/pt/appuntamenti — List of appointments (optional date filter)
router.get('/appuntamenti', valida({ query: schemaListaAppuntamenti }), async (req, res, next) => {
  try {
    const { da, a, clienteId } = req.query;
    const filtri = { trainerId: req.utente.id };

    if (da || a) {
      filtri.dataOra = {};
      if (da) filtri.dataOra.gte = new Date(da);
      if (a) filtri.dataOra.lte = new Date(a);
    }
    if (clienteId) filtri.clienteId = parseInt(clienteId);

    const appuntamenti = await prisma.appuntamentoPT.findMany({
      where: filtri,
      include: {
        cliente: {
          select: { id: true, nome: true, immagineProfilo: true }
        }
      },
      orderBy: { dataOra: 'asc' }
    });

    res.json({ successo: true, dati: appuntamenti });
  } catch (errore) { next(errore); }
});

// POST /api/v1/pt/appuntamenti — Create an appointment
router.post('/appuntamenti', valida({ body: schemaNuovoAppuntamento }), async (req, res, next) => {
  try {
    const { clienteId, titolo, descrizione, dataOra, durataMinuti, note } = req.body;
    const trainerId = req.utente.id;

    // Check that the client is enrolled
    const iscrizione = await prisma.iscrizionePT.findFirst({
      where: { utenteId: parseInt(clienteId), trainerId, stato: 'ATTIVA' }
    });

    if (!iscrizione) {
      return res.status(403).json({ successo: false, messaggio: t('ptRoutes.utenteNonEUnTuoCliente') });
    }

    const appuntamento = await prisma.appuntamentoPT.create({
      data: {
        trainerId,
        clienteId: parseInt(clienteId),
        titolo,
        descrizione: descrizione || null,
        dataOra: new Date(dataOra),
        durataMinuti: durataMinuti || 60,
        note: note || null
      },
      include: {
        cliente: { select: { id: true, nome: true } }
      }
    });

    // Notify the client, with the date in their language and time zone, not the trainer's
    const [lingua, fuso] = await Promise.all([linguaDiUtenteId(parseInt(clienteId)), fusoDiUtenteId(parseInt(clienteId))]);
    await creaNotifica(req.app.get('io'), parseInt(clienteId), {
      titolo: 'ptRoutes.nuovoAppuntamentoTitolo',
      messaggio: 'ptRoutes.nuovoAppuntamentoMessaggio',
      variabili: { nome: req.utente.nome, titolo, data: new Date(dataOra).toLocaleDateString(localeDi(lingua), { timeZone: fuso }) },
      percorso: '/dashboard'
    });

    res.status(201).json({ successo: true, dati: appuntamento });
  } catch (errore) { next(errore); }
});

// PATCH /api/v1/pt/appuntamenti/:id — Edit an appointment
router.patch('/appuntamenti/:id', valida({ body: schemaModificaAppuntamento }), async (req, res, next) => {
  try {
    const id = parseInt(req.params.id);
    const { titolo, descrizione, dataOra, durataMinuti, completato, note } = req.body;

    const esistente = await prisma.appuntamentoPT.findFirst({
      where: { id, trainerId: req.utente.id }
    });

    if (!esistente) {
      return res.status(404).json({ successo: false, messaggio: t('ptRoutes.appuntamentoNonTrovato') });
    }

    const dati = {};
    if (titolo !== undefined) dati.titolo = titolo;
    if (descrizione !== undefined) dati.descrizione = descrizione;
    if (dataOra !== undefined) dati.dataOra = new Date(dataOra);
    if (durataMinuti !== undefined) dati.durataMinuti = durataMinuti;
    if (completato !== undefined) dati.completato = completato;
    if (note !== undefined) dati.note = note;

    const aggiornato = await prisma.appuntamentoPT.update({
      where: { id },
      data: dati,
      include: { cliente: { select: { id: true, nome: true } } }
    });

    res.json({ successo: true, dati: aggiornato });
  } catch (errore) { next(errore); }
});

// DELETE /api/v1/pt/appuntamenti/:id — Delete an appointment
router.delete('/appuntamenti/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const esistente = await prisma.appuntamentoPT.findFirst({
      where: { id, trainerId: req.utente.id }
    });

    if (!esistente) {
      return res.status(404).json({ successo: false, messaggio: t('ptRoutes.appuntamentoNonTrovato') });
    }

    await prisma.appuntamentoPT.delete({ where: { id } });
    res.json({ successo: true, messaggio: t('ptRoutes.appuntamentoEliminato') });
  } catch (errore) { next(errore); }
});

// ============================
// EXERCISES (direct creation)
// ============================

// POST /api/v1/pt/esercizi — Create an exercise (same logic as the admin)
router.post('/esercizi', async (req, res, next) => {
  try {
    res.status(201).json({ successo: true, dati: await creaEsercizio(req.body) });
  } catch (errore) { next(errore); }
});

// ============================
// PLANS (full personal trainer view)
// ============================

// GET /api/v1/pt/schede — All plans (own + global)
router.get('/schede', async (req, res, next) => {
  try {
    const schede = await prisma.schedaAllenamento.findMany({
      where: {
        OR: [
          { creatoreId: req.utente.id },
          { visibilita: 'GLOBALE' }
        ]
      },
      include: {
        creatore: { select: { id: true, nome: true } },
        esercizi: {
          include: {
            esercizio: { select: { nome: true, nomeIt: true, gruppoMuscoloPrimario: true, tipoCarico: true } },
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
});

// POST /api/v1/pt/schede — Create a plan from scratch
router.post('/schede', valida({ body: schemaNuovaScheda }), async (req, res, next) => {
  try {
    const { titolo, descrizione, livello, esercizi } = req.body;
    if (!titolo || !esercizi?.length) {
      return res.status(400).json({ successo: false, messaggio: t('ptRoutes.titoloEEserciziObbligatori') });
    }

    // An exercise that does not exist would break the foreign key
    const normalizzati = esercizi.map(e => ({
      ...e,
      esercizioId: parseInt(e.esercizioId),
      gruppo: e.gruppo != null ? parseInt(e.gruppo) : null
    }));
    const idEsercizi = [...new Set(normalizzati.map(e => e.esercizioId))];
    const trovati = await prisma.esercizio.count({ where: { id: { in: idEsercizi } } });
    if (trovati !== idEsercizi.length) throw new ErroreNonTrovato(t('ptRoutes.esercizioNonTrovato'));
    await verificaAlternativeScheda(normalizzati);
    const conLato = await conPerLatoDiBase(normalizzati);

    const scheda = await prisma.schedaAllenamento.create({
      data: {
        creatoreId: req.utente.id,
        titolo,
        descrizione: descrizione || null,
        livello: livello || 'BASE',
        visibilita: 'PERSONALE',
        esercizi: {
          create: normalizzaGruppi(conLato).map((e, i) => {
            const alternative = mappaAlternative(e.alternative);
            return {
              esercizioId: e.esercizioId,
              serieTarget: parseInt(e.serieTarget) || 3,
              repTarget: e.misura === 'TEMPO' ? null : (e.repTarget || '8-12'),
              ...campiMisura(e),
              ...campiRegolaProgressione(e),
              // 0 is a valid pause between the members of a superset
              recuperoSecondi: e.recuperoSecondi != null ? parseInt(e.recuperoSecondi) : 90,
              rpeTarget: e.rpeTarget != null && e.rpeTarget !== '' ? parseInt(e.rpeTarget, 10) : null,
              ordineEsecuzione: i + 1,
              gruppo: e.gruppo,
              ...(alternative ? { alternative } : {})
            };
          })
        }
      },
      include: {
        esercizi: {
          include: {
            esercizio: { select: { nome: true, nomeIt: true, gruppoMuscoloPrimario: true, tipoCarico: true } },
            alternative: INCLUDI_ALTERNATIVE
          },
          orderBy: { ordineEsecuzione: 'asc' }
        },
        _count: { select: { sessioni: true } }
      }
    });

    res.status(201).json({ successo: true, dati: scheda });
  } catch (errore) { next(errore); }
});

// POST /api/v1/pt/clienti/:id/assegna-scheda — Assign a plan to a client
// (creates a copy of the plan with the client as creatoreId)
router.post('/clienti/:id/assegna-scheda', valida({ body: schemaAssegnaScheda }), async (req, res, next) => {
  try {
    const clienteId = parseInt(req.params.id);
    const { schedaId } = req.body;
    const trainerId = req.utente.id;

    // Check that this is one of their clients
    const iscrizione = await prisma.iscrizionePT.findFirst({
      where: { utenteId: clienteId, trainerId, stato: 'ATTIVA' }
    });

    if (!iscrizione) {
      return res.status(403).json({ successo: false, messaggio: t('ptRoutes.nonEUnTuoCliente') });
    }

    // Fetch the original plan with its exercises and backup exercises
    const schedaOriginale = await prisma.schedaAllenamento.findUnique({
      where: { id: parseInt(schedaId) },
      include: {
        esercizi: {
          include: { alternative: { orderBy: { ordine: 'asc' } } },
          orderBy: { ordineEsecuzione: 'asc' }
        }
      }
    });

    if (!schedaOriginale) {
      return res.status(404).json({ successo: false, messaggio: t('ptRoutes.schedaNonTrovata') });
    }

    // Create a copy for the client, tracking the personal trainer; the title
    // says so in the client's language
    const lingua = await linguaDiUtenteId(clienteId);
    const nuovaScheda = await prisma.schedaAllenamento.create({
      data: {
        creatoreId: clienteId,
        assegnataDaPTId: trainerId,
        titolo: tagliaTitolo(t('ptRoutes.titoloSchedaAssegnata', { titolo: schedaOriginale.titolo }, lingua)),
        descrizione: schedaOriginale.descrizione,
        livello: schedaOriginale.livello,
        visibilita: 'PERSONALE',
        esercizi: {
          create: copiaEserciziScheda(schedaOriginale.esercizi)
        }
      },
      include: {
        esercizi: {
          include: {
            esercizio: { select: { nome: true, nomeIt: true, tipoCarico: true } },
            alternative: INCLUDI_ALTERNATIVE
          },
          orderBy: { ordineEsecuzione: 'asc' }
        }
      }
    });

    // Notify the client, in their language
    await creaNotifica(req.app.get('io'), clienteId, {
      tipo: 'SCHEDA_ASSEGNATA',
      titolo: 'ptRoutes.schedaAssegnataTitolo',
      messaggio: 'ptRoutes.schedaAssegnataMessaggio',
      variabili: { nome: req.utente.nome, titolo: nuovaScheda.titolo },
      percorso: `/schede/${nuovaScheda.id}`
    });

    res.status(201).json({ successo: true, dati: nuovaScheda });
  } catch (errore) { next(errore); }
});

// ============================
// A CLIENT'S ROTATIONS
// The trainer sees and changes only the ones they set up, with the plans they
// assigned to that client and the global ones; the client can change them too
// ============================

/** The id of the client in the URL, if they are this trainer's; otherwise a 403 */
async function clienteAttivo(req) {
  const clienteId = parseInt(req.params.clienteId, 10);
  const iscrizione = await prisma.iscrizionePT.findFirst({
    where: { utenteId: clienteId, trainerId: req.utente.id, stato: 'ATTIVA' }, select: { id: true }
  });
  if (!iscrizione) throw new ErroreNonAutorizzato(t('ptRoutes.nonUnTuoCliente'));
  return clienteId;
}

const avvisaRotazione = (req, clienteId, rotazione) => creaNotifica(req.app.get('io'), clienteId, {
  tipo: 'SCHEDA_ASSEGNATA',
  titolo: 'ptRoutes.rotazioneTitolo',
  messaggio: 'ptRoutes.rotazioneMessaggio',
  variabili: { nome: req.utente.nome, titolo: rotazione.nome },
  percorso: '/schede'
});

// GET /api/v1/pt/clienti/:clienteId/rotazioni — The rotations set up for a client, and the plans they can be made of
router.get('/clienti/:clienteId/rotazioni', async (req, res, next) => {
  try {
    const clienteId = await clienteAttivo(req);
    const [elenco, schede] = await Promise.all([
      rotazioni.elencoRotazioni(clienteId, { trainerId: req.utente.id }),
      rotazioni.schedePerRotazione(clienteId, { trainerId: req.utente.id })
    ]);
    res.json({ successo: true, dati: { rotazioni: elenco, schede } });
  } catch (errore) { next(errore); }
});

// POST /api/v1/pt/clienti/:clienteId/rotazioni — Set up a rotation for a client (active unless told otherwise)
router.post('/clienti/:clienteId/rotazioni', valida({ body: schemaNuovaRotazione }), async (req, res, next) => {
  try {
    const clienteId = await clienteAttivo(req);
    const rotazione = await rotazioni.creaRotazione(clienteId, req.body, { trainerId: req.utente.id });
    if (rotazione.attiva) await avvisaRotazione(req, clienteId, rotazione);
    res.status(201).json({ successo: true, dati: rotazione });
  } catch (errore) { next(errore); }
});

// PUT /api/v1/pt/clienti/:clienteId/rotazioni/:rotazioneId — Change or (de)activate it
router.put('/clienti/:clienteId/rotazioni/:rotazioneId', valida({ body: schemaModificaRotazione }), async (req, res, next) => {
  try {
    const clienteId = await clienteAttivo(req);
    const { rotazione, appenaAttivata } = await rotazioni.modificaRotazione(
      clienteId, parseInt(req.params.rotazioneId, 10), req.body, { trainerId: req.utente.id }
    );
    if (appenaAttivata) await avvisaRotazione(req, clienteId, rotazione);
    res.json({ successo: true, dati: rotazione });
  } catch (errore) { next(errore); }
});

// DELETE /api/v1/pt/clienti/:clienteId/rotazioni/:rotazioneId
router.delete('/clienti/:clienteId/rotazioni/:rotazioneId', async (req, res, next) => {
  try {
    const clienteId = await clienteAttivo(req);
    await rotazioni.eliminaRotazione(clienteId, parseInt(req.params.rotazioneId, 10), { trainerId: req.utente.id });
    res.json({ successo: true });
  } catch (errore) { next(errore); }
});

// ============================
// ANNOUNCEMENT BOARD
// ============================

// GET /api/v1/pt/annunci — List of the personal trainer's announcements
router.get('/annunci', async (req, res, next) => {
  try {
    const annunci = await prisma.annuncioPT.findMany({
      where: { trainerId: req.utente.id },
      include: { destinatario: { select: { id: true, nome: true } } },
      orderBy: { creatoIl: 'desc' },
      take: 50
    });
    res.json({ successo: true, dati: annunci });
  } catch (errore) { next(errore); }
});

// POST /api/v1/pt/annunci — Create a new announcement
router.post('/annunci', valida({ body: schemaNuovoAnnuncio }), async (req, res, next) => {
  try {
    const { titolo, contenuto, priorita, destinatarioId } = req.body;
    if (!titolo || !contenuto) {
      return res.status(400).json({ successo: false, messaggio: t('ptRoutes.titoloEContenutoObbligatori') });
    }

    // With a destinatarioId, check that it is one of their clients
    if (destinatarioId) {
      const iscrizione = await prisma.iscrizionePT.findFirst({
        where: { utenteId: parseInt(destinatarioId), trainerId: req.utente.id, stato: 'ATTIVA' }
      });
      if (!iscrizione) {
        return res.status(403).json({ successo: false, messaggio: t('ptRoutes.utenteNonEUnTuoCliente') });
      }
    }

    const annuncio = await prisma.annuncioPT.create({
      data: {
        trainerId: req.utente.id,
        destinatarioId: destinatarioId ? parseInt(destinatarioId) : null,
        titolo,
        contenuto,
        priorita: priorita || 'normale'
      },
      include: { destinatario: { select: { id: true, nome: true } } }
    });

    // Notify clients: only the recipient if there is one; otherwise all of them.
    // The text is the trainer's own, so it is not translated
    const destinatari = destinatarioId
      ? [parseInt(destinatarioId)]
      : (await prisma.iscrizionePT.findMany({
          where: { trainerId: req.utente.id, stato: 'ATTIVA' },
          select: { utenteId: true }
        })).map(c => c.utenteId);
    await Promise.all(destinatari.map(id => creaNotifica(req.app.get('io'), id, {
      titolo,
      messaggio: contenuto.substring(0, 100),
      percorso: '/dashboard'
    })));

    res.status(201).json({ successo: true, dati: annuncio });
  } catch (errore) { next(errore); }
});

// DELETE /api/v1/pt/annunci/:id — Delete an announcement
router.delete('/annunci/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id);
    const esistente = await prisma.annuncioPT.findFirst({
      where: { id, trainerId: req.utente.id }
    });
    if (!esistente) {
      return res.status(404).json({ successo: false, messaggio: t('ptRoutes.annuncioNonTrovato') });
    }
    await prisma.annuncioPT.delete({ where: { id } });
    res.json({ successo: true, messaggio: t('ptRoutes.annuncioEliminato') });
  } catch (errore) { next(errore); }
});

export default router;
