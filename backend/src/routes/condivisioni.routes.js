// Public reading is token-based; importing always requires an authenticated account.
import { Router } from 'express';
import { verificaToken } from '../middleware/autenticazione.js';
import { importaCondivisione, leggiCondivisione } from '../controllers/condivisioni.controller.js';

const router = Router();

router.get('/:token', leggiCondivisione);
router.post('/:token/importa', verificaToken, importaCondivisione);

export default router;
