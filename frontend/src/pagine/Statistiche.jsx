// ============================================
// GymMaster — Statistics page
// Charts and data on the user's progress
// ============================================

import { useState, useEffect } from 'react';
import { api } from '../config/api.js';
import { useAuth } from '../contesti/AuthContesto.jsx';
import { useLingua } from '../hooks/useLingua.js';
import { moduloAttivo } from '../utils/moduli.js';
import SezioneCorpo from '../componenti/specifici/SezioneCorpo.jsx';
import SezioneComposizione from '../componenti/specifici/SezioneComposizione.jsx';
import SeriePerMuscolo from '../componenti/specifici/SeriePerMuscolo.jsx';
import FrequenzaSettimanale from '../componenti/specifici/FrequenzaSettimanale.jsx';
import AttivitaAnnuale from '../componenti/specifici/AttivitaAnnuale.jsx';
import IndicatoriPeriodo from '../componenti/specifici/IndicatoriPeriodo.jsx';

// Selectable periods; label is a translation key
const PERIODI = [
  { id: 7, label: 'statistiche.periodo.7' },
  { id: 30, label: 'statistiche.periodo.30' },
  { id: 90, label: 'statistiche.periodo.90' },
  { id: 365, label: 'statistiche.periodo.365' }
];

export default function Statistiche() {
  const { t } = useLingua();
  const { utente } = useAuth();
  const composizioneAttiva = moduloAttivo('composizione', utente);
  const [riepilogo, setRiepilogo] = useState(null);
  // Two periods of daily data: the current one and the previous one, for the comparison
  const [giorniDoppi, setGiorniDoppi] = useState([]);
  // Muscle groups in the period: a single source for the body outline and for the bars
  const [muscoli, setMuscoli] = useState(null);
  const [frequenza, setFrequenza] = useState([]);
  const [attivita, setAttivita] = useState([]);
  // Scale readings since the statistics reset, one per local day: undefined while loading, null if they failed
  const [composizione, setComposizione] = useState(undefined);
  // Moment of loading: the single reference for splitting the two periods
  const [caricatoIl, setCaricatoIl] = useState(0);
  const [periodo, setPeriodo] = useState(30);
  // The period of the data shown: until it is the chosen one, it is loading
  const [caricatoPer, setCaricatoPer] = useState(null);
  const caricamento = caricatoPer !== periodo;

  useEffect(() => {
    let annullato = false;
    Promise.all([
      api.get('/statistiche/riepilogo'),
      api.get(`/statistiche/sessioni?giorni=${periodo * 2}`),
      api.get(`/statistiche/muscoli?giorni=${periodo}`),
      api.get('/statistiche/frequenza'),
      api.get('/statistiche/attivita-annuale')
    ])
      .then(([rie, ses, grp, freq, att]) => {
        if (annullato) return;
        setRiepilogo(rie.dati);
        setGiorniDoppi(ses.dati || []);
        setCaricatoIl(Date.now());
        setMuscoli(grp.dati || null);
        setFrequenza(freq.dati || []);
        setAttivita(att.dati || []);
      })
      .catch(err => console.error('Error loading statistics:', err))
      .finally(() => { if (!annullato) setCaricatoPer(periodo); });
    return () => { annullato = true; };
  }, [periodo]);

  // They do not depend on the period: loaded once, on their own, so a slow or failed
  // request neither holds up nor breaks the rest of the page
  useEffect(() => {
    if (!composizioneAttiva) return;
    let annullato = false;
    api.get('/statistiche/composizione')
      .then(r => { if (!annullato) setComposizione(r.dati || []); })
      .catch(err => {
        console.error('Error loading body composition:', err);
        if (!annullato) setComposizione(null);
      });
    return () => { annullato = true; };
  }, [composizioneAttiva]);

  if (caricamento) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-10 h-10 border-3 border-[var(--bg-terziario)] border-t-[var(--accent)] rounded-full anima-ruota" />
      </div>
    );
  }

  return (
    <div className="py-2">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
        <h1 className="text-2xl font-bold">{t('statistiche.titolo')}</h1>
        <div className="flex items-center bg-[var(--bg-terziario)] p-1 rounded-xl border border-[var(--bordo-light)]">
          {PERIODI.map(p => (
            <button key={p.id} onClick={() => setPeriodo(p.id)}
                    className={`px-4 py-1.5 rounded-lg text-xs md:text-sm font-bold transition-all ${
                      periodo === p.id 
                        ? 'bg-[var(--accent-pieno)] text-white shadow-md' 
                        : 'text-[var(--testo-secondario)] hover:text-[var(--testo-primario)] hover:bg-[var(--velo)]'
                    }`}>
              {t(p.label)}
            </button>
          ))}
        </div>
      </div>

      {/* Indicators for the chosen period, compared with the previous one */}
      <div className="mb-7">
        <IndicatoriPeriodo giorni={giorniDoppi} periodo={periodo} adesso={caricatoIl} riepilogo={riepilogo} />
      </div>

      {/* Body: muscle groups, exercises, loads and maxes */}
      <div className="mb-7">
        <SezioneCorpo dati={muscoli} periodo={periodo} adesso={caricatoIl} />
      </div>

      {/* Body composition: the latest scale reading and every value's trend */}
      {composizioneAttiva && (
        <div className="mb-7">
          <SezioneComposizione serie={composizione} />
        </div>
      )}

      {/* Charts */}
      <div className="grid gap-7 md:grid-cols-2">
        {/* Workouts done and scheduled, week by week */}
        <FrequenzaSettimanale settimane={frequenza} />

        {/* Sets per week per muscle, with the recommended range */}
        <SeriePerMuscolo dati={muscoli} />
      </div>

      {/* One square per day over the last year */}
      <div className="mt-7">
        <AttivitaAnnuale giorni={attivita} />
      </div>
    </div>
  );
}
