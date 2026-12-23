// ============================================
// GymMaster — Before/after of two progress photos
// One over the other, with a line to drag between them
// ============================================

import { useEffect, useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';

/** A photo in full size; until it arrives, its small version */
export function FotoIntera({ foto, leggi, alt, className = '', style, onErrore }) {
  const [immagine, setImmagine] = useState(null);

  useEffect(() => {
    let annullato = false;
    leggi(foto.id)
      .then(src => { if (!annullato) setImmagine(src); })
      .catch(err => { if (!annullato) onErrore?.(err.message); });
    return () => { annullato = true; };
  }, [foto.id, leggi, onErrore]);

  return <img src={immagine ?? foto.miniatura} alt={alt} draggable={false} className={className} style={style} />;
}

const TASTI = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, Home: -100, End: 100 };

/**
 * @param {object} p
 * @param {{ id: number, data: string, miniatura: string }} p.prima
 * @param {{ id: number, data: string, miniatura: string }} p.dopo
 * @param {(id: number) => Promise<string>} p.leggi - the full-size image
 * @param {(data: string) => string} p.giorno - how a photo's day is written
 */
export default function ConfrontoFoto({ prima, dopo, leggi, giorno, onErrore }) {
  const { t } = useLingua();
  // How much of the "before" photo shows, from the left, in %
  const [posizione, setPosizione] = useState(50);
  const riquadro = useRef(null);

  const sposta = e => {
    const { left, width } = riquadro.current.getBoundingClientRect();
    setPosizione(Math.min(100, Math.max(0, ((e.clientX - left) / width) * 100)));
  };
  const suTasto = e => {
    if (!(e.key in TASTI)) return;
    e.preventDefault();
    setPosizione(p => Math.min(100, Math.max(0, p + TASTI[e.key])));
  };

  const etichetta = 'absolute bottom-2 px-2 py-1 rounded-lg bg-black/65 text-white text-[11px] font-semibold pointer-events-none';
  return (
    <div
      ref={riquadro}
      data-senza-gesto
      className="relative w-full aspect-[3/4] overflow-hidden rounded-2xl bg-black select-none touch-none cursor-ew-resize"
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); sposta(e); }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) sposta(e); }}
    >
      <FotoIntera foto={prima} leggi={leggi} onErrore={onErrore} alt={t('fotoProgressi.fotoDel', { data: giorno(prima.data) })}
        className="absolute inset-0 w-full h-full object-cover" />
      <FotoIntera foto={dopo} leggi={leggi} onErrore={onErrore} alt={t('fotoProgressi.fotoDel', { data: giorno(dopo.data) })}
        className="absolute inset-0 w-full h-full object-cover" style={{ clipPath: `inset(0 0 0 ${posizione}%)` }} />

      <span className={`${etichetta} left-2`}>{t('fotoProgressi.prima')} · {giorno(prima.data)}</span>
      <span className={`${etichetta} right-2`}>{t('fotoProgressi.dopo')} · {giorno(dopo.data)}</span>

      <div className="absolute inset-y-0 w-0.5 bg-white -translate-x-1/2 pointer-events-none" style={{ left: `${posizione}%` }} />
      <div role="slider" tabIndex={0} aria-label={t('fotoProgressi.cursore')} aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.round(posizione)} onKeyDown={suTasto}
        className="absolute top-1/2 w-11 h-11 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white text-black shadow-lg flex items-center justify-center"
        style={{ left: `${posizione}%` }}>
        <MoveHorizontal size={20} aria-hidden="true" />
      </div>
    </div>
  );
}
