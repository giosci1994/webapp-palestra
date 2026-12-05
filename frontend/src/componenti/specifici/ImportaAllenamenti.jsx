// ============================================
// GymMaster — Import workouts from Strong, Hevy and FitNotes (Profile → Privacy)
// The file is read on the phone: only the chosen workouts reach the server
// ============================================

import { useMemo, useRef, useState } from 'react';
import { Upload, Search, X } from 'lucide-react';
import { api } from '../../config/api.js';
import { useLingua } from '../../hooks/useLingua.js';
import { useAPezzi } from '../../hooks/useAPezzi.js';
import { cerca, indicizzaEsercizi } from '../../utils/ricerca.js';
import { formattaData, formattaNumero, nomeEsercizio } from '../../utils/formattatori.js';
import {
  analizzaFile, abbinaEsercizi, segnaDuplicati, preparaInvio, dividiInLotti
} from '../../utils/importazioneCsv.js';
import { inviaLotti } from '../../utils/invioImportazione.js';

const NOMI_FORMATI = { strong: 'Strong', hevy: 'Hevy', fitnotes: 'FitNotes' };
const BYTE_MASSIMI = 10 * 1024 * 1024;
const ERRORI_MOSTRATI = 50;
const RISULTATI_RICERCA = 20;
const NESSUNO = Object.freeze([]);

const CLASSE_CHIP = 'text-xs px-2.5 py-1.5 rounded-full border text-left transition-colors';
const CHIP_SPENTO = 'border-[var(--bordo)] text-[var(--testo-secondario)] hover:border-[var(--accent)]';
const CHIP_ACCESO = 'border-[var(--accent)] bg-[var(--accent-dim)] text-[var(--accent)] font-semibold';

