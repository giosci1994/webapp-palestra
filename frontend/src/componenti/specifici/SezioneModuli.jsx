// ============================================
// GymMaster — Toggleable modules card (Profile)
// ============================================
//
// One switch per optional module, saved on the account (Utente.moduliSpenti)
// and kept in step with gamificationAttiva for "Classifiche".

import { useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import { useAuth } from '../../contesti/AuthContesto.jsx';
import { useLingua } from '../../hooks/useLingua.js';
import { api } from '../../config/api.js';
import { MODULI, MODULO_GAMIFICATION, moduliSpentiDi, cambiaModulo } from '../../utils/moduli.js';

export default function SezioneModuli() {
  const { t } = useLingua();
  const { utente, isPT, aggiornaUtente } = useAuth();
  const [inSalvataggio, setInSalvataggio] = useState(null);
  const [errore, setErrore] = useState('');

  const spenti = new Set(moduliSpentiDi(utente));

  const commuta = async (chiave) => {
    if (!utente || inSalvataggio) return;
    setErrore('');
    const attivoOra = !spenti.has(chiave);
    const nuoviSpenti = cambiaModulo(utente, chiave, !attivoOra);
    const precedente = {
      moduliSpenti: utente.moduliSpenti ?? null,
      gamificationAttiva: utente.gamificationAttiva
    };

    // Optimistic update so menu and Home react right away
    aggiornaUtente({
      moduliSpenti: nuoviSpenti.length > 0 ? JSON.stringify(nuoviSpenti) : null,
      gamificationAttiva: !nuoviSpenti.includes(MODULO_GAMIFICATION)
    });
    setInSalvataggio(chiave);

    try {
      const risposta = await api.patch('/utenti/profilo', { moduliSpenti: nuoviSpenti });
      aggiornaUtente(risposta.dati);
    } catch (err) {
      aggiornaUtente(precedente);
      setErrore(err?.message || t('comune.errore'));
    } finally {
      setInSalvataggio(null);
    }
  };

  return (
    <div className="glass-card overflow-hidden">
      <div className="p-card-inner border-b border-[var(--bordo-light)]">
        <h3 className="font-bold text-lg flex items-center gap-2">
          <LayoutGrid size={20} className="text-[var(--accent)]" aria-hidden="true" /> {t('moduli.titolo')}
        </h3>
        <p className="text-xs text-[var(--testo-terziario)] mt-1">{t('moduli.descrizione')}</p>
      </div>
      <div className="p-card-inner flex flex-col gap-2">
        {MODULI.map((modulo) => {
          const { Icona } = modulo;
          const attivo = !spenti.has(modulo.chiave);
          const titolo = t(modulo.chiaveTitolo);
          const descrizione = isPT && modulo.chiaveDescrizionePt
            ? t(modulo.chiaveDescrizionePt)
            : t(modulo.chiaveDescrizione);

          return (
            <div
              key={modulo.chiave}
              className="flex items-center justify-between gap-3 px-card-inner py-3 rounded-[var(--raggio-md)] bg-[var(--bg-terziario)]"
            >
              <div className="flex items-start gap-3 min-w-0">
                <Icona size={18} className="text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--testo-primario)]">{titolo}</p>
                  <p className="text-xs text-[var(--testo-terziario)] mt-0.5">{descrizione}</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={attivo}
                aria-label={titolo}
                disabled={inSalvataggio === modulo.chiave}
                onClick={() => commuta(modulo.chiave)}
                className={`w-12 h-6 rounded-full relative transition-colors shrink-0 disabled:opacity-60 ${
                  attivo ? 'bg-[var(--accent-pieno)]' : 'bg-[var(--bordo)]'
                }`}
              >
                <div
                  className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    attivo ? 'left-[26px]' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
          );
        })}
        {errore && (
          <p role="alert" className="text-xs text-[var(--pericolo)] mt-1 px-1">{errore}</p>
        )}
      </div>
    </div>
  );
}
