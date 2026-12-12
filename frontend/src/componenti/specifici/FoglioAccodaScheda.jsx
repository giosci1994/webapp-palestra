// ============================================
// GymMaster — "Append a plan" sheet (live workout)
// Pick a plan, untick the exercises you do not want, and they are added to
// the workout with their plan's values (utils/accodaScheda.js)
// ============================================

import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ListPlus, ChevronLeft, ChevronRight, WifiOff, X, Check, LoaderCircle } from 'lucide-react';
import { api } from '../../config/api.js';
import { useAuth } from '../../contesti/AuthContesto.jsx';
import { useLingua } from '../../hooks/useLingua.js';
import { nomeEsercizio } from '../../utils/formattatori.js';
import { richiestaDellaVoce } from '../../utils/serieATempo.js';
import { gruppiDi, eCardioOriscaldamento } from '../../utils/superset.js';
import { schedeDaAccodare, indiceNelAllenamento, vociDellaScelta } from '../../utils/accodaScheda.js';

/** The device has no network (config/api.js SENZA_RETE, a fetch TypeError, or offline) */
function eErroreRete(errore) {
  if (errore?.codice === 'SENZA_RETE' || errore instanceof TypeError) return true;
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/** "4x8-12", "3x30-60 s", or the minutes of a cardio entry */
function sintesiVoce(voce) {
  if (eCardioOriscaldamento(voce)) return voce.durataMinuti ? `${voce.durataMinuti} min` : '';
  const richiesta = richiestaDellaVoce(voce);
  return voce.serieTarget ? `${voce.serieTarget}x${richiesta}` : richiesta;
}

const ETICHETTA_TIPO = {
  questa: 'workoutLive.accoda.tipo.questa',
  pt: 'workoutLive.accoda.tipo.pt',
  globale: 'workoutLive.accoda.tipo.globale'
};

/**
 * The foot of the exercise list: the button that appends them, off while the
 * plan's full entries are on their way (with a spinner) or did not load (with
 * a message and "Riprova").
 * @param {object} p
 * @param {'pronte'|'caricamento'|'errore'} p.stato - from vociDellaScelta
 * @param {number} p.quante - the entries ticked
 */
export function PiedeAccoda({ stato, quante, onConferma, onRiprova }) {
  const { t } = useLingua();
  return (
    <div className="p-4 border-t border-[var(--bordo)] flex flex-col gap-3" style={{ paddingBottom: 'calc(16px + var(--safe-bottom))' }}>
      {stato === 'errore' && (
        <div role="alert" className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-[var(--avviso)]/40 bg-[var(--avviso-dim)] text-xs text-[var(--testo-primario)]">
          <span className="flex items-center gap-2.5">
            <WifiOff size={15} className="text-[var(--avviso)] shrink-0" aria-hidden="true" />
            {t('workoutLive.accoda.erroreDettaglio')}
          </span>
          <button type="button" onClick={onRiprova} className="shrink-0 font-semibold text-[var(--accent)] hover:underline">
            {t('workoutLive.accoda.riprova')}
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={onConferma}
        disabled={quante === 0 || stato !== 'pronte'}
        aria-busy={stato === 'caricamento'}
        className="btn-enorme w-full disabled:opacity-60 flex items-center justify-center gap-2"
      >
        {stato === 'caricamento' && <LoaderCircle size={20} className="anima-ruota shrink-0" aria-hidden="true" />}
        {stato === 'caricamento'
          ? t('workoutLive.accoda.caricamentoEsercizi')
          : quante === 0 ? t('workoutLive.accoda.nessunoScelto') : t('workoutLive.accoda.conferma', { count: quante })}
      </button>
    </div>
  );
}

/**
 * Bottom sheet: the plans the user can train, then the exercises of the one
 * picked, all ticked. Stays mounted (like FoglioRiserva): what has been loaded
 * is kept, so it opens again without a network. The plan of this workout is
 * always there, offline too (another round).
 * @param {object} p
 * @param {boolean} p.aperto
 * @param {object|null} p.schedaInCorso - sessione.scheda (null for a free workout)
 * @param {object[]} p.eserciziLive - the workout's exercises (to say which are already there)
 * @param {(voci: object[]) => void} p.onAccoda - the chosen plan entries, in the plan's order
 * @param {() => void} p.onChiudi
 */
export default function FoglioAccodaScheda({ aperto, schedaInCorso = null, eserciziLive = [], onAccoda, onChiudi }) {
  const { t } = useLingua();
  const { utente } = useAuth();

  // The list of plans: loaded at the first opening, again with "Riprova"
  const [tentativo, setTentativo] = useState(0);
  const [elenco, setElenco] = useState({ chiave: null, schede: [], daPT: [], preferite: [], stato: 'ok' });
  const chiaveRichiesta = aperto ? `elenco-${tentativo}` : null;
  const giaCaricato = elenco.stato === 'ok' && elenco.chiave != null;
  const caricamento = Boolean(chiaveRichiesta) && !giaCaricato && elenco.chiave !== chiaveRichiesta;

  useEffect(() => {
    if (!chiaveRichiesta || giaCaricato) return undefined;
    let annullato = false;
    Promise.all([
      api.get('/schede'),
      // The plans of a personal trainer are not in /schede; without one, null
      api.get('/utenti/mio-pt/dashboard').catch(() => null),
      // Favorites first, as on the plans page; without them, the list as it is
      api.get('/schede/preferite').catch(() => null)
    ])
      .then(([proprie, pt, preferite]) => {
        if (annullato) return;
        setElenco({
          chiave: chiaveRichiesta,
          schede: proprie.dati || [],
          daPT: pt?.dati?.schedeAssegnate || [],
          preferite: preferite?.dati || [],
          stato: 'ok'
        });
      })
      .catch(err => {
        if (annullato) return;
        setElenco(prima => ({ ...prima, chiave: chiaveRichiesta, stato: eErroreRete(err) ? 'offline' : 'errore' }));
      });
    return () => { annullato = true; };
  }, [chiaveRichiesta, giaCaricato]);

  // The plan picked, its full entries (GET /schede/:id, with the equipment),
  // the plans whose full entries did not load, and the entries unticked (by
  // plan entry id)
  const [sceltaId, setSceltaId] = useState(null);
  const [dettagli, setDettagli] = useState({});
  const [erroriDettaglio, setErroriDettaglio] = useState(() => new Set());
  const [tolti, setTolti] = useState(() => new Set());

  const schede = useMemo(() => schedeDaAccodare({
    inCorso: schedaInCorso, schede: elenco.schede, daPT: elenco.daPT, utenteId: utente?.id, preferite: new Set(elenco.preferite)
  }), [schedaInCorso, elenco.schede, elenco.daPT, elenco.preferite, utente?.id]);

  const scelta = schede.find(v => v.scheda.id === sceltaId) ?? null;
  // The list's entries are shown at once; they are appended only once the
  // full ones have arrived (utils/accodaScheda.js, vociDellaScelta)
  const { voci, stato: statoVoci } = useMemo(
    () => vociDellaScelta(scelta, dettagli, erroriDettaglio), [scelta, dettagli, erroriDettaglio]);
  const etichette = useMemo(() => gruppiDi(voci), [voci]);
  const scelte = voci.filter(v => !tolti.has(v.id));

  /** Reads a plan's full entries (once; again with "Riprova") */
  const caricaDettaglio = idScheda => {
    setErroriDettaglio(prima => {
      const dopo = new Set(prima);
      dopo.delete(idScheda);
      return dopo;
    });
    const fallito = () => setErroriDettaglio(prima => new Set(prima).add(idScheda));
    api.get(`/schede/${idScheda}`)
      .then(r => {
        const esercizi = r.dati?.esercizi;
        if (esercizi?.length) setDettagli(prima => ({ ...prima, [idScheda]: esercizi }));
        else fallito();
      })
      .catch(fallito);
  };

  const scegli = ({ scheda, tipo }) => {
    setSceltaId(scheda.id);
    setTolti(new Set());
    // This workout's plan is already complete; the others are read in full once
    if (tipo === 'questa' || dettagli[scheda.id]) return;
    caricaDettaglio(scheda.id);
  };

  const alterna = idVoce => setTolti(prima => {
    const dopo = new Set(prima);
    if (dopo.has(idVoce)) dopo.delete(idVoce);
    else dopo.add(idVoce);
    return dopo;
  });

  // Closed after a failed load: the next opening tries again
  const azzera = () => {
    setSceltaId(null);
    if (elenco.stato !== 'ok') setTentativo(n => n + 1);
  };

  const chiudi = () => {
    azzera();
    onChiudi();
  };

  const conferma = () => {
    if (scelte.length === 0 || statoVoci !== 'pronte') return;
    azzera();
    onAccoda(scelte);
  };

  useEffect(() => {
    if (!aperto) return undefined;
    const suTasto = e => { if (e.key === 'Escape') chiudi(); };
    document.addEventListener('keydown', suTasto);
    return () => document.removeEventListener('keydown', suTasto);
  });

  const statoElenco = caricamento ? 'caricamento' : elenco.stato;

  return (
    <AnimatePresence>
      {aperto && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={e => e.target === e.currentTarget && chiudi()}
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="titolo-foglio-accoda"
            className="glass-card w-full max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[85vh] flex flex-col overflow-hidden"
          >
            <div className="p-4 border-b border-[var(--bordo)] flex items-center justify-between gap-3 sticky top-0 bg-[var(--bg-primario)]/90 backdrop-blur-md z-10">
              <div className="min-w-0 flex items-center gap-2">
                {scelta && (
                  <button
                    type="button"
                    onClick={() => setSceltaId(null)}
                    aria-label={t('workoutLive.accoda.indietro')}
                    className="w-8 h-8 flex items-center justify-center rounded-full bg-[var(--bg-terziario)] hover:bg-[var(--bordo-hover)] transition-colors shrink-0"
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </button>
                )}
                <div className="min-w-0">
                  <h3 id="titolo-foglio-accoda" className="font-bold text-lg flex items-center gap-2">
                    {!scelta && <ListPlus size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />}
                    <span className="truncate">{scelta ? (scelta.scheda.titolo || t(ETICHETTA_TIPO.questa)) : t('workoutLive.accoda.titolo')}</span>
                  </h3>
                  <p className="text-xs text-[var(--testo-secondario)] truncate mt-0.5">
                    {scelta ? t('workoutLive.accoda.togliQuelli') : t('workoutLive.accoda.sottotitolo')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={chiudi}
                aria-label={t('comune.chiudi')}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-[var(--bg-terziario)] hover:bg-[var(--bordo-hover)] transition-colors shrink-0"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {!scelta ? (
              <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-2" style={{ paddingBottom: 'calc(20px + var(--safe-bottom))' }}>
                {schede.map(v => (
                  <button
                    key={v.scheda.id}
                    type="button"
                    onClick={() => scegli(v)}
                    className="w-full flex items-center justify-between gap-3 p-3 rounded-xl border border-[var(--bordo)] bg-[var(--bg-terziario)] hover:border-[var(--accent)] hover:bg-[var(--accent-dim)] text-left transition-all"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm truncate">{v.scheda.titolo || t(ETICHETTA_TIPO.questa)}</p>
                      <p className="text-[11px] text-[var(--testo-terziario)] mt-0.5 truncate">
                        {t('workoutLive.accoda.esercizi', { count: v.scheda.esercizi.length })}
                        {ETICHETTA_TIPO[v.tipo] && <> · <span className="text-[var(--accent)]">{t(ETICHETTA_TIPO[v.tipo])}</span></>}
                      </p>
                    </div>
                    <ChevronRight size={16} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                  </button>
                ))}

                {statoElenco === 'caricamento' && (
                  <p className="text-xs text-[var(--testo-terziario)] py-3 text-center">{t('workoutLive.accoda.caricamento')}</p>
                )}

                {statoElenco === 'offline' && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-[var(--avviso)]/40 bg-[var(--avviso-dim)] text-xs text-[var(--testo-primario)]">
                    <span className="flex items-center gap-2.5">
                      <WifiOff size={15} className="text-[var(--avviso)] shrink-0" aria-hidden="true" />
                      {t('workoutLive.accoda.senzaRete')}
                    </span>
                    <button type="button" onClick={() => setTentativo(n => n + 1)} className="shrink-0 font-semibold text-[var(--accent)] hover:underline">
                      {t('workoutLive.accoda.riprova')}
                    </button>
                  </div>
                )}

                {statoElenco === 'errore' && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-[var(--bordo)] bg-[var(--bg-terziario)] text-xs text-[var(--testo-secondario)]">
                    <span>{t('workoutLive.accoda.errore')}</span>
                    <button type="button" onClick={() => setTentativo(n => n + 1)} className="shrink-0 font-semibold text-[var(--accent)] hover:underline">
                      {t('workoutLive.accoda.riprova')}
                    </button>
                  </div>
                )}

                {statoElenco === 'ok' && schede.length === 0 && (
                  <p className="text-xs text-[var(--testo-terziario)] py-3 text-center">{t('workoutLive.accoda.nessuna')}</p>
                )}
              </div>
            ) : (
              <>
                <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-2">
                  {voci.map((voce, i) => {
                    const dentro = !tolti.has(voce.id);
                    const gia = indiceNelAllenamento(eserciziLive, voce.esercizioId ?? voce.esercizio?.id) !== -1;
                    const sintesi = sintesiVoce(voce);
                    return (
                      <button
                        key={voce.id ?? i}
                        type="button"
                        role="checkbox"
                        aria-checked={dentro}
                        onClick={() => alterna(voce.id)}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                          dentro
                            ? 'border-[var(--accent)] bg-[var(--accent-dim)]'
                            : 'border-[var(--bordo)] bg-[var(--bg-terziario)] opacity-60'
                        }`}
                      >
                        <span className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 border ${
                          dentro ? 'bg-[var(--accent-pieno)] border-[var(--accent-pieno)] text-white' : 'border-[var(--bordo-hover)]'
                        }`}>
                          {dentro && <Check size={14} aria-hidden="true" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className={`font-semibold text-sm truncate ${dentro ? '' : 'line-through'}`}>
                            {etichette[i] && <span className="text-[var(--accent)] mr-1.5">{etichette[i].etichetta}</span>}
                            {nomeEsercizio(voce.esercizio)}
                          </p>
                          {(sintesi || gia) && (
                            <p className="text-[11px] text-[var(--testo-terziario)] mt-0.5 truncate">
                              {sintesi}
                              {gia && <>{sintesi ? ' · ' : ''}<span className="text-[var(--accent)]">{t('workoutLive.accoda.giaPresente')}</span></>}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <PiedeAccoda
                  stato={statoVoci}
                  quante={scelte.length}
                  onConferma={conferma}
                  onRiprova={() => caricaDettaglio(scelta.scheda.id)}
                />
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
