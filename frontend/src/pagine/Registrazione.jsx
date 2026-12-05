// ============================================
// GymMaster — Sign-up page
// ============================================

import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contesti/AuthContesto.jsx';
import { api } from '../config/api.js';
import { motion } from 'framer-motion';
import { Mail, CheckCircle2, Dumbbell } from 'lucide-react';
import FooterLegale from '../componenti/comuni/FooterLegale.jsx';
import { useLingua } from '../hooks/useLingua.js';
import Testo from '../i18n/Testo.jsx';
import { destinazioneDopoAccesso } from '../utils/condivisioneScheda.js';

export default function Registrazione() {
  const { t } = useLingua();
  const [form, setForm] = useState({ nome: '', email: '', password: '', palestraId: '' });
  const [consenso, setConsenso] = useState(false);
  const [palestre, setPalestre] = useState([]);
  const [caricamento, setCaricamento] = useState(false);
  const [erroreLocale, setErroreLocale] = useState('');
  const [successo, setSuccesso] = useState(false);
  const [modoVerifica, setModoVerifica] = useState(false);
  const [reinviato, setReinviato] = useState(false);
  const { registrazione, login } = useAuth();
  const naviga = useNavigate();
  const location = useLocation();

  // Load the gym list for the select
  useEffect(() => {
    api.get('/palestre').then(r => setPalestre(r.dati || [])).catch(() => {});
  }, []);

  const aggiornaCampo = (campo) => (e) => {
    setForm(prev => ({ ...prev, [campo]: e.target.value }));
  };

  const gestisciSubmit = async (e) => {
    e.preventDefault();
    setErroreLocale('');
    setCaricamento(true);

    try {
      const risp = await registrazione({
        ...form,
        palestraId: form.palestraId ? parseInt(form.palestraId) : null
      });
      // If email verification is needed, show the "check your inbox" screen
      if (risp?.dati?.richiedeVerificaEmail) {
        setModoVerifica(true);
        setSuccesso(true);
        return;
      }
      // Otherwise the account is already active: immediate auto-login to avoid friction
      try {
        const u = await login(form.email, form.password);
        const destinazione = destinazioneDopoAccesso(location) || '/dashboard';
        naviga(u?.profiloCompletato === false ? '/onboarding' : destinazione, { replace: true });
        return;
      } catch {
        // If the auto-login fails, show a confirmation and invite the user to sign in
        setSuccesso(true);
      }
    } catch (err) {
      setErroreLocale(err.message || t('registrazione.erroreRegistrazione'));
    } finally {
      setCaricamento(false);
    }
  };

  if (successo) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4"
           style={{ 
             background: 'linear-gradient(135deg, var(--bg-primario) 0%, var(--bg-secondario) 40%, var(--bg-quaternario) 100%)',
             paddingTop: 'calc(16px + var(--safe-top))',
             paddingBottom: 'calc(16px + var(--safe-bottom))',
             paddingLeft: 'calc(16px + var(--safe-left))',
             paddingRight: 'calc(16px + var(--safe-right))'
           }}>
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="glass-card w-full max-w-md p-card-inner text-center"
        >
          {modoVerifica ? (
            <>
              <div className="w-14 h-14 rounded-2xl bg-[var(--accent-dim)] text-[var(--accent)] flex items-center justify-center mx-auto mb-4">
                <Mail size={28} aria-hidden="true" />
              </div>
              <h2 className="text-2xl font-bold mb-2">{t('registrazione.controllaEmail')}</h2>
              <p className="text-[var(--testo-secondario)] mb-6">
                <Testo t="registrazione.linkVerificaInviato" valori={{ email: form.email }}
                       componenti={{ b: <b className="text-[var(--testo-primario)]" /> }} />
              </p>
              <Link to="/login" className="btn-primario inline-flex w-full justify-center mb-3">
                {t('registrazione.vaiAlLogin')}
              </Link>
              <button
                type="button"
                onClick={async () => {
                  setReinviato(true); api.post('/auth/reinvia-verifica', { email: form.email }).catch(() => {});
                }}
                disabled={reinviato}
                className="text-sm text-[var(--accent)] hover:underline disabled:opacity-60 disabled:no-underline"
              >
                {reinviato ? t('registrazione.emailReinviata') : t('registrazione.nonRicevuta')}
              </button>
            </>
          ) : (
            <>
              <div className="w-14 h-14 rounded-2xl bg-[var(--successo-dim)] text-[var(--successo)] flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 size={28} aria-hidden="true" />
              </div>
              <h2 className="text-2xl font-bold mb-2">{t('registrazione.registrazioneCompletata')}</h2>
              <p className="text-[var(--testo-secondario)] mb-6">
                {t('registrazione.accountPronto')}
              </p>
              <Link to="/login" className="btn-primario inline-flex">
                {t('registrazione.vaiAlLogin')}
              </Link>
            </>
          )}
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4"
         style={{ 
           background: 'linear-gradient(135deg, var(--bg-primario) 0%, var(--bg-secondario) 40%, var(--bg-quaternario) 100%)',
           paddingTop: 'calc(16px + var(--safe-top))',
           paddingBottom: 'calc(16px + var(--safe-bottom))',
           paddingLeft: 'calc(16px + var(--safe-left))',
           paddingRight: 'calc(16px + var(--safe-right))'
         }}>
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className="glass-card w-full max-w-md p-card-inner"
      >
        <div className="text-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-[var(--accent-dim)] text-[var(--accent)] flex items-center justify-center mx-auto mb-3">
            <Dumbbell size={28} aria-hidden="true" />
          </div>
          <h1 className="text-3xl font-extrabold testo-gradient">{t('registrazione.titolo')}</h1>
          <p className="text-[var(--testo-secondario)] mt-1 text-sm">
            {t('registrazione.sottotitolo')}
          </p>
        </div>

        <form onSubmit={gestisciSubmit} className="flex flex-col gap-4">
          {erroreLocale && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-[var(--raggio-md)] text-sm"
              style={{ background: 'var(--pericolo-dim)', color: 'var(--pericolo)' }}
            >
              {erroreLocale}
            </motion.div>
          )}

          <div>
            <label htmlFor="nome" className="block text-sm font-medium mb-2 text-[var(--testo-secondario)]">{t('registrazione.nome')}</label>
            <input id="nome" type="text" value={form.nome} onChange={aggiornaCampo('nome')}
                   className="campo-input" placeholder={t('registrazione.nomePlaceholder')} required autoFocus />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-medium mb-2 text-[var(--testo-secondario)]">{t('registrazione.email')}</label>
            <input id="reg-email" type="email" value={form.email} onChange={aggiornaCampo('email')}
                   className="campo-input" placeholder={t('registrazione.emailPlaceholder')} required autoComplete="email" />
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-sm font-medium mb-2 text-[var(--testo-secondario)]">{t('registrazione.password')}</label>
            <input id="reg-password" type="password" value={form.password} onChange={aggiornaCampo('password')}
                   className="campo-input" placeholder={t('registrazione.passwordPlaceholder')} required
                   minLength={8} autoComplete="new-password" />
          </div>

          <div>
            <label htmlFor="palestra" className="block text-sm font-medium mb-2 text-[var(--testo-secondario)]">
              <Testo t="registrazione.palestraOpzionale" componenti={{ opz: <span className="text-[var(--testo-terziario)]" /> }} />
            </label>
            <select id="palestra" value={form.palestraId} onChange={aggiornaCampo('palestraId')}
                    className="campo-input">
              <option value="">{t('registrazione.selezionaPalestra')}</option>
              {palestre.map(p => (
                <option key={p.id} value={p.id}>{p.nomeCatena} — {p.indirizzo}, {p.citta}</option>
              ))}
            </select>
          </div>

          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={consenso} onChange={e => setConsenso(e.target.checked)}
              className="accent-[var(--accent)] w-4 h-4 mt-0.5" required />
            <span className="text-xs text-[var(--testo-secondario)]">
              <Testo t="registrazione.consenso" componenti={{
                termini: <Link to="/termini" target="_blank" className="text-[var(--accent)] hover:underline" />,
                privacy: <Link to="/privacy" target="_blank" className="text-[var(--accent)] hover:underline" />
              }} />
            </span>
          </label>

          <button type="submit" disabled={caricamento || !consenso}
                  className="btn-primario w-full justify-center mt-2 disabled:opacity-50"
                  style={{ padding: '14px 24px', fontSize: '1rem' }}>
            {caricamento ? (
              <>
                <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full anima-ruota" />
                {t('registrazione.registrazioneInCorso')}
              </>
            ) : t('registrazione.registrati')}
          </button>
        </form>

        <p className="text-center mt-6 text-sm text-[var(--testo-secondario)]">
          <Testo t="registrazione.giaAccount" componenti={{ accedi: <Link to="/login" className="font-semibold" /> }} />
        </p>

        <FooterLegale />
      </motion.div>
    </div>
  );
}
