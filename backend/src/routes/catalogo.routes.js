// ============================================
// GymMaster — Exercise & Gym Routes
// Reading the exercise and gym catalogue
// ============================================

import { Router } from 'express';
import { verificaToken, verificaTokenOpzionale } from '../middleware/autenticazione.js';
import prisma from '../config/database.js';
import { ErroreNonTrovato, ErroreValidazione } from '../utils/errori.js';
import { idNumerico } from '../middleware/validazione.js';
import { t } from '../i18n/index.js';
import { FUSO_ORARIO, orarioLocale } from '../utils/date.js';
import { alternativeDi, eCardio } from '../services/esercizi.service.js';
import { leggiBilanciere } from '../utils/bilancieri.js';
import { celleInCache, liveInCache } from '../utils/cacheAffluenza.js';
import {
  liveGoogleValido,
  risolviLive,
  uniscifonti,
  riepilogoFonti,
  ultimoAggiornamentoDi
} from '../utils/affluenzaSegnalata.js';

const router = Router();
// Ids in the URL are positive integers (middleware/validazione.js)
router.param('id', idNumerico);

// --- Exercise List (with advanced filters) ---
router.get('/esercizi', verificaToken, async (req, res, next) => {
  try {
    const { gruppo, attrezzaturaId, ricerca, bodyRegion, difficulty, mechanics } = req.query;
    const filtri = {};

    if (gruppo) filtri.gruppoMuscoloPrimario = gruppo;
    if (attrezzaturaId) filtri.attrezzaturaRichiestaId = parseInt(attrezzaturaId);
    if (bodyRegion) filtri.bodyRegion = bodyRegion;
    if (difficulty) filtri.difficulty = difficulty;
    if (mechanics) filtri.mechanics = mechanics;
    // The search looks at both names: whoever types "affondo" and whoever
    // types "lunge" must find the same entries.
    if (ricerca) {
      filtri.OR = [
        { nome: { contains: ricerca, mode: 'insensitive' } },
        { nomeIt: { contains: ricerca, mode: 'insensitive' } }
      ];
    }

    const esercizi = await prisma.esercizio.findMany({
      where: filtri,
      include: { attrezzatura: { select: { id: true, nome: true, categoria: true } } },
      orderBy: [{ gruppoMuscoloPrimario: 'asc' }]
    });

    // The alphabetical order must follow the name actually shown, which is
    // the Italian one when there is one: orderBy cannot express that.
    const mostrato = (e) => e.nomeIt || e.nome;
    esercizi.sort((a, b) =>
      a.gruppoMuscoloPrimario.localeCompare(b.gruppoMuscoloPrimario, 'it') ||
      mostrato(a).localeCompare(mostrato(b), 'it'));

    res.json({ successo: true, dati: esercizi });
  } catch (errore) { next(errore); }
});

// --- Backup Exercise Proposals from the Catalogue ---
async function proposteAlternative(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    const esercizio = await prisma.esercizio.findUnique({
      where: { id },
      include: { attrezzatura: { select: { id: true, nome: true, categoria: true } } }
    });
    if (!esercizio) throw new ErroreNonTrovato(t('catalogoRoutes.esercizioNonTrovato'));
    if (eCardio(esercizio)) return res.json({ successo: true, dati: [] });

    const utenteId = req.utente.id;
    const [candidati, preferitiRighe, fattiRighe, utente] = await Promise.all([
      prisma.esercizio.findMany({
        where: { gruppoMuscoloPrimario: esercizio.gruppoMuscoloPrimario, id: { not: id } },
        include: { attrezzatura: { select: { id: true, nome: true, categoria: true } } }
      }),
      prisma.esercizioPreferito.findMany({
        where: { utenteId },
        select: { esercizioId: true }
      }),
      prisma.logSerie.findMany({
        where: { completato: true, sessione: { utenteId } },
        distinct: ['esercizioId'],
        select: { esercizioId: true }
      }),
      prisma.utente.findUnique({
        where: { id: utenteId },
        select: {
          palestra: {
            select: {
              attrezzature: { select: { attrezzaturaId: true } }
            }
          }
        }
      })
    ]);

    const dati = alternativeDi(esercizio, candidati, {
      preferiti: new Set(preferitiRighe.map(p => p.esercizioId)),
      giaFatti: new Set(fattiRighe.map(l => l.esercizioId)),
      attrezzaturePalestra: new Set((utente?.palestra?.attrezzature || []).map(a => a.attrezzaturaId))
    });

    res.json({ successo: true, dati });
  } catch (errore) { next(errore); }
}

