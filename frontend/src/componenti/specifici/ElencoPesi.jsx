// ============================================
// GymMaster — A gym's list of weights (plates or dumbbells), as pills
// ============================================

import { useId } from 'react';
import { Plus, X } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';
import { formattaNumero } from '../../utils/formattatori.js';
import { VOCI_MASSIME, pesiConScritti } from '../../utils/pesiPalestra.js';

/**
 * @param {object} p
 * @param {string} p.etichetta
 * @param {string} p.vuoto - what applies when the list is empty
 * @param {string} p.esempio - the field's placeholder
 * @param {{ pesi: number[], testo: string, errore?: boolean }} p.valore - the list and what is being written
 * @param {number} p.massimo - the heaviest weight allowed, in kg
 * @param {(valore: object) => void} p.onCambia
 */
export default function ElencoPesi({ etichetta, vuoto, esempio, valore, massimo, onCambia }) {
  const { t } = useLingua();
  const id = useId();
  const { pesi, testo, errore = false } = valore;

  const aggiungi = () => {
    const tutti = pesiConScritti(valore, massimo);
    onCambia(tutti ? { pesi: tutti, testo: '' } : { ...valore, errore: true });
  };

  return (
    <div className="mt-4">
      <label htmlFor={id} className="block text-sm font-medium mb-1.5">{etichetta}</label>
      {pesi.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5 mb-2">
          {pesi.map(peso => (
            <li key={peso}>
              <button type="button" onClick={() => onCambia({ ...valore, pesi: pesi.filter(p => p !== peso) })}
                      aria-label={t('adminPalestre.pesi.togli', { kg: formattaNumero(peso) })}
                      className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-full text-sm font-medium bg-[var(--accent-dim)] text-[var(--accent)]">
                {formattaNumero(peso)} <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p id={`${id}-vuoto`} className="text-xs text-[var(--testo-terziario)] mb-2">{vuoto}</p>
      )}
      <div className="flex gap-2">
        <input id={id} type="text" value={testo} placeholder={esempio} autoComplete="off"
               onChange={e => onCambia({ pesi, testo: e.target.value })}
               onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); aggiungi(); } }}
               aria-invalid={errore} aria-describedby={errore ? `${id}-errore` : pesi.length ? undefined : `${id}-vuoto`}
               className="campo-input flex-1 min-w-0" />
        <button type="button" onClick={aggiungi} disabled={!testo.trim()} className="btn-secondario inline-flex items-center gap-1.5 shrink-0">
          <Plus size={16} aria-hidden="true" /> {t('adminPalestre.pesi.aggiungi')}
        </button>
      </div>
      {errore && (
        <p id={`${id}-errore`} role="alert" className="text-xs text-[var(--pericolo)] mt-1.5">
          {t('adminPalestre.pesi.nonValido', { massimo, voci: VOCI_MASSIME })}
        </p>
      )}
    </div>
  );
}
