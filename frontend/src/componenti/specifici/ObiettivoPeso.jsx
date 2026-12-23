// ============================================
// GymMaster — Weight goal card
// The goal, the real pace against the chosen one and when it is reached. The
// owner can change it (onSalva); their personal trainer only reads it.
// ============================================

import { useState } from 'react';
import { Target, Pencil } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';
import { localeCorrente } from '../../i18n/index.js';
import { formattaData } from '../../utils/formattatori.js';
import { formattaValoreMisura } from '../../utils/misurazioni.js';
import {
  situazioneObiettivo, versoModulo, leggiModuloObiettivo, PESO_OBIETTIVO_KG, RITMO_MASSIMO_KG
} from '../../utils/pesoObiettivo.js';

const COLORE_ESITO = { raggiunto: 'var(--successo)', arrivo: 'var(--successo)', versoSbagliato: 'var(--avviso)' };

function Modulo({ obiettivo, scelto, attuale, onSalva, onChiudi }) {
  const { t, lingua } = useLingua();
  const locale = localeCorrente(lingua);
  const [peso, setPeso] = useState(obiettivo ?? '');
  const [ritmo, setRitmo] = useState(scelto ? Math.abs(scelto) : '');
  const [errore, setErrore] = useState('');
  const [salvando, setSalvando] = useState(false);

  const salvato = { obiettivo, scelto };
  const verso = versoModulo(peso, attuale, salvato);

  const invia = async dati => {
    setSalvando(true);
    setErrore('');
    try {
      await onSalva(dati);
      onChiudi();
    } catch (err) {
      setErrore(err.message);
      setSalvando(false);
    }
  };

  const conferma = e => {
    e.preventDefault();
    const esito = leggiModuloObiettivo({ peso, ritmo }, attuale, salvato);
    if (esito.errore === 'peso') setErrore(t('pesoObiettivo.errorePeso', PESO_OBIETTIVO_KG));
    else if (esito.errore === 'ritmo') setErrore(t('pesoObiettivo.erroreRitmo', { max: formattaValoreMisura(esito.massimo, locale) }));
    else invia(esito.dati);
  };

  return (
    <form onSubmit={conferma} noValidate className="flex flex-col gap-3 mt-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="min-w-0">
          <label htmlFor="peso-obiettivo" className="block text-xs text-[var(--testo-terziario)] mb-1">{t('pesoObiettivo.campoPeso')}</label>
          <input id="peso-obiettivo" type="number" inputMode="decimal" step="0.1" {...PESO_OBIETTIVO_KG} autoFocus
            value={peso} onChange={e => { setPeso(e.target.value); setErrore(''); }} className="campo-input" />
        </div>
        <div className="min-w-0">
          <label htmlFor="ritmo-obiettivo" className="block text-xs text-[var(--testo-terziario)] mb-1">{t('pesoObiettivo.campoRitmo')}</label>
          <input id="ritmo-obiettivo" type="number" inputMode="decimal" step="0.05" min="0" max={RITMO_MASSIMO_KG[verso] ?? 1.5}
            disabled={attuale == null} value={ritmo} onChange={e => { setRitmo(e.target.value); setErrore(''); }}
            aria-describedby="aiuto-ritmo" className="campo-input disabled:opacity-50" />
        </div>
      </div>
      <p id="aiuto-ritmo" className="text-xs text-[var(--testo-terziario)]">
        {attuale == null ? t('pesoObiettivo.serveUnPeso') : t(`pesoObiettivo.verso.${verso}`, { max: formattaValoreMisura(RITMO_MASSIMO_KG[verso], locale) })}
      </p>
      {errore && <p role="alert" className="text-xs text-[var(--pericolo)]">{errore}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onChiudi} disabled={salvando} className="btn-secondario flex-1">{t('comune.annulla')}</button>
        <button type="submit" disabled={salvando} className="btn-primario flex-1 disabled:opacity-50">
          {salvando ? t('comune.salvataggio') : t('comune.salva')}
        </button>
      </div>
      {obiettivo != null && (
        <button type="button" disabled={salvando} onClick={() => invia({ pesoObiettivoKg: null })}
          className="text-sm font-semibold text-[var(--pericolo)] self-center py-1">
          {t('pesoObiettivo.togli')}
        </button>
      )}
    </form>
  );
}

