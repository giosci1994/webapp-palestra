// ============================================
// GymMaster — Reset password (landing page of the email link)
// ============================================

import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../config/api.js';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, KeyRound } from 'lucide-react';
import { useLingua } from '../hooks/useLingua.js';

const SFONDO = {
  background: 'linear-gradient(135deg, var(--bg-primario) 0%, var(--bg-secondario) 40%, var(--bg-quaternario) 100%)',
  paddingTop: 'calc(16px + var(--safe-top))',
  paddingBottom: 'calc(16px + var(--safe-bottom))',
  paddingLeft: 'calc(16px + var(--safe-left))',
  paddingRight: 'calc(16px + var(--safe-right))'
};

export default function ReimpostaPassword() {
  const { t } = useLingua();
  const [params] = useSearchParams();
  const token = params.get('token');
  const [password, setPassword] = useState('');
  const [conferma, setConferma] = useState('');
  const [errore, setErrore] = useState('');
  const [fatto, setFatto] = useState(false);
  const [caricamento, setCaricamento] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErrore('');
    if (password !== conferma) { setErrore(t('reimpostaPassword.passwordNonCoincidono')); return; }
    setCaricamento(true);
    try {
      await api.post('/auth/reimposta-password', { token, password });
      setFatto(true);
    } catch (err) {
      setErrore(err.message || t('reimpostaPassword.erroreReset'));
    } finally {
      setCaricamento(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={SFONDO}>
      <motion.div initial={{ opacity: 0, y: 20, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.5, ease: 'easeOut' }} className="glass-card w-full max-w-md p-card-inner">
        {!token ? (
          <div className="text-center">
            <div className="w-14 h-14 rounded-2xl bg-[var(--avviso-dim)] text-[var(--avviso)] flex items-center justify-center mx-auto mb-4">
              <AlertTriangle size={28} aria-hidden="true" />
            </div>
            <h2 className="text-2xl font-bold mb-2">{t('reimpostaPassword.linkNonValido')}</h2>
            <p className="text-[var(--testo-secondario)] mb-6">{t('reimpostaPassword.tokenMancante')}</p>
            <Link to="/password-dimenticata" className="btn-primario inline-flex w-full justify-center">{t('reimpostaPassword.richiediNuovoLink')}</Link>
          </div>
        ) : fatto ? (
          <div className="text-center">
            <div className="w-14 h-14 rounded-2xl bg-[var(--successo-dim)] text-[var(--successo)] flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 size={28} aria-hidden="true" />
            </div>
            <h2 className="text-2xl font-bold mb-2">{t('reimpostaPassword.passwordAggiornata')}</h2>
            <p className="text-[var(--testo-secondario)] mb-6">{t('reimpostaPassword.passwordAggiornataDettaglio')}</p>
            <Link to="/login" className="btn-primario inline-flex w-full justify-center">{t('reimpostaPassword.vaiAlLogin')}</Link>
          </div>
        ) : (
          <>
            <div className="text-center mb-8">
              <div className="w-14 h-14 rounded-2xl bg-[var(--accent-dim)] text-[var(--accent)] flex items-center justify-center mx-auto mb-3">
                <KeyRound size={28} aria-hidden="true" />
              </div>
              <h1 className="text-3xl font-extrabold testo-gradient">{t('reimpostaPassword.titolo')}</h1>
              <p className="text-[var(--testo-secondario)] mt-1 text-sm">{t('reimpostaPassword.sottotitolo')}</p>
            </div>
            <form onSubmit={submit} className="flex flex-col gap-4">
              {errore && (
                <div className="p-3 rounded-[var(--raggio-md)] text-sm" style={{ background: 'var(--pericolo-dim)', color: 'var(--pericolo)' }}>{errore}</div>
              )}
              <div>
                <label className="block text-sm font-medium mb-2 text-[var(--testo-secondario)]">{t('reimpostaPassword.nuovaPassword')}</label>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)}
                       className="campo-input" placeholder={t('reimpostaPassword.passwordPlaceholder')} required minLength={8} autoComplete="new-password" autoFocus />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-[var(--testo-secondario)]">{t('reimpostaPassword.confermaPassword')}</label>
                <input type="password" value={conferma} onChange={e => setConferma(e.target.value)}
                       className="campo-input" placeholder={t('reimpostaPassword.confermaPlaceholder')} required autoComplete="new-password" />
              </div>
              <button type="submit" disabled={caricamento}
                      className="btn-primario w-full justify-center disabled:opacity-50" style={{ padding: '14px 24px', fontSize: '1rem' }}>
                {caricamento ? t('comune.salvataggio') : t('reimpostaPassword.reimposta')}
              </button>
            </form>
            <p className="text-center mt-6 text-sm text-[var(--testo-secondario)]">
              <Link to="/login" className="font-semibold">{t('reimpostaPassword.tornaAlLogin')}</Link>
            </p>
          </>
        )}
      </motion.div>
    </div>
  );
}
