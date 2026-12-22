// ============================================
// GymMaster — Rotations section
// The user's own (plans page) or, with `clienteId`, those a personal trainer
// set up for a client (client detail)
// ============================================

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { Repeat, Plus, SkipForward, Play } from 'lucide-react';
import { api } from '../../config/api.js';
import { useLingua } from '../../hooks/useLingua.js';
import EditorRotazione from './EditorRotazione.jsx';
import RigaRotazione from './RigaRotazione.jsx';

/**
 * @param {object} p
 * @param {number} [p.clienteId] - the trainer's client; without it, the user's own
 * @param {number|string} [p.versione] - when it changes (a plan created or deleted) the data is read again
 */
export default function SezioneRotazioni({ clienteId, versione = 0 }) {
  const { t } = useLingua();
  const base = clienteId ? `/pt/clienti/${clienteId}/rotazioni` : '/rotazioni';
  // null until loaded: the section shows up with its data, or if they do not arrive
  const [dati, setDati] = useState(null);
  const [nonLetto, setNonLetto] = useState(false);
  // The rotation in the editor: null closed, 'nuova' a new one
  const [inModifica, setInModifica] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [errore, setErrore] = useState('');

  const leggi = useCallback(() => (clienteId
    ? api.get(base).then(r => r.dati)
    : Promise.all([api.get(base), api.get(`${base}/schede`)]).then(([r, s]) => ({ rotazioni: r.dati, schede: s.dati }))
  ), [base, clienteId]);

  const arrivati = useCallback(nuovi => { setDati(nuovi); setNonLetto(false); }, []);
  const nonArrivati = useCallback(err => {
    console.error('Error loading the rotations:', err);
    setNonLetto(true);
  }, []);

  useEffect(() => {
    let annullato = false;
    leggi()
      .then(d => { if (!annullato) arrivati(d); })
      .catch(err => { if (!annullato) nonArrivati(err); });
    return () => { annullato = true; };
  }, [leggi, versione, arrivati, nonArrivati]);

  // Every change can move the others (only one is active): the list is read again
  const cambia = async azione => {
    await azione();
    // Saved: if only the reading fails, sending it again would save it twice
    await leggi().then(arrivati).catch(nonArrivati);
  };
  const cambiaQui = async azione => {
    setOccupato(true);
    setErrore('');
    try { await cambia(azione); } catch (err) { setErrore(err.message); } finally { setOccupato(false); }
  };
  const cambiaEChiudi = azione => cambia(azione).then(() => setInModifica(null));

  if (!dati && !nonLetto) return null;
  const { rotazioni, schede } = dati ?? { rotazioni: [], schede: [] };
  const esistente = inModifica === 'nuova' ? null : inModifica;

  return (
    <section className="glass-card p-card-inner mb-5" aria-labelledby="titolo-rotazioni">
      <div className="flex items-center gap-3">
        <Repeat size={20} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <h2 id="titolo-rotazioni" className="text-sm font-bold">{t('rotazione.titolo')}</h2>
          {dati && rotazioni.length === 0 && (
            <p className="text-xs text-[var(--testo-secondario)]">{t(clienteId ? 'rotazione.vuotaCliente' : 'rotazione.vuota')}</p>
          )}
        </div>
        {dati && (
          <button type="button" onClick={() => setInModifica('nuova')}
            className="text-xs font-semibold px-3 py-2 rounded-lg bg-[var(--accent-dim)] text-[var(--accent)] inline-flex items-center gap-1 shrink-0">
            <Plus size={14} aria-hidden="true" />{t('rotazione.crea')}
          </button>
        )}
      </div>

      {rotazioni.length > 0 && (
        <div className="flex flex-col gap-2 mt-3">
          {rotazioni.map(r => (
            <RigaRotazione key={r.id} rotazione={r} occupato={occupato}
              nota={!clienteId && r.creataDa ? t('rotazione.dalPT', { nome: r.creataDa.nome }) : undefined}
              onAttiva={attiva => cambiaQui(() => api.put(`${base}/${r.id}`, { attiva }))}
              onModifica={() => setInModifica(r)}>
              {!clienteId && <>
                <button type="button" disabled={occupato}
                  onClick={() => cambiaQui(() => api.post(`${base}/${r.id}/salta`, { schedaId: r.prossima.id }))}
                  className="flex-1 justify-center text-xs font-semibold px-3 py-2.5 rounded-lg border border-[var(--bordo-light)] text-[var(--testo-secondario)] inline-flex items-center gap-1.5 disabled:opacity-50">
                  <SkipForward size={14} aria-hidden="true" />{t('rotazione.salta')}
                </button>
                <Link to={`/allenamento?scheda=${r.prossima?.id}`} style={{ color: '#fff' }}
                  className="flex-1 justify-center text-xs font-semibold px-3 py-2.5 rounded-lg bg-[var(--accent-pieno)] inline-flex items-center gap-1.5">
                  <Play size={14} aria-hidden="true" />{t('rotazione.inizia')}
                </Link>
              </>}
            </RigaRotazione>
          ))}
        </div>
      )}
      {nonLetto && (
        <div role="alert" className="flex items-center justify-between gap-3 mt-3">
          <p className="text-xs text-[var(--pericolo)]">{t('comune.erroreCaricamento')}</p>
          <button type="button" disabled={occupato} onClick={() => cambiaQui(() => {})}
            className="text-xs font-semibold px-3 py-2 rounded-lg border border-[var(--bordo-light)] text-[var(--testo-secondario)] shrink-0 disabled:opacity-50">
            {t('comune.riprova')}
          </button>
        </div>
      )}
      {errore && <p role="alert" className="text-xs text-[var(--pericolo)] mt-2">{errore}</p>}

      {/* On the body: a fixed box inside a glass card is laid out against the card */}
      {createPortal(<AnimatePresence>
        {inModifica && (
          <EditorRotazione
            rotazione={esistente}
            disponibili={schede}
            avviso={t(clienteId ? 'rotazione.primaAssegna' : 'rotazione.primaCrea')}
            onSalva={corpo => cambiaEChiudi(() => (esistente ? api.put(`${base}/${esistente.id}`, corpo) : api.post(base, corpo)))}
            onElimina={esistente ? () => cambiaEChiudi(() => api.delete(`${base}/${esistente.id}`)) : undefined}
            onChiudi={() => setInModifica(null)}
          />
        )}
      </AnimatePresence>, document.body)}
    </section>
  );
}
