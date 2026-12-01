// ============================================
// GymMaster — Personal read-only API tokens (Profile → Privacy)
// ============================================

import { useEffect, useRef, useState } from 'react';
import { Key, Copy, Check } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';
import { api } from '../../config/api.js';
import { formattaData, formattaDataRelativa } from '../../utils/formattatori.js';
import {
  MAX_TOKEN_PERSONALI,
  NOME_TOKEN_MAX,
  urlDatiAllenamento,
  comandoCurlDatiAllenamento,
  copiaNegliAppunti
} from '../../utils/tokenPersonali.js';

export default function TokenApiPersonali({
  datiIniziali = null,
  tokenCreatoIniziale = null,
  origine
}) {
  const { t } = useLingua();
  const [tokens, setTokens] = useState(datiIniziali);
  const [nome, setNome] = useState('');
  const [permessi, setPermessi] = useState('SOLA_LETTURA');
  const [durataGiorni, setDurataGiorni] = useState('');
  const [creando, setCreando] = useState(false);
  const [revocandoId, setRevocandoId] = useState(null);
  const [tokenAppenaCreato, setTokenAppenaCreato] = useState(tokenCreatoIniziale);
  const [errore, setErrore] = useState('');
  const [copiato, setCopiato] = useState('');
  const timerCopia = useRef(null);

  useEffect(() => {
    if (datiIniziali !== null) return;
    let attivo = true;
    api.get('/utenti/token-personali')
      .then(r => { if (attivo) setTokens(r.dati || []); })
      .catch(err => {
        if (attivo) {
          setErrore(err?.message || t('comune.erroreCaricamento'));
          setTokens([]);
        }
      });
    return () => {
      attivo = false;
    };
    // Loaded once on mount (tab activation); `t` comes from render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datiIniziali]);

  useEffect(() => () => {
    if (timerCopia.current) clearTimeout(timerCopia.current);
  }, []);

  const segnaCopiato = (chiave) => {
    setCopiato(chiave);
    if (timerCopia.current) clearTimeout(timerCopia.current);
    timerCopia.current = setTimeout(() => setCopiato(''), 2000);
  };

  const copia = async (chiave, testo) => {
    try {
      const ok = await copiaNegliAppunti(testo);
      if (ok) segnaCopiato(chiave);
    } catch {
      // Clipboard may be blocked by the browser without user gesture
    }
  };

  const cambiaPermessi = (nuovoPermesso) => {
    setPermessi(nuovoPermesso);
    setDurataGiorni(nuovoPermesso === 'LETTURA_SCRITTURA' ? '90' : '');
  };

  const creaToken = async (e) => {
    e.preventDefault();
    const nomePulito = nome.trim();
    if (!nomePulito || creando || (tokens?.length ?? 0) >= MAX_TOKEN_PERSONALI) return;
    setErrore('');
    setCreando(true);
    try {
      const durata = durataGiorni === '' ? null : Number(durataGiorni);
      const r = await api.post('/utenti/token-personali', {
        nome: nomePulito,
        permessi,
        durataGiorni: durata
      });
      const nuovo = r.dati;
      setTokenAppenaCreato(nuovo);
      setNome('');
      setTokens(prec => {
        const metadati = {
          id: nuovo.id,
          nome: nuovo.nome,
          prefisso: nuovo.prefisso,
          permessi: nuovo.permessi || permessi,
          scadeIl: nuovo.scadeIl ?? null,
          creatoIl: nuovo.creatoIl,
          ultimoUso: nuovo.ultimoUso
        };
        return [metadati, ...(prec || [])];
      });
    } catch (err) {
      setErrore(err?.message || t('comune.errore'));
    } finally {
      setCreando(false);
    }
  };

  const revocaToken = async (tk) => {
    if (!window.confirm(t('profilo.tokenApi.confermaRevoca', { nome: tk.nome }))) return;
    setErrore('');
    setRevocandoId(tk.id);
    try {
      await api.delete(`/utenti/token-personali/${tk.id}`);
      setTokens(prec => (prec || []).filter(item => item.id !== tk.id));
      if (tokenAppenaCreato?.id === tk.id) setTokenAppenaCreato(null);
    } catch (err) {
      setErrore(err?.message || t('comune.errore'));
    } finally {
      setRevocandoId(null);
    }
  };

  const endpointUrl = urlDatiAllenamento(origine);
  const curlEsempio = comandoCurlDatiAllenamento(origine);
  const conteggio = tokens?.length ?? 0;
  const alLimite = conteggio >= MAX_TOKEN_PERSONALI;

  return (
    <div className="glass-card overflow-hidden mt-6">
      <div className="p-card-inner border-b border-[var(--bordo-light)]">
        <h3 className="font-bold text-lg flex items-center gap-2">
          <Key size={20} className="text-[var(--accent)] shrink-0" />
          <span>{t('profilo.tokenApi.titolo')}</span>
        </h3>
        <p className="text-xs text-[var(--testo-terziario)] mt-1">{t('profilo.tokenApi.descrizione')}</p>
      </div>

      <div className="p-card-inner flex flex-col gap-4">
        {/* Ready-to-use endpoint & header info */}
        <div className="rounded-[var(--raggio-md)] bg-[var(--bg-terziario)] border border-[var(--bordo)] p-3 flex flex-col gap-2">
          <p className="text-xs font-semibold text-[var(--testo-secondario)]">{t('profilo.tokenApi.endpointTitolo')}</p>
          <code className="block font-mono text-xs text-[var(--testo-primario)] break-all bg-[var(--bg-secondario)] border border-[var(--bordo)] rounded-[var(--raggio-sm)] px-2.5 py-2">
            GET {endpointUrl}
          </code>
          <code className="block font-mono text-[11px] text-[var(--testo-secondario)] break-all">
            Authorization: Bearer gm_ro_...
          </code>
          <div className="flex flex-wrap gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => copia('url', endpointUrl)}
              className="btn-secondario text-xs !py-1.5 !px-3"
            >
              {copiato === 'url' ? <Check size={14} /> : <Copy size={14} />}
              {copiato === 'url' ? t('profilo.tokenApi.copiato') : t('profilo.tokenApi.copiaUrl')}
            </button>
            <button
              type="button"
              onClick={() => copia('curl', curlEsempio)}
              className="btn-secondario text-xs !py-1.5 !px-3"
            >
              {copiato === 'curl' ? <Check size={14} /> : <Copy size={14} />}
              {copiato === 'curl' ? t('profilo.tokenApi.copiato') : t('profilo.tokenApi.copiaComando')}
            </button>
          </div>
        </div>

        {/* Token creation form */}
        <form onSubmit={creaToken} className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="nome-token-api" className="text-xs font-medium text-[var(--testo-secondario)]">
              {t('profilo.tokenApi.nomeLabel')}
            </label>
            {tokens !== null && (
              <span className="text-[11px] text-[var(--testo-terziario)]">
                {t('profilo.tokenApi.conteggio', { count: conteggio, max: MAX_TOKEN_PERSONALI })}
              </span>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="nome-token-api"
              type="text"
              value={nome}
              onChange={e => setNome(e.target.value)}
              maxLength={NOME_TOKEN_MAX}
              placeholder={t('profilo.tokenApi.nomePlaceholder')}
              disabled={alLimite || creando}
              className="campo-input flex-1 min-w-0"
            />
            <button
              type="submit"
              disabled={alLimite || creando || !nome.trim()}
              className="btn-primario shrink-0 !py-3 !px-5 disabled:opacity-50"
            >
              {creando ? t('profilo.tokenApi.creazione') : t('profilo.tokenApi.genera')}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="permessi-token-api" className="text-xs font-medium text-[var(--testo-secondario)]">
                {t('profilo.tokenApi.permessiLabel')}
              </label>
              <select
                id="permessi-token-api"
                value={permessi}
                onChange={e => cambiaPermessi(e.target.value)}
                disabled={alLimite || creando}
                className="campo-input text-xs !py-2"
              >
                <option value="SOLA_LETTURA">{t('profilo.tokenApi.permessoSoloLettura')}</option>
                <option value="LETTURA_SCRITTURA">{t('profilo.tokenApi.permessoScrittura')}</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="scadenza-token-api" className="text-xs font-medium text-[var(--testo-secondario)]">
                {t('profilo.tokenApi.scadenzaLabel')}
              </label>
              <select
                id="scadenza-token-api"
                value={durataGiorni}
                onChange={e => setDurataGiorni(e.target.value)}
                disabled={alLimite || creando}
                className="campo-input text-xs !py-2"
              >
                <option value="30">{t('profilo.tokenApi.durata30')}</option>
                <option value="90">{t('profilo.tokenApi.durata90')}</option>
                <option value="180">{t('profilo.tokenApi.durata180')}</option>
                <option value="365">{t('profilo.tokenApi.durata365')}</option>
                <option value="">{t('profilo.tokenApi.durataNessuna')}</option>
              </select>
            </div>
          </div>
          {permessi === 'LETTURA_SCRITTURA' && (
            <p className="text-xs text-[var(--avviso)]">
              {t('profilo.tokenApi.notaScrittura')}
            </p>
          )}
          {alLimite && (
            <p className="text-xs text-[var(--avviso)]">
              {t('profilo.tokenApi.limiteRaggiunto', { max: MAX_TOKEN_PERSONALI })}
            </p>
          )}
          {errore && <p role="alert" className="text-xs text-[var(--pericolo)]">{errore}</p>}
        </form>

        {/* Highlighted one-time full token banner */}
        {tokenAppenaCreato && (
          <div className="rounded-[var(--raggio-md)] bg-[var(--successo-dim)] border border-[var(--successo)] p-3.5 flex flex-col gap-2">
            <div>
              <p className="text-xs font-bold text-[var(--successo)]">
                {t('profilo.tokenApi.appenaCreatoTitolo', { nome: tokenAppenaCreato.nome })}
              </p>
              <p className="text-xs text-[var(--testo-secondario)] mt-0.5">
                {t('profilo.tokenApi.appenaCreatoNota')}
              </p>
            </div>
            <code className="block font-mono text-xs break-all bg-[var(--bg-secondario)] border border-[var(--bordo-light)] rounded-[var(--raggio-sm)] p-2.5 text-[var(--testo-primario)] select-all">
              {tokenAppenaCreato.token}
            </code>
            <button
              type="button"
              onClick={() => copia('token', tokenAppenaCreato.token)}
              className="btn-primario w-full text-xs !py-2.5"
            >
              {copiato === 'token' ? <Check size={15} /> : <Copy size={15} />}
              {copiato === 'token' ? t('profilo.tokenApi.copiato') : t('profilo.tokenApi.copiaToken')}
            </button>
          </div>
        )}

        {/* Active tokens list */}
        <div className="flex flex-col gap-2">
          {tokens === null ? (
            <p className="text-sm text-[var(--testo-terziario)]">{t('comune.caricamento')}</p>
          ) : tokens.length === 0 ? (
            <p className="text-sm text-[var(--testo-terziario)]">{t('profilo.tokenApi.nessuno')}</p>
          ) : (
            tokens.map(tk => {
              const isScrittura = tk.permessi === 'LETTURA_SCRITTURA';
              const isScaduto = Boolean(tk.scadeIl && new Date(tk.scadeIl) <= new Date());
              return (
                <div key={tk.id} className="flex items-center justify-between gap-3 px-4 py-3 rounded-[var(--raggio-md)] bg-[var(--bg-terziario)]">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium truncate">{tk.nome}</p>
                      <code className="text-[11px] font-mono text-[var(--accent)]">{tk.prefisso}…</code>
                      <span
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
                        style={isScrittura
                          ? { borderColor: 'var(--avviso)', color: 'var(--avviso)' }
                          : { borderColor: 'var(--bordo)', color: 'var(--testo-secondario)' }}
                      >
                        {isScrittura ? t('profilo.tokenApi.permessoScrittura') : t('profilo.tokenApi.permessoSoloLettura')}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--testo-terziario)] mt-0.5">
                      {tk.ultimoUso
                        ? t('profilo.tokenApi.creatoUsato', { data: formattaData(tk.creatoIl), ultimoUso: formattaDataRelativa(tk.ultimoUso) })
                        : t('profilo.tokenApi.creatoMaiUsato', { data: formattaData(tk.creatoIl) })}
                      {' · '}
                      <span className={isScaduto ? 'text-[var(--pericolo)] font-medium' : ''}>
                        {!tk.scadeIl
                          ? t('profilo.tokenApi.senzaScadenza')
                          : isScaduto
                            ? t('profilo.tokenApi.scadutoIl', { data: formattaData(tk.scadeIl) })
                            : t('profilo.tokenApi.scadeIl', { data: formattaData(tk.scadeIl) })}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => revocaToken(tk)}
                    disabled={revocandoId === tk.id}
                    className="btn-secondario text-xs !py-1.5 !px-3 shrink-0 disabled:opacity-50"
                    style={{ borderColor: 'var(--pericolo)', color: 'var(--pericolo)' }}
                  >
                    {revocandoId === tk.id ? '...' : t('profilo.tokenApi.revoca')}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
