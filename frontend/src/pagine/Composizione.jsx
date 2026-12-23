// ============================================
// GymMaster — Body composition page (user)
// ============================================

import { useCallback } from 'react';
import { api } from '../config/api.js';
import { useAuth } from '../contesti/AuthContesto.jsx';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useLingua } from '../hooks/useLingua.js';
import ComposizioneCorporea from '../componenti/specifici/ComposizioneCorporea.jsx';
import FotoProgressi from '../componenti/specifici/FotoProgressi.jsx';

export default function Composizione() {
  const { t } = useLingua();
  const { utente, aggiornaUtente } = useAuth();
  const naviga = useNavigate();

  const salvaObiettivo = useCallback(async dati => {
    const { dati: { pesoObiettivoKg, ritmoSettimanaleKg } } = await api.patch('/utenti/profilo', dati);
    aggiornaUtente({ pesoObiettivoKg, ritmoSettimanaleKg });
  }, [aggiornaUtente]);

  return (
    <div className="w-full min-w-0 py-2 pb-12 max-w-2xl mx-auto">
      <button onClick={() => naviga(-1)} className="flex items-center gap-2 text-sm text-[var(--testo-secondario)] hover:text-[var(--testo-primario)] transition-colors mb-4">
        <ArrowLeft size={18} /> {t('comune.indietro')}
      </button>
      <h1 className="text-2xl font-extrabold mb-1">{t('composizione.titolo')}</h1>
      <p className="text-sm text-[var(--testo-secondario)] mb-5">{t('composizione.descrizione')}</p>
      <ComposizioneCorporea altezzaCm={utente?.altezzaCm} obiettivo={utente} onSalvaObiettivo={salvaObiettivo} />
      <FotoProgressi />
    </div>
  );
}