/**
 * @param {object} p
 * @param {object[]} p.lista - the measurements
 * @param {number|null} p.obiettivo - kg
 * @param {number|null} p.scelto - the chosen pace, kg per week
 * @param {number|null} [p.pesoProfilo] - the weight in the profile, used to set the goal before the first measurement
 * @param {(dati: object) => Promise<void>} [p.onSalva] - without it the card is read-only
 */
export default function ObiettivoPeso({ lista, obiettivo, scelto, pesoProfilo = null, onSalva }) {
  const { t, lingua } = useLingua();
  const locale = localeCorrente(lingua);
  const [inModifica, setInModifica] = useState(false);

  if (obiettivo == null && !onSalva) return null;

  const { attuale, mancano, ritmo, esito, arrivo } = situazioneObiettivo({ lista, obiettivo: obiettivo ?? 0, scelto });
  const kg = n => `${formattaValoreMisura(n, locale)} kg`;
  const conSegno = n => (n == null ? '—' : n.toLocaleString(locale, { maximumFractionDigits: 2, signDisplay: 'exceptZero' }));
  // The trainer reads about the client, the owner about themselves
  const frase = `pesoObiettivo.${onSalva ? 'esito' : 'esitoCliente'}.${esito}`;

  return (
    <section className="glass-card p-card-inner min-w-0" aria-labelledby="titolo-obiettivo-peso">
      <div className="flex items-center justify-between gap-3">
        <h3 id="titolo-obiettivo-peso" className="font-bold flex items-center gap-2 min-w-0">
          <Target size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" /> {t('pesoObiettivo.titolo')}
        </h3>
        {onSalva && obiettivo != null && !inModifica && (
          <button type="button" onClick={() => setInModifica(true)} aria-label={t('pesoObiettivo.modifica')}
            className="w-9 h-9 flex items-center justify-center rounded-full bg-[var(--bg-terziario)] text-[var(--testo-secondario)] shrink-0">
            <Pencil size={15} aria-hidden="true" />
          </button>
        )}
      </div>

      {inModifica ? (
        <Modulo obiettivo={obiettivo} scelto={scelto} attuale={attuale ?? pesoProfilo} onSalva={onSalva} onChiudi={() => setInModifica(false)} />
      ) : obiettivo == null ? (
        <>
          <p className="text-xs text-[var(--testo-secondario)] mt-1 mb-3">{t('pesoObiettivo.spiegazione')}</p>
          <button type="button" onClick={() => setInModifica(true)} className="btn-secondario w-full">{t('pesoObiettivo.imposta')}</button>
        </>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-2 mt-3 text-center">
            {[
              [t('pesoObiettivo.obiettivo'), formattaValoreMisura(obiettivo, locale), 'kg'],
              [t('pesoObiettivo.ritmoReale'), conSegno(ritmo), t('pesoObiettivo.unitaRitmo')],
              [t('pesoObiettivo.ritmoScelto'), conSegno(scelto), t('pesoObiettivo.unitaRitmo')]
            ].map(([nome, valore, unita]) => (
              <div key={nome} className="rounded-xl bg-[var(--bg-terziario)] p-2 min-w-0 flex flex-col-reverse justify-end">
                <dd>
                  <span className="text-lg font-extrabold">{valore}</span>
                  <span className="block text-[10px] text-[var(--testo-terziario)]">{unita}</span>
                </dd>
                <dt className="text-[10px] text-[var(--testo-terziario)] uppercase tracking-wide">{nome}</dt>
              </div>
            ))}
          </dl>
          <p className="text-sm mt-3" style={{ color: COLORE_ESITO[esito] ?? 'var(--testo-secondario)' }}>
            {t(frase, { data: arrivo ? formattaData(arrivo) : '', mancano: mancano == null ? '' : kg(Math.abs(mancano)), ritmo: conSegno(ritmo) })}
          </p>
        </>
      )}
    </section>
  );
}
