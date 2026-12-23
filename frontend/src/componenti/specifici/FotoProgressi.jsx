// ============================================
// GymMaster — Progress photos
// Gallery by date, new photo from the camera or the gallery, full view and
// before/after of two. Only on the user's own page: the personal trainer uses
// ComposizioneCorporea, which has no photos.
// ============================================

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Images, Columns2, Lock, Trash2, X, Check } from 'lucide-react';
import { api } from '../../config/api.js';
import { useLingua } from '../../hooks/useLingua.js';
import { aStringaData, formattaData } from '../../utils/formattatori.js';
import { NOTA_FOTO_MASSIMA } from '../../utils/costanti.js';
import { riduciFoto } from '../../utils/riduciFoto.js';
import Spinner from '../comuni/Spinner.jsx';
import ConfrontoFoto, { FotoIntera } from './ConfrontoFoto.jsx';

/** "2026-12-01" is a day, not an instant: read as local, or west of Greenwich it would be the day before */
const giorno = data => formattaData(`${data}T00:00:00`);

/** Newest first, as the server gives them */
const inOrdine = foto => [...foto].sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id);

/** Full-screen sheet, on the body: inside a glass-card "fixed" would be relative to the card */
function Foglio({ titolo, onChiudi, children }) {
  const { t } = useLingua();
  useEffect(() => {
    const suTasto = e => { if (e.key === 'Escape') onChiudi(); };
    document.addEventListener('keydown', suTasto);
    return () => document.removeEventListener('keydown', suTasto);
  }, [onChiudi]);

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && onChiudi()}>
      <div role="dialog" aria-modal="true" aria-labelledby="titolo-foglio-foto"
        className="glass-card w-full max-w-md rounded-t-3xl sm:rounded-3xl max-h-[94vh] flex flex-col overflow-hidden">
        <div className="p-4 border-b border-[var(--bordo)] flex items-center justify-between gap-3">
          <h3 id="titolo-foglio-foto" className="font-bold text-lg min-w-0 truncate">{titolo}</h3>
          <button type="button" onClick={onChiudi} aria-label={t('comune.chiudi')}
            className="w-9 h-9 flex items-center justify-center rounded-full bg-[var(--bg-terziario)] shrink-0">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto flex flex-col gap-3" style={{ paddingBottom: 'calc(16px + var(--safe-bottom))' }}>
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}

/** The photo just chosen, with its date and note, before saving it */
function NuovaFoto({ ridotta, onSalvata, onChiudi }) {
  const { t } = useLingua();
  const oggi = aStringaData(new Date());
  const [data, setData] = useState(oggi);
  const [nota, setNota] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [errore, setErrore] = useState('');

  const chiudi = useCallback(() => { if (!salvando) onChiudi(); }, [salvando, onChiudi]);
  const salva = async e => {
    e.preventDefault();
    setSalvando(true);
    setErrore('');
    try {
      const r = await api.post('/foto-progressi', { data, nota, ...ridotta });
      onSalvata(r.dati, ridotta.immagine);
    } catch (err) {
      setErrore(err.message);
      setSalvando(false);
    }
  };

  return (
    <Foglio titolo={t('fotoProgressi.nuova')} onChiudi={chiudi}>
      <form onSubmit={salva} className="flex flex-col gap-3">
        <img src={ridotta.immagine} alt={t('fotoProgressi.anteprima')} className="w-full max-h-[45vh] object-contain rounded-2xl bg-black" />
        <div>
          <label htmlFor="data-foto" className="block text-xs text-[var(--testo-terziario)] mb-1">{t('fotoProgressi.data')}</label>
          <input id="data-foto" type="date" required max={oggi} value={data} onChange={e => setData(e.target.value)} className="campo-input" />
        </div>
        <div>
          <label htmlFor="nota-foto" className="block text-xs text-[var(--testo-terziario)] mb-1">{t('fotoProgressi.nota')}</label>
          <input id="nota-foto" type="text" maxLength={NOTA_FOTO_MASSIMA} value={nota} onChange={e => setNota(e.target.value)} className="campo-input" />
        </div>
        {errore && <p role="alert" className="text-xs text-[var(--pericolo)]">{errore}</p>}
        <button type="submit" disabled={salvando || !data} className="btn-primario w-full disabled:opacity-50">
          {salvando ? t('comune.salvataggio') : t('comune.salva')}
        </button>
      </form>
    </Foglio>
  );
}

