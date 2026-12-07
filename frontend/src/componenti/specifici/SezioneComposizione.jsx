// ============================================
// GymMaster — Body composition section of the statistics
// A ring of the latest scale reading (water, protein, fat and bone in kg,
// weight in the centre) and the list of every scale value with its change
// from the previous measurement. Tapping a part or a value opens its trend.
// ============================================
//
// The data comes from /statistiche/composizione: since the statistics reset,
// one entry per local day. No "above/below average" labels: the thresholds a
// scale uses are not known, so the arrows only say which way a value moved.

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PieChart, Pie, Cell, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { ArrowUp, ArrowDown, Equal, ChevronDown, Scale, Plus, X } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';
import { localeCorrente } from '../../i18n/index.js';
import { formattaValoreMisura } from '../../utils/misurazioni.js';
import { anello, righeBilancia, direzione, dataDelGiorno } from '../../utils/composizioneStatistiche.js';
import SezioneCollassabile from '../comuni/SezioneCollassabile.jsx';

const FRECCE = { su: ArrowUp, giu: ArrowDown, uguale: Equal };

function unitaDi(voce, t) {
  if (voce.unitaChiave) return t(voce.unitaChiave);
  return voce.unita || '';
}

const DATA_BREVE = { day: '2-digit', month: '2-digit' };
const DATA_ESTESA = { day: 'numeric', month: 'short', year: 'numeric' };

/** A local day "YYYY-MM-DD" in words, in the app's language. */
function formattaGiorno(giorno, locale, opzioni = DATA_ESTESA) {
  return dataDelGiorno(giorno).toLocaleDateString(locale, opzioni);
}

/** A value with its unit; "≈" in front when it is worked out from a percentage. */
function Valore({ valore, unita, stimato, locale }) {
  return (
    <span className="tabular-nums whitespace-nowrap">
      {stimato && '≈ '}{formattaValoreMisura(valore, locale)}{unita && <span className="text-[0.85em] font-normal text-[var(--testo-terziario)]"> {unita}</span>}
    </span>
  );
}

/** The arrow and size of a change, in neutral ink: going up or down is neither good nor bad here. */
function Variazione({ delta, stimato = false, unita, locale, t, esteso = false }) {
  const verso = direzione(delta);
  if (!verso) {
    return esteso ? <span className="text-[var(--testo-terziario)]">{t('statisticheComposizione.primaMisurazione')}</span> : null;
  }
  const Freccia = FRECCE[verso];
  const numero = `${stimato ? '≈ ' : ''}${delta > 0 ? '+' : delta < 0 ? '−' : ''}${formattaValoreMisura(Math.abs(delta), locale)}${unita ? ` ${unita}` : ''}`;
  return (
    <span className="inline-flex items-center gap-0.5 text-[var(--testo-secondario)] tabular-nums whitespace-nowrap">
      <Freccia size={13} aria-hidden="true" />
      <span className="sr-only">{t(`statisticheComposizione.verso.${verso}`)}</span>
      {verso === 'uguale' ? t('statisticheComposizione.invariato') : numero}
      {esteso && verso !== 'uguale' && <span className="text-[var(--testo-terziario)] ml-1">{t('statisticheComposizione.dallaPrecedente')}</span>}
    </span>
  );
}

function Suggerimento({ active, payload, unita, locale }) {
  if (!active || !payload?.length) return null;
  const punto = payload[0].payload;
  return (
    <div className="glass-card px-3 py-2 text-xs" style={{ border: '1px solid var(--bordo-light)' }}>
      <p className="font-semibold mb-0.5 text-[var(--testo-primario)]">{formattaGiorno(punto.giorno, locale)}</p>
      <p className="text-[var(--testo-primario)] font-bold">
        <Valore valore={punto.valore} unita={unita} stimato={punto.stimato} locale={locale} />
      </p>
    </div>
  );
}

