// ============================================
// GymMaster — Backup exercise picker sheet (live workout)
// Plan backups first (available offline), then similar exercises from catalog
// ============================================

import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Shuffle, RotateCcw, WifiOff, X, Check } from 'lucide-react';
import { api } from '../../config/api.js';
import { useLingua } from '../../hooks/useLingua.js';
import { nomeEsercizio, nomeEsercizioOriginale, nomeGruppo, nomeAttrezzatura } from '../../utils/formattatori.js';
import { alternativeDellaScheda, eCardioEsercizio } from '../../utils/riserva.js';

/**
 * Checks whether an API error means the device has no network connection.
 * Covers `config/api.js` SENZA_RETE TypeError as well as navigator.onLine.
 */
function eErroreRete(errore) {
  if (errore?.codice === 'SENZA_RETE' || errore instanceof TypeError) return true;
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function RigaAlternativa({ esercizio, attiva, badge, onScegli, t }) {
  const nome = nomeEsercizio(esercizio);
  const sotto = [
    nomeGruppo(esercizio.gruppoMuscoloPrimario),
    esercizio.attrezzatura?.nome ? nomeAttrezzatura(esercizio.attrezzatura.nome) : null
  ].filter(Boolean).join(' · ');
  const originale = nomeEsercizioOriginale(esercizio);

  return (
    <button
      type="button"
      disabled={attiva}
      onClick={() => onScegli(esercizio)}
      className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-all ${
        attiva
          ? 'border-[var(--accent)] bg-[var(--accent-dim)] cursor-default'
          : 'border-[var(--bordo)] bg-[var(--bg-terziario)] hover:border-[var(--accent)] hover:bg-[var(--accent-dim)]'
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-sm truncate">{nome}</p>
        {originale && originale !== nome && (
          <p className="text-[11px] text-[var(--testo-terziario)] italic truncate">{originale}</p>
        )}
        {sotto && (
          <p className="text-[11px] text-[var(--testo-terziario)] mt-0.5 truncate">{sotto}</p>
        )}
      </div>
      {attiva ? (
        <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--accent-pieno)] text-white">
          <Check size={12} aria-hidden="true" />
          {t('workoutLive.riserva.inUso')}
        </span>
      ) : badge ? (
        <span className="shrink-0 text-[11px] font-semibold text-[var(--accent)]">{badge}</span>
      ) : (
        <Shuffle size={16} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
      )}
    </button>
  );
}

/**
 * Bottom sheet for choosing a backup exercise during a live workout.
 * Shows plan-defined backups first (offline-safe), then similar exercises
 * returned by `GET /esercizi/:id/alternative`.
 */
