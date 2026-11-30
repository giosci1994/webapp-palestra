// ============================================
// GymMaster — Progress of an exercise
// The load over time, with the estimated max and the real maxes
// ============================================
//
// It opens from the exercise's card in the Corpo (body) section and only then
// loads the data. The estimated max makes days with different reps comparable
// (60 kg x 3 and 50 kg x 10): it is dashed because it is an estimate.

import { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { api } from '../../config/api.js';
import { useLingua } from '../../hooks/useLingua.js';
import Testo from '../../i18n/Testo.jsx';
import { localeCorrente } from '../../i18n/index.js';
import { nomeEsercizio } from '../../utils/formattatori.js';
import { supportaCaricoConSegno, formattaCarico, formattaCaricoAsse, modoProgressione } from '../../utils/carico.js';

const COLORI = {
  carico: 'var(--accent)',
  riserva: 'var(--accent-alt)',
  stimato: 'var(--grafico-stimato)', // light step of the same hue (index.css)
  massimale: 'var(--avviso)',       // like the trophy next to the max
  superficie: 'var(--vetro)',       // ring around the dots, on the card background
};

const dataBreve = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(localeCorrente(), { day: 'numeric', month: 'short' });

export function Suggerimento({ active, payload, modo, tipoCarico = 'NORMALE', t }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  const componenti = { b: <strong className="text-[var(--testo-primario)]" /> };
  return (
    <div className="glass-card px-3 py-2 text-xs" style={{ border: '1px solid var(--bordo)' }}>
      <p className="font-semibold mb-1 text-[var(--testo-primario)]">{dataBreve(p.data)}</p>
      {modo === 'peso' && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.serieMigliore" valori={{ valore: `${formattaCarico(p.peso, tipoCarico, t)} × ${p.rip}` }} componenti={componenti} /></p>}
      {modo === 'peso' && p.stimato != null && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.massimaleStimatoValore" valori={{ valore: `≈ ${formattaCarico(p.stimato, tipoCarico, t)}` }} componenti={componenti} /></p>}
      {modo === 'peso' && p.massimale != null && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.massimaleValore" valori={{ valore: formattaCarico(p.massimale, tipoCarico, t) }} componenti={componenti} /></p>}
      {modo === 'rip' && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.ripetizioni" valori={{ valore: p.rip }} componenti={componenti} /></p>}
      {modo === 'minuti' && <p className="text-[var(--testo-secondario)]"><Testo t="progressioneEsercizio.durata" valori={{ valore: `${p.minuti} min` }} componenti={componenti} /></p>}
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
  const [punti, setPunti] = useState(null);
  const [tipoCarico, setTipoCarico] = useState('NORMALE');
  const [errore, setErrore] = useState(false);

  useEffect(() => {
    let annullato = false;
    api.get(`/statistiche/progressione/${esercizioId}`)
      .then(r => {
        if (annullato) return;
        setPunti(r.dati || []);
        setTipoCarico(r.tipoCarico || 'NORMALE');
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
  const modo = modoProgressione(punti, tipoCarico);
  const campo = modo === 'peso' ? 'peso' : modo;
  const conStima = modo === 'peso' && punti.some(p => p.stimato != null);
  const conMassimali = modo === 'peso' && punti.some(p => p.massimale != null);
  const conRiserva = punti.some(p => p.comeRiserva);
  const attraversaZero = conSegno && modo === 'peso' && punti.some(p => p.peso < 0) && punti.some(p => p.peso >= 0);
  const unita = modo === 'peso' ? 'kg' : modo === 'minuti' ? 'min' : t('progressioneEsercizio.unitaRip');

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
      {/* Legend: with more than one series, identity does not rely on color alone */}
      {(conStima || conMassimali || conRiserva) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--testo-secondario)] mb-2">
          <Chiave colore={COLORI.carico}>{t('progressioneEsercizio.carico')}</Chiave>
          {conRiserva && <Chiave colore={COLORI.riserva} rombo>{t('progressioneEsercizio.riserva')}</Chiave>}
          {conStima && <Chiave colore={COLORI.stimato} tratteggio>{t('progressioneEsercizio.massimaleStimato')}</Chiave>}
          {conMassimali && <Chiave colore={COLORI.massimale} punto>{t('progressioneEsercizio.massimale')}</Chiave>}
        </div>
      )}
      <ResponsiveContainer width="100%" height={170}>
        <LineChart data={punti} margin={{ top: 8, right: 8, bottom: 0, left: conSegno && modo === 'peso' ? -2 : -8 }}>
          <CartesianGrid vertical={false} stroke="var(--griglia)" />
          <XAxis dataKey="data" tickFormatter={dataBreve} tick={{ fontSize: 10, fill: 'var(--testo-terziario)' }}
                 axisLine={false} tickLine={false} minTickGap={16} />
          <YAxis tick={{ fontSize: 10, fill: 'var(--testo-terziario)' }} axisLine={false} tickLine={false}
                 width={conSegno && modo === 'peso' ? 58 : 52} domain={['auto', 'auto']} allowDecimals={false}
                 tickFormatter={v => (modo === 'peso' ? formattaCaricoAsse(v, tipoCarico) : `${v} ${unita}`)} />
          {attraversaZero && (
            <ReferenceLine y={0} stroke="var(--bordo-light)" strokeDasharray="3 3" />
          )}
          <Tooltip content={<Suggerimento modo={modo} tipoCarico={tipoCarico} t={t} />} cursor={{ stroke: 'var(--cursore-grafico)' }} />
          <Line type="linear" dataKey={campo} name={t('progressioneEsercizio.carico')} stroke={COLORI.carico} strokeWidth={2}
                dot={puntoCarico(4, 5.5)} activeDot={puntoCarico(5, 6.5)} isAnimationActive={false} />
          {conStima && (
            <Line type="linear" dataKey="stimato" name={t('progressioneEsercizio.massimaleStimato')} stroke={COLORI.stimato} strokeWidth={2}
                  strokeDasharray="4 3" dot={false} activeDot={false} connectNulls isAnimationActive={false} />
          )}
          {conMassimali && (
            <Line dataKey="massimale" name={t('progressioneEsercizio.massimale')} stroke="none" dot={{ ...anello(COLORI.massimale), r: 5 }}
                  activeDot={false} isAnimationActive={false} />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
