// ============================================
// GymMaster — The barbell chosen for each exercise
// ============================================

import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../config/api.js';

/**
 * The bars the user picked, by exercise id ({ tipo, peso }), and the
 * functions to pick one or go back to the one the equipment suggests. The
 * choice changes right away; if the server does not answer it goes back to
 * how it was.
 */
export function useBilancieri() {
  const [scelte, setScelte] = useState(() => new Map());
  // The up-to-date value, even between two quick taps, before the render
  const attuali = useRef(scelte);

  const imposta = useCallback(mappa => {
    attuali.current = mappa;
    setScelte(mappa);
  }, []);

  useEffect(() => {
    let attivo = true;
    api.get('/esercizi/bilancieri')
      .then(r => {
        if (!attivo) return;
        const dalServer = (r.dati || []).map(({ esercizioId, tipo, peso }) => [esercizioId, { tipo, peso }]);
        // A choice made while the list was on its way wins
        imposta(new Map([...dalServer, ...attuali.current]));
      })
      .catch(() => { /* without the choices the equipment's bar is used */ });
    return () => { attivo = false; };
  }, [imposta]);

  const cambia = useCallback(async (esercizioId, scelta) => {
    const prima = attuali.current.get(esercizioId);
    const con = (mappa, valore) => {
      const nuova = new Map(mappa);
      if (valore) nuova.set(esercizioId, valore); else nuova.delete(esercizioId);
      return nuova;
    };
    imposta(con(attuali.current, scelta));
    try {
      if (scelta) await api.put(`/esercizi/${esercizioId}/bilanciere`, scelta);
      else await api.delete(`/esercizi/${esercizioId}/bilanciere`);
    } catch (err) {
      console.error('Errore bilanciere:', err);
      imposta(con(attuali.current, prima));
    }
  }, [imposta]);

  /** Picks the bar: `peso` counts only for "altro" */
  const scegliBilanciere = useCallback(
    (esercizioId, tipo, peso) => cambia(esercizioId, { tipo, peso }),
    [cambia]
  );
  /** Back to the bar the equipment suggests */
  const bilancierePredefinito = useCallback(esercizioId => cambia(esercizioId, null), [cambia]);

  return { scelte, scegliBilanciere, bilancierePredefinito };
}