export default function FoglioRiserva({
  aperto,
  esercizioOriginale,
  esercizioCorrenteId,
  voceScheda,
  onScegli,
  onTornaOriginale,
  onChiudi,
  proposteIniziali = null
}) {
  const { t } = useLingua();
  const origId = esercizioOriginale?.id ?? null;
  const giaScambiato = Boolean(origId && esercizioCorrenteId && esercizioCorrenteId !== origId);

  const [tentativo, setTentativo] = useState(0);
  const [statoCatalogo, setStatoCatalogo] = useState(() => (
    proposteIniziali
      ? { chiave: `iniziale-${origId}`, proposte: proposteIniziali, stato: 'ok' }
      : { chiave: null, proposte: [], stato: 'ok' }
  ));

  const chiaveRichiesta = aperto && origId && !proposteIniziali ? `${origId}-${tentativo}` : null;
  const caricamentoCatalogo = Boolean(chiaveRichiesta) && statoCatalogo.chiave !== chiaveRichiesta;

  useEffect(() => {
    if (!chiaveRichiesta || !origId) return undefined;
    let annullato = false;
    api.get(`/esercizi/${origId}/alternative`)
      .then(r => {
        if (!annullato) {
          setStatoCatalogo({ chiave: chiaveRichiesta, proposte: r.dati || [], stato: 'ok' });
        }
      })
      .catch(err => {
        if (!annullato) {
          setStatoCatalogo({
            chiave: chiaveRichiesta,
            proposte: [],
            stato: eErroreRete(err) ? 'offline' : 'errore'
          });
        }
      });
    return () => { annullato = true; };
  }, [chiaveRichiesta, origId]);

  useEffect(() => {
    if (!aperto) return undefined;
    const suTasto = e => { if (e.key === 'Escape') onChiudi(); };
    document.addEventListener('keydown', suTasto);
    return () => document.removeEventListener('keydown', suTasto);
  }, [aperto, onChiudi]);

  const riserveScheda = useMemo(() => alternativeDellaScheda(voceScheda), [voceScheda]);
  const riserveSchedaIds = useMemo(() => new Set(riserveScheda.map(e => e.id)), [riserveScheda]);

  const proposteCatalogo = useMemo(() => {
    const lista = proposteIniziali ?? (statoCatalogo.chiave === chiaveRichiesta ? statoCatalogo.proposte : []);
    return lista.filter(e => e && e.id !== origId && !riserveSchedaIds.has(e.id) && !eCardioEsercizio(e));
  }, [proposteIniziali, statoCatalogo, chiaveRichiesta, origId, riserveSchedaIds]);

  const statoCorrente = proposteIniziali
    ? 'ok'
    : (statoCatalogo.chiave === chiaveRichiesta ? statoCatalogo.stato : 'caricamento');

  return (
    <AnimatePresence>
      {aperto && esercizioOriginale && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={e => e.target === e.currentTarget && onChiudi()}
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="titolo-foglio-riserva"
            className="glass-card w-full max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[85vh] flex flex-col overflow-hidden"
          >
            <div className="p-4 border-b border-[var(--bordo)] flex items-center justify-between gap-3 sticky top-0 bg-[var(--bg-primario)]/90 backdrop-blur-md z-10">
              <div className="min-w-0">
                <h3 id="titolo-foglio-riserva" className="font-bold text-lg flex items-center gap-2">
                  <Shuffle size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
                  <span className="truncate">{t('workoutLive.riserva.titolo')}</span>
                </h3>
                <p className="text-xs text-[var(--testo-secondario)] truncate mt-0.5">
                  {t('workoutLive.riserva.sottotitolo', { nome: nomeEsercizio(esercizioOriginale) })}
                </p>
              </div>
              <button
                type="button"
                onClick={onChiudi}
                aria-label={t('comune.chiudi')}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-[var(--bg-terziario)] hover:bg-[var(--bordo-hover)] transition-colors shrink-0"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-5" style={{ paddingBottom: 'calc(20px + var(--safe-bottom))' }}>
              {giaScambiato && onTornaOriginale && (
                <button
                  type="button"
                  onClick={() => { onTornaOriginale(); onChiudi(); }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[var(--accent)] bg-[var(--accent-dim)] text-[var(--accent)] font-semibold text-sm hover:bg-[var(--accent-pieno)] hover:text-white transition-colors"
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  <span className="truncate">{t('workoutLive.riserva.torna', { nome: nomeEsercizio(esercizioOriginale) })}</span>
                </button>
              )}

              {/* Plan backups (always available, even offline) */}
              <section className="flex flex-col gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--testo-terziario)]">
                  {t('workoutLive.riserva.dellaScheda')}
                </h4>
                {riserveScheda.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {riserveScheda.map(es => (
                      <RigaAlternativa
                        key={es.id}
                        esercizio={es}
                        attiva={es.id === esercizioCorrenteId}
                        onScegli={onScegli}
                        t={t}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--testo-terziario)] px-3 py-2.5 rounded-xl bg-[var(--bg-terziario)] border border-[var(--bordo)]">
                    {t('workoutLive.riserva.nessunaDellaScheda')}
                  </p>
                )}
              </section>

              {/* Similar exercises from the catalog */}
              <section className="flex flex-col gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--testo-terziario)]">
                  {t('workoutLive.riserva.dalCatalogo')}
                </h4>

                {caricamentoCatalogo && (
                  <p className="text-xs text-[var(--testo-terziario)] py-3 text-center">
                    {t('workoutLive.riserva.caricamento')}
                  </p>
                )}

                {!caricamentoCatalogo && statoCorrente === 'offline' && (
                  <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-[var(--avviso)]/40 bg-[var(--avviso-dim)] text-xs text-[var(--testo-primario)]">
                    <WifiOff size={15} className="text-[var(--avviso)] shrink-0" aria-hidden="true" />
                    <span>{t('workoutLive.riserva.senzaRete')}</span>
                  </div>
                )}

                {!caricamentoCatalogo && statoCorrente === 'errore' && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-[var(--bordo)] bg-[var(--bg-terziario)] text-xs text-[var(--testo-secondario)]">
                    <span>{t('workoutLive.riserva.erroreCatalogo')}</span>
                    <button
                      type="button"
                      onClick={() => setTentativo(n => n + 1)}
                      className="shrink-0 font-semibold text-[var(--accent)] hover:underline"
                    >
                      {t('workoutLive.riserva.riprova')}
                    </button>
                  </div>
                )}

                {!caricamentoCatalogo && statoCorrente === 'ok' && (
                  proposteCatalogo.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      {proposteCatalogo.map(es => (
                        <RigaAlternativa
                          key={es.id}
                          esercizio={es}
                          attiva={es.id === esercizioCorrenteId}
                          onScegli={onScegli}
                          t={t}
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--testo-terziario)] py-2">
                      {t('workoutLive.riserva.nessunaDalCatalogo')}
                    </p>
                  )
                )}
              </section>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