router.get('/esercizi/:id/alternative', verificaToken, proposteAlternative);

// --- Favourite exercises: the star, for each user ---

/** The exercise id from the route; 404 if the exercise does not exist */
async function esercizioDaRotta(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErroreValidazione(t('catalogoRoutes.esercizioNonValido'));
  const esiste = await prisma.esercizio.count({ where: { id } });
  if (!esiste) throw new ErroreNonTrovato(t('catalogoRoutes.esercizioNonTrovato'));
  return id;
}

// GET /api/v1/esercizi/preferiti — The ids of the favourite exercises, most recent first
router.get('/esercizi/preferiti', verificaToken, async (req, res, next) => {
  try {
    const preferiti = await prisma.esercizioPreferito.findMany({
      where: { utenteId: req.utente.id },
      orderBy: { creatoIl: 'desc' },
      select: { esercizioId: true }
    });
    res.json({ successo: true, dati: preferiti.map(p => p.esercizioId) });
  } catch (errore) { next(errore); }
});

// PUT /api/v1/esercizi/:id/preferito — Adds the star (repeating it changes nothing)
router.put('/esercizi/:id/preferito', verificaToken, async (req, res, next) => {
  try {
    const esercizioId = await esercizioDaRotta(req);
    await prisma.esercizioPreferito.upsert({
      where: { utenteId_esercizioId: { utenteId: req.utente.id, esercizioId } },
      create: { utenteId: req.utente.id, esercizioId },
      update: {}
    });
    res.json({ successo: true });
  } catch (errore) { next(errore); }
});

// DELETE /api/v1/esercizi/:id/preferito — Removes the star (even if it was not there)
router.delete('/esercizi/:id/preferito', verificaToken, async (req, res, next) => {
  try {
    const esercizioId = await esercizioDaRotta(req);
    await prisma.esercizioPreferito.deleteMany({ where: { utenteId: req.utente.id, esercizioId } });
    res.json({ successo: true });
  } catch (errore) { next(errore); }
});

// --- The barbell of each exercise, for each user ---

// GET /api/v1/esercizi/bilancieri — The bars chosen by the user: [{ esercizioId, tipo, peso }]
router.get('/esercizi/bilancieri', verificaToken, async (req, res, next) => {
  try {
    const bilancieri = await prisma.bilanciereEsercizio.findMany({
      where: { utenteId: req.utente.id },
      orderBy: { esercizioId: 'asc' },
      select: { esercizioId: true, tipo: true, peso: true }
    });
    res.json({ successo: true, dati: bilancieri });
  } catch (errore) { next(errore); }
});

// PUT /api/v1/esercizi/:id/bilanciere — Chooses the bar: { tipo, peso } (peso only for "altro")
router.put('/esercizi/:id/bilanciere', verificaToken, async (req, res, next) => {
  try {
    const esercizioId = await esercizioDaRotta(req);
    const bilanciere = leggiBilanciere(req.body);
    if (!bilanciere) throw new ErroreValidazione(t('catalogoRoutes.bilanciereNonValido'));
    await prisma.bilanciereEsercizio.upsert({
      where: { utenteId_esercizioId: { utenteId: req.utente.id, esercizioId } },
      create: { utenteId: req.utente.id, esercizioId, ...bilanciere },
      update: bilanciere
    });
    res.json({ successo: true, dati: { esercizioId, ...bilanciere } });
  } catch (errore) { next(errore); }
});

// DELETE /api/v1/esercizi/:id/bilanciere — Back to the bar the equipment suggests
router.delete('/esercizi/:id/bilanciere', verificaToken, async (req, res, next) => {
  try {
    const esercizioId = await esercizioDaRotta(req);
    await prisma.bilanciereEsercizio.deleteMany({ where: { utenteId: req.utente.id, esercizioId } });
    res.json({ successo: true });
  } catch (errore) { next(errore); }
});

// --- Gym List ---
router.get('/palestre', verificaTokenOpzionale, async (req, res, next) => {
  try {
    const palestre = await prisma.palestra.findMany({
      include: {
        attrezzature: {
          include: { attrezzatura: { select: { id: true, nome: true, categoria: true } } }
        }
      },
      orderBy: [{ nazione: 'asc' }, { citta: 'asc' }, { nomeCatena: 'asc' }]
    });

    res.json({ successo: true, dati: palestre });
  } catch (errore) { next(errore); }
});

