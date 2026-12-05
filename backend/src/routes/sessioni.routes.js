// ============================================
// GymMaster — Session/Workout Routes
// Workout sessions and set logging
// ============================================

import { Router } from 'express';
import { verificaToken } from '../middleware/autenticazione.js';
import * as controller from '../controllers/sessioni.controller.js';
import { idNumerico, valida } from '../middleware/validazione.js';
import { schemaAvviaSessione, schemaListaSessioni, schemaStoricoSessioni } from '../validators/sessioni.schema.js';
import { segnalaAffluenza } from '../controllers/affluenza.controller.js';
import { schemaSegnalaAffluenza } from '../validators/affluenza.schema.js';
import { limitatoreSegnalazioni } from '../middleware/limitatore.js';

const router = Router();
// Ids in the URL are positive integers (middleware/validazione.js)
router.param('id', idNumerico);
router.param('schedaId', idNumerico);
router.use(verificaToken);

// --- Sessions ---
router.get('/', valida({ query: schemaListaSessioni }), controller.listaSessioni);
router.post('/', valida({ body: schemaAvviaSessione }), controller.avviaSessione);

// POST /api/v1/sessioni/passata — Log a workout already done
// Declared before the routes with a parameter, so "passata" is not read as an id
router.post('/passata', controller.registraSessionePassata);
router.post('/importa', controller.importaSessioniPassate);
router.get('/inizi', controller.elencaIniziSessioni);

// Specific routes BEFORE /:id (otherwise Express reads them as the parameter)
router.get('/storico', valida({ query: schemaStoricoSessioni }), controller.storicoSessioniCompleto);
router.get('/precedente/:schedaId', controller.ultimaSessioneScheda);
router.get('/ultimi-carichi', controller.ultimiCarichi);
// GET /api/v1/sessioni/in-corso — The open workout to resume, if any
router.get('/in-corso', controller.sessioneInCorso);

router.get('/:id', controller.dettaglioSessione);
// PATCH /api/v1/sessioni/:id — Correct a finished workout (times, notes, sets)
router.patch('/:id', controller.modificaSessione);
router.patch('/:id/completa', controller.completaSessione);
router.patch('/:id/riapri', controller.riapriSessione);
router.post('/:id/scheda', controller.salvaComeScheda);
router.delete('/:id', controller.eliminaSessione);

// --- Set logging inside a session ---
router.post('/:id/serie', controller.logSerie);
// DELETE /api/v1/sessioni/:id/serie/:idClient — Delete a set by the phone's key (swipe in the live workout)
router.delete('/:id/serie/:idClient', controller.eliminaSerie);

// --- How busy the gym is (the banner during a workout) ---
router.post('/:id/affluenza', limitatoreSegnalazioni, valida({ body: schemaSegnalaAffluenza }), segnalaAffluenza);

export default router;
