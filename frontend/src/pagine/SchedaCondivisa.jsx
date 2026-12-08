// Public preview of a shared workout plan; importing creates the visitor's own copy.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../config/api.js';
import { useAuth } from '../contesti/AuthContesto.jsx';
import { useLingua } from '../hooks/useLingua.js';
import { localeCorrente } from '../i18n/index.js';
import { nomeEsercizio } from '../utils/formattatori.js';
import { modelloSchedaPubblica } from '../utils/condivisioneScheda.js';
import { richiestaDellaVoce } from '../utils/serieATempo.js';
import { testoRegola } from '../utils/progressione.js';

export default function SchedaCondivisa() {
  const { token } = useParams();
  const { t } = useLingua();
  const { autenticato } = useAuth();
  const location = useLocation();
  const naviga = useNavigate();
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState('');
  const [importando, setImportando] = useState(false);

  useEffect(() => {
    let annullato = false;
    api.get(`/condivisioni/${token}`)
      .then(r => { if (!annullato) setDati(modelloSchedaPubblica(r.dati)); })
      .catch(err => { if (!annullato) setErrore(err.message); });
    return () => { annullato = true; };
  }, [token]);

  const importa = async () => {
    if (!autenticato) {
      naviga('/login', { state: { da: location.pathname } });
      return;
    }
    setImportando(true);
    setErrore('');
    try {
      const r = await api.post(`/condivisioni/${token}/importa`);
      naviga(`/schede/${r.dati.id}`);
    } catch (err) {
      setErrore(err.message);
    } finally {
      setImportando(false);
    }
  };

  return (
    <main className="min-h-screen bg-[var(--bg-primario)] px-4 py-8">
      <div className="max-w-lg mx-auto glass-card p-5">
        <p className="text-xs uppercase tracking-wider text-[var(--accent)] font-semibold mb-2">{t('schedaCondivisa.intestazione')}</p>
        {errore && <p role="alert" className="text-sm text-[var(--pericolo)] mb-3">{errore}</p>}
        {!dati && !errore ? <p className="text-sm text-[var(--testo-terziario)]">{t('comune.caricamento')}</p> : dati && (
          <>
            <h1 className="text-2xl font-bold">{dati.titolo}</h1>
            {dati.descrizione && <p className="text-sm text-[var(--testo-secondario)] mt-2 whitespace-pre-wrap">{dati.descrizione}</p>}
            <p className="text-xs text-[var(--testo-terziario)] mt-2">
              {t('schedaCondivisa.scadenza', { data: new Date(dati.scadeIl).toLocaleDateString(localeCorrente()) })}
            </p>
            <ul className="flex flex-col gap-2 my-5">
              {dati.esercizi.map(e => (
                <li key={e.ordineEsecuzione} className="p-3 rounded-[var(--raggio-md)] bg-[var(--bg-terziario)]">
                  <p className="font-semibold text-sm">{nomeEsercizio(e.esercizio)}</p>
                  <p className="text-xs text-[var(--testo-terziario)] mt-0.5">
                    {e.misura === 'TEMPO'
                      ? t('schedaCondivisa.serieTempo', { serie: e.serieTarget, tempo: richiestaDellaVoce(e) })
                      : t(e.perLato ? 'schedaCondivisa.serieRipetizioniPerLato' : 'schedaCondivisa.serieRipetizioni', { serie: e.serieTarget, ripetizioni: e.repTarget })}
                  </p>
                  {testoRegola(e) && <p className="text-xs text-[var(--testo-terziario)] mt-0.5">{testoRegola(e)}</p>}
                  {e.note && <p className="text-xs text-[var(--testo-secondario)] mt-1">{e.note}</p>}
                </li>
              ))}
            </ul>
            <button onClick={importa} disabled={importando} className="btn-primario w-full disabled:opacity-50">
              {t(importando ? 'schedaCondivisa.importando' : autenticato ? 'schedaCondivisa.importa' : 'schedaCondivisa.accediPerImportare')}
            </button>
            {!autenticato && (
              <Link to="/registrazione" state={{ da: location.pathname }} className="btn-secondario w-full text-center block mt-2">
                {t('schedaCondivisa.creaAccount')}
              </Link>
            )}
          </>
        )}
      </div>
    </main>
  );
}
