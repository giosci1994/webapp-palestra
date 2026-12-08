// ============================================
// GymMaster — Share a workout as a picture
// ============================================
//
// Opened by a tap from the workout summary or from History: shows the card
// (utils/cartolinaAllenamento.js) as a story (9:16) or a square post (1:1),
// with a tick for each detail and, if the user picks one, a photo from the
// gallery as its background; then shares it with the phone's share sheet, or
// saves the PNG where the browser cannot share files. The picture is drawn
// only here, after the tap, and leaves the phone only with a second tap on
// "Share". The background photo is read on the phone and only painted in.

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Share2, Download, X, ImagePlus, Trash2 } from 'lucide-react';
import { useLingua } from '../../hooks/useLingua.js';
import {
  chiaveCartolina, dettagliDisponibili, righeCartolina, coloriCartolina, disegnaCartolina,
  pngDaCanvas, condividiOScarica, puoCondividereFile, nomeFileCartolina, matriceQr, indirizzoApp, FORMATI
} from '../../utils/cartolinaAllenamento.js';

/** The message shown after each outcome, and whether it is an error */
const ESITI = {
  condivisa: { chiave: 'cartolinaAllenamento.condivisa', errore: false },
  scaricata: { chiave: 'cartolinaAllenamento.scaricata', errore: false },
  errore: { chiave: 'cartolinaAllenamento.errore', errore: true },
  nonSupportato: { chiave: 'cartolinaAllenamento.nonSupportato', errore: true },
  sfondo: { chiave: 'cartolinaAllenamento.sfondo.errore', errore: true }
};

/** The preview's frame in each format */
const CORNICE = {
  storia: 'max-w-[200px] aspect-[9/16]',
  quadrato: 'max-w-[280px] aspect-square'
};

/** Draws the card and gives its PNG; in a browser only (canvas) */
function preparaImmagine(righe, opzioni) {
  const { larghezza, altezza } = FORMATI[opzioni.formato];
  const canvas = document.createElement('canvas');
  canvas.width = larghezza;
  canvas.height = altezza;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('canvas'));
  // The app's font, once loaded: otherwise the canvas falls back to the system one
  const fontPronti = document.fonts?.ready ?? Promise.resolve();
  return fontPronti.then(() => {
    disegnaCartolina(ctx, righe, coloriCartolina(document), opzioni);
    return pngDaCanvas(canvas);
  });
}

/** The photo as an <img>: browsers without createImageBitmap, or without its options */
function leggiFotoComeImmagine(file) {
  return new Promise((risolvi, rifiuta) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); risolvi(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rifiuta(new Error('foto')); };
    img.src = url;
  });
}

/** A photo from the gallery as a bitmap, turned the way it was taken */
function leggiFoto(file) {
  if (!globalThis.createImageBitmap) return leggiFotoComeImmagine(file);
  return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => leggiFotoComeImmagine(file));
}

/**
 * @param {{ dati: object, onChiudi: () => void }} props
 *   dati: the workout (title, start, duration, volume, working sets, exercises
 *   with their sets, new records), as modelloCartolina reads it
 */
