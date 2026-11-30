// ============================================
// GymMaster — Effort scale picker (Profile)
// ============================================
//
// RPE (1-10) or RIR (0-5+ reps in reserve). Saved on the account (Utente.scalaSforzo)
// so workout input, history and edit screens adapt across devices without
// modifying stored LogSerie.rpe values.

import { useState } from 'react';
import { Gauge } from 'lucide-react';
import { useAuth } from '../../contesti/AuthContesto.jsx';
import { useLingua } from '../../hooks/useLingua.js';
import { api } from '../../config/api.js';
import { SCALE_SFORZO, scalaDi } from '../../utils/sforzo.js';

export default function SceltaScalaSforzo() {
  const { t } = useLingua();
  const { utente, aggiornaUtente } = useAuth();
  const scelta = scalaDi(utente);
  const [salvando, setSalvando] = useState(false);
  const [esito, setEsito] = useState(null);

  const cambia = async (valore) => {
    setEsito(null);
    setSalvando(true);
    try {
      const risposta = await api.patch('/utenti/profilo', { scalaSforzo: valore });
      aggiornaUtente({ scalaSforzo: risposta.dati.scalaSforzo });
      setEsito({ ok: true, testo: t('scalaSforzo.salvata') });
    } catch (err) {
      setEsito({ ok: false, testo: err?.message || t('comune.errore') });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="glass-card overflow-hidden">
      <div className="p-card-inner border-b border-[var(--bordo-light)]">
        <h3 className="font-bold text-lg flex items-center gap-2">
          <Gauge size={20} className="text-[var(--accent)]" aria-hidden="true" /> {t('scalaSforzo.titolo')}
        </h3>
      </div>
      <div className="p-card-inner">
        <p className="text-sm text-[var(--testo-secondario)] mb-3">{t('scalaSforzo.descrizione')}</p>
        <select
          value={scelta}
          onChange={e => cambia(e.target.value)}
          disabled={salvando}
          className="campo-input"
          aria-label={t('scalaSforzo.titolo')}
        >
          {SCALE_SFORZO.map(v => (
            <option key={v} value={v}>
              {v === 'rir' ? t('scalaSforzo.rir') : t('scalaSforzo.rpe')}
            </option>
          ))}
        </select>
        {esito && (
          <p role="status" className={`text-sm mt-2 ${esito.ok ? 'text-[var(--testo-secondario)]' : 'text-[var(--pericolo)]'}`}>{esito.testo}</p>
        )}
      </div>
    </div>
  );
}
