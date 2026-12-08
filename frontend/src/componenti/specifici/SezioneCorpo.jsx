// ============================================
// GymMaster — "Corpo" (body) section of the statistics
// For each muscle group: exercises done, load used and max
// ============================================
//
// It starts from the outline: tapping a muscle shows only its group.
// Colors and counts follow the period chosen at the top of the page; the
// exercise details don't, so a max from May stays visible even when looking
// at the last 30 days. The data comes from /statistiche/muscoli, which groups
// primary and secondary muscles (see backend/src/utils/gruppiMuscolari.js).

import { useState, useMemo, useRef } from 'react';
import { PersonStanding, Trophy, X, TrendingUp } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';
import { useAuth } from '../../contesti/AuthContesto.jsx';
import { localeCorrente } from '../../i18n/index.js';
import { formattaPeso, nomeEsercizio, nomeGruppo } from '../../utils/formattatori.js';
import { supportaCaricoConSegno, formattaCarico } from '../../utils/carico.js';
import { formattaObiettivoSforzo, scalaDi } from '../../utils/sforzo.js';
import { SCALA_ALLENAMENTO, gradinoAllenamento, STATI_RECUPERO, statoRecupero } from '../../utils/costanti.js';
import SezioneCollassabile from '../comuni/SezioneCollassabile.jsx';
import MappaCorpo from './MappaCorpo.jsx';
import ProgressioneEsercizio from './ProgressioneEsercizio.jsx';
import { testoSerieATempo } from '../../utils/serieATempo.js';

// Group → zones of the outline. Each zone belongs to one group only.
const ZONE_PER_GRUPPO = {
  'Petto': ['chest'],
  'Schiena': ['upper-back', 'lower-back'],
  'Trapezio': ['trapezius'],
  'Spalle': ['front-deltoids', 'back-deltoids'],
  'Bicipiti': ['biceps'],
  'Tricipiti': ['triceps'],
  'Avambracci': ['forearm'],
  'Addominali': ['abs', 'obliques'],
  'Quadricipiti': ['quadriceps'],
  'Femorali': ['hamstring'],
  'Glutei': ['gluteal'],
  'Adduttori': ['adductor'],
  'Abduttori': ['abductors'],
  'Polpacci': ['calves', 'left-soleus', 'right-soleus'],
};
const GRUPPO_DI_ZONA = Object.fromEntries(
  Object.entries(ZONE_PER_GRUPPO).flatMap(([gruppo, zone]) => zone.map(z => [z, gruppo]))
);

// The period in words, as translation keys: the sentences that use it ("in the last 30 days") and the header
const NOMI_PERIODO = { 7: 'sezioneCorpo.periodo.7', 30: 'sezioneCorpo.periodo.30', 90: 'sezioneCorpo.periodo.90', 365: 'sezioneCorpo.periodo.365' };
const PERIODO_BREVE = { 7: 'sezioneCorpo.periodoBreve.7', 30: 'sezioneCorpo.periodoBreve.30', 90: 'sezioneCorpo.periodoBreve.90', 365: 'sezioneCorpo.periodoBreve.365' };

const numero = (n) => n.toLocaleString(localeCorrente(), { maximumFractionDigits: 1 });

// What colors the outline: the sets in the period or the recovery state.
// The choice stays from one visit to the next.
const CHIAVE_VISTA = 'gymmaster:corpo:vista';
function leggiVista() {
  try { return localStorage.getItem(CHIAVE_VISTA) === 'recupero' ? 'recupero' : 'serie'; } catch { return 'serie'; }
}

/** "23 Sep", with the year only if it is not the current one. */
function dataBreve(data) {
  const d = new Date(data);
  const opzioni = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date().getFullYear()) opzioni.year = 'numeric';
  return d.toLocaleDateString(localeCorrente(), opzioni);
}

/** A set in readable form: load and reps, the time held for a timed set, or duration for cardio. */
function descriviSerie(s, t, tipoCarico) {
  if (!s) return '—';
  if (s.secondi != null) return testoSerieATempo({ secondiEffettivi: s.secondi, pesoEffettivo: s.peso });
  if (s.minuti) return `${s.minuti} min`;
  if (supportaCaricoConSegno(tipoCarico)) {
    return s.rep > 0 ? `${formattaCarico(s.peso, tipoCarico, t)} × ${s.rep}` : '—';
  }
  if (s.peso > 0) return `${formattaPeso(s.peso)} kg × ${s.rep}`;
  if (s.rep > 0) return t('sezioneCorpo.corpoLibero', { rep: s.rep });
  return '—';
}

