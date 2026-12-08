// ============================================
// GymMaster — Plan Detail
// Full view and workout start
// ============================================

import { useState, useEffect } from 'react';
import { nomeEsercizio, nomeEsercizioOriginale, nomeGruppo, nomeAttrezzatura } from '../utils/formattatori.js';
import { useLingua } from '../hooks/useLingua.js';
import { localeCorrente } from '../i18n/index.js';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api, scaricaFile } from '../config/api.js';
import { LIVELLI } from '../utils/costanti.js';
import { motion, AnimatePresence } from 'framer-motion';
import { Shuffle, Pencil, Copy, Play, Flame, Activity } from 'lucide-react';
import CreaScheda from '../componenti/specifici/CreaScheda.jsx';
import { useAuth } from '../contesti/AuthContesto.jsx';
import { useAllenamentoInCorso } from '../contesti/AllenamentoInCorsoContesto.jsx';
import StellaPreferita from '../componenti/comuni/StellaPreferita.jsx';
import MenuScarica from '../componenti/specifici/MenuScarica.jsx';
import { usePreferiti } from '../hooks/usePreferiti.js';
import { gruppiDi, eCardioOriscaldamento, haRecupero } from '../utils/superset.js';
import { scalaDi, formattaObiettivoSforzo } from '../utils/sforzo.js';
import { puoCondividereScheda } from '../utils/condivisioneScheda.js';
import { richiestaDellaVoce } from '../utils/serieATempo.js';
import { testoRegola } from '../utils/progressione.js';