function VisoreFoto({ foto, leggi, onElimina, onChiudi }) {
  const { t } = useLingua();
  const [eliminando, setEliminando] = useState(false);
  const [errore, setErrore] = useState('');

  // Not while deleting: a failure would have nowhere to show
  const chiudi = useCallback(() => { if (!eliminando) onChiudi(); }, [eliminando, onChiudi]);
  const elimina = async () => {
    if (!confirm(t('fotoProgressi.confermaElimina'))) return;
    setEliminando(true);
    setErrore('');
    try {
      await onElimina(foto.id);
    } catch (err) {
      setErrore(err.message);
      setEliminando(false);
    }
  };

  return (
    <Foglio titolo={giorno(foto.data)} onChiudi={chiudi}>
      <FotoIntera foto={foto} leggi={leggi} onErrore={setErrore} alt={t('fotoProgressi.fotoDel', { data: giorno(foto.data) })}
        className="w-full max-h-[62vh] min-h-[40vh] object-contain rounded-2xl bg-black" />
      {foto.nota && <p className="text-sm text-[var(--testo-secondario)] break-words">{foto.nota}</p>}
      {errore && <p role="alert" className="text-xs text-[var(--pericolo)]">{errore}</p>}
      <button type="button" onClick={elimina} disabled={eliminando}
        className="btn-secondario !text-[var(--pericolo)] w-full flex items-center justify-center gap-2 disabled:opacity-50">
        <Trash2 size={16} aria-hidden="true" /> {t('fotoProgressi.elimina')}
      </button>
    </Foglio>
  );
}

function FoglioConfronto({ foto, leggi, onChiudi }) {
  const { t } = useLingua();
  const [errore, setErrore] = useState('');
  // The older one is "before", in whatever order they were picked
  const [dopo, prima] = inOrdine(foto);
  return (
    <Foglio titolo={t('fotoProgressi.primaDopo')} onChiudi={onChiudi}>
      <ConfrontoFoto prima={prima} dopo={dopo} leggi={leggi} giorno={giorno} onErrore={setErrore} />
      <p className="text-xs text-[var(--testo-terziario)] text-center">{t('fotoProgressi.trascina')}</p>
      {errore && <p role="alert" className="text-xs text-[var(--pericolo)]">{errore}</p>}
    </Foglio>
  );
}

