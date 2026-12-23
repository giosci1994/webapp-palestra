// ============================================
// GymMaster — Progress photo validation schema
// ============================================
//
// The date and the images are checked by the service, with their own messages.

import { z } from 'zod';

/** The longest note of a photo. The frontend has the same constant (utils/costanti.js) */
export const NOTA_FOTO_MASSIMA = 200;

export const schemaNuovaFoto = z.object({
  data: z.any().optional(),
  immagine: z.any().optional(),
  miniatura: z.any().optional(),
  nota: z.string({ error: 'fotoProgressi.notaNonValida' }).trim()
    .max(NOTA_FOTO_MASSIMA, 'fotoProgressi.notaNonValida')
    // Half an emoji: the database cannot store it
    .refine(testo => testo.isWellFormed(), 'fotoProgressi.notaNonValida').nullish()
}, { error: 'fotoProgressi.immagineNonValida' });
