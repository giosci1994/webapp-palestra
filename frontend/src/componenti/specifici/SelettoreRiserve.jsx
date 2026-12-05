// ============================================
// GymMaster — Shared backup exercise selector for plan editors
// Reused in CreaScheda and DashboardPT (up to 3 non-cardio backups)
// ============================================

import { useEffect, useMemo, useState } from 'react';
import { Shuffle, Plus, X, Star } from 'lucide-react';
import { api } from '../../config/api.js';
import { useLingua } from '../../hooks/useLingua.js';
import { useAPezzi } from '../../hooks/useAPezzi.js';
import { cerca, indicizzaEsercizi } from '../../utils/ricerca.js';
import { nomeAttrezzatura, nomeEsercizio, nomeGruppo, formattaNumero } from '../../utils/formattatori.js';
import { MAX_ALTERNATIVE, unisciProposteECatalogo } from '../../utils/riserva.js';

// Stable empty values: a new [] on every render would recompute the memos below
const NESSUNO = Object.freeze([]);
const NESSUN_RISULTATO = Object.freeze({ proposte: NESSUNO, resto: NESSUNO, tutti: NESSUNO });

/**
 * Per-exercise backup selector inside plan editors (`CreaScheda` and `DashboardPT`).
 * Loads similar proposals from `GET /esercizi/:id/alternative` on expand and puts
 * them at the top of the searchable catalog (excluding self and cardio).
 */