export default function CartolinaAllenamento({ dati, onChiudi }) {
  const { t } = useLingua();
  // The model by its content, not by the object: the summary renders every
  // second (the clock) with a new `dati`, and must not redraw the picture
  const chiaveModello = chiaveCartolina(dati);
  const modello = useMemo(() => JSON.parse(chiaveModello), [chiaveModello]);
  const disponibili = useMemo(() => dettagliDisponibili(modello), [modello]);
  // The details unticked: what becomes available later (records arriving
  // after an offline "Termina" is sent) starts ticked, like the rest
  const [tolti, setTolti] = useState(() => new Set());
  const [formato, setFormato] = useState('storia');
  // The background photo: { id, immagine } (a bitmap), or null for the theme
  const [sfondo, setSfondo] = useState(null);
  const sceltaFoto = useRef(null);
  // The picture of what is chosen now: { chiave, blob, url } or an error
  const [immagine, setImmagine] = useState(null);
  const [esito, setEsito] = useState(null);
  const [inviando, setInviando] = useState(false);
  const [condivisione] = useState(() => puoCondividereFile());
  // The app's address and its QR code: whoever sees the card outside the app finds it
  const [app] = useState(() => {
    const indirizzo = indirizzoApp();
    return { ...indirizzo, qr: indirizzo.url ? matriceQr(indirizzo.url) : null };
  });

  const chiaveScelti = disponibili.filter(d => !tolti.has(d)).join(',');
  const righe = useMemo(
    () => righeCartolina(modello, chiaveScelti ? chiaveScelti.split(',') : [], t, { indirizzo: app.testo }),
    [modello, chiaveScelti, t, app.testo]
  );
  const chiaveImmagine = `${chiaveScelti}|${formato}|${sfondo?.id ?? ''}`;
  // The picture shown belongs to what is chosen now: while the new one is
  // drawn the old one is not offered
  const pronta = immagine?.chiave === chiaveImmagine && immagine.blob ? immagine : null;
  const erroreImmagine = immagine?.chiave === chiaveImmagine && immagine.errore;

  useEffect(() => {
    let annullato = false;
    let url = null;
    preparaImmagine(righe, { formato, sfondo: sfondo?.immagine ?? null, qr: app.qr })
      .then(blob => {
        if (annullato) return;
        url = URL.createObjectURL(blob);
        setImmagine({ chiave: chiaveImmagine, blob, url });
      })
      .catch(() => {
        if (!annullato) setImmagine({ chiave: chiaveImmagine, errore: true });
      });
    return () => {
      annullato = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [righe, formato, sfondo, app.qr, chiaveImmagine]);

  // A bitmap holds memory until it is closed: the one replaced, and the last at the end
  useEffect(() => () => sfondo?.immagine?.close?.(), [sfondo]);

  const cambia = dettaglio => {
    setEsito(null);
    setTolti(prec => {
      const nuovi = new Set(prec);
      if (nuovi.has(dettaglio)) nuovi.delete(dettaglio);
      else nuovi.add(dettaglio);
      return nuovi;
    });
  };

  const scegliFoto = evento => {
    const file = evento.target.files?.[0];
    evento.target.value = '';
    if (!file) return;
    setEsito(null);
    leggiFoto(file)
      .then(immagineFoto => setSfondo({ id: Date.now(), immagine: immagineFoto }))
      .catch(() => setEsito('sfondo'));
  };

  const invia = async () => {
    if (!pronta || inviando) return;
    setInviando(true);
    setEsito(null);
    try {
      const risultato = await condividiOScarica(pronta.blob, {
        nomeFile: nomeFileCartolina(modello, t('cartolinaAllenamento.nomeFile'), Boolean(righe.data)),
        titolo: righe.titolo || righe.marchio,
        testo: t('cartolinaAllenamento.testoCondivisione')
      });
      setEsito(risultato === 'annullata' ? null : risultato);
    } catch (errore) {
      setEsito(errore?.message === 'nonSupportato' ? 'nonSupportato' : 'errore');
    } finally {
      setInviando(false);
    }
  };

  const messaggio = erroreImmagine ? ESITI.errore : esito ? ESITI[esito] : null;
  const stileFormato = attivo => `flex-1 py-2 rounded-full text-xs font-semibold border transition-colors ${
    attivo
      ? 'border-[var(--accent)] bg-[var(--accent-dim)] text-[var(--accent)]'
      : 'border-[var(--bordo)] text-[var(--testo-secondario)] hover:border-[var(--accent)]'
  }`;

  const finestra = (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onChiudi()}
    >
      <motion.div
        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
        role="dialog" aria-modal="true" aria-labelledby="titolo-cartolina"
        className="glass-card w-full max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto p-5 flex flex-col gap-4 text-left"
        style={{ paddingBottom: 'calc(20px + var(--safe-bottom))' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="titolo-cartolina" className="font-bold text-lg">{t('cartolinaAllenamento.titolo')}</h3>
            <p className="text-xs text-[var(--testo-terziario)] mt-0.5">{t('cartolinaAllenamento.spiegazione')}</p>
          </div>
          <button
            type="button" onClick={onChiudi} aria-label={t('cartolinaAllenamento.chiudi')}
            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-full bg-[var(--bg-terziario)] hover:bg-[var(--bordo-hover)] transition-colors"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="flex gap-2" role="group" aria-label={t('cartolinaAllenamento.formato')}>
          {Object.keys(FORMATI).map(f => (
            <button key={f} type="button" onClick={() => { setFormato(f); setEsito(null); }}
              aria-pressed={formato === f} className={stileFormato(formato === f)}>
              {t(`cartolinaAllenamento.formati.${f}`)}
            </button>
          ))}
        </div>

        <div className={`mx-auto w-full shrink-0 ${CORNICE[formato]} rounded-[var(--raggio-md)] overflow-hidden border border-[var(--bordo)] bg-[var(--bg-terziario)] flex items-center justify-center`}>
          {pronta ? (
            <img src={pronta.url} alt={t('cartolinaAllenamento.anteprima')} className="w-full h-full object-contain" />
          ) : (
            <p className="text-xs text-[var(--testo-terziario)] px-4 text-center" aria-live="polite">
              {erroreImmagine ? '' : t('cartolinaAllenamento.preparo')}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex gap-2">
            <button type="button" onClick={() => sceltaFoto.current?.click()}
              className="flex-1 py-2 rounded-full text-xs font-semibold border border-[var(--bordo)] text-[var(--testo-secondario)] hover:border-[var(--accent)] flex items-center justify-center gap-1.5">
              <ImagePlus size={15} aria-hidden="true" />
              {sfondo ? t('cartolinaAllenamento.sfondo.cambia') : t('cartolinaAllenamento.sfondo.aggiungi')}
            </button>
            {sfondo && (
              <button type="button" onClick={() => { setSfondo(null); setEsito(null); }}
                className="py-2 px-3 rounded-full text-xs font-semibold border border-[var(--bordo)] text-[var(--testo-secondario)] hover:border-[var(--accent)] flex items-center gap-1.5">
                <Trash2 size={15} aria-hidden="true" />
                {t('cartolinaAllenamento.sfondo.togli')}
              </button>
            )}
          </div>
          <p className="text-[11px] text-[var(--testo-terziario)]">{t('cartolinaAllenamento.sfondo.nota')}</p>
          <input ref={sceltaFoto} type="file" accept="image/*" onChange={scegliFoto} className="hidden" tabIndex={-1} aria-hidden="true" />
        </div>

        <fieldset className="flex flex-col gap-1">
          <legend className="text-xs font-semibold text-[var(--testo-terziario)] uppercase tracking-wide mb-1">
            {t('cartolinaAllenamento.dettagliTitolo')}
          </legend>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            {disponibili.map(d => (
              <label key={d} className="flex items-center gap-2 py-1.5 text-sm cursor-pointer">
                <input
                  type="checkbox" checked={!tolti.has(d)} onChange={() => cambia(d)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                {t(`cartolinaAllenamento.dettagli.${d}`)}
              </label>
            ))}
          </div>
        </fieldset>

        {messaggio && (
          <p
            role={messaggio.errore ? 'alert' : 'status'}
            className={`text-sm ${messaggio.errore ? 'text-[var(--pericolo)]' : 'text-[var(--successo)]'}`}
          >
            {t(messaggio.chiave)}
          </p>
        )}

        <button type="button" onClick={invia} disabled={!pronta || inviando}
          className="btn-primario w-full flex items-center justify-center gap-2 disabled:opacity-60">
          {condivisione ? <Share2 size={18} aria-hidden="true" /> : <Download size={18} aria-hidden="true" />}
          {condivisione ? t('cartolinaAllenamento.condividi') : t('cartolinaAllenamento.scarica')}
        </button>
      </motion.div>
    </motion.div>
  );
  // On the page's body: inside a page (.pagina-foglio, its own stacking
  // layer) the navigation bar would cover the bottom of the card
  return typeof document === 'undefined' ? finestra : createPortal(finestra, document.body);
}