function SchedaEsercizio({ esercizio: e, nelPeriodo, periodoTesto }) {
  const { t } = useLingua();
  const { utente } = useAuth();
  const [andamento, setAndamento] = useState(false);
  const sforzoStima = e.stimato?.daRpe != null ? formattaObiettivoSforzo(e.stimato.daRpe, scalaDi(utente)) : null;
  return (
    <li className={`rounded-[var(--raggio-sm)] bg-[var(--bg-primario)] border border-[var(--bordo)] p-3 ${nelPeriodo ? '' : 'opacity-70'}`}>
      <p className="font-semibold text-sm leading-snug">{nomeEsercizio(e)}</p>
      <p className="text-[11px] text-[var(--testo-terziario)] mt-0.5">
        {nelPeriodo
          ? <>{t('sezioneCorpo.seriePeriodo', { count: e.seriePeriodo, numero: numero(e.seriePeriodo), periodo: periodoTesto })} · </>
          : <>{t('sezioneCorpo.nonFatto', { periodo: periodoTesto })} · </>}
        <span className="whitespace-nowrap">{t('sezioneCorpo.ultimaVolta', { data: dataBreve(e.ultimo.data) })}</span>
      </p>
      <div className="flex gap-6 mt-2.5">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-[var(--testo-terziario)]">{t('sezioneCorpo.carico')}</p>
          <p className="text-base font-bold leading-tight mt-0.5">{descriviSerie(e.ultimo, t, e.tipoCarico)}</p>
        </div>
        {e.massimale ? (
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-[var(--testo-terziario)]">{t('sezioneCorpo.massimale')}</p>
            <p className="text-base font-bold leading-tight mt-0.5 flex items-center gap-1">
              <Trophy size={14} className="text-[var(--avviso)] shrink-0" />
              {formattaCarico(e.massimale.peso, e.tipoCarico, t)}
              <span className="text-[11px] font-normal text-[var(--testo-terziario)] ml-1">{dataBreve(e.massimale.data)}</span>
            </p>
          </div>
        ) : e.stimato && (
          // Without a real test, the estimate from the working sets: always labeled as such
          <div className="min-w-0" title={t(sforzoStima ? 'sezioneCorpo.formulaEpleySforzo' : 'sezioneCorpo.formulaEpley', {
            peso: formattaPeso(e.stimato.daPeso), rep: e.stimato.daRip, data: dataBreve(e.stimato.data), sforzo: sforzoStima
          })}>
            <p className="text-[10px] uppercase tracking-wider text-[var(--testo-terziario)]">{t('sezioneCorpo.massimale')}</p>
            <p className="text-base font-bold leading-tight mt-0.5">≈ {formattaCarico(e.stimato.peso, e.tipoCarico, t)}</p>
            <p className="text-[10px] text-[var(--testo-terziario)] mt-0.5">{t('sezioneCorpo.stimatoDa', { peso: formattaPeso(e.stimato.daPeso), rep: e.stimato.daRip })}</p>
            {sforzoStima && <p className="text-[10px] font-semibold text-[var(--accent)] mt-0.5">@ {sforzoStima}</p>}
          </div>
        )}
      </div>

      {/* Trend: only when there is something to compare */}
      {e.sessioni > 1 && (
        <>
          <button
            type="button"
            onClick={() => setAndamento(v => !v)}
            aria-expanded={andamento}
            className="mt-3 text-xs font-semibold text-[var(--accent)] inline-flex items-center gap-1 hover:underline"
          >
            <TrendingUp size={14} /> {andamento ? t('sezioneCorpo.nascondiAndamento') : t('sezioneCorpo.andamento')}
          </button>
          {andamento && <ProgressioneEsercizio esercizioId={e.id} />}
        </>
      )}
    </li>
  );
}

