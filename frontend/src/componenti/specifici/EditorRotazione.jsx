// ============================================
// GymMaster — Rotation editor
// Bottom sheet: the name, the plans in order and those to add. Used by the
// user for their own and by the personal trainer for a client
// ============================================

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { X, Plus, Search, Repeat, Trash2 } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';
import { TITOLO_MASSIMO } from '../../utils/costanti.js';
import {
  letteraRotazione, spostaScheda, schedeDaAggiungere, rotazioneValida, SCHEDE_MASSIME
} from '../../utils/rotazione.js';

/**
 * @param {object} p
 * @param {object|null} p.rotazione - the one to change, null for a new one
 * @param {{ id: number, titolo: string, esercizi: number }[]} p.disponibili - the plans to choose from
 * @param {string} [p.avviso] - shown when there are not enough plans to choose from
 * @param {(dati: { nome: string, schede: number[] }) => Promise<void>} p.onSalva
 * @param {() => Promise<void>} [p.onElimina]
 * @param {() => void} p.onChiudi
 */
export default function EditorRotazione({ rotazione = null, disponibili, avviso, onSalva, onElimina, onChiudi }) {
  const { t } = useLingua();
  const [nome, setNome] = useState(rotazione?.nome ?? t('rotazione.nomePredefinito'));
  const [scelte, setScelte] = useState(rotazione?.schede ?? []);
  const [ricerca, setRicerca] = useState('');
  const [occupato, setOccupato] = useState(false);
  const [errore, setErrore] = useState('');

  const daAggiungere = schedeDaAggiungere(disponibili, scelte, ricerca);
  const piena = scelte.length >= SCHEDE_MASSIME;

  // On success the caller closes the sheet
  const esegui = async azione => {
    setOccupato(true);
    setErrore('');
    try {
      await azione();
    } catch (err) {
      setErrore(err.message);
      setOccupato(false);
    }
  };

  const chiudi = () => { if (!occupato) onChiudi(); };

  useEffect(() => {
    const suTasto = e => { if (e.key === 'Escape') chiudi(); };
    document.addEventListener('keydown', suTasto);
    return () => document.removeEventListener('keydown', suTasto);
  });

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && chiudi()}
    >
      <motion.div
        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
        role="dialog" aria-modal="true" aria-labelledby="titolo-editor-rotazione"
        className="glass-card w-full max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[88vh] flex flex-col overflow-hidden"
      >
        <div className="p-4 border-b border-[var(--bordo)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 id="titolo-editor-rotazione" className="font-bold text-lg flex items-center gap-2">
              <Repeat size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
              {t(rotazione ? 'rotazione.modifica' : 'rotazione.crea')}
            </h3>
            <p className="text-xs text-[var(--testo-secondario)] mt-0.5">{t('rotazione.spiegazione')}</p>
          </div>
          <button type="button" onClick={chiudi} aria-label={t('comune.chiudi')}
            className="w-8 h-8 flex items-center justify-center rounded-full bg-[var(--bg-terziario)] hover:bg-[var(--bordo-hover)] transition-colors shrink-0">
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-4">
          <div>
            <label htmlFor="nome-rotazione" className="text-sm font-semibold block mb-2">{t('rotazione.nome')}</label>
            <input id="nome-rotazione" type="text" value={nome} onChange={e => setNome(e.target.value)}
              maxLength={TITOLO_MASSIMO} className="campo-input w-full" />
          </div>

          <div>
            <p className="text-sm font-semibold mb-2">{t('rotazione.ordine')}</p>
            {scelte.length === 0 ? (
              <p className="text-xs text-[var(--testo-terziario)] p-3 rounded-xl border border-dashed border-[var(--bordo-hover)]">
                {t('rotazione.scegliAlmenoDue')}
              </p>
            ) : (
              <ol className="flex flex-col gap-2">
                {scelte.map((s, i) => (
                  <li key={s.id} className="flex items-center gap-2 p-2 rounded-xl border border-[var(--accent)] bg-[var(--accent-dim)]">
                    <div className="flex flex-col shrink-0">
                      {[[-1, 'spostaSu', '▲', i === 0], [1, 'spostaGiu', '▼', i === scelte.length - 1]].map(([verso, chiave, segno, spento]) => (
                        <button key={chiave} type="button" disabled={spento}
                          onClick={() => setScelte(prima => spostaScheda(prima, i, verso))}
                          className="btn-freccia-ordine !w-9 !h-6 !text-xs"
                          aria-label={t(`rotazione.${chiave}`, { titolo: s.titolo })}>{segno}</button>
                      ))}
                    </div>
                    <span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white bg-[var(--accent-pieno)] shrink-0">
                      {letteraRotazione(i)}
                    </span>
                    <span className="text-sm font-semibold flex-1 min-w-0 truncate">{s.titolo}</span>
                    <button type="button" onClick={() => setScelte(prima => prima.filter(v => v.id !== s.id))}
                      aria-label={t('rotazione.togli', { titolo: s.titolo })}
                      className="w-9 h-9 flex items-center justify-center text-[var(--pericolo)] shrink-0">
                      <X size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div>
            <p className="text-sm font-semibold mb-2">{t('rotazione.aggiungiSchede')}</p>
            {avviso && disponibili.length < 2 && <p className="text-xs text-[var(--testo-secondario)] mb-2">{avviso}</p>}
            {disponibili.length > 6 && (
              <div className="relative mb-2">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--testo-terziario)]" aria-hidden="true" />
                <input type="text" value={ricerca} onChange={e => setRicerca(e.target.value)}
                  placeholder={t('rotazione.cerca')} aria-label={t('rotazione.cerca')} className="campo-input w-full text-sm !pl-9" />
              </div>
            )}
            <div className="flex flex-col gap-2">
              {daAggiungere.map(s => (
                <button key={s.id} type="button" disabled={piena} onClick={() => setScelte(prima => [...prima, s])}
                  className="w-full flex items-center gap-3 p-3 rounded-xl border border-[var(--bordo)] bg-[var(--bg-terziario)] hover:border-[var(--accent)] text-left transition-colors disabled:opacity-50">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm truncate">{s.titolo}</p>
                    <p className="text-[11px] text-[var(--testo-terziario)] mt-0.5">{t('comune.esercizi', { count: s.esercizi })}</p>
                  </div>
                  <Plus size={16} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                </button>
              ))}
              {daAggiungere.length === 0 && (
                <p className="text-xs text-[var(--testo-terziario)]">{t(ricerca ? 'rotazione.nessunRisultato' : 'rotazione.nessunaAltra')}</p>
              )}
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-[var(--bordo)] flex flex-col gap-3" style={{ paddingBottom: 'calc(16px + var(--safe-bottom))' }}>
          {errore && <p role="alert" className="text-xs text-[var(--pericolo)]">{errore}</p>}
          <div className="flex gap-2">
            {onElimina && (
              <button type="button" disabled={occupato} aria-label={t('rotazione.elimina')}
                onClick={() => { if (confirm(t('rotazione.confermaElimina'))) esegui(onElimina); }}
                className="btn-secondario !px-4 !text-[var(--pericolo)]">
                <Trash2 size={18} aria-hidden="true" />
              </button>
            )}
            <button type="button" disabled={occupato || !rotazioneValida(nome, scelte)}
              onClick={() => esegui(() => onSalva({ nome: nome.trim(), schede: scelte.map(s => s.id) }))}
              className="btn-primario flex-1">
              {t(rotazione ? 'rotazione.salva' : 'rotazione.creaEAttiva')}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