export default function SelettoreRiserve({
  esercizioId,
  esercizioNome,
  alternative: alternativeRicevute,
  catalogo = NESSUNO,
  indiceCatalogo = null,
  preferiti,
  onCambia
}) {
  const { t } = useLingua();
  const alternative = alternativeRicevute ?? NESSUNO;
  const [aperto, setAperto] = useState(false);
  const [ricerca, setRicerca] = useState('');
  const [proposteStato, setProposteStato] = useState({ perId: null, dati: [] });
  const [catalogoInterno, setCatalogoInterno] = useState([]);

  const catalogoEffettivo = catalogo.length > 0 ? catalogo : catalogoInterno;
  const caricamentoProposte = aperto && Boolean(esercizioId) && proposteStato.perId !== esercizioId;

  useEffect(() => {
    if (!aperto || !esercizioId || proposteStato.perId === esercizioId) return undefined;
    let annullato = false;
    api.get(`/esercizi/${esercizioId}/alternative`)
      .then(r => {
        if (!annullato) setProposteStato({ perId: esercizioId, dati: r.dati || [] });
      })
      .catch(() => {
        if (!annullato) setProposteStato({ perId: esercizioId, dati: [] });
      });
    return () => { annullato = true; };
  }, [aperto, esercizioId, proposteStato.perId]);

  useEffect(() => {
    if (!aperto || catalogo.length > 0 || catalogoInterno.length > 0) return undefined;
    let annullato = false;
    api.get('/esercizi')
      .then(r => { if (!annullato) setCatalogoInterno(r.dati || []); })
      .catch(() => {});
    return () => { annullato = true; };
  }, [aperto, catalogo.length, catalogoInterno.length]);

  const indiceLocale = useMemo(
    () => indiceCatalogo ?? indicizzaEsercizi(catalogoEffettivo),
    [indiceCatalogo, catalogoEffettivo]
  );

  const escludiIds = useMemo(
    () => new Set([esercizioId, ...alternative.map(a => a.id)]),
    [esercizioId, alternative]
  );

  const proposte = useMemo(
    () => (proposteStato.perId === esercizioId ? proposteStato.dati : []),
    [proposteStato, esercizioId]
  );

  const indiceProposte = useMemo(() => indicizzaEsercizi(proposte), [proposte]);

  // The catalog has more than 3000 exercises and a plan shows one selector per
  // exercise: the search runs only while this one is open
  const risultati = useMemo(() => {
    if (!aperto) return NESSUN_RISULTATO;
    const filtratiCatalogo = cerca(indiceLocale, ricerca);
    const proposteFiltrate = ricerca.trim() ? cerca(indiceProposte, ricerca) : proposte;
    return unisciProposteECatalogo(filtratiCatalogo, proposteFiltrate, { escludiIds, preferiti });
  }, [aperto, indiceLocale, indiceProposte, proposte, ricerca, escludiIds, preferiti]);

  const { visibili: restoVisibile, restanti, mostraAltri } = useAPezzi(risultati.resto, 25);
  const proposteIds = useMemo(() => new Set(risultati.proposte.map(p => p.id)), [risultati.proposte]);

  const aggiungi = (es) => {
    if (!es || alternative.length >= MAX_ALTERNATIVE || alternative.some(a => a.id === es.id)) return;
    const aggiornate = [...alternative, es];
    onCambia(aggiornate);
    setRicerca('');
    if (aggiornate.length >= MAX_ALTERNATIVE) setAperto(false);
  };

  const rimuovi = (id) => {
    onCambia(alternative.filter(a => a.id !== id));
  };

  const chiudi = () => {
    setAperto(false);
    setRicerca('');
  };

  const rigaCandidato = (es, simile) => (
    <button
      key={es.id}
      type="button"
      onClick={() => aggiungi(es)}
      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[var(--raggio-sm)] text-left text-xs hover:bg-[var(--accent-dim)] transition-colors"
    >
      <div className="min-w-0 flex-1">
        <p className="font-medium text-[var(--testo-primario)] truncate flex items-center gap-1">
          {preferiti?.has(es.id) && <Star size={12} className="shrink-0 text-[var(--stella)]" fill="currentColor" aria-hidden="true" />}
          <span className="truncate">{nomeEsercizio(es)}</span>
        </p>
        <p className="text-[10px] text-[var(--testo-terziario)] truncate">
          {nomeGruppo(es.gruppoMuscoloPrimario)}
          {es.attrezzatura?.nome ? ` · ${nomeAttrezzatura(es.attrezzatura.nome)}` : ''}
        </p>
      </div>
      {simile && (
        <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[var(--accent-dim)] text-[var(--accent)]">
          {t('creaScheda.riserva.simile')}
        </span>
      )}
      <Plus size={14} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
    </button>
  );

  return (
    <div className="mt-2 pt-2 border-t border-[var(--bordo)]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--testo-terziario)] mr-1">
          <Shuffle size={12} aria-hidden="true" />
          {t('creaScheda.riserva.etichetta')}
        </span>
        {alternative.map(alt => (
          <span
            key={alt.id}
            className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-[var(--accent-dim)] text-[var(--accent)] border border-[var(--accent)]/30 max-w-full"
          >
            <span className="truncate">{nomeEsercizio(alt)}</span>
            <button
              type="button"
              onClick={() => rimuovi(alt.id)}
              aria-label={t('creaScheda.riserva.rimuoviAria', { nome: nomeEsercizio(alt) })}
              className="shrink-0 p-0.5 rounded-full hover:bg-[var(--pericolo-dim)] hover:text-[var(--pericolo)] transition-colors"
            >
              <X size={12} aria-hidden="true" />
            </button>
          </span>
        ))}
        {alternative.length < MAX_ALTERNATIVE && (
          <button
            type="button"
            onClick={() => (aperto ? chiudi() : setAperto(true))}
            aria-expanded={aperto}
            aria-label={t('creaScheda.riserva.aggiungiAria', { nome: esercizioNome })}
            className="text-xs font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] px-2 py-0.5 rounded-full border border-dashed border-[var(--accent)]/60 hover:bg-[var(--accent-dim)] transition-colors"
          >
            {aperto ? t('creaScheda.riserva.chiudi') : t('creaScheda.riserva.aggiungi')}
          </button>
        )}
      </div>

      {aperto && alternative.length < MAX_ALTERNATIVE && (
        <div className="mt-2 p-2.5 rounded-[var(--raggio-sm)] bg-[var(--bg-secondario)] border border-[var(--bordo-light)] flex flex-col gap-2">
          <input
            type="text"
            value={ricerca}
            onChange={e => setRicerca(e.target.value)}
            placeholder={t('creaScheda.riserva.cerca')}
            className="w-full px-3 py-1.5 rounded-[var(--raggio-sm)] text-xs bg-[var(--bg-terziario)] text-[var(--testo-primario)] border border-[var(--bordo)] focus:border-[var(--accent)] focus:outline-none"
          />

          <div className="max-h-48 overflow-y-auto flex flex-col gap-1">
            {caricamentoProposte && (
              <p className="text-[11px] text-[var(--testo-terziario)] px-2 py-1">
                {t('creaScheda.riserva.caricamento')}
              </p>
            )}

            {risultati.proposte.length > 0 && (
              <>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--testo-terziario)] px-2 pt-0.5">
                  {t('creaScheda.riserva.proposte')}
                </p>
                {risultati.proposte.map(es => rigaCandidato(es, true))}
              </>
            )}

            {restoVisibile.length > 0 && (
              <>
                {risultati.proposte.length > 0 && (
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--testo-terziario)] px-2 pt-1">
                    {t('creaScheda.riserva.catalogo')}
                  </p>
                )}
                {restoVisibile.map(es => rigaCandidato(es, proposteIds.has(es.id)))}
                {restanti > 0 && (
                  <button
                    type="button"
                    onClick={mostraAltri}
                    className="text-xs text-[var(--accent)] py-1.5 hover:underline"
                  >
                    {t('creaScheda.mostraAltri', { numero: formattaNumero(restanti) })}
                  </button>
                )}
              </>
            )}

            {!caricamentoProposte && risultati.tutti.length === 0 && (
              <p className="text-xs text-[var(--testo-terziario)] text-center py-2">
                {t('creaScheda.riserva.nessunRisultato')}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
