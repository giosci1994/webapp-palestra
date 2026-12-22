// ============================================
// GymMaster — Rotation validation schemas
// ============================================
//
// The messages are translation keys: middleware/validazione.js translates
// them into the request's language when it builds the response.

import { z } from 'zod';
import { ID_MASSIMO } from '../middleware/validazione.js';
import { TITOLO_MASSIMO } from './schede.schema.js';

export const SCHEDE_MASSIME = 14;

const idScheda = z.number({ error: 'rotazioniSchema.schedeNonValide' })
  .int('rotazioniSchema.schedeNonValide').min(1, 'rotazioniSchema.schedeNonValide').max(ID_MASSIMO, 'rotazioniSchema.schedeNonValide');

const nome = z.string({ error: 'rotazioniSchema.nomeObbligatorio' })
  .refine(valore => !valore.includes('\u0000'), 'rotazioniSchema.nomeObbligatorio')
  .trim().min(1, 'rotazioniSchema.nomeObbligatorio').max(TITOLO_MASSIMO, 'rotazioniSchema.nomeTroppoLungo');

// The ids of the plans, in the order they are done
const schede = z.array(idScheda, { error: 'rotazioniSchema.schedeNonValide' })
  .min(2, 'rotazioniSchema.pocheSchede').max(SCHEDE_MASSIME, 'rotazioniSchema.troppeSchede')
  .refine(ids => new Set(ids).size === ids.length, 'rotazioniSchema.schedaRipetuta');

const attiva = z.boolean({ error: 'rotazioniSchema.attivaNonValida' }).optional();

/** Body of POST /rotazioni and POST /pt/clienti/:clienteId/rotazioni */
export const schemaNuovaRotazione = z.object({ nome, schede, attiva });

/** Body of the PUTs: only the fields sent change */
export const schemaModificaRotazione = z.object({ nome: nome.optional(), schede: schede.optional(), attiva });

/** Body of POST /rotazioni/:id/salta: the plan to skip, as shown to the user */
export const schemaSaltaScheda = z.object({ schedaId: idScheda });