// --- Gym Crowd Levels (Google Maps data merged with user reports once thresholds are met) ---
router.get('/palestre/:id/affluenza', verificaTokenOpzionale, async (req, res, next) => {
  try {
    const palestraId = parseInt(req.params.id);
    if (isNaN(palestraId)) return res.status(400).json({ successo: false, errore: t('catalogoRoutes.palestraIdNonValido') });

    // The day and hour of the gym (0 = Monday), whatever the user's time zone
    const adesso = new Date();
    const { ora: oraCorrente, giornoSettimana } = orarioLocale(adesso, FUSO_ORARIO);

    // Data for the whole day (24 hours, only valid hours 0-23), plus user cells and live reports
    const [datiGoogle, celle, liveUtenti] = await Promise.all([
      prisma.afluenzaPalestra.findMany({
        where: { palestraId, giornoSettimana, ora: { gte: 0, lte: 23 } },
        orderBy: { ora: 'asc' }
      }),
      celleInCache(palestraId, adesso),
      liveInCache(palestraId, adesso)
    ]);

    const datiGiornata = uniscifonti(datiGoogle, celle.filter(c => c.giornoSettimana === giornoSettimana));
    const datoOraCorrente = datiGiornata.find(d => d.ora === oraCorrente);
    const datoGoogleOraCorrente = datiGoogle.find(d => d.ora === oraCorrente);

    // The "real time" figure prefers Google when just collected, otherwise the
    // users' live reports when enough people reported in the last 45 minutes.
    const live = risolviLive(datoGoogleOraCorrente, liveUtenti, adesso);
    const liveUtentiUsato = live.fonte === 'utenti' ? liveUtenti : null;

    const ultimoAggiornamento = ultimoAggiornamentoDi(datiGiornata, liveUtentiUsato);
    // Google's own date, apart: recent user reports must not hide a stopped scraper
    const ultimoAggiornamentoGoogle = ultimoAggiornamentoDi(datiGoogle);
    // `segnalazioni` counts only the reports inside today's cells used for this day's chart
    const { fonte, segnalazioni } = riepilogoFonti(datiGiornata, liveUtentiUsato);

    // Level as text
    let livelloTesto = t('catalogoRoutes.livello.nessunDato');
    let livelloColore = 'grigio';
    const pct = live.livelloPercentuale ?? datoOraCorrente?.livelloPercentuale ?? null;
    if (pct !== null) {
      if (pct <= 30) { livelloTesto = t('catalogoRoutes.livello.poco'); livelloColore = 'verde'; }
      else if (pct <= 60) { livelloTesto = t('catalogoRoutes.livello.medio'); livelloColore = 'giallo'; }
      else { livelloTesto = t('catalogoRoutes.livello.molto'); livelloColore = 'rosso'; }
    }

    const googlePerOra = new Map(datiGoogle.map(d => [d.ora, d]));
    const graficoGiornata = datiGiornata.map(d => ({
      ora: d.ora,
      livello: d.livelloPercentuale,
      live: d.ora === oraCorrente && live.fonte === 'utenti'
        ? live.livelloPercentuale
        : (liveGoogleValido(googlePerOra.get(d.ora), adesso) ? googlePerOra.get(d.ora).liveLivello : null)
    }));
    // Only real hours in the chart: a users' live value with no row for the
    // current hour stays in the live fields (liveLivello, liveFonte) and adds no bar

    res.json({
      successo: true,
      dati: {
        palestraId,
        giornoSettimana,
        oraCorrente,
        livelloTesto,
        livelloColore,
        liveLivello: live.livelloPercentuale,
        liveDescrizione: live.descrizione,
        liveFonte: live.fonte,
        liveSegnalazioni: live.segnalazioni,
        livelloPercentuale: datoOraCorrente?.livelloPercentuale ?? null,
        aggiornatoIl: datoOraCorrente?.aggiornatoIl ?? null,
        ultimoAggiornamento,
        ultimoAggiornamentoGoogle,
        fonte,
        segnalazioni,
        graficoGiornata
      }
    });
  } catch (errore) { next(errore); }
});

