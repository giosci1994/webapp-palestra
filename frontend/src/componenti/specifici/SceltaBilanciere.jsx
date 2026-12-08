// ============================================
// GymMaster — Which barbell (Workout Live)
// ============================================
//
// Under the weight of a barbell exercise: the plates per side and the bar
// they are worked out on. Tapping the bar opens the choice (Olympic, women's,
// technique, EZ, trap bar or another weight), saved for this user and
// exercise: plates, warm-up and empty bar follow it.

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';
import { formattaNumero } from '../../utils/formattatori.js';
import { TIPI_BILANCIERE, PESO_BILANCIERE_MIN, PESO_BILANCIERE_MAX, pesoAltroValido } from '../../utils/dischi.js';

/**
 * @param {object} p
 * @param {{ tipo: string, nome: string, peso: number, scelto: boolean }} p.bilanciere - from bilanciereDi
 * @param {import('react').ReactNode} [p.prima] - what comes before the bar (the plates per side)
 * @param {import('react').ReactNode} [p.dopo] - what comes after it (the kg short)
 * @param {(tipo: string, peso?: number) => void} p.onScegli
 * @param {() => void} p.onPredefinito - back to the equipment's bar
 */
export default function SceltaBilanciere({ bilanciere, prima, dopo, onScegli, onPredefinito }) {
  const { t } = useLingua();
  const [aperto, setAperto] = useState(false);
  // null: follow the saved bar (it may arrive from the server after opening)
  const [altroScelto, setAltroScelto] = useState(null);
  const [pesoScritto, setPesoScritto] = useState(null);
  const altroAperto = altroScelto ?? bilanciere.tipo === 'altro';
  const pesoAltro = pesoScritto ?? (bilanciere.tipo === 'altro' ? String(bilanciere.peso) : '');
  const pesoValido = pesoAltroValido(pesoAltro);

  const scegli = tipo => {
    if (tipo === 'altro') { setAltroScelto(true); return; }
    setAltroScelto(false);
    onScegli(tipo);
  };
  const usaAltro = () => {
    if (pesoValido == null) return;
    onScegli('altro', pesoValido);
  };

  return (
    <div className="-mt-1 flex flex-col items-center gap-2">
      <p className="text-xs text-center text-[var(--testo-secondario)]">
        {prima}{prima && <span className="text-[var(--testo-terziario)]"> · </span>}
        <button
          type="button"
          onClick={() => setAperto(a => !a)}
          aria-expanded={aperto}
          aria-label={t('dischi.scelta.apri', { nome: t(bilanciere.nome), kg: formattaNumero(bilanciere.peso) })}
          className="inline-flex items-center gap-0.5 text-[var(--testo-terziario)] underline decoration-dotted underline-offset-2 hover:text-[var(--testo-primario)]"
        >
          {t(bilanciere.nome)} {formattaNumero(bilanciere.peso)} kg
          <ChevronDown size={12} className={`transition-transform ${aperto ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {dopo}
      </p>

      {aperto && (
        <div className="w-full flex flex-col gap-2 p-2 rounded-[var(--raggio-md)] border border-[var(--bordo)] bg-[var(--bg-terziario)]">
          <div role="radiogroup" aria-label={t('dischi.scelta.titolo')} className="grid grid-cols-3 gap-1.5">
            {TIPI_BILANCIERE.map(opzione => {
              const attiva = opzione.tipo === 'altro'
                ? altroAperto || bilanciere.tipo === 'altro'
                : !altroAperto && bilanciere.tipo === opzione.tipo;
              return (
                <button
                  key={opzione.tipo}
                  type="button"
                  role="radio"
                  aria-checked={attiva}
                  onClick={() => scegli(opzione.tipo)}
                  className={`px-1.5 py-1.5 rounded-[calc(var(--raggio-md)-4px)] border text-xs font-semibold text-center leading-tight transition-colors ${
                    attiva
                      ? 'bg-[var(--accent-dim)] text-[var(--accent)] border-[var(--accent)]/50 shadow-sm'
                      : 'border-[var(--bordo)] bg-[var(--bg-primario)] text-[var(--testo-secondario)] hover:text-[var(--testo-primario)]'
                  }`}
                >
                  {t(`dischi.scelta.${opzione.tipo}`)}
                  {opzione.peso != null && (
                    <span className="block font-normal tabular-nums text-[var(--testo-terziario)]">{formattaNumero(opzione.peso)} kg</span>
                  )}
                </button>
              );
            })}
          </div>

          {altroAperto && (
            <form
              className="flex items-center gap-2"
              onSubmit={e => { e.preventDefault(); usaAltro(); }}
            >
              <label htmlFor="peso-bilanciere-altro" className="text-xs text-[var(--testo-secondario)] shrink-0">
                {t('dischi.scelta.pesoAltro')}
              </label>
              <input
                id="peso-bilanciere-altro"
                type="number"
                inputMode="decimal"
                step="0.5"
                min={PESO_BILANCIERE_MIN}
                max={PESO_BILANCIERE_MAX}
                value={pesoAltro}
                onChange={e => setPesoScritto(e.target.value)}
                className="campo-input text-center text-sm font-semibold py-1.5 w-20"
                placeholder="kg"
              />
              <button
                type="submit"
                disabled={pesoValido == null}
                className="px-3 py-1.5 rounded-full border border-[var(--accent)]/50 text-xs font-semibold text-[var(--accent)] disabled:opacity-50"
              >
                {t('dischi.scelta.usa')}
              </button>
            </form>
          )}

          {bilanciere.scelto && (
            <button
              type="button"
              onClick={() => { setAltroScelto(false); setPesoScritto(''); onPredefinito(); }}
              className="self-center text-xs text-[var(--testo-terziario)] underline underline-offset-2 hover:text-[var(--testo-primario)]"
            >
              {t('dischi.scelta.predefinito')}
            </button>
          )}
          <p className="text-[11px] text-center text-[var(--testo-terziario)]">{t('dischi.scelta.nota')}</p>
        </div>
      )}
    </div>
  );
}