export default function FotoProgressi() {
  const { t } = useLingua();
  // null until loaded
  const [foto, setFoto] = useState(null);
  const [errore, setErrore] = useState('');
  const [preparando, setPreparando] = useState(false);
  const [ridotta, setRidotta] = useState(null);
  const [aperta, setAperta] = useState(null);
  // The photos picked for the before/after; null when not picking
  const [scelte, setScelte] = useState(null);
  const daGalleria = useRef(null);
  const daFotocamera = useRef(null);
  // The full-size images already read. Here and not outside the component: they
  // must not outlive the page, let alone the session
  const intere = useRef(new Map());

  const carica = useCallback(() => api.get('/foto-progressi')
    .then(r => { setFoto(r.dati); setErrore(''); })
    .catch(err => setErrore(err.message)), []);
  useEffect(() => { carica(); }, [carica]);

  const leggi = useCallback(id => {
    if (!intere.current.has(id)) {
      const lettura = api.get(`/foto-progressi/${id}`).then(r => r.dati.immagine);
      lettura.catch(() => intere.current.delete(id));
      intere.current.set(id, lettura);
    }
    return intere.current.get(id);
  }, []);

  const scegliFile = async e => {
    const file = e.target.files?.[0];
    // The same file can be picked again
    e.target.value = '';
    if (!file) return;
    setErrore('');
    setPreparando(true);
    try {
      setRidotta(await riduciFoto(file));
    } catch {
      setErrore(t('fotoProgressi.nonLeggibile'));
    } finally {
      setPreparando(false);
    }
  };

  const salvata = (nuova, immagine) => {
    intere.current.set(nuova.id, Promise.resolve(immagine));
    setFoto(prima => inOrdine([...(prima ?? []), nuova]));
    setRidotta(null);
  };

  const elimina = async id => {
    await api.delete(`/foto-progressi/${id}`);
    intere.current.delete(id);
    const restano = foto.filter(f => f.id !== id).length;
    setFoto(prima => prima.filter(f => f.id !== id));
    // It may have been picked for the before/after, which takes two
    setScelte(prima => (prima && restano >= 2 ? prima.filter(s => s !== id) : null));
    setAperta(prima => (prima?.id === id ? null : prima));
  };

  const tocca = f => {
    if (!scelte) setAperta(f);
    else if (scelte.includes(f.id)) setScelte(scelte.filter(id => id !== f.id));
    else if (scelte.length < 2) setScelte([...scelte, f.id]);
  };

  const chiudiNuova = useCallback(() => setRidotta(null), []);
  const chiudiAperta = useCallback(() => setAperta(null), []);
  const chiudiConfronto = useCallback(() => setScelte(null), []);

  return (
    <section className="glass-card p-card-inner min-w-0 mt-4" aria-labelledby="titolo-foto-progressi">
      <div className="flex items-center justify-between gap-3">
        <h3 id="titolo-foto-progressi" className="font-bold flex items-center gap-2 min-w-0">
          <Camera size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" /> {t('fotoProgressi.titolo')}
        </h3>
        {foto?.length >= 2 && (
          <button type="button" onClick={() => setScelte(scelte ? null : [])} aria-pressed={!!scelte}
            className="text-sm font-semibold text-[var(--accent)] flex items-center gap-1.5 shrink-0 py-1">
            {scelte ? t('comune.annulla') : <><Columns2 size={16} aria-hidden="true" /> {t('fotoProgressi.confronta')}</>}
          </button>
        )}
      </div>
      <p className="text-xs text-[var(--testo-terziario)] mt-1 flex items-start gap-1.5">
        <Lock size={12} className="shrink-0 mt-0.5" aria-hidden="true" /> {t('fotoProgressi.privacy')}
      </p>
      {scelte && <p className="text-sm font-semibold text-[var(--accent)] mt-3" role="status">{t('fotoProgressi.scegliDue', { scelte: scelte.length })}</p>}

      {foto === null && !errore && <div className="flex justify-center py-6"><Spinner /></div>}
      {foto?.length === 0 && <p className="text-sm text-[var(--testo-secondario)] text-center py-5">{t('fotoProgressi.vuota')}</p>}
      {foto?.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 mt-3">
          {foto.map(f => {
            const scelta = scelte?.includes(f.id);
            return (
              <li key={f.id} className="min-w-0">
                <button type="button" onClick={() => tocca(f)} aria-pressed={scelte ? scelta : undefined}
                  className={`relative block w-full aspect-[3/4] rounded-xl overflow-hidden bg-[var(--bg-terziario)] border-2 ${scelta ? 'border-[var(--accent)]' : 'border-transparent'}`}>
                  <img src={f.miniatura} alt={t('fotoProgressi.fotoDel', { data: giorno(f.data) })} className="w-full h-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 bg-black/60 text-white text-[10px] font-semibold py-1 text-center" aria-hidden="true">{giorno(f.data)}</span>
                  {scelta && (
                    <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-[var(--accent-pieno)] text-white flex items-center justify-center">
                      <Check size={14} aria-hidden="true" />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {errore && (
        <p role="alert" className="text-xs text-[var(--pericolo)] mt-3">
          {errore}
          {foto === null && <button type="button" onClick={carica} className="ml-2 font-semibold underline">{t('comune.riprova')}</button>}
        </p>
      )}

      {foto !== null && !scelte && (
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button type="button" disabled={preparando} onClick={() => daFotocamera.current.click()}
            className="btn-primario !px-3 !text-sm flex items-center justify-center gap-2 disabled:opacity-50">
            <Camera size={16} aria-hidden="true" /> {t('fotoProgressi.scatta')}
          </button>
          <button type="button" disabled={preparando} onClick={() => daGalleria.current.click()}
            className="btn-secondario !px-3 !text-sm flex items-center justify-center gap-2 disabled:opacity-50">
            <Images size={16} aria-hidden="true" /> {t('fotoProgressi.galleria')}
          </button>
        </div>
      )}
      <input ref={daFotocamera} type="file" accept="image/*" capture="environment" onChange={scegliFile} className="hidden" aria-hidden="true" tabIndex={-1} />
      <input ref={daGalleria} type="file" accept="image/*" onChange={scegliFile} className="hidden" aria-hidden="true" tabIndex={-1} />

      {ridotta && <NuovaFoto ridotta={ridotta} onSalvata={salvata} onChiudi={chiudiNuova} />}
      {aperta && <VisoreFoto foto={aperta} leggi={leggi} onElimina={elimina} onChiudi={chiudiAperta} />}
      {scelte?.length === 2 && <FoglioConfronto foto={foto.filter(f => scelte.includes(f.id))} leggi={leggi} onChiudi={chiudiConfronto} />}
    </section>
  );
}
