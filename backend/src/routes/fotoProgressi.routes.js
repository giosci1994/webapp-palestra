// ============================================
// GymMaster — Progress photo Routes
// /api/v1/foto-progressi/* — only the owner's, from the app
// ============================================
//
// There is no route for a trainer or an admin, on purpose.

import { Router } from 'express';
import { verificaToken } from '../middleware/autenticazione.js';
import { idNumerico, valida } from '../middleware/validazione.js';
import { schemaNuovaFoto } from '../validators/fotoProgressi.schema.js';
import { ErroreNonAutorizzato } from '../utils/errori.js';
import { nomeFileEsportazione } from '../services/esportazioneDati.service.js';
import * as foto from '../services/fotoProgressi.service.js';
import { t } from '../i18n/index.js';

const router = Router();
// Ids in the URL are positive integers (middleware/validazione.js)
router.param('id', idNumerico);
router.use(verificaToken);
router.use((req, res, next) => {
  // Personal API tokens are already refused by verificaToken, which allows them
  // a list of routes: this holds even if that list grows
  if (req.utente.tokenPersonale) return next(new ErroreNonAutorizzato(t('autenticazione.tokenSoloLetturaRotta')));
  // Neither the browser nor a proxy may keep a copy
  res.set('Cache-Control', 'no-store');
  next();
});

// GET /api/v1/foto-progressi — The list, with the small images
router.get('/', async (req, res, next) => {
  try {
    res.json({ successo: true, dati: await foto.elencoFoto(req.utente.id) });
  } catch (errore) { next(errore); }
});

// GET /api/v1/foto-progressi/esportazione — Every photo in a ZIP file
router.get('/esportazione', async (req, res, next) => {
  try {
    const zip = await foto.zipFoto(req.utente.id);
    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${nomeFileEsportazione().replace('-dati-', '-foto-').replace('.json', '.zip')}"`
    });
    res.send(zip);
  } catch (errore) { next(errore); }
});

// GET /api/v1/foto-progressi/:id — One photo in full size
router.get('/:id', async (req, res, next) => {
  try {
    res.json({ successo: true, dati: await foto.leggiFoto(req.utente.id, parseInt(req.params.id, 10)) });
  } catch (errore) { next(errore); }
});

// POST /api/v1/foto-progressi — Add one, already resized by the phone
router.post('/', valida({ body: schemaNuovaFoto }), async (req, res, next) => {
  try {
    res.status(201).json({ successo: true, dati: await foto.aggiungiFoto(req.utente.id, req.body) });
  } catch (errore) { next(errore); }
});

// DELETE /api/v1/foto-progressi/:id
router.delete('/:id', async (req, res, next) => {
  try {
    await foto.eliminaFoto(req.utente.id, parseInt(req.params.id, 10));
    res.json({ successo: true });
  } catch (errore) { next(errore); }
});

export default router;