/** The trend of one value: one line, its points, no legend (the title names it). */
function Andamento({ punti, unita, colore = 'var(--accent)', locale, t }) {
  if (punti.length < 2) {
    return <p className="text-xs text-center text-[var(--testo-terziario)] py-3">{t('statisticheComposizione.unSoloPunto')}</p>;
  }
  const dati = punti.map(p => ({ ...p, etichetta: formattaGiorno(p.giorno, locale, DATA_BREVE) }));
  return (
    <ResponsiveContainer width="100%" height={160}>
      <LineChart data={dati} margin={{ top: 8, right: 10, left: -4, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--griglia)" />
        <XAxis dataKey="etichetta" tick={{ fontSize: 10, fill: 'var(--testo-terziario)' }} axisLine={false} tickLine={false} minTickGap={14} />
        <YAxis tick={{ fontSize: 10, fill: 'var(--testo-terziario)' }} axisLine={false} tickLine={false} width={44}
               domain={['auto', 'auto']} tickFormatter={v => formattaValoreMisura(v, locale)} />
        <Tooltip content={<Suggerimento unita={unita} locale={locale} />} cursor={{ stroke: 'var(--cursore-grafico)' }} />
        <Line type="linear" dataKey="valore" stroke={colore} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
              dot={{ r: 4, fill: colore, stroke: 'var(--bg-secondario)', strokeWidth: 2 }}
              activeDot={{ r: 6, fill: colore, stroke: 'var(--bg-secondario)', strokeWidth: 2 }}
              isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** What opens when a part of the ring is tapped: its value, the change and its trend. */
function DettaglioSpicchio({ spicchio, locale, t, onChiudi }) {
  return (
    <div className="rounded-[var(--raggio-md)] border border-[var(--bordo)] bg-[var(--bg-terziario)] p-3 flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wider text-[var(--testo-terziario)] flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: spicchio.colore }} aria-hidden="true" />
            {t(spicchio.label)}
          </p>
          <p className="text-2xl font-bold leading-tight mt-1">
            <Valore valore={spicchio.attuale} unita="kg" stimato={spicchio.stimato} locale={locale} />
          </p>
          <p className="text-xs mt-0.5">
            <Variazione delta={spicchio.delta} stimato={spicchio.deltaStimato} unita="kg" locale={locale} t={t} esteso />
          </p>
        </div>
        <button type="button" onClick={onChiudi} aria-label={t('statisticheComposizione.chiudi')}
                className="p-1 rounded-full text-[var(--testo-terziario)] hover:text-[var(--testo-primario)] transition-colors">
          <X size={16} />
        </button>
      </div>
      <Andamento punti={spicchio.punti} unita="kg" colore={spicchio.colore} locale={locale} t={t} />
    </div>
  );
}

/**
 * @param {object} p
 * @param {Array|null|undefined} p.serie - response of /statistiche/composizione: undefined while
 *   loading, null if it failed
 */
export default function SezioneComposizione({ serie }) {
  const { t, lingua } = useLingua();
  const locale = localeCorrente(lingua);
  // What is open: the part of the ring ('spicchio:<id>') or the row of a value ('valore:<k>'), one at a time
  const [aperto, setAperto] = useState(null);
  const alterna = (id) => setAperto(prec => (prec === id ? null : id));

  const ring = useMemo(() => anello(serie), [serie]);
  const righe = useMemo(() => righeBilancia(serie), [serie]);
  const ultimoGiorno = serie?.at(-1)?.giorno;
  const spicchioAperto = ring?.spicchi.find(s => aperto === `spicchio:${s.id}`);
  const ciSonoStime = ring?.spicchi.some(s => s.stimato);

  return (
    <SezioneCollassabile
      chiave="statistiche-composizione"
      titolo={t('statisticheComposizione.titolo')}
      Icona={Scale}
      // On the phone the title needs the room: the date is under the weight in the ring
      azione={ultimoGiorno && <span className="hidden sm:inline text-xs text-[var(--testo-terziario)] whitespace-nowrap">{formattaGiorno(ultimoGiorno, locale)}</span>}
    >
      <div className="p-card-inner pt-4 flex flex-col gap-4">
        {serie === undefined ? (
          <div className="flex justify-center py-8">
            <div className="w-8 h-8 border-3 border-[var(--bg-terziario)] border-t-[var(--accent)] rounded-full anima-ruota" />
          </div>
        ) : !serie ? (
          <p className="text-sm text-[var(--testo-terziario)] text-center py-6">{t('statisticheComposizione.erroreDati')}</p>
        ) : !righe.length ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="text-sm text-[var(--testo-secondario)]">{t('statisticheComposizione.vuoto')}</p>
            <Link to="/composizione" className="btn-primario inline-flex items-center gap-2 text-sm">
              <Plus size={16} /> {t('statisticheComposizione.inserisci')}
            </Link>
          </div>
        ) : (
          <>
            {ring && (
              <>
                <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
                  {/* The ring: the parts of the latest reading, the weight in the centre */}
                  <div className="relative w-[200px] h-[200px] shrink-0" role="img"
                       aria-label={t('statisticheComposizione.ariaAnello', { data: formattaGiorno(ring.giorno, locale) })}>
                    <PieChart width={200} height={200}>
                      <Pie data={ring.spicchi} dataKey="attuale" nameKey="id" cx="50%" cy="50%"
                           innerRadius={68} outerRadius={94} startAngle={90} endAngle={-270}
                           stroke="var(--bg-secondario)" strokeWidth={2} isAnimationActive={false}
                           onClick={(_, i) => alterna(`spicchio:${ring.spicchi[i].id}`)} className="cursor-pointer">
                        {ring.spicchi.map(s => (
                          <Cell key={s.id} fill={s.colore}
                                fillOpacity={spicchioAperto && spicchioAperto.id !== s.id ? 0.35 : 1} />
                        ))}
                      </Pie>
                    </PieChart>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      {ring.peso != null && (
                        <>
                          <span className="text-[11px] uppercase tracking-wider text-[var(--testo-terziario)]">{t('statisticheComposizione.peso')}</span>
                          <span className="text-3xl font-bold leading-none tabular-nums">{formattaValoreMisura(ring.peso, locale)}</span>
                          <span className="text-xs text-[var(--testo-terziario)]">kg</span>
                        </>
                      )}
                      {/* The day of the ring, which can be older than the latest weigh-in */}
                      <span className="text-[11px] text-[var(--testo-terziario)] mt-1.5">{formattaGiorno(ring.giorno, locale)}</span>
                    </div>
                  </div>

                  {/* Legend: name, kg and change of each part; it opens the same detail as the ring */}
                  <ul className="w-full flex flex-col gap-1">
                    {ring.spicchi.map(s => {
                      const id = `spicchio:${s.id}`;
                      return (
                        <li key={s.id}>
                          <button type="button" onClick={() => alterna(id)} aria-expanded={aperto === id}
                                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--raggio-sm)] text-left transition-colors ${aperto === id ? 'bg-[var(--bg-terziario)]' : 'hover:bg-[var(--velo)]'}`}>
                            <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: s.colore }} aria-hidden="true" />
                            <span className="text-sm flex-1 min-w-0 truncate">{t(s.label)}</span>
                            <span className="text-sm font-bold"><Valore valore={s.attuale} unita="kg" stimato={s.stimato} locale={locale} /></span>
                            <span className="text-xs w-16 text-right"><Variazione delta={s.delta} stimato={s.deltaStimato} unita="" locale={locale} t={t} /></span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {spicchioAperto
                  ? <DettaglioSpicchio spicchio={spicchioAperto} locale={locale} t={t} onChiudi={() => setAperto(null)} />
                  : <p className="text-xs text-center text-[var(--testo-terziario)]">{t('statisticheComposizione.tocca')}</p>}
              </>
            )}

            {/* Every scale value, with the change from the previous measurement */}
            <div>
              <h4 className="text-xs uppercase tracking-wider text-[var(--testo-terziario)] mb-1.5">{t('statisticheComposizione.valori')}</h4>
              <ul className="flex flex-col divide-y divide-[var(--bordo-light)]">
                {righe.map(r => {
                  const id = `valore:${r.k}`;
                  const unita = unitaDi(r, t);
                  return (
                    <li key={r.k}>
                      <button type="button" onClick={() => alterna(id)} aria-expanded={aperto === id}
                              className="w-full flex items-center gap-3 py-2.5 text-left hover:bg-[var(--velo)] transition-colors rounded-[var(--raggio-sm)] px-1">
                        <span className="text-sm flex-1 min-w-0">
                          {t(r.label)}
                          {/* A value the latest measurement did not give: say how old it is */}
                          {r.giorno !== ultimoGiorno && (
                            <span className="block text-[11px] text-[var(--testo-terziario)]">{formattaGiorno(r.giorno, locale)}</span>
                          )}
                        </span>
                        <span className="text-sm font-semibold"><Valore valore={r.attuale} unita={unita} locale={locale} /></span>
                        <span className="text-xs w-20 text-right"><Variazione delta={r.delta} unita="" locale={locale} t={t} /></span>
                        <ChevronDown size={14} aria-hidden="true"
                                     className={`shrink-0 text-[var(--testo-terziario)] transition-transform ${aperto === id ? 'rotate-180' : ''}`} />
                      </button>
                      {aperto === id && (
                        <div className="pb-3 px-1">
                          <p className="text-xs mb-1">
                            <Variazione delta={r.delta} unita={unita} locale={locale} t={t} esteso />
                            <span className="text-[var(--testo-terziario)]"> · {formattaGiorno(r.giorno, locale)}</span>
                          </p>
                          <Andamento punti={r.punti} unita={unita} locale={locale} t={t} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            {ciSonoStime && (
              <p className="text-[11px] text-[var(--testo-terziario)]">{t('statisticheComposizione.notaStima')}</p>
            )}
          </>
        )}
      </div>
    </SezioneCollassabile>
  );
}