function SchedaGruppo({ gruppo: g, esercizi, colore, periodoTesto, stato }) {
  const { t } = useLingua();
  // First the ones done in the period, then the others from the most recent
  const ordina = (lista) => lista
    .map(id => esercizi[id]).filter(Boolean)
    .sort((a, b) => (b.seriePeriodo > 0) - (a.seriePeriodo > 0) || b.seriePeriodo - a.seriePeriodo || new Date(b.ultimo.data) - new Date(a.ultimo.data));
  const principali = ordina(g.esercizi);
  const secondari = ordina(g.eserciziSecondari);
  const indirette = g.seriePeriodo - g.serieDirettePeriodo;

  return (
    <div className="rounded-[var(--raggio-md)] border border-[var(--bordo)] bg-[var(--bg-terziario)]">
      <div className="flex items-start gap-3 px-3 pt-3">
        <span className="w-3 h-3 rounded-full shrink-0 mt-1" style={{ background: colore }} />
        <div className="min-w-0">
          <h4 className="font-bold text-sm">{nomeGruppo(g.nome)}</h4>
          <p className="text-[11px] text-[var(--testo-terziario)]">
            {stato && <><span className="font-semibold text-[var(--testo-secondario)]">{t(STATI_RECUPERO[stato].etichetta)}</span> · </>}
            {g.seriePeriodo > 0
              ? t(indirette > 0 ? 'sezioneCorpo.seriePeriodoConIndirette' : 'sezioneCorpo.seriePeriodo', {
                count: g.seriePeriodo, numero: numero(g.seriePeriodo), periodo: periodoTesto, indirette: numero(indirette)
              })
              : t('sezioneCorpo.nessunaSerie', { periodo: periodoTesto })}
            {g.serieConSforzoPeriodo > 0 && <> · <span className="whitespace-nowrap font-semibold text-[var(--testo-secondario)]">
              {t('sezioneCorpo.serieDureSettimanali', { count: g.serieDureSettimanali, numero: numero(g.serieDureSettimanali) })}
            </span></>}
            {g.ultimaData && <> · <span className="whitespace-nowrap">{t('sezioneCorpo.ultimaVolta', { data: dataBreve(g.ultimaData) })}</span></>}
          </p>
        </div>
      </div>

      {principali.length > 0 && (
        <ul className="p-3 flex flex-col gap-2">
          {principali.map(e => (
            <SchedaEsercizio key={e.id} esercizio={e} nelPeriodo={e.seriePeriodo > 0} periodoTesto={periodoTesto} />
          ))}
        </ul>
      )}

      {secondari.length > 0 && (
        <div className={`px-3 pb-3 ${principali.length ? '' : 'pt-3'}`}>
          <p className="text-[10px] uppercase tracking-wider text-[var(--testo-terziario)] mb-1.5">{t('sezioneCorpo.lavoratoAnche')}</p>
          <ul className="flex flex-col gap-1">
            {secondari.map(e => (
              <li key={e.id} className="flex items-baseline justify-between gap-3 text-xs">
                <span className="text-[var(--testo-secondario)] truncate">{nomeEsercizio(e)}</span>
                <span className="text-[var(--testo-terziario)] shrink-0 tabular-nums">
                  {e.seriePeriodo > 0 ? t('comune.serie', { count: e.seriePeriodo }) : dataBreve(e.ultimo.data)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * @param {object} p
 * @param {object} p.dati - response of /statistiche/muscoli
 * @param {number} p.periodo - days in the chosen period
 * @param {number} p.adesso - instant the data was loaded (ms), for recovery
 */
export default function SezioneCorpo({ dati, periodo, adesso }) {
  const { t } = useLingua();
  const [selezione, setSelezione] = useState(null);     // group name
  const [vista, setVista] = useState(leggiVista);
  const cambiaVista = (v) => {
    setVista(v);
    try { localStorage.setItem(CHIAVE_VISTA, v); } catch { /* storage not available */ }
  };
  const dettaglio = useRef(null);

  const gruppi = useMemo(() => dati?.gruppi || [], [dati]);
  const esercizi = dati?.esercizi || {};
  const periodoTesto = t(NOMI_PERIODO[periodo] || 'sezioneCorpo.periodo.altro', { giorni: periodo });
  const perNome = useMemo(() => Object.fromEntries(gruppi.map(g => [g.nome, g])), [gruppi]);

  // Scale: the group on the outline with the most sets in the period is the top step
  const massimo = Math.max(0, ...Object.keys(ZONE_PER_GRUPPO).map(n => perNome[n]?.seriePeriodo || 0));
  const coloreGruppo = (g) => {
    if (vista === 'recupero') return STATI_RECUPERO[statoRecupero(g?.ultimaData, g?.ultimaDataDiretta, adesso)]?.colore || null;
    const gradino = gradinoAllenamento(g?.seriePeriodo || 0, massimo);
    return gradino ? SCALA_ALLENAMENTO[gradino - 1] : null;
  };

  const { colori, etichette } = useMemo(() => {
    const colori = {}, etichette = {};
    for (const [zona, nome] of Object.entries(GRUPPO_DI_ZONA)) {
      const g = perNome[nome];
      if (vista === 'recupero') {
        const stato = statoRecupero(g?.ultimaData, g?.ultimaDataDiretta, adesso);
        if (stato) colori[zona] = STATI_RECUPERO[stato].colore;
        etichette[zona] = stato
          ? t('sezioneCorpo.etichetta.recupero', { nome: nomeGruppo(nome), stato: t(STATI_RECUPERO[stato].etichetta).toLowerCase(), data: dataBreve(g.ultimaData) })
          : t('sezioneCorpo.etichetta.maiAllenato', { nome: nomeGruppo(nome) });
      } else {
        const gradino = gradinoAllenamento(g?.seriePeriodo || 0, massimo);
        if (gradino) colori[zona] = SCALA_ALLENAMENTO[gradino - 1];
        etichette[zona] = g?.seriePeriodo > 0
          ? t('sezioneCorpo.etichetta.serie', { nome: nomeGruppo(nome), count: g.seriePeriodo, numero: numero(g.seriePeriodo), periodo: periodoTesto })
          : g?.ultimaData
            ? t('sezioneCorpo.etichetta.nessunaSerie', { nome: nomeGruppo(nome), periodo: periodoTesto })
            : t('sezioneCorpo.etichetta.maiAllenato', { nome: nomeGruppo(nome) });
      }
    }
    return { colori, etichette };
  }, [perNome, massimo, periodoTesto, vista, adesso, t]);

  // Groups trained at least once that have no zone on the outline
  const fuoriSagoma = gruppi.filter(g => !ZONE_PER_GRUPPO[g.nome] && g.ultimaData);
  const evidenziati = useMemo(() => new Set(ZONE_PER_GRUPPO[selezione] || []), [selezione]);
  const scelto = selezione ? perNome[selezione] : null;
  const ciSonoMassimali = Object.values(esercizi).some(e => e.massimale);

  const scegli = (nome) => {
    setSelezione(prec => (prec === nome ? null : nome));
    if (selezione !== nome) {
      requestAnimationFrame(() => dettaglio.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    }
  };

  return (
    <SezioneCollassabile
      chiave="statistiche-corpo"
      titolo={t('sezioneCorpo.titolo')}
      Icona={PersonStanding}
      // In the header, what the colors depend on: the period, or today for recovery
      azione={<span className="text-xs text-[var(--testo-terziario)]">{vista === 'recupero' ? t('sezioneCorpo.aOggi') : t(PERIODO_BREVE[periodo] || 'sezioneCorpo.periodoBreve.altro', { giorni: periodo })}</span>}
    >
      <div className="p-card-inner pt-4 flex flex-col gap-4">
        {!dati ? (
          <p className="text-sm text-[var(--testo-terziario)] text-center py-6">{t('sezioneCorpo.erroreDati')}</p>
        ) : !gruppi.some(g => g.ultimaData) ? (
          <p className="text-sm text-[var(--testo-terziario)] text-center py-6">
            {t('sezioneCorpo.vuoto')}
          </p>
        ) : (
          <>
            {/* Sets in the period or recovery: two meanings, never together */}
            <div className="flex justify-center">
              <div className="inline-flex bg-[var(--bg-terziario)] p-1 rounded-xl border border-[var(--bordo-light)]" role="group" aria-label={t('sezioneCorpo.ariaVista')}>
                {[['serie', t('sezioneCorpo.vista.serie')], ['recupero', t('sezioneCorpo.vista.recupero')]].map(([id, testo]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => cambiaVista(id)}
                    aria-pressed={vista === id}
                    className={`px-4 py-1 rounded-lg text-xs font-bold transition-colors ${vista === id ? 'bg-[var(--accent-pieno)] text-white' : 'text-[var(--testo-secondario)] hover:text-white'}`}
                  >
                    {testo}
                  </button>
                ))}
              </div>
            </div>

            <MappaCorpo colori={colori} etichette={etichette} evidenziati={evidenziati} onTocca={zona => scegli(GRUPPO_DI_ZONA[zona])} />

            {/* Legend: the extremes in real sets, not "little/a lot"; for recovery, the states */}
            {vista === 'recupero' ? (
              <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-[var(--testo-secondario)]">
                {Object.values(STATI_RECUPERO).map(s => (
                  <li key={s.etichetta} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.colore }} />
                    {t(s.etichetta)} <span className="text-[var(--testo-terziario)]">({t(s.dettaglio)})</span>
                  </li>
                ))}
              </ul>
            ) : massimo > 0 ? (
              <div className="flex items-center justify-center gap-2 text-[11px] text-[var(--testo-secondario)] whitespace-nowrap">
                <span>{t('sezioneCorpo.unaSerie')}</span>
                <span className="flex gap-0.5" aria-hidden="true">
                  {SCALA_ALLENAMENTO.map(c => <span key={c} className="w-5 h-2.5 rounded-sm" style={{ background: c }} />)}
                </span>
                <span>{t('sezioneCorpo.serieMassimo', { count: massimo, numero: numero(massimo) })}</span>
              </div>
            ) : (
              <p className="text-xs text-center text-[var(--testo-secondario)]">
                {t('sezioneCorpo.nessunaSerieTocca', { periodo: periodoTesto })}
              </p>
            )}

            {/* Groups with no zone on the outline: otherwise unreachable */}
            {fuoriSagoma.length > 0 && (
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <span className="text-[11px] text-[var(--testo-terziario)]">{t('sezioneCorpo.fuoriSagoma')}</span>
                {fuoriSagoma.map(g => (
                  <button
                    key={g.nome}
                    type="button"
                    onClick={() => scegli(g.nome)}
                    aria-pressed={selezione === g.nome}
                    className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${selezione === g.nome ? 'border-[var(--accent)] bg-[var(--accent-dim)] text-[var(--testo-primario)]' : 'border-[var(--bordo)] text-[var(--testo-secondario)] hover:border-[var(--accent)]'}`}
                  >
                    {nomeGruppo(g.nome)}{g.seriePeriodo > 0 ? ` · ${numero(g.seriePeriodo)}` : ''}
                  </button>
                ))}
              </div>
            )}

            {/* Details of the selection */}
            <div ref={dettaglio} aria-live="polite" className="scroll-mt-4">
              {!selezione ? (
                <p className="text-xs text-center text-[var(--testo-terziario)]">
                  {t('sezioneCorpo.toccaMuscolo')}
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs uppercase tracking-wider text-[var(--testo-terziario)]">{nomeGruppo(selezione)}</p>
                    <button
                      type="button"
                      onClick={() => setSelezione(null)}
                      aria-label={t('sezioneCorpo.chiudiDettaglio')}
                      className="p-1 rounded-full text-[var(--testo-terziario)] hover:text-[var(--testo-primario)] transition-colors"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  {scelto?.ultimaData
                    ? <SchedaGruppo gruppo={scelto} esercizi={esercizi} colore={coloreGruppo(scelto) || 'var(--testo-terziario)'} periodoTesto={periodoTesto}
                                    stato={vista === 'recupero' ? statoRecupero(scelto.ultimaData, scelto.ultimaDataDiretta, adesso) : null} />
                    : (
                      <p className="text-sm text-center text-[var(--testo-secondario)] py-2">
                        {t('sezioneCorpo.nessunEsercizio')}
                      </p>
                    )}
                </div>
              )}
            </div>

            {/* Where the max comes from: without this line you would not understand why it is missing */}
            <p className="text-[11px] text-[var(--testo-terziario)] flex items-start gap-1.5">
              <Trophy size={12} className="shrink-0 mt-0.5" />
              <span>
                {t('sezioneCorpo.notaMassimale')}
                {!ciSonoMassimali && ` ${t('sezioneCorpo.notaTest')}`}
                {' '}{t('sezioneCorpo.notaStima')}
              </span>
            </p>
          </>
        )}
      </div>
    </SezioneCollassabile>
  );
}