/** Two or more choices side by side (kg/lb, km/mi) */
function Scelta({ etichetta, valore, opzioni, onCambia, disabilitata }) {
  return (
    <div role="group" aria-label={etichetta} className="flex items-center gap-2">
      <span className="text-xs text-[var(--testo-secondario)]">{etichetta}</span>
      {opzioni.map(o => (
        <button
          key={o}
          type="button"
          disabled={disabilitata}
          aria-pressed={valore === o}
          onClick={() => onCambia(o)}
          className={`${CLASSE_CHIP} ${valore === o ? CHIP_ACCESO : CHIP_SPENTO}`}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

/** An exercise of the file without an exact match: the user picks one, or leaves it out */
function EsercizioDaScegliere({ nome, serie, suggerimenti, scelto, catalogo, onScegli, disabilitato }) {
  const { t } = useLingua();
  const [aperto, setAperto] = useState(false);
  const [ricerca, setRicerca] = useState('');
  // More than 3000 exercises: indexed only for the row being searched
  const indice = useMemo(() => (aperto ? indicizzaEsercizi(catalogo) : null), [aperto, catalogo]);
  const trovati = useMemo(
    () => (indice && ricerca.trim() ? cerca(indice, ricerca).slice(0, RISULTATI_RICERCA) : NESSUNO),
    [indice, ricerca]
  );
  const scegli = esercizio => {
    onScegli(esercizio.id);
    setAperto(false);
    setRicerca('');
  };
  const chip = es => (
    <button key={es.id} type="button" disabled={disabilitato} onClick={() => scegli(es)} className={`${CLASSE_CHIP} ${CHIP_SPENTO}`}>
      {nomeEsercizio(es)}
    </button>
  );

  return (
    <li className="py-3 border-b border-[var(--bordo-light)] last:border-0">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold break-words min-w-0">{nome}</p>
        <span className="text-xs text-[var(--testo-terziario)] shrink-0">{t('importaAllenamenti.serie', { count: serie })}</span>
      </div>
      {scelto ? (
        <button
          type="button"
          disabled={disabilitato}
          onClick={() => onScegli(null)}
          aria-label={t('importaAllenamenti.togliScelta', { nome: nomeEsercizio(scelto) })}
          className={`${CLASSE_CHIP} ${CHIP_ACCESO} mt-2 inline-flex items-center gap-1.5`}
        >
          {nomeEsercizio(scelto)} <X size={12} aria-hidden="true" />
        </button>
      ) : (
        <>
          <p className="text-xs text-[var(--testo-terziario)] mt-0.5">{t('importaAllenamenti.lasciatoFuori')}</p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {suggerimenti.map(chip)}
            <button
              type="button"
              disabled={disabilitato}
              aria-expanded={aperto}
              aria-label={t('importaAllenamenti.cercaPer', { nome })}
              onClick={() => setAperto(a => !a)}
              className={`${CLASSE_CHIP} border-dashed border-[var(--accent)] text-[var(--accent)] inline-flex items-center gap-1`}
            >
              <Search size={12} aria-hidden="true" /> {t('importaAllenamenti.cerca')}
            </button>
          </div>
          {aperto && (
            <div className="mt-2">
              <input
                type="text"
                value={ricerca}
                onChange={e => setRicerca(e.target.value)}
                aria-label={t('importaAllenamenti.cercaPer', { nome })}
                placeholder={t('importaAllenamenti.cercaNelCatalogo')}
                className="w-full px-3 py-2 rounded-[var(--raggio-sm)] text-sm bg-[var(--bg-terziario)] text-[var(--testo-primario)] border border-[var(--bordo)] focus:border-[var(--accent)] focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5 mt-2 max-h-48 overflow-y-auto">{trovati.map(chip)}</div>
            </div>
          )}
        </>
      )}
    </li>
  );
}

export default function ImportaAllenamenti({ testoIniziale = null, catalogoIniziale = null, iniziIniziali = null }) {
  const { t } = useLingua();
  const campoFile = useRef(null);
  const [testo, setTesto] = useState(testoIniziale);
  const [catalogo, setCatalogo] = useState(catalogoIniziale);
  const [inizi, setInizi] = useState(iniziIniziali);
  const [caricamento, setCaricamento] = useState(false);
  const [errore, setErrore] = useState('');
  const [unitaPeso, setUnitaPeso] = useState('kg');
  const [unitaDistanza, setUnitaDistanza] = useState('km');
  // Only what the user changed: the rest follows the exact matches and the duplicates
  const [scelte, setScelte] = useState(() => new Map());
  const [caselle, setCaselle] = useState(() => new Map());
  const [inviate, setInviate] = useState(null);
  const [esito, setEsito] = useState(null);

  const analisi = useMemo(
    () => (testo === null ? null : analizzaFile(testo, { unitaPeso, unitaDistanza })),
    [testo, unitaPeso, unitaDistanza]
  );
  const pronto = Boolean(analisi?.formato && catalogo && inizi);

  // Sets of each exercise name in the file
  const seriePerNome = useMemo(() => {
    const conteggio = new Map();
    for (const seduta of analisi?.sedute ?? NESSUNO) {
      for (const s of seduta.serie) conteggio.set(s.nomeEsercizio, (conteggio.get(s.nomeEsercizio) ?? 0) + 1);
    }
    return conteggio;
  }, [analisi]);
  const abbinamenti = useMemo(
    () => (catalogo ? abbinaEsercizi([...seriePerNome.keys()], catalogo) : new Map()),
    [seriePerNome, catalogo]
  );
  const perId = useMemo(() => new Map((catalogo ?? NESSUNO).map(e => [e.id, e])), [catalogo]);

  const nomi = [...seriePerNome.keys()];
  const riconosciuti = nomi.filter(n => abbinamenti.get(n)?.id != null);
  const daScegliere = nomi.filter(n => abbinamenti.get(n)?.id == null);
  const serieFuori = daScegliere.filter(n => scelte.get(n) == null).reduce((tot, n) => tot + seriePerNome.get(n), 0);

  const sedute = useMemo(() => segnaDuplicati(analisi?.sedute ?? NESSUNO, inizi ?? NESSUNO), [analisi, inizi]);
  // What each workout would send, without the sets left out
  const daInviare = useMemo(() => {
    const ids = new Map([...abbinamenti].map(([nome, { id }]) => [nome, id ?? scelte.get(nome) ?? null]));
    return new Map(preparaInvio(sedute, ids).map(s => [s.chiave, s]));
  }, [sedute, abbinamenti, scelte]);
  const inclusa = s => daInviare.has(s.chiave) && (caselle.get(s.chiave) ?? !s.duplicata);
  const selezionate = sedute.filter(inclusa);

  const { visibili, restanti, mostraAltri } = useAPezzi(sedute, 20, testo);
  const { visibili: eserciziVisibili, restanti: eserciziRestanti, mostraAltri: mostraAltriEsercizi } = useAPezzi(daScegliere, 15, testo);
  const invio = inviate !== null;

  const caricaDati = async () => {
    setErrore('');
    setCaricamento(true);
    try {
      const [esercizi, presenti] = await Promise.all([
        catalogo ? { dati: catalogo } : api.get('/esercizi'),
        api.get('/sessioni/inizi')
      ]);
      setCatalogo(esercizi.dati || []);
      setInizi(presenti.dati || []);
    } catch (err) {
      // Without the starts the duplicates are unknown: nothing can be imported
      setInizi(null);
      setErrore(err?.message || t('comune.erroreCaricamento'));
    } finally {
      setCaricamento(false);
    }
  };

  const scegliFile = async evento => {
    const file = evento.target.files?.[0];
    evento.target.value = ''; // the same file can be chosen again
    if (!file) return;
    setTesto(null);
    setEsito(null);
    setErrore('');
    setScelte(new Map());
    setCaselle(new Map());
    if (file.size > BYTE_MASSIMI) {
      setErrore(t('importaAllenamenti.fileTroppoGrande'));
      return;
    }
    try {
      const contenuto = await file.text();
      setTesto(contenuto);
      if (analizzaFile(contenuto).formato) await caricaDati();
    } catch {
      setErrore(t('importaAllenamenti.fileIllegibile'));
    }
  };

  const importa = async () => {
    const titoli = new Map(sedute.map(s => [s.chiave, s]));
    setEsito(null);
    setInviate(0);
    const risultato = await inviaLotti(
      dividiInLotti(selezionate.map(s => daInviare.get(s.chiave))),
      lotto => api.post('/sessioni/importa', { sedute: lotto }),
      setInviate
    );
    setEsito({
      ...risultato,
      rifiutate: risultato.rifiutate.map(r => ({ ...r, seduta: titoli.get(r.chiave) }))
    });
    // What was saved is now a duplicate, so trying again does not add it twice:
    // the boxes ticked by hand go back to their default
    setCaselle(prima => new Map([...prima].filter(([, spuntata]) => !spuntata)));
    await caricaDati();
    setInviate(null);
  };

  const spunta = (chiave, valore) => setCaselle(prima => new Map(prima).set(chiave, valore));
  const dataSeduta = s => formattaData(s.dataInizio, analisi.formato !== 'fitnotes');

  return (
    <div className="glass-card overflow-hidden mt-6">
      <div className="p-card-inner border-b border-[var(--bordo-light)]">
        <h3 className="font-bold text-lg flex items-center gap-2">
          <Upload size={20} className="text-[var(--accent)]" aria-hidden="true" /> {t('importaAllenamenti.titolo')}
        </h3>
        <p className="text-xs text-[var(--testo-terziario)] mt-1">{t('importaAllenamenti.descrizione')}</p>
      </div>
      <div className="p-card-inner flex flex-col gap-5">
        <input ref={campoFile} type="file" accept=".csv,.txt,text/csv,text/plain" onChange={scegliFile} className="hidden" aria-label={t('importaAllenamenti.scegliFile')} />
        <button type="button" onClick={() => campoFile.current?.click()} disabled={invio || caricamento} className={`${pronto ? 'btn-secondario' : 'btn-primario'} w-full disabled:opacity-50`}>
          {pronto ? t('importaAllenamenti.altroFile') : t('importaAllenamenti.scegliFile')}
        </button>

        {analisi && !analisi.formato && <p role="alert" className="text-sm text-[var(--pericolo)]">{t('importaAllenamenti.formatoSconosciuto')}</p>}
        {caricamento && !invio && <p className="text-sm text-[var(--testo-secondario)]">{t('importaAllenamenti.caricamento')}</p>}
        {errore && (
          <div role="alert" className="text-sm text-[var(--pericolo)]">
            <p>{errore}</p>
            {analisi?.formato && !caricamento && (
              <button type="button" onClick={caricaDati} className="mt-1 font-semibold underline">{t('importaAllenamenti.riprova')}</button>
            )}
          </div>
        )}

        <div aria-live="polite">
          {esito && (
            <div className="rounded-[var(--raggio-sm)] bg-[var(--bg-secondario)] border border-[var(--bordo-light)] p-3 text-sm">
              <p className="font-semibold">{t('importaAllenamenti.importate', { count: esito.importate })}</p>
              {esito.errore && (
                <p className="text-[var(--pericolo)] mt-1">
                  {t('importaAllenamenti.interrotta', { motivo: esito.errore.message.replace(/[.\s]+$/, '') })}. {t('importaAllenamenti.interrottaRiprova')}
                </p>
              )}
              {esito.rifiutate.length > 0 && (
                <ul className="mt-2 text-xs text-[var(--pericolo)] flex flex-col gap-1">
                  {esito.rifiutate.slice(0, ERRORI_MOSTRATI).map(r => (
                    <li key={r.chiave}>{r.seduta ? `${dataSeduta(r.seduta)}: ` : ''}{r.errore}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {pronto && (
          <>
            <div>
              <p className="text-sm font-semibold">
                {NOMI_FORMATI[analisi.formato]} · {t('importaAllenamenti.sedute', { count: sedute.length })}
              </p>
              {analisi.unitaDaScegliere && (
                <div className="mt-3 flex flex-col gap-2">
                  <p className="text-xs text-[var(--testo-terziario)]">{t('importaAllenamenti.unita')}</p>
                  <Scelta etichetta={t('importaAllenamenti.peso')} valore={unitaPeso} opzioni={['kg', 'lb']} onCambia={setUnitaPeso} disabilitata={invio} />
                  <Scelta etichetta={t('importaAllenamenti.distanza')} valore={unitaDistanza} opzioni={['km', 'mi']} onCambia={setUnitaDistanza} disabilitata={invio} />
                </div>
              )}
            </div>

            {analisi.errori.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-[var(--pericolo)]">{t('importaAllenamenti.righeSaltate', { count: analisi.errori.length })}</summary>
                <ul className="mt-2 text-xs text-[var(--testo-secondario)] flex flex-col gap-1">
                  {analisi.errori.slice(0, ERRORI_MOSTRATI).map((e, i) => (
                    <li key={`${e.riga}-${i}`}>{t('importaAllenamenti.riga', { riga: e.riga, motivo: t(`importaAllenamenti.errori.${e.codice}`) })}</li>
                  ))}
                </ul>
              </details>
            )}

            {daScegliere.length > 0 && (
              <section>
                <h4 className="font-semibold text-sm">{t('importaAllenamenti.daScegliere', { count: daScegliere.length })}</h4>
                <p className="text-xs text-[var(--testo-terziario)] mt-1">
                  {serieFuori > 0 ? t('importaAllenamenti.serieFuori', { count: serieFuori }) : t('importaAllenamenti.tuttiScelti')}
                </p>
                <ul>
                  {eserciziVisibili.map(nome => (
                    <EsercizioDaScegliere
                      key={nome}
                      nome={nome}
                      serie={seriePerNome.get(nome)}
                      suggerimenti={abbinamenti.get(nome)?.suggerimenti ?? NESSUNO}
                      scelto={perId.get(scelte.get(nome))}
                      catalogo={catalogo}
                      disabilitato={invio}
                      onScegli={id => setScelte(prima => new Map(prima).set(nome, id))}
                    />
                  ))}
                </ul>
                {eserciziRestanti > 0 && (
                  <button type="button" onClick={mostraAltriEsercizi} className="text-xs text-[var(--accent)] py-2 hover:underline">
                    {t('importaAllenamenti.mostraAltri', { numero: formattaNumero(eserciziRestanti) })}
                  </button>
                )}
              </section>
            )}

            {riconosciuti.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer font-semibold">{t('importaAllenamenti.riconosciuti', { count: riconosciuti.length })}</summary>
                <ul className="mt-2 text-xs text-[var(--testo-secondario)] flex flex-col gap-1">
                  {riconosciuti.map(n => <li key={n}>{n} → {nomeEsercizio(perId.get(abbinamenti.get(n).id))}</li>)}
                </ul>
              </details>
            )}

            <section>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <h4 className="font-semibold text-sm">{t('importaAllenamenti.allenamenti')}</h4>
                <div className="flex gap-3 text-xs text-[var(--accent)]">
                  <button type="button" disabled={invio} onClick={() => setCaselle(new Map())} className="hover:underline">{t('importaAllenamenti.selezionaNuove')}</button>
                  <button type="button" disabled={invio} onClick={() => setCaselle(new Map(sedute.map(s => [s.chiave, false])))} className="hover:underline">{t('importaAllenamenti.deselezionaTutte')}</button>
                </div>
              </div>
              <ul className="mt-2">
                {visibili.map(s => {
                  const importabili = daInviare.get(s.chiave)?.serie.length ?? 0;
                  return (
                    <li key={s.chiave} className="border-b border-[var(--bordo-light)] last:border-0">
                      <label className={`flex items-center gap-3 py-2.5 ${importabili ? 'cursor-pointer' : 'opacity-50'}`}>
                        <input
                          type="checkbox"
                          checked={inclusa(s)}
                          disabled={invio || !importabili}
                          onChange={e => spunta(s.chiave, e.target.checked)}
                          className="w-5 h-5 shrink-0 accent-[var(--accent)]"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium truncate">{s.titolo || t('importaAllenamenti.senzaTitolo')}</span>
                          <span className="block text-xs text-[var(--testo-terziario)]">
                            {dataSeduta(s)} · {importabili === s.serie.length
                              ? t('importaAllenamenti.serie', { count: importabili })
                              : t('importaAllenamenti.serieDi', { numero: importabili, totale: s.serie.length })}
                          </span>
                        </span>
                        {s.duplicata && (
                          <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-terziario)] text-[var(--testo-secondario)]">
                            {t('importaAllenamenti.giaPresente')}
                          </span>
                        )}
                      </label>
                    </li>
                  );
                })}
              </ul>
              {restanti > 0 && (
                <button type="button" onClick={mostraAltri} className="text-xs text-[var(--accent)] py-2 hover:underline">
                  {t('importaAllenamenti.mostraAltri', { numero: formattaNumero(restanti) })}
                </button>
              )}
            </section>

            <button type="button" onClick={importa} disabled={invio || caricamento || selezionate.length === 0} className="btn-primario w-full disabled:opacity-50">
              {invio
                ? t('importaAllenamenti.invio', { numero: inviate, totale: selezionate.length })
                : t('importaAllenamenti.importa', { count: selezionate.length })}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