export default function DettaglioScheda() {
  const { t } = useLingua();
  const { id } = useParams();
  const naviga = useNavigate();
  const { avvia } = useAllenamentoInCorso();
  const { utente } = useAuth();
  const scalaSforzo = scalaDi(utente);
  const [scheda, setScheda] = useState(null);
  const [caricamento, setCaricamento] = useState(true);
  const [mostraModifica, setMostraModifica] = useState(false);
  // The format being prepared ('pdf' or 'docx'), null when no download is running
  const [scaricando, setScaricando] = useState(null);
  const [erroreDownload, setErroreDownload] = useState('');
  const [condivisione, setCondivisione] = useState(null);
  const [erroreCondivisione, setErroreCondivisione] = useState('');
  const [copiaFatta, setCopiaFatta] = useState(false);
  const { preferiti: preferite, alternaPreferito: alternaPreferita } = usePreferiti('schede');

  // Download the plan as PDF or Word to read it at the gym, even offline
  const scarica = async (formato) => {
    try {
      setErroreDownload('');
      setScaricando(formato);
      await scaricaFile(`/schede/${scheda.id}/${formato}`, `${scheda.titolo || t('dettaglioScheda.nomeFileScheda')}.${formato}`);
    } catch (err) {
      setErroreDownload(err?.message || t('dettaglioScheda.downloadFallito'));
    } finally {
      setScaricando(null);
    }
  };
  const [descrizioneEspansa, setDescrizioneEspansa] = useState(false);
  const apriCondivisione = async () => {
    setErroreCondivisione('');
    setCopiaFatta(false);
    try {
      const r = await api.post(`/schede/${scheda.id}/condivisione`);
      setCondivisione(r.dati);
    } catch (err) {
      setErroreCondivisione(err.message);
    }
  };

  const copiaLink = async () => {
    try {
      await navigator.clipboard.writeText(condivisione.link);
      setCopiaFatta(true);
    } catch {
      setErroreCondivisione(t('dettaglioScheda.condivisione.copiaFallita'));
    }
  };

  const revocaLink = async () => {
    if (!confirm(t('dettaglioScheda.condivisione.confermaRevoca'))) return;
    try {
      await api.delete(`/schede/${scheda.id}/condivisione`);
      setCondivisione(null);
    } catch (err) {
      setErroreCondivisione(err.message);
    }
  };

  const [clonando, setClonando] = useState(false);

  useEffect(() => {
    api.get(`/schede/${id}`)
      .then(r => setScheda(r.dati))
      .catch(err => { alert(err.message); naviga('/schede'); })
      .finally(() => setCaricamento(false));
  }, [id, naviga]);

  const avviaAllenamento = async () => {
    try {
      // With another workout open the user chooses first (AllenamentoInCorsoContesto)
      await avvia(id);
    } catch (err) {
      alert(err.message);
    }
  };

  const clonaScheda = async () => {
    try {
      setClonando(true);
      const r = await api.post(`/schede/${id}/clona`);
      naviga(`/schede/${r.dati.id}`);
    } catch (err) {
      alert(err.message);
    } finally {
      setClonando(false);
    }
  };

  if (caricamento) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-10 h-10 border-3 border-[var(--bg-terziario)] border-t-[var(--accent)] rounded-full anima-ruota" />
      </div>
    );
  }

  if (!scheda) return null;

  return (
    <div className="py-2 max-w-3xl">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        {/* Back */}
        <Link to="/schede" className="text-sm text-[var(--testo-secondario)] hover:text-[var(--accent)] mb-4 inline-block">
          {t('dettaglioScheda.tornaAlleSchede')}
        </Link>

        {/* Header */}
        <div className="glass-card p-card-inner mb-4">
          {/* On a phone the title and the controls are stacked: side by side, the
              title broke into five lines and the buttons went past the edge. */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between mb-3 gap-3 sm:gap-4">
            <h1 className="text-2xl font-bold min-w-0">{scheda.titolo}</h1>

            <div className="flex gap-2 items-center flex-wrap sm:shrink-0">
              <StellaPreferita attiva={preferite.has(scheda.id)} onCambia={() => alternaPreferita(scheda.id)} className="-ml-2 sm:ml-0" />
              <span className={`badge ${LIVELLI[scheda.livello]?.colore || 'accent'}`}>
                {LIVELLI[scheda.livello] && t(LIVELLI[scheda.livello].label)}
              </span>
              {scheda.creatore?.id === utente?.id ? (
                <button
                  onClick={() => setMostraModifica(true)}
                  className="text-xs bg-[var(--accent-dim)] text-[var(--accent)] font-semibold px-2.5 py-1 rounded-[var(--raggio-sm)] hover:bg-[var(--accent-pieno)] hover:text-white transition-colors inline-flex items-center gap-1"
                >
                  <Pencil size={12} aria-hidden="true" />
                  <span>{t('dettaglioScheda.modifica')}</span>
                </button>
              ) : (
                <button
                  onClick={clonaScheda}
                  disabled={clonando}
                  className="text-xs bg-[var(--accent-dim)] text-[var(--accent)] font-semibold px-2.5 py-1 rounded-[var(--raggio-sm)] hover:bg-[var(--accent-pieno)] hover:text-white transition-colors disabled:opacity-50 inline-flex items-center gap-1"
                  title={t('dettaglioScheda.clonaTitolo')}
                >
                  <Copy size={12} aria-hidden="true" />
                  <span>{clonando ? t('dettaglioScheda.clono') : t('dettaglioScheda.clona')}</span>
                </button>
              )}

              {puoCondividereScheda(scheda, utente) && (
                <button type="button" onClick={apriCondivisione} className="text-xs bg-[var(--accent-dim)] text-[var(--accent)] font-semibold px-2 py-1 rounded-[var(--raggio-sm)] hover:bg-[var(--accent-pieno)] hover:text-white transition-colors">
                  {t('dettaglioScheda.condivisione.apri')}
                </button>
              )}
              <MenuScarica onScegli={scarica} scaricando={scaricando} />
            </div>
          </div>

          {erroreDownload && (
            <p className="text-xs text-[var(--pericolo)] mb-2">{erroreDownload}</p>
          )}
          {erroreCondivisione && !condivisione && (
            <p className="text-xs text-[var(--pericolo)] mb-2" role="alert">{erroreCondivisione}</p>
          )}

          {scheda.descrizione && (
            <div className="mt-2 mb-4">
              <p className={`text-[var(--testo-secondario)] text-sm leading-relaxed transition-all duration-300 ${
                scheda.descrizione.length > 180 && !descrizioneEspansa ? 'line-clamp-4' : ''
              }`}>
                {scheda.descrizione}
              </p>
              {scheda.descrizione.length > 180 && (
                <button
                  onClick={() => setDescrizioneEspansa(!descrizioneEspansa)}
                  className="flex items-center gap-1 text-xs text-[var(--accent)] font-semibold mt-2 hover:text-[var(--accent-hover)] transition-colors focus:outline-none"
                >
                  {descrizioneEspansa ? t('dettaglioScheda.mostraMeno') : t('dettaglioScheda.mostraTutto')}
                  <svg
                    className={`w-3.5 h-3.5 transform transition-transform duration-200 ${
                      descrizioneEspansa ? 'rotate-180' : ''
                    }`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
              )}
            </div>
          )}

          <p className="text-xs text-[var(--testo-terziario)] border-t border-[var(--bordo)] pt-3 mt-1">
            {t('dettaglioScheda.creataDa', { nome: scheda.creatore?.nome ?? '', count: scheda.esercizi?.length ?? 0 })}
          </p>
        </div>

        {/* Exercise list */}
        <div className="flex flex-col gap-2 mb-6">
          {scheda.esercizi?.map((es, i, tutti) => {
            // Superset or circuit: A1, A2... and the rest after the round on the last member
            const posto = gruppiDi(tutti)[i];
            const cardio = eCardioOriscaldamento(es);
            const partiCardio = [];
            if (es.durataMinuti != null) partiCardio.push(`${es.durataMinuti} min`);
            if (es.velocitaKmh != null) partiCardio.push(`${es.velocitaKmh} km/h`);
            if (es.inclinazione != null) partiCardio.push(t('dettaglioScheda.inclinazione', { valore: es.inclinazione }));
            if (es.livelloResistenza != null) partiCardio.push(t('dettaglioScheda.livelloResistenza', { valore: es.livelloResistenza }));
            if (es.distanzaKm != null) partiCardio.push(`${es.distanzaKm} km`);
            const conRecupero = haRecupero(es.recuperoSecondi);
            let testoRecupero = conRecupero
              ? t('dettaglioScheda.recupero', { secondi: es.recuperoSecondi })
              : t('dettaglioScheda.senzaRecupero');
            if (posto?.ultimo) {
              if (conRecupero) testoRecupero = t('dettaglioScheda.recuperoDopoGiro', { secondi: es.recuperoSecondi });
            } else if (posto) testoRecupero = conRecupero ? t('dettaglioScheda.pausa', { secondi: es.recuperoSecondi }) : t('dettaglioScheda.subitoIlProssimo');
            return (
            <motion.div
              key={es.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.05 }}
              className="glass-card px-card-inner py-4"
              style={posto ? { borderLeft: '3px solid var(--accent)' } : undefined}
            >
              {posto?.primo && (
                <p className="text-xs font-bold text-[var(--accent)] mb-2">
                  {posto.tipo === 'superset'
                    ? t('dettaglioScheda.superset', { lettera: posto.lettera })
                    : t('dettaglioScheda.circuito', { lettera: posto.lettera })}
                </p>
              )}
              <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0"
                   style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
                {posto ? posto.etichetta : i + 1}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium flex items-center gap-1.5 flex-wrap">
                  {es.riscaldamento ? <Flame size={15} className="text-[var(--avviso)] shrink-0" aria-hidden="true" /> : cardio ? <Activity size={15} className="text-[var(--accent)] shrink-0" aria-hidden="true" /> : null}
                  <span>{nomeEsercizio(es.esercizio)}</span>
                  {es.riscaldamento && <span className="text-xs text-[var(--accent)]">· {t('dettaglioScheda.riscaldamento')}</span>}
                </p>
                {nomeEsercizioOriginale(es.esercizio) && (
                  <p className="text-xs text-[var(--testo-terziario)] italic truncate">{nomeEsercizioOriginale(es.esercizio)}</p>
                )}
                <p className="text-xs text-[var(--testo-terziario)]">
                  {nomeGruppo(es.esercizio.gruppoMuscoloPrimario)}
                  {es.esercizio.attrezzatura ? ` · ${nomeAttrezzatura(es.esercizio.attrezzatura.nome)}` : ''}
                </p>
              </div>
              <div className="text-right shrink-0">
                {cardio ? (
                  <p className="text-sm font-semibold">{partiCardio.join(' · ') || t('dettaglioScheda.cardio')}</p>
                ) : (
                  <>
                    <div className="text-sm font-semibold flex flex-wrap items-center justify-end gap-1.5">
                      <span>{es.serieTarget} × {richiestaDellaVoce(es) || es.repTarget}</span>
                      {es.rpeTarget != null && (() => {
                        const etichetta = formattaObiettivoSforzo(es.rpeTarget, scalaSforzo);
                        return etichetta && (
                          <span
                            className="inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--accent-dim)] text-[var(--accent)] text-[11px] font-semibold leading-none"
                            title={t('dettaglioScheda.obiettivoSforzo', { valore: etichetta })}
                            aria-label={t('dettaglioScheda.obiettivoSforzo', { valore: etichetta })}
                          >
                            @ {etichetta}
                          </span>
                        );
                      })()}
                    </div>
                    <p className="text-xs text-[var(--testo-terziario)]">{testoRecupero}</p>
                    {testoRegola(es) && <p className="text-xs text-[var(--testo-terziario)]">{testoRegola(es)}</p>}
                  </>
                )}
              </div>
              </div>

              {/* Technique note written for this exercise in this plan */}
              {es.note && (
                <p className="text-xs text-[var(--testo-secondario)] mt-2.5 sm:pl-12 leading-relaxed border-l-2 border-[var(--accent-dim)] pl-3 sm:border-l-0">
                  {es.note}
                </p>
              )}

              {/* Backup exercises configured for this exercise */}
              {es.alternative?.length > 0 && (() => {
                const nomi = [...es.alternative]
                  .sort((a, b) => (a.ordine ?? 0) - (b.ordine ?? 0))
                  .map(a => nomeEsercizio(a.esercizio))
                  .filter(Boolean);
                if (!nomi.length) return null;
                return (
                  <p className="text-xs text-[var(--testo-secondario)] mt-2 sm:pl-12 flex items-center gap-1.5">
                    <Shuffle size={12} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
                    <span>{t('dettaglioScheda.riserva', { nomi: nomi.join(', ') })}</span>
                  </p>
                );
              })()}
            </motion.div>
            );
          })}
        </div>

        {/* Start CTA */}
        <button onClick={avviaAllenamento} className="btn-enorme flex items-center justify-center gap-2">
          <Play size={18} fill="currentColor" aria-hidden="true" />
          <span>{t('dettaglioScheda.iniziaAllenamento')}</span>
        </button>
      </motion.div>

      <AnimatePresence>
        {condivisione && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            onClick={e => e.target === e.currentTarget && setCondivisione(null)}>
            <motion.div initial={{ scale: 0.96 }} animate={{ scale: 1 }} exit={{ scale: 0.96 }}
              className="glass-card w-full max-w-md p-5" role="dialog" aria-modal="true" aria-labelledby="titolo-condivisione">
              <h3 id="titolo-condivisione" className="font-bold text-lg">{t('dettaglioScheda.condivisione.titolo')}</h3>
              <p className="text-xs text-[var(--testo-terziario)] mt-1 mb-3">
                {t('dettaglioScheda.condivisione.scadenza', { data: new Date(condivisione.scadeIl).toLocaleDateString(localeCorrente()) })}
              </p>
              <input value={condivisione.link} readOnly onClick={e => e.target.select()} aria-label={t('dettaglioScheda.condivisione.linkAria')} className="campo-input w-full text-xs" />
              {erroreCondivisione && <p className="text-xs text-[var(--pericolo)] mt-2" role="alert">{erroreCondivisione}</p>}
              <div className="flex gap-2 mt-4">
                <button onClick={copiaLink} className="flex-1 btn-primario">{t(copiaFatta ? 'dettaglioScheda.condivisione.copiato' : 'dettaglioScheda.condivisione.copia')}</button>
                <button onClick={revocaLink} className="flex-1 btn-secondario text-[var(--pericolo)]">{t('dettaglioScheda.condivisione.revoca')}</button>
              </div>
              <button onClick={() => setCondivisione(null)} className="w-full mt-2 text-xs text-[var(--testo-terziario)] py-2">{t('comune.chiudi')}</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit modal */}
      <AnimatePresence>
        {mostraModifica && (
          <CreaScheda
            schedaEsistente={scheda}
            onChiudi={() => setMostraModifica(false)}
            onCreata={(aggiornata) => {
              setScheda(aggiornata);
              setMostraModifica(false);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
