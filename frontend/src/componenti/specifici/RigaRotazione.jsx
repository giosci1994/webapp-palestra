// ============================================
// GymMaster — One rotation: its plans in order, with the next one highlighted
// On the plans page and in the client's detail of the trainer's dashboard
// ============================================

import { ArrowRight, Pencil } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';
import { letteraRotazione } from '../../utils/rotazione.js';

/**
 * @param {object} p
 * @param {object} p.rotazione - as GET /rotazioni gives it
 * @param {string} [p.nota] - a line under the name
 * @param {(attiva: boolean) => void} p.onAttiva
 * @param {() => void} p.onModifica
 * @param {boolean} [p.occupato]
 * @param {React.ReactNode} [p.children] - the actions on the next plan
 */
export default function RigaRotazione({ rotazione, nota, onAttiva, onModifica, occupato = false, children }) {
  const { t } = useLingua();
  const { nome, attiva, schede, prossima } = rotazione;
  const posto = schede.findIndex(s => s.id === prossima?.id);

  return (
    <div className={`p-3 rounded-xl border bg-[var(--bg-terziario)] ${attiva ? 'border-[var(--accent)]' : 'border-[var(--bordo)]'}`}>
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold truncate">{nome}</p>
          {nota && <p className="text-[11px] text-[var(--testo-terziario)] truncate">{nota}</p>}
        </div>
        <button type="button" role="switch" aria-checked={attiva} disabled={occupato} onClick={() => onAttiva(!attiva)}
          aria-label={t(attiva ? 'rotazione.disattiva' : 'rotazione.attiva', { nome })}
          className={`text-xs font-semibold px-3 py-2 rounded-full transition-colors disabled:opacity-50 ${
            attiva ? 'bg-[var(--successo-dim)] text-[var(--successo)]' : 'bg-[var(--accent-dim)] text-[var(--accent)]'}`}>
          {t(attiva ? 'rotazione.statoAttiva' : 'rotazione.pulsanteAttiva')}
        </button>
        <button type="button" onClick={onModifica} disabled={occupato} aria-label={t('rotazione.modificaNome', { nome })}
          className="w-9 h-9 flex items-center justify-center rounded-full text-[var(--testo-secondario)] hover:text-[var(--accent)] shrink-0">
          <Pencil size={16} aria-hidden="true" />
        </button>
      </div>

      {schede.length === 0 ? (
        <p className="text-xs text-[var(--testo-terziario)] mt-2">{t('rotazione.senzaSchede')}</p>
      ) : (
        <ol className="flex flex-wrap items-center gap-1.5 mt-2">
          {schede.map((s, i) => (
            <li key={s.id} className="flex items-center gap-1.5 min-w-0 max-w-full">
              <span aria-current={i === posto ? 'step' : undefined}
                className={`text-xs px-2.5 py-1 rounded-full truncate ${i === posto
                  ? 'bg-[var(--accent-pieno)] text-white font-semibold'
                  : 'bg-[var(--bg-primario)] text-[var(--testo-secondario)]'}`}>
                <strong>{letteraRotazione(i)}</strong> {s.titolo}
              </span>
              {i < schede.length - 1 && <ArrowRight size={12} className="shrink-0 text-[var(--testo-terziario)]" aria-hidden="true" />}
            </li>
          ))}
        </ol>
      )}

      {posto >= 0 && (
        <div className="mt-3 pt-3 border-t border-[var(--bordo)] flex flex-wrap items-center gap-2">
          <p className="text-sm w-full">
            <span className="text-[var(--testo-secondario)]">{t('rotazione.prossima')}</span>{' '}
            <strong>{letteraRotazione(posto)} · {prossima.titolo}</strong>
          </p>
          {children}
        </div>
      )}
    </div>
  );
}
