// ============================================
// GymMaster — The clock of a timed set (plank)
// ============================================
//
// A countdown to the shortest time of the target, then the time keeps
// counting up until "Done" (utils/serieATempo.js, statoCronometro). Idle, it
// shows the target. The parent keeps the start: it is part of the workout's
// form, so a reload does not lose a set in progress.

import { useEffect } from 'react';
import { Timer, Check } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';
import { formattaTempo } from '../../hooks/useTimer.js';
import { statoCronometro, formattaTempoTarget, formattaSecondi } from '../../utils/serieATempo.js';

/**
 * @param {{ inizio: number | null, adesso: number, forbice: { min: number, max: number } | null,
 *   secondiTarget?: string, ultimaVolta?: number | null }} props
 *   inizio: when the set started, in milliseconds (null: not started)
 *   adesso: the page's clock, updated every second
 *   ultimaVolta: the seconds held last time, if any
 */
export default function CronometroSerie({ inizio, adesso, forbice, secondiTarget, ultimaVolta = null }) {
  const { t } = useLingua();
  const inCorso = inizio != null;
  const stato = inCorso ? statoCronometro(inizio, adesso, forbice) : null;
  const raggiuntoMin = Boolean(stato?.raggiuntoMin);

  // A short vibration when the shortest time is reached
  useEffect(() => {
    if (raggiuntoMin) navigator.vibrate?.([200, 100, 200]);
  }, [raggiuntoMin]);

  const grande = !inCorso
    ? formattaTempo(forbice?.min ?? 0)
    : stato.rimasti > 0 ? formattaTempo(stato.rimasti) : formattaTempo(stato.passati);
  const obiettivo = formattaTempoTarget(secondiTarget);
  const didascalia = !inCorso
    ? (obiettivo ? t('serieATempo.cronometro.obiettivo', { tempo: obiettivo }) : '')
    : stato.raggiuntoMax ? t('serieATempo.cronometro.massimoRaggiunto')
      : raggiuntoMin ? (stato.oltre > 0 ? t('serieATempo.cronometro.oltre', { n: stato.oltre }) : t('serieATempo.cronometro.raggiunto'))
        : obiettivo ? t('serieATempo.cronometro.obiettivo', { tempo: obiettivo }) : '';

  return (
    <div
      className={`rounded-[var(--raggio-md)] border text-center py-3 px-2 transition-colors ${
        raggiuntoMin
          ? 'border-[var(--successo)] bg-[var(--successo-dim)]'
          : inCorso ? 'border-[var(--accent)] bg-[var(--accent-dim)]' : 'border-[var(--bordo)] bg-[var(--bg-terziario)]'
      }`}
      role="timer"
      aria-label={t('serieATempo.cronometro.inCorso')}
    >
      <div className={`flex items-center justify-center gap-2 text-3xl font-bold tabular-nums ${raggiuntoMin ? 'text-[var(--successo)]' : inCorso ? 'text-[var(--accent)]' : 'text-[var(--testo-secondario)]'}`}>
        {raggiuntoMin ? <Check size={22} aria-hidden="true" /> : <Timer size={22} aria-hidden="true" />}
        <span>{grande}</span>
      </div>
      {didascalia && <p className="text-[11px] mt-0.5 text-[var(--testo-secondario)]">{didascalia}</p>}
      {!inCorso && ultimaVolta > 0 && (
        <p className="text-[11px] text-[var(--testo-terziario)]">{t('serieATempo.cronometro.ultimaVolta', { tempo: formattaSecondi(ultimaVolta) })}</p>
      )}
    </div>
  );
}
