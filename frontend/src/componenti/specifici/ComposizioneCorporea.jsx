// ============================================
// GymMaster — Body composition & circumferences (with history)
// Reusable: owner mode or personal-trainer-for-client mode.
// ============================================

import { useState, useEffect, useMemo, useCallback } from 'react';
import { api } from '../../config/api.js';
import { motion, AnimatePresence } from 'framer-motion';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from 'recharts';
import { Plus, Trash2, TrendingUp, TrendingDown, ChevronDown, Ruler } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';
import { localeCorrente } from '../../i18n/index.js';
import {
  CAMPI_BILANCIA,
  CAMPI_CIRCONFERENZE,
  FORM_MISURAZIONE_VUOTO,
  calcolaDelta,
  formattaValoreMisura,
  metricheDisponibili,
  datiGrafico,
  ultimiDueValori,
  riepilogoCirconferenze,
  riassuntoStorico
} from '../../utils/misurazioni.js';
import ObiettivoPeso from './ObiettivoPeso.jsx';

const CAMPO_PESO = CAMPI_BILANCIA[0];
const CAMPI_AVANZATI_BILANCIA = CAMPI_BILANCIA.slice(1);

function Delta({ attuale, precedente, invertito = false, neutro = false, locale = 'it-IT' }) {
  const d = calcolaDelta(attuale, precedente);
  if (d == null) return null;
  if (d === 0) return <span className="text-[10px] text-[var(--testo-terziario)]">=</span>;
  const positivo = d > 0;
  // "invertito": for weight/fat a drop is "good" (green); "neutro": circumferences always use secondary text
  const classeColore = neutro
    ? 'text-[var(--testo-secondario)]'
    : (invertito ? !positivo : positivo)
      ? 'text-[var(--successo)]'
      : 'text-[var(--pericolo)]';
  return (
    <span className={`text-[10px] font-semibold flex items-center gap-0.5 ${classeColore}`}>
      {positivo ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
      {positivo ? '+' : ''}{formattaValoreMisura(d, locale)}
    </span>
  );
}

function SuggerimentoGrafico({ active, payload, metrica, locale, t }) {
  if (!active || !payload?.length || !metrica) return null;
  const punto = payload[0].payload;
  return (
    <div className="glass-card px-3 py-2 text-xs" style={{ border: '1px solid var(--bordo-light)' }}>
      <p className="font-semibold mb-0.5 text-[var(--testo-primario)]">{punto.dataEstesa}</p>
      <p className="text-[var(--testo-secondario)]">
        {t(metrica.label)}:{' '}
        <strong className="text-[var(--testo-primario)]">
          {formattaValoreMisura(punto.valore, locale)} {metrica.unita}
        </strong>
      </p>
    </div>
  );
}

/**
 * `obiettivo` ({ pesoObiettivoKg, ritmoSettimanaleKg, pesoKg }) is the weight goal;
 * `onSalvaObiettivo` lets the owner change it.
 */
export default function ComposizioneCorporea({ clienteId = null, altezzaCm = null, modificabile = true, obiettivo = null, onSalvaObiettivo }) {
  const { t, lingua } = useLingua();
  const locale = localeCorrente(lingua);
  const base = clienteId ? `/misurazioni/cliente/${clienteId}` : '/misurazioni';
  const [lista, setLista] = useState(null);
  const [mostraForm, setMostraForm] = useState(false);
  const [mostraCirconferenze, setMostraCirconferenze] = useState(false);
  const [mostraAvanzate, setMostraAvanzate] = useState(false);
  const [form, setForm] = useState(FORM_MISURAZIONE_VUOTO);
  const [salvando, setSalvando] = useState(false);
  const [metricaScelta, setMetricaScelta] = useState('peso');

  const carica = useCallback(() => api.get(base).then(r => setLista(r.dati || [])).catch(() => setLista([])), [base]);
  useEffect(() => { carica(); }, [carica]);

  // BMI: uses the saved one or computes it from weight + height
  const bmiCalcolato = useCallback((m) => {
    if (!m) return null;
    if (m.bmi != null) return m.bmi;
    if (m.peso != null && altezzaCm) return Math.round((m.peso / Math.pow(altezzaCm / 100, 2)) * 10) / 10;
    return null;
  }, [altezzaCm]);

  const pesoUlt = useMemo(() => ultimiDueValori(lista, 'peso'), [lista]);
  const bmiUlt = useMemo(() => ultimiDueValori(lista, bmiCalcolato), [lista, bmiCalcolato]);
  const grassoUlt = useMemo(() => ultimiDueValori(lista, 'grassoCorporeoPct'), [lista]);
  const muscoloUlt = useMemo(() => ultimiDueValori(lista, 'massaMuscolareKg'), [lista]);

  const circonferenze = useMemo(() => riepilogoCirconferenze(lista), [lista]);
  const metriche = useMemo(() => metricheDisponibili(lista), [lista]);
  const metricaAttiva = metriche.find(m => m.k === metricaScelta) || metriche[0] || null;
  const puntiGrafico = useMemo(
    () => (metricaAttiva ? datiGrafico(lista, metricaAttiva.k, locale) : []),
    [lista, metricaAttiva, locale]
  );

  const pesoObiettivo = obiettivo?.pesoObiettivoKg ?? null;
  const mostraObiettivo = metricaAttiva?.k === 'peso' && pesoObiettivo != null;

  const chiudiForm = () => {
    setMostraForm(false);
    setMostraCirconferenze(false);
    setMostraAvanzate(false);
    setForm(FORM_MISURAZIONE_VUOTO);
  };

  const salva = async () => {
    setSalvando(true);
    try {
      await api.post(base, form);
      chiudiForm();
      await carica();
    } catch (err) { alert(err.message); }
    finally { setSalvando(false); }
  };

  const elimina = async (id) => {
    if (!confirm(t('composizioneCorporea.eliminaConferma'))) return;
    try { await api.delete(`/misurazioni/${id}`); await carica(); } catch (err) { alert(err.message); }
  };

  const snapshot = [
    { label: t('composizioneCorporea.riepilogo.peso'), valore: pesoUlt.attuale, unita: 'kg', prev: pesoUlt.precedente, invertito: true, colore: 'var(--accent)' },
    { label: 'BMI', valore: bmiUlt.attuale, unita: '', prev: bmiUlt.precedente, invertito: true, colore: 'var(--accent-alt)' },
    { label: t('composizioneCorporea.riepilogo.grasso'), valore: grassoUlt.attuale, unita: '%', prev: grassoUlt.precedente, invertito: true, colore: 'var(--avviso)' },
    { label: t('composizioneCorporea.riepilogo.massaMuscolare'), valore: muscoloUlt.attuale, unita: 'kg', prev: muscoloUlt.precedente, invertito: false, colore: 'var(--successo)' },
  ];

  if (lista === null) {
    return <div className="flex justify-center py-8"><div className="w-8 h-8 border-2 border-[var(--bg-terziario)] border-t-[var(--accent)] rounded-full anima-ruota" /></div>;
  }

  return (
    <div className="w-full min-w-0 flex flex-col gap-4">
      {/* Snapshot of the current values */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {snapshot.map(s => (
          <div key={s.label} className="glass-card p-3 text-center min-w-0">
            <p className="text-[10px] text-[var(--testo-terziario)] uppercase tracking-wide">{s.label}</p>
            <p className="text-xl font-extrabold" style={{ color: s.colore }}>
              {s.valore != null ? formattaValoreMisura(s.valore, locale) : '—'}
              <span className="text-xs font-normal text-[var(--testo-terziario)]">{s.valore != null ? s.unita : ''}</span>
            </p>
            <div className="flex justify-center mt-0.5">
              <Delta attuale={s.valore} precedente={s.prev} invertito={s.invertito} locale={locale} />
            </div>
          </div>
        ))}
      </div>

      <ObiettivoPeso
        lista={lista}
        obiettivo={pesoObiettivo}
        scelto={obiettivo?.ritmoSettimanaleKg ?? null}
        pesoProfilo={obiettivo?.pesoKg ?? null}
        onSalva={onSalvaObiettivo}
      />

      {/* Compact circumferences summary */}
      {circonferenze.length > 0 && (
        <div className="flex flex-col gap-2 min-w-0">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--testo-terziario)] px-1 flex items-center gap-1.5">
            <Ruler size={13} /> {t('composizioneCorporea.circonferenzeTitolo')}
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
            {circonferenze.map(c => (
              <div key={c.k} className="glass-card p-2.5 text-center min-w-0">
                <p className="text-[10px] text-[var(--testo-terziario)] uppercase tracking-wide truncate">{t(c.label)}</p>
                <p className="text-base font-extrabold text-[var(--testo-primario)]">
                  {formattaValoreMisura(c.attuale, locale)}
                  <span className="text-xs font-normal text-[var(--testo-terziario)] ml-0.5">{c.unita}</span>
                </p>
                <div className="flex justify-center mt-0.5">
                  <Delta attuale={c.attuale} precedente={c.precedente} neutro locale={locale} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Multi-metric trend chart */}
      {metricaAttiva && puntiGrafico.length >= 2 && (
        <div className="glass-card p-card-inner min-w-0 overflow-hidden">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--testo-terziario)] mb-2">
            {t('composizioneCorporea.andamentoMetrica', { nome: t(metricaAttiva.label), unita: metricaAttiva.unita })}
          </p>
          <div
            className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1 mb-3"
            data-senza-gesto
            role="group"
            aria-label={t('composizioneCorporea.selettoreMetricaAria')}
          >
            {metriche.map(m => {
              const attiva = m.k === metricaAttiva.k;
              return (
                <button
                  key={m.k}
                  type="button"
                  onClick={() => setMetricaScelta(m.k)}
                  aria-pressed={attiva}
                  className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold transition-all border ${
                    attiva
                      ? 'bg-[var(--accent-dim)] border-[var(--accent-glow)] text-[var(--accent)]'
                      : 'bg-[var(--bg-terziario)] border-[var(--bordo)] text-[var(--testo-secondario)] hover:border-[var(--bordo-hover)]'
                  }`}
                >
                  {t(m.labelBreve)}
                </button>
              );
            })}
          </div>
          <ResponsiveContainer width="100%" height={170}>
            <AreaChart data={puntiGrafico} margin={{ top: 6, right: 8, left: -4, bottom: 0 }}>
              <defs>
                <linearGradient id={`grad-${metricaAttiva.k}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={metricaAttiva.colore} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={metricaAttiva.colore} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--griglia)" />
              <XAxis dataKey="data" tick={{ fontSize: 10, fill: 'var(--testo-terziario)' }} axisLine={false} tickLine={false} minTickGap={14} />
              <YAxis
                tick={{ fontSize: 10, fill: 'var(--testo-terziario)' }}
                axisLine={false}
                tickLine={false}
                width={44}
                domain={['auto', 'auto']}
                tickFormatter={v => formattaValoreMisura(v, locale)}
              />
              <Tooltip content={<SuggerimentoGrafico metrica={metricaAttiva} locale={locale} t={t} />} cursor={{ stroke: 'var(--cursore-grafico)' }} />
              {mostraObiettivo && (
                <ReferenceLine
                  y={pesoObiettivo}
                  ifOverflow="extendDomain"
                  stroke="var(--successo)"
                  strokeDasharray="6 4"
                  strokeWidth={1.5}
                  label={{
                    value: t('pesoObiettivo.linea', { peso: formattaValoreMisura(pesoObiettivo, locale) }),
                    position: 'insideBottomRight', fontSize: 10, fontWeight: 600, fill: 'var(--successo)'
                  }}
                />
              )}
              <Area
                type="monotone"
                dataKey="valore"
                name={t(metricaAttiva.label)}
                stroke={metricaAttiva.colore}
                strokeWidth={2}
                fill={`url(#grad-${metricaAttiva.k})`}
                dot={{ r: 3, fill: metricaAttiva.colore, strokeWidth: 0 }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Add measurement */}
      {modificabile && (
        <div className="glass-card p-card-inner min-w-0">
          {!mostraForm ? (
            <button type="button" onClick={() => setMostraForm(true)} className="btn-primario w-full flex items-center justify-center gap-2">
              <Plus size={18} /> {t('composizioneCorporea.nuovaMisurazione')}
            </button>
          ) : (
            <div className="flex flex-col gap-3 min-w-0">
              <div className="min-w-0">
                <label className="block text-xs text-[var(--testo-terziario)] mb-1">
                  {t('composizioneCorporea.campoConUnita', { nome: t(CAMPO_PESO.label), unita: CAMPO_PESO.unita })}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={form.peso}
                  onChange={e => setForm(f => ({ ...f, peso: e.target.value }))}
                  className="campo-input"
                  placeholder="75.0"
                  autoFocus
                />
              </div>

              <button
                type="button"
                onClick={() => setMostraCirconferenze(c => !c)}
                aria-expanded={mostraCirconferenze}
                className="flex items-center gap-1.5 text-sm text-[var(--accent)] font-semibold self-start"
              >
                <Ruler size={15} />
                <span>{t('composizioneCorporea.sezioneCirconferenze')}</span>
                <ChevronDown size={16} className={`transition-transform ${mostraCirconferenze ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {mostraCirconferenze && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      {CAMPI_CIRCONFERENZE.map(c => (
                        <div key={c.k} className="min-w-0">
                          <label className="block text-[10px] text-[var(--testo-terziario)] mb-1 truncate">
                            {t('composizioneCorporea.campoConUnita', { nome: t(c.label), unita: c.unita })}
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            step={c.step}
                            min="0"
                            max="300"
                            value={form[c.k]}
                            onChange={e => setForm(f => ({ ...f, [c.k]: e.target.value }))}
                            className="campo-input text-sm"
                          />
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <button
                type="button"
                onClick={() => setMostraAvanzate(a => !a)}
                aria-expanded={mostraAvanzate}
                className="flex items-center gap-1 text-sm text-[var(--accent)] font-semibold self-start"
              >
                <ChevronDown size={16} className={`transition-transform ${mostraAvanzate ? 'rotate-180' : ''}`} /> {t('composizioneCorporea.infoAvanzate')}
              </button>

              <AnimatePresence>
                {mostraAvanzate && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      {CAMPI_AVANZATI_BILANCIA.map(c => (
                        <div key={c.k} className="min-w-0">
                          <label className="block text-[10px] text-[var(--testo-terziario)] mb-1 truncate">
                            {t('composizioneCorporea.campoConUnita', { nome: t(c.label), unita: c.unitaChiave ? t(c.unitaChiave) : c.unita })}
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            step={c.step}
                            value={form[c.k]}
                            onChange={e => setForm(f => ({ ...f, [c.k]: e.target.value }))}
                            className="campo-input text-sm"
                          />
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex gap-2">
                <button type="button" onClick={chiudiForm} className="btn-secondario flex-1">{t('comune.annulla')}</button>
                <button
                  type="button"
                  onClick={salva}
                  disabled={salvando || !Object.values(form).some(v => String(v).trim() !== '')}
                  className="btn-primario flex-1 disabled:opacity-50"
                >
                  {salvando ? t('comune.salvataggio') : t('comune.salva')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* History */}
      <div className="glass-card overflow-hidden">
        <div className="p-card-inner border-b border-[var(--bordo-light)]">
          <h4 className="font-bold flex items-center gap-2">{t('composizioneCorporea.storico')}</h4>
        </div>
        {lista.length === 0 ? (
          <p className="p-card-inner text-center text-sm text-[var(--testo-terziario)]">{t('composizioneCorporea.nessunaMisurazione')}</p>
        ) : (
          <div className="divide-y divide-[var(--bordo-light)]">
            {lista.map(m => {
              const riepilogoRiga = riassuntoStorico(m, { t, bmi: bmiCalcolato(m), locale });
              return (
                <div key={m.id} className="px-card-inner py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold">
                      {new Date(m.data).toLocaleDateString(locale, { day: '2-digit', month: 'long', year: 'numeric' })}
                    </p>
                    <p className="text-xs text-[var(--testo-terziario)] break-words">
                      {riepilogoRiga || t('composizioneCorporea.voce.nessunValore')}
                      {m.inseritaDaPTId && ` · ${t('composizioneCorporea.voce.dalPT')}`}
                    </p>
                  </div>
                  {modificabile && !clienteId && (
                    <button
                      type="button"
                      onClick={() => elimina(m.id)}
                      className="text-[var(--testo-terziario)] hover:text-[var(--pericolo)] shrink-0 p-1"
                      title={t('comune.elimina')}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