// --- Best times to train ---
// Combines Google's readings (7 days x 24 hours) with user cells once they pass
// the threshold to answer "when will I find fewer people?".
router.get('/palestre/:id/affluenza/migliori-orari', verificaTokenOpzionale, async (req, res, next) => {
  try {
    const palestraId = parseInt(req.params.id);
    if (isNaN(palestraId)) return res.status(400).json({ successo: false, errore: t('catalogoRoutes.palestraIdNonValido') });

    // Time window considered: at night the gym is almost always empty, but
    // suggesting 4 a.m. would not help anyone.
    // NaN and not ||: 0 (midnight) is a valid hour, only a missing or
    // unreadable value takes the default
    const ora = (valore, predefinita) => {
      const n = parseInt(valore, 10);
      return Math.min(Math.max(Number.isNaN(n) ? predefinita : n, 0), 23);
    };
    const da = ora(req.query.da, 6);
    const a = ora(req.query.a, 22);
    if (da > a) return res.status(400).json({ successo: false, errore: t('catalogoRoutes.fasciaOrariaRovesciata') });

    const adesso = new Date();
    const [righeGoogle, celle] = await Promise.all([
      prisma.afluenzaPalestra.findMany({
        where: { palestraId, ora: { gte: da, lte: a } },
        select: { giornoSettimana: true, ora: true, livelloPercentuale: true, aggiornatoIl: true },
        orderBy: [{ giornoSettimana: 'asc' }, { ora: 'asc' }]
      }),
      celleInCache(palestraId, adesso)
    ]);

    const righe = uniscifonti(righeGoogle, celle.filter(c => c.ora >= da && c.ora <= a));

    if (righe.length === 0) {
      return res.json({ successo: true, dati: { disponibile: false, fascia: { da, a }, perGiorno: [], migliori: [] } });
    }

    const media = righe.reduce((somma, r) => somma + r.livelloPercentuale, 0) / righe.length;

    // For each day: the three least crowded hours and the day's average
    const perGiornoMappa = new Map();
    for (const r of righe) {
      if (!perGiornoMappa.has(r.giornoSettimana)) perGiornoMappa.set(r.giornoSettimana, []);
      perGiornoMappa.get(r.giornoSettimana).push(r);
    }

    const perGiorno = [...perGiornoMappa.entries()]
      .map(([giorno, ore]) => ({
        giornoSettimana: giorno,
        media: Math.round(ore.reduce((somma, o) => somma + o.livelloPercentuale, 0) / ore.length),
        migliori: [...ore]
          .sort((x, y) => x.livelloPercentuale - y.livelloPercentuale || x.ora - y.ora)
          .slice(0, 3)
          .map(o => ({ ora: o.ora, livello: o.livelloPercentuale }))
      }))
      .sort((x, y) => x.giornoSettimana - y.giornoSettimana);

    // The best slots of the whole week
    const migliori = [...righe]
      .sort((x, y) => x.livelloPercentuale - y.livelloPercentuale || x.giornoSettimana - y.giornoSettimana || x.ora - y.ora)
      .slice(0, 5)
      .map(r => ({ giornoSettimana: r.giornoSettimana, ora: r.ora, livello: r.livelloPercentuale }));

    const giornoPiuTranquillo = [...perGiorno].sort((x, y) => x.media - y.media)[0];
    const { fonte, segnalazioni } = riepilogoFonti(righe);

    res.json({
      successo: true,
      dati: {
        disponibile: true,
        fascia: { da, a },
        mediaGenerale: Math.round(media),
        rilevazioni: righe.length,
        giornoPiuTranquillo: giornoPiuTranquillo?.giornoSettimana ?? null,
        // When the data was last collected or reported: the app says so when it is old
        ultimoAggiornamento: ultimoAggiornamentoDi(righe),
        // Google's own date, apart: recent user reports must not hide a stopped scraper
        ultimoAggiornamentoGoogle: ultimoAggiornamentoDi(righeGoogle),
        fonte,
        segnalazioni,
        perGiorno,
        migliori
      }
    });
  } catch (errore) { next(errore); }
});

// --- Equipment List ---
router.get('/attrezzature', verificaToken, async (req, res, next) => {
  try {
    const attrezzature = await prisma.attrezzatura.findMany({
      orderBy: [{ categoria: 'asc' }, { nome: 'asc' }]
    });

    res.json({ successo: true, dati: attrezzature });
  } catch (errore) { next(errore); }
});

export default router;
