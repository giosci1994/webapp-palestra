// ============================================
// GymMaster — Direct opening of a history entry
// /storico?sessione=<id>, the link of the PT comment notification
// ============================================

import { api } from '../config/api.js';

/** The workout id in /storico?sessione=<id>: missing or not a number, none */
export function sessioneDaAprire(parametri) {
  return Number(parametri.get('sessione')) || null;
}

/**
 * Fetches the workout of the direct link and hands it to the page (the drawer
 * opens with the data from the server, comment included). An old link to a
 * deleted workout opens nothing. The returned function cancels the opening.
 */
export function apriSessioneDiretta(parametri, apri) {
  const id = sessioneDaAprire(parametri);
  if (!id) return () => {};
  let annullato = false;
  api.get(`/sessioni/${id}`)
    .then(r => { if (!annullato) apri(r.dati); })
    .catch(() => {});
  return () => { annullato = true; };
}
