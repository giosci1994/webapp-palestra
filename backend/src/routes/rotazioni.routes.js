// ============================================
// GymMaster — Rotation Routes
// /api/v1/rotazioni/* — the user's own (a trainer's, for a client: pt.routes.js)
// ============================================

import { Router } from 'express';
import { verificaToken } from '../middleware/autenticazione.js';
import { idNumerico, valida } from '../middleware/validazione.js';
import { schemaNuovaRotazione, schemaModificaRotazione, schemaSaltaScheda } from '../validators/rotazioni.schema.js';
import * as rotazioni from '../services/rotazioni.service.js';

const router = Router();
// Ids in the URL are positive integers (middleware/validazione.js)
router.param('id', idNumerico);
router.use(verificaToken);

// GET /api/v1/rotazioni — The user's rotations, the active one first with its next plan
router.get('/', async (req, res, next) => {
  try {
    res.json({ successo: true, dati: await rotazioni.elencoRotazioni(req.utente.id) });
  } catch (errore) { next(errore); }
});

// GET /api/v1/rotazioni/schede — The plans a rotation can be made of
router.get('/schede', async (req, res, next) => {
  try {
    res.json({ successo: true, dati: await rotazioni.schedePerRotazione(req.utente.id) });
  } catch (errore) { next(errore); }
});

// POST /api/v1/rotazioni — Create one (active unless told otherwise)
router.post('/', valida({ body: schemaNuovaRotazione }), async (req, res, next) => {
  try {
    res.status(201).json({ successo: true, dati: await rotazioni.creaRotazione(req.utente.id, req.body) });
  } catch (errore) { next(errore); }
});

// PUT /api/v1/rotazioni/:id — Change the name, the plans and their order, or (de)activate it
router.put('/:id', valida({ body: schemaModificaRotazione }), async (req, res, next) => {
  try {
    const { rotazione } = await rotazioni.modificaRotazione(req.utente.id, parseInt(req.params.id, 10), req.body);
    res.json({ successo: true, dati: rotazione });
  } catch (errore) { next(errore); }
});

// POST /api/v1/rotazioni/:id/salta — Skip the next plan
router.post('/:id/salta', valida({ body: schemaSaltaScheda }), async (req, res, next) => {
  try {
    res.json({ successo: true, dati: await rotazioni.saltaScheda(req.utente.id, parseInt(req.params.id, 10), req.body.schedaId) });
  } catch (errore) { next(errore); }
});

// DELETE /api/v1/rotazioni/:id — The plans stay
router.delete('/:id', async (req, res, next) => {
  try {
    await rotazioni.eliminaRotazione(req.utente.id, parseInt(req.params.id, 10));
    res.json({ successo: true });
  } catch (errore) { next(errore); }
});

export default router;
