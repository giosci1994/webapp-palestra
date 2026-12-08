// ============================================
// GymMaster — Progress of an exercise
// The load over time, with the estimated max and the real maxes
// ============================================
//
// It opens from the exercise's card in the Corpo (body) section and only then
// loads the data. The estimated max makes days with different reps comparable
// (60 kg x 3 and 50 kg x 10): it is dashed because it is an estimate.
// With at least two weigh-ins or effort sessions, switches off by default lay
// bodyweight or mean effort over the load. They share the right axis, so only
// one of the two overlays can be active at a time.

import { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { api } from '../../config/api.js';
import { useLingua } from '../../hooks/useLingua.js';
import { useAuth } from '../../contesti/AuthContesto.jsx';
import Testo from '../../i18n/Testo.jsx';
import { localeCorrente } from '../../i18n/index.js';
import { nomeEsercizio, formattaNumero } from '../../utils/formattatori.js';
import { puoMostrareSforzo, unisciConPesoCorporeo } from '../../utils/graficoProgressione.js';
import { formattaMediaSforzo, scalaDi, sforzoInScala } from '../../utils/sforzo.js';
import { supportaCaricoConSegno, formattaCarico, formattaCaricoAsse, modoProgressione } from '../../utils/carico.js';
import { formattaSecondi, zavorraDi } from '../../utils/serieATempo.js';

const COLORI = {
  carico: 'var(--accent)',
  riserva: 'var(--accent-alt)',
  stimato: 'var(--grafico-stimato)', // light step of the same hue (index.css)
  massimale: 'var(--avviso)',       // like the trophy next to the max
  superficie: 'var(--vetro)',       // ring around the dots, on the card background
  pesoCorporeo: 'var(--successo)',
  sforzo: 'var(--accent-alt)',
};

const dataBreve = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(localeCorrente(), { day: 'numeric', month: 'short' });

export function Suggerimento({ active, payload, modo, tipoCarico = 'NORMALE', t, scalaSforzo = 'rpe', mostraSforzo = false }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  const componenti = { b: <strong className="text-[var(--testo-primario)]" /> };
  // A day with only the weigh-in has no set to show
  const allenamento = p.rip != null || p.minuti != null || p.secondi != null;
  return (
    <div className="glass-card px-3 py-2 text-xs" style={{ border: '1px solid var(--bordo)' }}>
      <p className="font-semibold mb-1 text-[var(--testo-primario)]">{dataBreve(p.data)}</p>
      {allenamento && <>
      {modo === 'peso' && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.serieMigliore" valori={{ valore: `${formattaCarico(p.peso, tipoCarico, t)} × ${p.rip}` }} componenti={componenti} /></p>}
      {modo === 'peso' && p.stimato != null && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.massimaleStimatoValore" valori={{ valore: `≈ ${formattaCarico(p.stimato, tipoCarico, t)}` }} componenti={componenti} /></p>}
      {modo === 'peso' && p.massimale != null && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.massimaleValore" valori={{ valore: formattaCarico(p.massimale, tipoCarico, t) }} componenti={componenti} /></p>}
      {modo === 'rip' && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.ripetizioni" valori={{ valore: p.rip }} componenti={componenti} /></p>}
      {modo === 'secondi' && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.tempoTenuto" valori={{ valore: [formattaSecondi(p.secondi), zavorraDi(p.peso)].filter(Boolean).join(' · ') }} componenti={componenti} /></p>}
      {modo === 'minuti' && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.durata" valori={{ valore: `${p.minuti} min` }} componenti={componenti} /></p>}
      </>}
      {p.pesoCorporeo != null && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.pesoCorporeoValore" valori={{ valore: `${formattaNumero(p.pesoCorporeo)} kg` }} componenti={componenti} /></p>}
      {mostraSforzo && p.rpeMedio != null && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.sforzoMedioValore" valori={{ valore: formattaMediaSforzo(p.rpeMedio, scalaSforzo) }} componenti={componenti} /></p>}
      {p.comeRiserva && (
        <p className="text-[11px] font-medium mt-1" style={{ color: COLORI.riserva }}>
          {p.esercizioPrevisto && t
            ? t('progressioneEsercizio.comeRiservaConNome', { nome: nomeEsercizio(p.esercizioPrevisto) })
            : t?.('progressioneEsercizio.comeRiserva')}
        </p>
      )}
    </div>
  );
}

function Chiave({ colore, tratteggio, punto, rombo, children }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {rombo
        ? <svg width="10" height="10" aria-hidden="true"><polygon points="5,0 10,5 5,10 0,5" fill={colore} /></svg>
        : punto
          ? <span className="w-2.5 h-2.5 rounded-full" style={{ background: colore }} />
          : <svg width="16" height="4" aria-hidden="true"><line x1="0" y1="2" x2="16" y2="2" stroke={colore} strokeWidth="2" strokeDasharray={tratteggio ? '3 2' : undefined} /></svg>}
      {children}
    </span>
  );
}

export default function ProgressioneEsercizio({ esercizioId }) {
  const { t } = useLingua();
  const { utente } = useAuth();
  const scalaSforzo = scalaDi(utente);
  const [punti, setPunti] = useState(null);
  const [tipoCarico, setTipoCarico] = useState('NORMALE');
  const [aTempo, setATempo] = useState(false);
  const [pesate, setPesate] = useState([]);
  const [conPesoCorporeo, setConPesoCorporeo] = useState(false);
  const [conSforzo, setConSforzo] = useState(false);
  const [errore, setErrore] = useState(false);

  useEffect(() => {
    let annullato = false;
    api.get(`/statistiche/progressione/${esercizioId}`)
      .then(r => {
        if (annullato) return;
        setPunti(r.dati || []);
        setTipoCarico(r.tipoCarico || 'NORMALE');
        setATempo(Boolean(r.aTempo));
        setPesate(r.pesoCorporeo || []);
      })
      .catch(() => { if (!annullato) setErrore(true); });
    return () => { annullato = true; };
  }, [esercizioId]);

  if (errore) return <p className="text-xs text-[var(--testo-terziario)] py-3">{t('progressioneEsercizio.erroreCaricamento')}</p>;
  if (!punti) return <p className="text-xs text-[var(--testo-terziario)] py-3">{t('progressioneEsercizio.caricamento')}</p>;
  if (punti.length < 2) {
    return <p className="text-xs text-[var(--testo-terziario)] py-3">{t('progressioneEsercizio.serveAltroAllenamento')}</p>;
  }

  // What to measure: the weight if there is one (including signed loads), otherwise cardio minutes or reps
  const conSegno = supportaCaricoConSegno(tipoCarico);
  const modo = modoProgressione(punti, tipoCarico, aTempo);
  const campo = modo === 'peso' ? 'peso' : modo;
  const conStima = modo === 'peso' && punti.some(p => p.stimato != null);
  const conMassimali = modo === 'peso' && punti.some(p => p.massimale != null);
  const conRiserva = punti.some(p => p.comeRiserva);
  const attraversaZero = conSegno && modo === 'peso' && punti.some(p => p.peso < 0) && punti.some(p => p.peso >= 0);
  const unita = modo === 'peso' ? 'kg' : modo === 'minuti' ? 'min' : modo === 'secondi' ? 's' : t('progressioneEsercizio.unitaRip');
  // The two overlays share the right axis: effort takes precedence if both are on.
  const puoPesoCorporeo = pesate.length >= 2;
  const puoSforzo = puoMostrareSforzo(punti);
  const mostraSforzo = puoSforzo && conSforzo;
  const mostraPeso = puoPesoCorporeo && conPesoCorporeo && !mostraSforzo;
  const puntiConSforzo = punti.map(p => ({ ...p, sforzo: sforzoInScala(p.rpeMedio, scalaSforzo) }));
  const datiGrafico = mostraPeso ? unisciConPesoCorporeo(puntiConSforzo, pesate) : puntiConSforzo;

  const anello = (colore) => ({ r: 4, fill: colore, stroke: COLORI.superficie, strokeWidth: 2 });
  const puntoCarico = (raggioNormale, raggioRombo) => ({ cx, cy, payload, index }) => {
    if (cx == null || cy == null) return null;
    if (payload?.comeRiserva) {
      const puntiRombo = `${cx},${cy - raggioRombo} ${cx + raggioRombo},${cy} ${cx},${cy + raggioRombo} ${cx - raggioRombo},${cy}`;
      return (
        <polygon
          key={`dot-r-${index}`}
          points={puntiRombo}
          fill={COLORI.riserva}
          stroke={COLORI.superficie}
          strokeWidth={2}
        />
      );
    }
    return (
      <circle
        key={`dot-${index}`}
        cx={cx}
        cy={cy}
        r={raggioNormale}
        fill={COLORI.carico}
        stroke={COLORI.superficie}
        strokeWidth={2}
      />
    );
  };

  return (
    <div className="pt-2">
      {(puoPesoCorporeo || puoSforzo) && (
        <div className="flex flex-wrap justify-end gap-2 mb-2">
          {puoPesoCorporeo && (
            <button
              type="button"
              onClick={() => { setConPesoCorporeo(v => !v); setConSforzo(false); }}
              aria-pressed={mostraPeso}
              className={`text-[11px] px-2.5 py-0.5 rounded-full border transition-colors ${mostraPeso ? 'border-[var(--successo)] bg-[var(--successo-dim)] text-[var(--testo-primario)]' : 'border-[var(--bordo)] text-[var(--testo-secondario)] hover:border-[var(--successo)]'}`}
            >
              {t('progressioneEsercizio.pesoCorporeo')}
            </button>
          )}
          {puoSforzo && (
            <button
              type="button"
              onClick={() => { setConSforzo(v => !v); setConPesoCorporeo(false); }}
              aria-pressed={mostraSforzo}
              className={`text-[11px] px-2.5 py-0.5 rounded-full border transition-colors ${mostraSforzo ? 'border-[var(--accent-alt)] bg-[var(--accent-dim)] text-[var(--testo-primario)]' : 'border-[var(--bordo)] text-[var(--testo-secondario)] hover:border-[var(--accent-alt)]'}`}
            >
              {t('progressioneEsercizio.sforzoScala', { scala: scalaSforzo.toUpperCase() })}
            </button>
          )}
        </div>
      )}
      {/* Legend: with more than one series, identity does not rely on color alone */}
      {(conStima || conMassimali || conRiserva || mostraPeso || mostraSforzo) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--testo-secondario)] mb-2">
          <Chiave colore={COLORI.carico}>{t('progressioneEsercizio.carico')}</Chiave>
          {conRiserva && <Chiave colore={COLORI.riserva} rombo>{t('progressioneEsercizio.riserva')}</Chiave>}
          {conStima && <Chiave colore={COLORI.stimato} tratteggio>{t('progressioneEsercizio.massimaleStimato')}</Chiave>}
          {conMassimali && <Chiave colore={COLORI.massimale} punto>{t('progressioneEsercizio.massimale')}</Chiave>}
          {mostraPeso && <Chiave colore={COLORI.pesoCorporeo} tratteggio>{t('progressioneEsercizio.pesoCorporeo')}</Chiave>}
          {mostraSforzo && <Chiave colore={COLORI.sforzo}>{t('progressioneEsercizio.sforzoScala', { scala: scalaSforzo.toUpperCase() })}</Chiave>}
        </div>
      )}
      <ResponsiveContainer width="100%" height={170}>
        <LineChart data={datiGrafico} margin={{ top: 8, right: (mostraPeso || mostraSforzo) ? 0 : 8, bottom: 0, left: conSegno && modo === 'peso' ? -2 : -8 }}>
          <CartesianGrid vertical={false} stroke="var(--griglia)" />
          <XAxis dataKey="data" tickFormatter={dataBreve} tick={{ fontSize: 10, fill: 'var(--testo-terziario)' }}
                 axisLine={false} tickLine={false} minTickGap={16} />
          <YAxis yAxisId="carico" tick={{ fontSize: 10, fill: 'var(--testo-terziario)' }} axisLine={false} tickLine={false}
                 width={conSegno && modo === 'peso' ? 58 : 52} domain={['auto', 'auto']} allowDecimals={false}
                 tickFormatter={v => (modo === 'peso' ? formattaCaricoAsse(v, tipoCarico) : `${v} ${unita}`)} />
          {mostraPeso && (
            <YAxis yAxisId="pesoCorporeo" orientation="right" tick={{ fontSize: 10, fill: COLORI.pesoCorporeo }} axisLine={false}
                   tickLine={false} width={44} domain={['auto', 'auto']} allowDecimals={false} unit=" kg" />
          )}
          {mostraSforzo && (
            <YAxis yAxisId="sforzo" orientation="right" tick={{ fontSize: 10, fill: COLORI.sforzo }} axisLine={false}
                   tickLine={false} width={32} domain={scalaSforzo === 'rir' ? [0, 5] : [1, 10]} allowDecimals={false} />
          )}
          {attraversaZero && (
            <ReferenceLine yAxisId="carico" y={0} stroke="var(--bordo-light)" strokeDasharray="3 3" />
          )}
          <Tooltip content={<Suggerimento modo={modo} tipoCarico={tipoCarico} t={t} scalaSforzo={scalaSforzo} mostraSforzo={mostraSforzo} />} cursor={{ stroke: 'var(--cursore-grafico)' }} />
          <Line yAxisId="carico" type="linear" dataKey={campo} name={t('progressioneEsercizio.carico')} stroke={COLORI.carico} strokeWidth={2}
                dot={puntoCarico(4, 5.5)} activeDot={puntoCarico(5, 6.5)} connectNulls isAnimationActive={false} />
          {conStima && (
            <Line yAxisId="carico" type="linear" dataKey="stimato" name={t('progressioneEsercizio.massimaleStimato')} stroke={COLORI.stimato} strokeWidth={2}
                  strokeDasharray="4 3" dot={false} activeDot={false} connectNulls isAnimationActive={false} />
          )}
          {conMassimali && (
            <Line yAxisId="carico" dataKey="massimale" name={t('progressioneEsercizio.massimale')} stroke="none" dot={{ ...anello(COLORI.massimale), r: 5 }}
                  activeDot={false} isAnimationActive={false} />
          )}
          {mostraPeso && (
            <Line yAxisId="pesoCorporeo" type="linear" dataKey="pesoCorporeo" name={t('progressioneEsercizio.pesoCorporeo')}
                  stroke={COLORI.pesoCorporeo} strokeWidth={2} strokeDasharray="2 2" dot={{ r: 3, fill: COLORI.pesoCorporeo, stroke: 'none' }}
                  activeDot={false} connectNulls isAnimationActive={false} />
          )}
          {mostraSforzo && (
            <Line yAxisId="sforzo" type="linear" dataKey="sforzo" name={t('progressioneEsercizio.sforzoScala', { scala: scalaSforzo.toUpperCase() })}
                  stroke={COLORI.sforzo} strokeWidth={2} dot={{ r: 3.5, fill: COLORI.sforzo, stroke: 'none' }}
                  activeDot={{ r: 5, fill: COLORI.sforzo }} connectNulls isAnimationActive={false} />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
