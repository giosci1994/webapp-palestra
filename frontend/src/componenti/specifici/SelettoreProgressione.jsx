// ============================================
// GymMaster — Progression rule of a plan exercise
// The "Progression" dropdown of the plan editor, with the maximum sets of the
// triple rule and "apply to all exercises of the plan"
// ============================================
//
// The rule is picked for each exercise (empty = double progression, as always).
// The timed rule is offered only to a timed exercise, linear and triple only to
// one by reps (utils/progressione.js, regolePerMisura). The work is done by
// the workout (propostaCarico): here it is only chosen.

import { useLingua } from '../../hooks/useLingua.js';
import { regolePerMisura, SERIE_MAX_PROGRESSIONE } from '../../utils/progressione.js';

const CHIAVI = { DOPPIA: 'doppia', LINEARE: 'lineare', TRIPLA: 'tripla', TEMPO: 'tempo' };

/**
 * @param {object} p
 * @param {{ misura?: string, serieTarget?: number|string, regolaProgressione?: string|null, serieMax?: number|string|null }} p.voce
 * @param {string} p.id - a unique prefix for the fields' ids
 * @param {(regola: string, serieMax?: number) => void} p.onCambia - the rule picked ('DOPPIA' clears it), or the maximum sets changed
 * @param {((regola: string, serieMax?: number) => void) | null} [p.onApplicaATutti] - the same rule for every exercise of the plan; null hides the button
 * @param {boolean} [p.compatto=false] - the smaller fields of the trainer's form
 */
export default function SelettoreProgressione({ voce, id, onCambia, onApplicaATutti = null, compatto = false }) {
  const { t } = useLingua();
  const regola = voce.regolaProgressione || 'DOPPIA';
  const opzioni = regolePerMisura(voce.misura);
  const valore = opzioni.includes(regola) ? regola : 'DOPPIA';
  const tripla = valore === 'TRIPLA';
  const serieMaxNonValide = tripla && !(Number(voce.serieMax) > (Number(voce.serieTarget) || 3));
  // Same height for the dropdown and the number (a touch target)
  const campo = compatto ? 'campo-input !text-xs !py-1 !px-1 !h-9' : 'esercizio-param-input !h-11';

  return (
    <div className="mt-2" data-testid="selettore-progressione">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-40">
          <label className="block text-[10px] font-semibold uppercase text-[var(--testo-terziario)] mb-1" htmlFor={`${id}-regola`}>
            {t('progressione.regola.titolo')}
          </label>
          <select id={`${id}-regola`} value={valore} onChange={e => onCambia(e.target.value)}
                  title={t('progressione.regola.aiuto')} className={`${campo} w-full`}>
            {opzioni.map(r => <option key={r} value={r}>{t(`progressione.regola.${CHIAVI[r]}`)}</option>)}
          </select>
        </div>
        {tripla && (
          <div>
            <label className="block text-[10px] font-semibold uppercase text-[var(--testo-terziario)] mb-1" htmlFor={`${id}-serie-max`}>
              {t('progressione.regola.serieMax')}
            </label>
            <input id={`${id}-serie-max`} type="number" inputMode="numeric" value={voce.serieMax ?? ''}
                   onChange={e => onCambia('TRIPLA', e.target.value === '' ? '' : Number(e.target.value))}
                   min={(Number(voce.serieTarget) || 3) + 1} max={SERIE_MAX_PROGRESSIONE}
                   aria-invalid={serieMaxNonValide || undefined}
                   className={`${campo} text-center`} style={{ width: '72px' }} />
          </div>
        )}
      </div>
      <p className="text-[11px] leading-snug text-[var(--testo-terziario)] mt-1">
        {t(`progressione.regola.descrizione.${CHIAVI[valore]}`)}
      </p>
      {serieMaxNonValide && (
        <p role="alert" className="text-[11px] mt-0.5 text-[var(--pericolo)]">{t('progressione.regola.serieMaxAiuto')}</p>
      )}
      {onApplicaATutti && (
        <button type="button" onClick={() => onApplicaATutti(valore, tripla ? Number(voce.serieMax) || undefined : undefined)}
                className="mt-1.5 text-[11px] font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors text-left">
          {t('progressione.regola.applicaATutti')}
        </button>
      )}
    </div>
  );
}
