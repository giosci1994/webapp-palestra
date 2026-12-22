// ============================================
// GymMaster — Workout Live ("Azione")
// Mobile-first interface for the workout
// ============================================

import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useLocation, useNavigate, Link } from 'react-router-dom';
import { api } from '../config/api.js';
import { useAuth } from '../contesti/AuthContesto.jsx';
import { useLingua } from '../hooks/useLingua.js';
import Testo from '../i18n/Testo.jsx';
import { localeCorrente } from '../i18n/index.js';
import { accoda, inviaOra, togliDallaCoda, togliSessioneDallaCoda, rimettiInCoda } from '../utils/codaSerie.js';
import { useCodaSerie, useVoceInCoda } from '../hooks/useCodaSerie.js';
import { entro, chiudiNotificheRecupero } from '../utils/push.js';
import { indicizzaEsercizi, cerca, preferitiPrima } from '../utils/ricerca.js';
import { usePreferiti } from '../hooks/usePreferiti.js';
import { useBilancieri } from '../hooks/useBilancieri.js';
import { useAPezzi } from '../hooks/useAPezzi.js';
import { statoDaSessione, eserciziIncompleti, completaEsercizi, serieDiOggi, limitaSerieOggi, SERIE_MAX_OGGI, ESERCIZIO_EXTRA, formDaProgressiSalvati, leggiProgressi, scriviProgressi, togliProgressi, eserciziIniziali } from '../utils/ripresa.js';
import { accodaVoci } from '../utils/accodaScheda.js';
import { propostaCarico, propostaAggiustamentoSessione, incrementoPer, aggiornaAggiustamentiPerEsercizio, regolaDellaVoce } from '../utils/progressione.js';
import { diLavoro, contaDiLavoro, volumeDi, ordinaSerie, rampaRiscaldamento, pesoDrop } from '../utils/tipiSerie.js';
import { SECONDI_MAX, forbiceSecondi, forbiceDelCronometro, statoCronometro, richiestaDellaVoce, testoSerieATempo, formattaRecord, formattaSecondi, zavorraDi } from '../utils/serieATempo.js';
import { usePushNotifiche } from '../hooks/usePushNotifiche.js';
import { bilanciereDi, dischiPerLato, descriviDischi } from '../utils/dischi.js';
import { dischiDi, manubriPer } from '../utils/pesiPalestra.js';
import { useWakeLock } from '../hooks/useWakeLock.js';
import { useTimer, formattaTempo } from '../hooks/useTimer.js';
import { leggiRecupero, salvaRecupero, togliRecupero } from '../utils/recupero.js';
import { mostraNotificaFine, avvisoPerRecupero } from '../utils/segnaleFine.js';
import { passoDopoSerie, giroDi, gruppiDi, eCardioOriscaldamento, haRecupero } from '../utils/superset.js';
import { ATTESA_ANNULLA_MS, rinumera, copiaDi, serieOggiDopoCopia, suggerimentoDaMostrare, segnaSuggerimentoVisto } from '../utils/scorriSerie.js';
import { togliEsercizio, puoTogliere, serieDaTogliere, indiceDopo, indicePrima } from '../utils/togliEsercizio.js';
import { RIAPERTURA_MAX_MINUTI } from '../utils/costanti.js';
import { usaRir, scalaDi, formattaSforzo, chiaveEtichettaSforzo, statoRispettoTarget, formattaObiettivoSforzo } from '../utils/sforzo.js';
import { supportaCaricoConSegno, modalitaDaPeso, pesoDaModalita, formattaCarico } from '../utils/carico.js';
import { formattaPeso, formattaNumero, formattaData, formattaDurata, nomeEsercizio, nomeGruppo, nomeAttrezzatura, titoloAllenamento } from '../utils/formattatori.js';
import { datiDalRiepilogo, gruppiDaSerie } from '../utils/cartolinaAllenamento.js';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Shuffle, RotateCcw, Zap, Flag, Trophy, X, Star, ArrowLeftRight,
  Plus, Video, Check, SkipForward, CheckCircle2, ChevronDown, Lock, Share2, ListPlus, Trash2
} from 'lucide-react';
import FineAllenamento from '../componenti/specifici/FineAllenamento.jsx';
import CartolinaAllenamento from '../componenti/specifici/CartolinaAllenamento.jsx';
import RigaSerieScorrevole from '../componenti/specifici/RigaSerieScorrevole.jsx';
import BannerAffluenza from '../componenti/specifici/BannerAffluenza.jsx';
import FoglioRiserva from '../componenti/specifici/FoglioRiserva.jsx';
import FoglioAccodaScheda from '../componenti/specifici/FoglioAccodaScheda.jsx';
import CronometroSerie from '../componenti/specifici/CronometroSerie.jsx';
import SceltaBilanciere from '../componenti/specifici/SceltaBilanciere.jsx';
import {
  eCardioEsercizio,
  scambiaConRiserva,
  ripristinaOriginale,
  appartieneASlot,
  serieFatteNelSlot,
  prossimoNumeroSerie,
  chiaveSlotDi,
  chiaveSlotDiSerie,
  saltateNelSlot,
  statoRiservaCarico,
  esercizioOriginaleDi,
  alternativeDellaScheda
} from '../utils/riserva.js';

/** The load proposal by outcome: label (a translation key) and colors of the card */
const STILE_PROPOSTA = {
  sali: { etichetta: 'workoutLive.proposta.sali', colore: 'var(--successo)', bordo: 'var(--successo)', sfondo: 'var(--successo-dim)' },
  resta: { etichetta: 'workoutLive.proposta.resta', colore: 'var(--accent)', bordo: 'var(--accent-glow)', sfondo: 'var(--accent-dim)' },
  scarico: { etichetta: 'workoutLive.proposta.scarico', colore: 'var(--avviso)', bordo: 'var(--avviso)', sfondo: 'var(--bg-terziario)' }
};
const kg = n => n.toLocaleString(localeCorrente(), { maximumFractionDigits: 2 });
/** Now, read in event handlers (a rest that starts), not while rendering */
const adesso = () => Date.now();

/** How long "Termina" (finish) waits for the queue to send, before showing the summary offline */
const ATTESA_CHIUSURA_MS = 8000;
/** A set is usually sent in a moment: the warning only for those stuck for a few seconds */
const CODA_FERMA_MS = 3000;
/** What the queue needs for a workout (also to recreate it, if it disappears on the server) */
const perLaCoda = s => ({ id: s.id, schedaId: s.schedaId, dataInizio: s.dataInizio });

/** The exercises of the workout by id: the live ones, the plan's and the ones they replaced */
const eserciziPerIdDi = (eserciziLive, sessione) => {
  const perId = new Map();
  for (const es of [...eserciziLive, ...(sessione?.scheda?.esercizi ?? [])]) {
    if (es?.esercizioId && es?.esercizio) perId.set(es.esercizioId, es.esercizio);
    if (es?.esercizioOriginale?.esercizioId && es?.esercizioOriginale?.esercizio) {
      perId.set(es.esercizioOriginale.esercizioId, es.esercizioOriginale.esercizio);
    }
  }
  return perId;
};

/** What is kept of a set logged as skipped: enough to delete it with its exercise */
const rigaSaltata = ({ esercizioId, esercizioPrevistoId, idClient }) => ({ esercizioId, esercizioPrevistoId: esercizioPrevistoId ?? null, idClient });

/** Total working-set volume for the summary screen, enriched with exercise load types. */
const volumeRiepilogoDi = (serieCompletate, eserciziLive, sessione, pesoCorporeo) => {
  const perId = eserciziPerIdDi(eserciziLive, sessione);
  return volumeDi(
    serieCompletate.map(s => (s.esercizio ? s : { ...s, esercizio: perId.get(s.esercizioId) })),
    pesoCorporeo ?? null
  );
};

export default function WorkoutLive() {
  const { t } = useLingua();
  const { id } = useParams();
  const location = useLocation();
  const naviga = useNavigate();
  const wakeLock = useWakeLock();
  // A rest still running when the app was closed carries on, with the time
  // that passed meanwhile (utils/recupero.js)
  const [recuperoSalvato] = useState(() => leggiRecupero(id, Date.now()));
  const recuperoRef = useRef(recuperoSalvato);
  // The end of the rest when the beep cannot play (hooks/useTimer.js): the
  // notification from the page, or without permission a notice on screen
  const [fineSenzaSuono, setFineSenzaSuono] = useState(null);
  const avvisaFineSenzaSuono = (modo) => {
    const prossimo = recuperoRef.current?.prossimo;
    const contenuto = {
      titolo: t('workoutLive.recupero.fineTitolo'),
      messaggio: prossimo ? t('workoutLive.recupero.fineMessaggio', { prossimo }) : t('workoutLive.recupero.fineMessaggioSenza'),
      percorso: `/allenamento/${id}`
    };
    const avvisoVisivo = `${contenuto.titolo} · ${contenuto.messaggio}`;
    if (avvisoPerRecupero(modo, recuperoRef.current?.tipo) !== 'notifica') return setFineSenzaSuono(avvisoVisivo);
    mostraNotificaFine(contenuto).then(mostrata => { if (!mostrata) setFineSenzaSuono(avvisoVisivo); });
  };
  const timer = useTimer(recuperoSalvato?.fine ?? null, { senzaSuono: avvisaFineSenzaSuono });
  // With push notifications on, the end of the rest arrives even with the screen locked
  const push = usePushNotifiche();
  const avvisoRecuperoRef = useRef(recuperoSalvato?.avvisato ?? false);
  // Sets, skips and "Termina" go through the queue on the phone (utils/codaSerie.js):
  // they are sent right away if there is a network, otherwise as soon as it is back
  const { utente } = useAuth();
  const utenteId = utente?.id;
  const rirAttivo = usaRir(utente);
  const scalaSforzo = scalaDi(utente);
  const coda = useCodaSerie(utenteId);

  // --- Progress persistence in localStorage ---
  // Unique key per session: survives tab kill / app switch
  const salvaTimeoutRef = useRef(null);

  // Restore the saved state (if any): read only once, on the first render
  const [ss] = useState(() => leggiProgressi(id));

  const [sessione, setSessione] = useState(location.state?.sessione || null);
  // Opened when it was already over: an end-of-rest notification tapped hours
  // later, another device. It is shown as finished, without the stopwatch
  // running from the start of the workout
  const giaConclusa = Boolean(sessione?.dataFine);
  const [esercizioIdx, setEsercizioIdx] = useState(ss ? ss.esercizioIdx : 0);
  const [serieCorrente, setSerieCorrente] = useState(ss ? ss.serieCorrente : 1);
  const [form, setForm] = useState(ss
    ? formDaProgressiSalvati(ss)
    : { peso: '', rep: '', rpe: null, minuti: '', resistenza: '', drop: [], alCedimento: false, modalitaCarico: null });
  const [aggiustamentiSessione, setAggiustamentiSessione] = useState({});
  const aggiustamentoSessione = aggiustamentiSessione[esercizioIdx] ?? null;
  const aggiornaAggiustamentoSessione = (indice, proposta) =>
    setAggiustamentiSessione(prec => aggiornaAggiustamentiPerEsercizio(prec, indice, proposta));
  const [serieCompletate, setSerieCompletate] = useState(ss ? ss.serieCompletate : []);
  const [mostraRiepilogo, setMostraRiepilogo] = useState(false);
  // The workout card to share, opened from the summary with a tap
  const [mostraCartolina, setMostraCartolina] = useState(false);
  const [riprendendo, setRiprendendo] = useState(false);
  const [chiudendo, setChiudendo] = useState(false);
  // "Termina" first asks what time you finished (componenti/specifici/FineAllenamento.jsx)
  const [chiediFine, setChiediFine] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [fineScelta, setFineScelta] = useState(null);
  // "Termina" queued: while it is there the workout is closed only on the
  // phone; once sent, the server's response brings the records and the end
  const [idChiusura, setIdChiusura] = useState(null);
  const chiusura = useVoceInCoda(utenteId, idChiusura);
  const [mostraSelettoreEsercizi, setMostraSelettoreEsercizi] = useState(false);
  const [mostraRicercaEsercizi, setMostraRicercaEsercizi] = useState(false);
  const [mostraFoglioRiserva, setMostraFoglioRiserva] = useState(false);
  const [saltatePerEsercizio, setSaltatePerEsercizio] = useState(() => ss?.saltatePerEsercizio ?? {});
  // The sets logged as skipped, with their keys: they go with their exercise when it is taken out
  const [serieSaltate, setSerieSaltate] = useState(() => ss?.serieSaltate ?? []);
  const [catalogoEsercizi, setCatalogoEsercizi] = useState([]);
  const [ricercaTesto, setRicercaTesto] = useState('');
  // The exercises restored from localStorage (extras and appended plans
  // included, with their values), otherwise the plan's ones (if the session
  // already comes from the previous page; if not, on load)
  const [eserciziLive, setEserciziLive] = useState(() => eserciziIniziali(ss, location.state?.sessione));
  const [caricamento, setCaricamento] = useState(!location.state?.sessione);
  // Rest started by the last set: it is active until the timer reaches zero
  // (timerAttivo, derived from the timer without an effect that turns it off)
  const [recuperoAvviato, setRecuperoAvviato] = useState(Boolean(recuperoSalvato));
  // Duration of the rest in progress: the progress bar cannot use the current
  // exercise's one, which after the automatic switch is already the next one
  const [durataRecupero, setDurataRecupero] = useState(recuperoSalvato?.durata ?? 0);
  // Rest at the top of the screen instead of in place of the fields: after the
  // last set the next exercise is already shown, so during the rest you see
  // what is coming and can move to the machine.
  const [recuperoInCima, setRecuperoInCima] = useState(recuperoSalvato?.inCima ?? false);
  // The exercise whose set started the rest: once finished, "one more set" of it
  // from the bar at the top, without going through the exercise picker
  const [recuperoDi, setRecuperoDi] = useState(recuperoSalvato?.esercizio ?? null);
  // In a superset or circuit: the rest after the round ('giro') or the pause
  // between two members of the same round ('pausa'); null otherwise
  const [tipoRecupero, setTipoRecupero] = useState(recuperoSalvato?.tipo ?? null);
  const timerAttivo = recuperoAvviato && !(timer.secondiRimasti === 0 && !timer.inCorso);
  const nuoviRecord = chiusura.risposta?.recordPersonali || [];
  // Closed hours after the last set: the server makes it end there (and it cannot be resumed)
  const finitoAllUltimaSerie = chiusura.risposta?.dimenticata ? new Date(chiusura.risposta.dati.dataFine) : null;
  // Ended at a time picked long before now: the server no longer lets it be
  // resumed (RIAPERTURA_MAX_MINUTI after the end). Still queued on the phone,
  // instead, it is resumed by taking "Termina" out of the queue
  const fineChiusura = chiusura.risposta?.dati?.dataFine ? new Date(chiusura.risposta.dati.dataFine) : (fineScelta != null ? new Date(fineScelta) : null);
  const [mostraVideo, setMostraVideo] = useState(false);
  const [mostraSerieCompletate, setMostraSerieCompletate] = useState(false);
  const [tempoInizio, setTempoInizio] = useState(() => ss ? ss.tempoInizio : Date.now());
  const [oraAttuale, setOraAttuale] = useState(new Date());
  // The last time you did each exercise, in any plan
  const [ultimiCarichi, setUltimiCarichi] = useState({});
  // A double tap recorded the same set twice: after a set the buttons
  // rest for a moment
  const inviandoRef = useRef(false);
  const [inviando, setInviando] = useState(false);
  const riposaUnAttimo = () => {
    inviandoRef.current = true;
    setInviando(true);
    setTimeout(() => {
      inviandoRef.current = false;
      setInviando(false);
    }, 600);
  };

  /** Queue a set (done or skipped) and try to send it right away */
  const registraSerie = (dati) => {
    // A deletion waiting for its "Undo" goes first: the numbers of this set
    // already count it, and the server must see them in the same order
    chiudiAvviso();
    const voce = accoda(utenteId, { tipo: 'serie', sessione: perLaCoda(sessione), dati });
    inviaOra(utenteId).catch(err => console.error('Invio della serie:', err));
    return voce;
  };

  // --- Swipe a set (utils/scorriSerie.js, RigaSerieScorrevole) ---
  // The notice with "Undo" after a set deleted or copied. A deletion changes
  // the list on the phone right away and reaches the server (the queue's
  // eliminaSerie) only when the notice goes away: after ATTESA_ANNULLA_MS, or
  // earlier when something else must come after it (another set, "Termina",
  // leaving the page or the app). A copy is already logged: its "Undo"
  // deletes it.
  const [avviso, setAvviso] = useState(null);
  const avvisoRef = useRef(null);
  const timerAvvisoRef = useRef(null);
  const [suggerimentoScorri, setSuggerimentoScorri] = useState(() => suggerimentoDaMostrare());

  const inviaEliminazione = (...chiavi) => {
    if (!chiavi.length) return;
    chiavi.forEach(idClient => accoda(utenteId, { tipo: 'eliminaSerie', sessione: perLaCoda(sessione), dati: { idClient } }));
    inviaOra(utenteId).catch(err => console.error('Invio dell\'eliminazione:', err));
  };

  const mostraAvviso = (dati) => {
    clearTimeout(timerAvvisoRef.current);
    avvisoRef.current = dati;
    setAvviso(dati);
    timerAvvisoRef.current = setTimeout(chiudiAvviso, ATTESA_ANNULLA_MS);
  };

  /** The notice goes away: a deletion waiting for it is sent now */
  function chiudiAvviso() {
    clearTimeout(timerAvvisoRef.current);
    const attuale = avvisoRef.current;
    avvisoRef.current = null;
    if (!attuale) return;
    setAvviso(null);
    if (attuale.genere === 'elimina') inviaEliminazione(attuale.idClient);
    if (attuale.genere === 'esercizio') inviaEliminazione(...attuale.idClient);
  }

  /**
   * The list of exercises is about to change: an exercise just taken out can
   * no longer be put back as it was, so its notice goes away
   */
  function chiudiAvvisoEsercizio() {
    if (avvisoRef.current?.genere === 'esercizio') chiudiAvviso();
  }

  /** The notice goes away without sending anything (the workout is being thrown away) */
  const scartaAvviso = () => {
    clearTimeout(timerAvvisoRef.current);
    avvisoRef.current = null;
    setAvviso(null);
  };

  // Leaving the page or the app (it may be closed from the background) sends
  // the deletion: the list saved on the phone no longer has that set
  const chiudiAvvisoRef = useRef(chiudiAvviso);
  useLayoutEffect(() => { chiudiAvvisoRef.current = chiudiAvviso; });
  useEffect(() => {
    const nascosta = () => { if (document.visibilityState === 'hidden') chiudiAvvisoRef.current(); };
    document.addEventListener('visibilitychange', nascosta);
    return () => {
      document.removeEventListener('visibilitychange', nascosta);
      chiudiAvvisoRef.current();
    };
  }, []);

  const vistoSuggerimento = () => {
    if (!suggerimentoScorri) return;
    setSuggerimentoScorri(false);
    segnaSuggerimentoVisto();
  };

  const salvaProgressi = useCallback(stato => scriviProgressi(id, stato), [id]);
  const statoAttuale = () => ({ esercizioIdx, serieCorrente, form, serieCompletate, eserciziLive, tempoInizio, saltatePerEsercizio, serieSaltate });

  // --- Save progress in localStorage (500ms debounce) ---
  // The delay only avoids writing on every keystroke in the fields. Recorded
  // sets are saved right away, in completaSerie/saltaSerie: if the app were
  // closed in that half second, on reopening the set would show as still to do
  // and would be recorded a second time.
  useEffect(() => {
    if (!id || mostraRiepilogo || giaConclusa) return; // Do not save after completion

    if (salvaTimeoutRef.current) clearTimeout(salvaTimeoutRef.current);
    salvaTimeoutRef.current = setTimeout(
      () => salvaProgressi({ esercizioIdx, serieCorrente, form, serieCompletate, eserciziLive, tempoInizio, saltatePerEsercizio, serieSaltate }), 500);

    return () => {
      if (salvaTimeoutRef.current) clearTimeout(salvaTimeoutRef.current);
    };
  }, [esercizioIdx, serieCorrente, form, serieCompletate, eserciziLive, tempoInizio, saltatePerEsercizio, serieSaltate, id, mostraRiepilogo, giaConclusa, salvaProgressi]);

  /** Clear the saved progress (completion or abandonment) */
  const pulisciProgressi = useCallback(() => {
    togliProgressi(id);
    togliRecupero(id);
  }, [id]);

  // Update the clock every second
  useEffect(() => {
    const interval = setInterval(() => setOraAttuale(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  /** The point where you were, rebuilt from the sets on the server (utils/ripresa.js) */
  const ricostruisci = useCallback((dati) => {
    const stato = statoDaSessione(dati);
    const saltateMap = {};
    for (const s of dati.logSerie ?? []) {
      if (diLavoro(s) && !s.completato) {
        const chiave = chiaveSlotDiSerie(s);
        saltateMap[chiave] = (saltateMap[chiave] ?? 0) + 1;
      }
    }
    setEserciziLive(stato.eserciziLive);
    // An extra done only as a backup comes back with just its names: its
    // muscle group and equipment are looked up by name in the catalog
    const mancanti = eserciziIncompleti(stato.eserciziLive);
    if (mancanti.length > 0) {
      Promise.all(mancanti.map(es =>
        api.get(`/esercizi?ricerca=${encodeURIComponent(es.nome)}`)
          .then(r => (r.dati || []).find(x => x.id === es.id) ?? null)
          .catch(() => null)
      )).then(trovati => setEserciziLive(prima => completaEsercizi(prima, trovati)));
    }
    setSerieCompletate(stato.serieCompletate);
    setEsercizioIdx(stato.esercizioIdx);
    setSerieCorrente(stato.serieCorrente);
    setTempoInizio(stato.tempoInizio);
    setSaltatePerEsercizio(saltateMap);
    setSerieSaltate((dati.logSerie ?? []).filter(s => !s.completato).map(rigaSaltata));
  }, []);

  // Load the session if it does not come from the state
  useEffect(() => {
    if (!sessione && id) {
      api.get(`/sessioni/${id}`)
        .then(r => {
          setSessione(r.dati);
          // Finished: nothing to rebuild, the screen says it is over
          if (ss || r.dati.dataFine) return;
          // Nothing in the browser (resumed from the history, another device):
          // the point where you were is rebuilt from the sets on the server
          ricostruisci(r.dati);
        })
        .catch(() => naviga('/schede'))
        .finally(() => setCaricamento(false));
    }
  }, [id, sessione, ss, naviga, ricostruisci]);

  // Already over: progress left in the browser would bring it back as in
  // progress, and the end-of-rest notification would keep leading here
  const { resetta: azzeraRecupero } = timer;
  useEffect(() => {
    if (!giaConclusa) return;
    pulisciProgressi();
    azzeraRecupero();
    chiudiNotificheRecupero();
  }, [giaConclusa, pulisciProgressi, azzeraRecupero]);

  // Back in the app, the end-of-rest notification has done its job: it does
  // not stay among the notifications until the end of the workout
  useEffect(() => {
    const tornato = () => { if (document.visibilityState === 'visible') chiudiNotificheRecupero(); };
    document.addEventListener('visibilitychange', tornato);
    return () => document.removeEventListener('visibilitychange', tornato);
  }, []);

  // Enable the wake lock (enable and disable do not change between renders)
  const { attiva: attivaWakeLock, disattiva: disattivaWakeLock } = wakeLock;
  useEffect(() => {
    if (giaConclusa) return;
    attivaWakeLock();
    return () => disattivaWakeLock();
  }, [giaConclusa, attivaWakeLock, disattivaWakeLock]);

  // Last time's loads for each scheduled exercise, active/original swap, and
  // plan backups (prefetched so plan backups have their history offline too).
  // Merges responses so an original exercise's load stays available after swapping.
  const carichiCaricatiRef = useRef({ sessioneId: null, ids: new Set() });
  const idEsercizi = useMemo(() => {
    const principali = eserciziLive.flatMap(e => [e.esercizioId, e.esercizioOriginale?.esercizioId]).filter(Boolean);
    const riserve = eserciziLive.flatMap(e => alternativeDellaScheda(e).map(a => a.id));
    return [...new Set([...principali, ...riserve])].join(',');
  }, [eserciziLive]);

  useEffect(() => {
    if (!sessione?.id || !idEsercizi) return;
    if (carichiCaricatiRef.current.sessioneId !== sessione.id) {
      carichiCaricatiRef.current = { sessioneId: sessione.id, ids: new Set() };
    }
    const mancanti = idEsercizi
      .split(',')
      .map(Number)
      .filter(idNum => idNum > 0 && !carichiCaricatiRef.current.ids.has(idNum))
      .slice(0, 50);
    if (mancanti.length === 0) return;
    let annullato = false;
    api.get(`/sessioni/ultimi-carichi?esercizi=${mancanti.join(',')}&escludi=${sessione.id}`)
      .then(r => {
        if (annullato) return;
        mancanti.forEach(idNum => carichiCaricatiRef.current.ids.add(idNum));
        setUltimiCarichi(prev => ({ ...prev, ...(r.dati || {}) }));
      })
      .catch(() => { /* the reference is a help: without it, we carry on */ });
    return () => { annullato = true; };
  }, [sessione?.id, idEsercizi]);

  const apriRicerca = async () => {
    setMostraRicercaEsercizi(true);
    if (catalogoEsercizi.length === 0) {
      try {
        const r = await api.get('/esercizi');
        setCatalogoEsercizi(r.dati || []);
      } catch (err) { console.error(err); }
    }
  };

  const aggiungiEsercizioExtra = (es) => {
    const nuovoEsercizio = {
      esercizioId: es.id,
      esercizio: es,
      ...ESERCIZIO_EXTRA,
      // A unilateral exercise counts its reps per side, as in a new plan
      perLato: es.laterality === 'Unilateral'
    };
    const aggiornati = [...eserciziLive, nuovoEsercizio];
    allungaAllenamento(aggiornati, aggiornati.length - 1);
    setRicercaTesto('');
    setMostraRicercaEsercizi(false);
  };

  // "Accoda una scheda" (append a plan): the exercises chosen come after the
  // others with their plan's values, and the workout goes to the first of them
  // (utils/accodaScheda.js). The appended plan does not count as a workout of it.
  const [mostraAccoda, setMostraAccoda] = useState(false);
  const accodaScheda = (voci) => {
    setMostraAccoda(false);
    const { eserciziLive: aggiornati, indice } = accodaVoci(eserciziLive, voci);
    if (indice != null) allungaAllenamento(aggiornati, indice);
  };

  /**
   * The workout with exercises added (an extra, an appended plan), then to
   * `indice`. Saved right away, not after the usual half second: the
   * exercises added must come back on reopening even before any set of theirs.
   */
  function allungaAllenamento(aggiornati, indice) {
    chiudiAvvisoEsercizio();
    setEserciziLive(aggiornati);
    salvaProgressi({ ...statoAttuale(), eserciziLive: aggiornati });
    cambiaEsercizio(indice);
  }

  const esercizi = eserciziLive;
  const esercizioAttuale = esercizi[esercizioIdx];
  // The picker stays on screen for a moment while it closes, with the rows of
  // the render before: a tap on them after an exercise was taken out would
  // act on places in a list that is no longer the workout's
  const eserciziRef = useRef(esercizi);
  useLayoutEffect(() => { eserciziRef.current = esercizi; });
  const elencoSuperato = () => eserciziRef.current !== esercizi;

  // Typo-tolerant search on the Italian name and the English original (utils/ricerca.js),
  // with the user's favorites first
  const { preferiti } = usePreferiti();
  const indiceRicerca = useMemo(() => indicizzaEsercizi(catalogoEsercizi), [catalogoEsercizi]);
  const eserciziFiltrati = useMemo(
    () => preferitiPrima(cerca(indiceRicerca, ricercaTesto), preferiti),
    [indiceRicerca, ricercaTesto, preferiti]
  );
  const { visibili: eserciziVisibili, restanti, mostraAltri } = useAPezzi(eserciziFiltrati);

  // --- Tracking of completed exercises ---
  // An exercise slot is "completed" when it has as many recorded working sets
  // (on the planned exercise or on a backup) as planned today (serieDiOggi):
  // warm-up and drop sets do not count (utils/tipiSerie.js)
  const contaSeriePerEsercizio = useCallback((idxEsercizio) => {
    const es = esercizi[idxEsercizio];
    if (!es) return 0;
    return serieFatteNelSlot(es, serieCompletate).length;
  }, [esercizi, serieCompletate]);

  // Sets done or skipped: in a superset or circuit the skipped ones are kept
  // on the member (saltate), because the turns go by them. Outside a group
  // saltate is never set, and this is the count of sets done
  const fatteDi = useCallback(
    idxEsercizio => contaSeriePerEsercizio(idxEsercizio) + (esercizi[idxEsercizio]?.saltate ?? 0),
    [esercizi, contaSeriePerEsercizio]);

  const esercizioCompletato = useCallback((idxEsercizio) => {
    const es = esercizi[idxEsercizio];
    if (!es) return false;
    return fatteDi(idxEsercizio) >= serieDiOggi(es);
  }, [esercizi, fatteDi]);

  // Find the next NOT completed exercise (starting from the given index)
  const prossimoEsercizioNonCompletato = useCallback((daDove = 0) => {
    for (let i = daDove; i < esercizi.length; i++) {
      if (!esercizioCompletato(i) && i !== esercizioIdx) return i;
    }
    // If none is found after it, search from the start (exercises skipped earlier)
    for (let i = 0; i < daDove; i++) {
      if (!esercizioCompletato(i) && i !== esercizioIdx) return i;
    }
    return -1; // All completed
  }, [esercizi, esercizioCompletato, esercizioIdx]);

  // Skipped exercises: every other exercise with no sets logged yet
  const eserciziSaltati = esercizi
    .map((es, idx) => ({ ...es, idx }))
    .filter((_, idx) => idx !== esercizioIdx && !esercizioCompletato(idx) && contaSeriePerEsercizio(idx) === 0);

  // Next not completed index (for navigation)
  const prossimoIdx = prossimoEsercizioNonCompletato(esercizioIdx + 1);

  // --- Supersets and circuits (utils/superset.js) ---
  // Labels A1, A2... of the members, the round of the current one, and what
  // comes after this set: the same step completaSerie will take
  const gruppi = useMemo(() => gruppiDi(esercizi), [esercizi]);
  /** For each exercise, the sets done or skipped; the current one as if this set were done */
  const fatteDopoQuesta = () => esercizi.map((_, i) => (i === esercizioIdx ? serieCorrente : fatteDi(i)));
  const giro = giroDi(esercizi, esercizi.map((_, i) => fatteDi(i)), esercizioIdx);
  const passoPrevisto = giro ? passoDopoSerie(esercizi, fatteDopoQuesta(), esercizioIdx) : null;
  /** "A2 · Rowing" in a group, the name alone outside */
  const nomeConEtichetta = i => (gruppi[i] ? `${gruppi[i].etichetta} · ` : '') + nomeEsercizio(esercizi[i].esercizio);

  // Time calculation
  const oreMinuti = oraAttuale.toLocaleTimeString(localeCorrente(), { hour: '2-digit', minute: '2-digit' });
  const dataOdierna = oraAttuale.toLocaleDateString(localeCorrente(), { weekday: 'short', day: 'numeric', month: 'short' });
  
  const millisecondiTrascorsi = Math.max(0, oraAttuale.getTime() - tempoInizio);
  const oreTrascorsi = Math.floor(millisecondiTrascorsi / 3600000);
  const minutiTrascorsi = Math.floor((millisecondiTrascorsi % 3600000) / 60000);
  const secondiTrascorsi = Math.floor((millisecondiTrascorsi % 60000) / 1000);
  const cronometro = `${oreTrascorsi > 0 ? oreTrascorsi + ':' : ''}${oreTrascorsi > 0 ? minutiTrascorsi.toString().padStart(2, '0') : minutiTrascorsi}:${secondiTrascorsi.toString().padStart(2, '0')}`;

  // Sets saved on the phone that have not arrived yet: we say so only when
  // they have been waiting for a few seconds (with a network they go right away)
  const codaFerma = coda.quante > 0 && oraAttuale.getTime() - Date.parse(coda.dalle) > CODA_FERMA_MS;

  // Completed sets for the current slot (original + any backup): warm-up, then each set with its drop sets
  const serieEsercizio = ordinaSerie(
    esercizioAttuale ? serieCompletate.filter(s => appartieneASlot(s, esercizioAttuale)) : []
  );
  const serieEsercizioAttivo = esercizioAttuale
    ? serieEsercizio.filter(s => s.esercizioId === esercizioAttuale.esercizioId)
    : [];

  // The bars the user picked, by exercise
  const { scelte: sceltaBilancieri, scegliBilanciere, bilancierePredefinito } = useBilancieri();
  // With a barbell, the plates to load per side for the weight entered: on
  // the bar the user picked for this exercise, or the equipment's one
  const bilanciere = bilanciereDi(esercizioAttuale?.esercizio, sceltaBilancieri.get(esercizioAttuale?.esercizioId));
  const isCardio = eCardioEsercizio(esercizioAttuale?.esercizio);
  // A timed exercise (plank): a clock instead of the reps, and the weight is optional
  const aTempo = !isCardio && esercizioAttuale?.misura === 'TEMPO';
  const esercizioCorrenteObj = esercizioAttuale?.esercizio;
  const tipoCaricoCorrente = esercizioCorrenteObj?.tipoCarico ?? 'NORMALE';
  const conSegno = !isCardio && supportaCaricoConSegno(esercizioCorrenteObj);
  const alCedimento = !isCardio && Boolean(form.alCedimento);
  const cambiaCedimento = () => setForm(p => {
    const attivo = !p.alCedimento;
    return { ...p, alCedimento: attivo, ...(attivo && { rpe: 10 }) };
  });

  // Last time's sets for the current exercise (or reference weight on original if backup has no history)
  const { carico: caricoPrecedente, pesoOriginale } = isCardio
    ? { carico: null, pesoOriginale: null }
    : statoRiservaCarico({
        voce: esercizioAttuale,
        ultimiCarichi,
        serieCompletate,
        serieCorrente
      });
  const seriePrecedenti = caricoPrecedente?.serie || [];
  // Reference for the set to do: the same set as last time, or the last one
  // done if fewer were done back then
  const riferimento = seriePrecedenti.length
    ? ([...seriePrecedenti].reverse().find(sp => sp.serieNumero === serieCorrente) || seriePrecedenti[seriePrecedenti.length - 1])
    : null;
  const riferimentoCardio = riferimento?.durataMinuti > 0;

  // Signed load mode for bodyweight/assisted exercises: Corpo libero / + Cintura / − Assistito
  const ultimaOggiCorrente = [...serieEsercizioAttivo].reverse().find(diLavoro) ?? null;
  const pesoRiferimento = ultimaOggiCorrente
    ? ultimaOggiCorrente.pesoEffettivo
    : (riferimento && !riferimentoCardio ? riferimento.pesoEffettivo : null);
  const modalitaDefault = tipoCaricoCorrente === 'ASSISTITO'
    ? (ultimaOggiCorrente ? modalitaDaPeso(ultimaOggiCorrente.pesoEffettivo, tipoCaricoCorrente) : 'assistito')
    : modalitaDaPeso(pesoRiferimento, tipoCaricoCorrente);
  const modalitaCarico = form.modalitaCarico ?? modalitaDefault;
  const cambiaModalitaCarico = (nuovaModalita) => setForm(p => ({
    ...p,
    modalitaCarico: nuovaModalita,
    peso: nuovaModalita === 'corpo_libero' ? '' : (p.peso === '0' ? '' : p.peso)
  }));
  const pesoFormCorrente = isCardio
    ? 0
    : conSegno
      ? pesoDaModalita(modalitaCarico, form.peso)
      : (form.peso === '' ? (aTempo ? 0 : null) : parseFloat(form.peso));
  const pesoFormValido = isCardio || (
    pesoFormCorrente != null
    && Number.isFinite(pesoFormCorrente)
    && (conSegno ? (pesoFormCorrente >= -500 && pesoFormCorrente <= 1000) : (pesoFormCorrente >= 0 && pesoFormCorrente <= 1000))
  );
  const dischi = bilanciere
    ? dischiPerLato(conSegno ? (pesoFormCorrente > 0 ? String(pesoFormCorrente) : '') : form.peso, bilanciere.peso, dischiDi(utente?.palestra))
    : null;

  // Today's weight (and sets, or time) from the exercise's progression rule over
  // the last times: the double one when it has none (utils/progressione.js).
  // A timed exercise has a proposal only with the timed rule.
  // The steps are those of the user's gym, when the admin has set its plates and dumbbells.
  const incremento = incrementoPer(esercizioAttuale?.esercizio, utente?.palestra);
  const manubri = manubriPer(esercizioAttuale?.esercizio, utente?.palestra);
  const regolaProgressione = isCardio ? null : regolaDellaVoce(esercizioAttuale);
  const proposta = isCardio || (aTempo && regolaProgressione !== 'TEMPO') ? null : propostaCarico({
    storico: caricoPrecedente?.storico ?? [],
    serieTarget: esercizioAttuale?.serieTarget,
    repTarget: esercizioAttuale?.repTarget,
    incremento,
    manubri,
    scalaSforzo,
    regola: regolaProgressione,
    serieMax: esercizioAttuale?.serieMax,
    secondiTarget: esercizioAttuale?.secondiTarget
  });
  // The countdown of a timed set goes to the shortest time of the target; with the
  // timed rule, to the seconds the progression proposes today (the longest stays
  // the target's). Without a proposal, or without the rule, it is the target's.
  const forbiceObiettivo = aTempo ? forbiceSecondi(esercizioAttuale) : null;
  const forbiceTempo = forbiceDelCronometro(forbiceObiettivo, proposta);
  // What the card says to do: the weight and reps, with the sets of the triple
  // rule, or the time of the timed one with its ballast
  const testoProposta = !proposta ? '' : proposta.secondi != null
    ? [formattaSecondi(proposta.secondi), zavorraDi(proposta.peso)].filter(Boolean).join(' · ')
    : `${conSegno ? formattaCarico(proposta.peso, tipoCaricoCorrente, t) : `${kg(proposta.peso)} kg`} × ${proposta.ripetizioni.min === proposta.ripetizioni.max
      ? proposta.ripetizioni.min
      : `${proposta.ripetizioni.min}-${proposta.ripetizioni.max}`}${proposta.serie != null ? ` · ${t('progressione.proposta.serie', { n: proposta.serie })}` : ''}`;
  const usaProposta = () => {
    setForm(p => ({
      ...p,
      modalitaCarico: conSegno ? modalitaDaPeso(proposta.peso, tipoCaricoCorrente) : p.modalitaCarico,
      // A timed exercise without ballast leaves the weight empty
      peso: proposta.secondi != null && proposta.peso === 0 ? '' : String(conSegno ? Math.abs(proposta.peso) : proposta.peso)
    }));
    // One more set today: only this workout changes, as with the + under the sets
    if (proposta.serie != null && proposta.serie !== serieDiOggi(esercizioAttuale)) cambiaSerieOggi(esercizioIdx, proposta.serie);
  };
  const applicaAggiustamento = () => {
    if (!aggiustamentoSessione) return;
    const nuovoPeso = aggiustamentoSessione.peso;
    setForm(p => ({
      ...p,
      ...(conSegno && { modalitaCarico: modalitaDaPeso(nuovoPeso, tipoCaricoCorrente) }),
      peso: conSegno ? (nuovoPeso === 0 ? '' : String(Math.abs(nuovoPeso))) : String(nuovoPeso)
    }));
    aggiornaAggiustamentoSessione(esercizioIdx, null);
  };

  const riferimentoCompatibile = riferimento && !riferimentoCardio
    && (!conSegno || (riferimento.pesoEffettivo !== 0 && modalitaDaPeso(riferimento.pesoEffettivo, tipoCaricoCorrente) === modalitaCarico));
  const propostaCompatibile = proposta && (!conSegno || modalitaDaPeso(proposta.peso, tipoCaricoCorrente) === modalitaCarico);
  const placeholderPeso = !conSegno
    ? (proposta ? String(proposta.peso) : riferimentoCompatibile ? String(riferimento.pesoEffettivo) : '0')
    : modalitaCarico === 'corpo_libero'
      ? '0'
      : (propostaCompatibile ? String(Math.abs(proposta.peso)) : riferimentoCompatibile ? String(Math.abs(riferimento.pesoEffettivo)) : '0');

  // --- Warm-up and drop sets (utils/tipiSerie.js) ---
  // Before the first working set of the active exercise, the ramp up to
  // today's weight: the one entered, otherwise the proposal or last time's.
  // The heaviest steps above the warm-ups already done remain.
  const lavoroIniziato = serieEsercizioAttivo.some(diLavoro);
  const riscaldamenti = serieEsercizioAttivo.filter(s => s.tipo === 'RISCALDAMENTO');
  const pesoDiLavoro = conSegno && modalitaCarico === 'corpo_libero'
    ? 0
    : ((pesoFormCorrente != null && Number.isFinite(pesoFormCorrente) && pesoFormCorrente !== 0)
      ? pesoFormCorrente
      : (proposta?.peso ?? (riferimento && !riferimentoCardio ? riferimento.pesoEffettivo : 0)));
  const pesoScaldato = Math.max(0, ...riscaldamenti.map(s => s.pesoEffettivo));
  const rampa = isCardio || aTempo || lavoroIniziato
    ? []
    : rampaRiscaldamento(pesoDiLavoro, { incremento, minimo: bilanciere?.peso ?? 0, manubri }).filter(p => p.peso > pesoScaldato);
  // The drop sets of the current set: weight/reps rows below the main one
  const drop = form.drop ?? [];
  const dropIncompleto = drop.some(d => (d.peso === '') !== (d.rep === ''));
  const dropFuoriLimiti = !isCardio && drop.some(d => d.peso !== '' && !((conSegno ? -500 : 0) <= Number(d.peso) && Number(d.peso) <= 1000));
  // A timed set: the clock running, or the seconds written by hand
  const inCorsoTempo = aTempo && form.inizioTempo != null;
  const secondiManuali = parseInt(form.secondi, 10);
  const secondiManualiValidi = Number.isInteger(secondiManuali) && secondiManuali >= 1 && secondiManuali <= SECONDI_MAX;
  // Nothing to log yet: the next tap starts the clock
  const daAvviare = aTempo && !inCorsoTempo && !secondiManualiValidi && pesoFormValido;
  const serieIncompleta = isCardio
    ? !form.minuti
    : aTempo
      ? (!pesoFormValido || (!inCorsoTempo && !secondiManualiValidi))
      : (!pesoFormValido || !form.rep || Number(form.rep) < 0 || dropIncompleto || dropFuoriLimiti);
  const avviaCronometro = () => setForm(p => ({ ...p, inizioTempo: adesso(), secondi: '' }));
  const azzeraCronometro = () => setForm(p => ({ ...p, inizioTempo: null }));

  const aggiungiDrop = () => setForm(p => {
    const righe = p.drop ?? [];
    const base = righe.length ? righe[righe.length - 1].peso : (conSegno ? pesoFormCorrente : p.peso);
    const proposto = pesoDrop(base, incremento, manubri);
    return { ...p, drop: [...righe, { peso: proposto != null ? String(proposto) : '', rep: '' }] };
  });
  const cambiaDrop = (indice, campo, valore) =>
    setForm(p => ({ ...p, drop: (p.drop ?? []).map((d, i) => (i === indice ? { ...d, [campo]: valore } : d)) }));
  const togliDrop = (indice) => setForm(p => ({ ...p, drop: (p.drop ?? []).filter((_, i) => i !== indice) }));

  /**
   * A warm-up set: it shows among the sets done but does not count among
   * the plan's sets and does not start the rest. true if recorded.
   */
  const esercizioPrevistoCorrente = esercizioAttuale?.esercizioOriginale?.esercizioId ?? null;
  const numeroSerieAttivo = prossimoNumeroSerie(esercizioAttuale, serieCompletate, serieCorrente, saltatePerEsercizio);

  // The set counts its reps per side as the plan says (the server copies it into the set)
  const datiPerLato = typeof esercizioAttuale?.perLato === 'boolean' ? { perLato: esercizioAttuale.perLato } : {};

  const registraRiscaldamento = (peso, ripetizioni) => {
    const pesoValido = Number.isFinite(peso) && (conSegno ? (peso >= -500 && peso <= 1000) : peso >= 0);
    if (inviandoRef.current || !pesoValido || !(ripetizioni > 0)) return false;
    riposaUnAttimo();
    const dati = {
      esercizioId: esercizioAttuale.esercizioId,
      ...(esercizioPrevistoCorrente != null && { esercizioPrevistoId: esercizioPrevistoCorrente }),
      serieNumero: riscaldamenti.length + 1,
      tipo: 'RISCALDAMENTO',
      pesoEffettivo: peso,
      repEffettive: ripetizioni,
      ...datiPerLato,
      completato: true
    };
    const voce = registraSerie(dati);
    const nuoveCompletate = [...serieCompletate, { ...dati, idClient: voce.id, registrataIl: voce.il }];
    salvaProgressi({ ...statoAttuale(), serieCompletate: nuoveCompletate });
    setSerieCompletate(nuoveCompletate);
    return true;
  };
  const riscaldamentoDalForm = () => {
    if (registraRiscaldamento(pesoFormCorrente, parseInt(form.rep))) setForm(p => ({ ...p, rep: '' }));
  };

  const completaSerie = () => {
    if (inviandoRef.current || serieIncompleta) return;
    // "Done" saves the seconds that went by, even past the target; without the clock, those typed
    const secondiFatti = !aTempo ? null
      : inCorsoTempo ? statoCronometro(form.inizioTempo, adesso(), forbiceTempo).passati : secondiManuali;
    if (aTempo && !(secondiFatti >= 1)) return;

    const datiSerie = {
      esercizioId: esercizioAttuale.esercizioId,
      ...(esercizioPrevistoCorrente != null && { esercizioPrevistoId: esercizioPrevistoCorrente }),
      serieNumero: numeroSerieAttivo,
      tipo: alCedimento ? 'CEDIMENTO' : 'LAVORO',
      pesoEffettivo: isCardio ? 0 : pesoFormCorrente,
      repEffettive: isCardio || aTempo ? 0 : parseInt(form.rep),
      ...(aTempo && { secondiEffettivi: secondiFatti }),
      ...datiPerLato,
      rpe: form.rpe,
      completato: true,
      ...(isCardio && {
        durataMinuti: parseInt(form.minuti),
        livelloResistenza: parseFloat(form.resistenza) || 0
      })
    };

    // The drop sets done with this set: same number, right after it
    const dropFatti = isCardio || aTempo ? [] : drop.filter(d => d.peso !== '' && d.rep !== '').map(d => ({
      esercizioId: esercizioAttuale.esercizioId,
      ...(esercizioPrevistoCorrente != null && { esercizioPrevistoId: esercizioPrevistoCorrente }),
      serieNumero: numeroSerieAttivo,
      tipo: 'DROP',
      pesoEffettivo: parseFloat(d.peso),
      repEffettive: parseInt(d.rep),
      ...datiPerLato,
      completato: true
    }));

    riposaUnAttimo();
    // With the time they were done: "Termina" proposes the last set as the end when it was long ago
    const registrate = [datiSerie, ...dropFatti].map(dati => {
      const voce = registraSerie(dati);
      return { ...dati, idClient: voce.id, registrataIl: voce.il };
    });
    const nuoveCompletate = [...serieCompletate, ...registrate];
    // Where we go (utils/superset.js): outside a group, once the exercise is
    // finished, straight to the next not completed one; in a superset or
    // circuit, to the next member of the round. This set does not change the
    // state of the others: the counts of this render are the right ones.
    const passo = passoDopoSerie(esercizi, fatteDopoQuesta(), esercizioIdx);
    const verso = passo.prossimoIdx;
    const passaAvanti = verso !== -1 && verso !== esercizioIdx;
    const propostaAgg = !isCardio && !aTempo && (serieCorrente + 1) <= serieDiOggi(esercizioAttuale)
      ? propostaAggiustamentoSessione({
          peso: datiSerie.pesoEffettivo,
          rpeFatto: datiSerie.rpe,
          rpeTarget: esercizioAttuale?.rpeTarget,
          incremento,
          manubri,
          tipoCarico: tipoCaricoCorrente,
          scalaSforzo
        })
      : null;
    aggiornaAggiustamentoSessione(esercizioIdx, propostaAgg);
    if (passaAvanti) {
      const stato = statoEsercizio(verso, form);
      salvaProgressi({ ...statoAttuale(), serieCompletate: nuoveCompletate, esercizioIdx: verso, ...stato });
      setSerieCompletate(nuoveCompletate);
      apriEsercizio(verso);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      // Weight, reps and load mode stay for the next set; effort, drop sets and failure flag reset
      const formDopo = { ...form, ...(conSegno && { modalitaCarico }), rpe: null, drop: [], alCedimento: false, secondi: '', inizioTempo: null };
      salvaProgressi({ ...statoAttuale(), serieCompletate: nuoveCompletate, serieCorrente: serieCorrente + 1, form: formDopo });
      setSerieCompletate(nuoveCompletate);
      setSerieCorrente(serieCorrente + 1);
      setForm(formDopo);
    }

    avviaRecuperoDopo(passo, nuoveCompletate);
  };

  /**
   * The rest after a set, from the step it took (passoDopoSerie): 0 means
   * straight on, no timer. Outside a group, the exercise's rest. In a group,
   * the pause between members is only on the screen; the rest after the
   * round also sends the end-of-rest push, once per round.
   */
  const avviaRecuperoDopo = (passo, serieDopo) => {
    const verso = passo.prossimoIdx;
    const inGruppo = Boolean(gruppi[esercizioIdx]);
    if (!(passo.recuperoSecondi > 0)) {
      fermaRecupero();
      return;
    }
    const stessa = verso === -1 || verso === esercizioIdx;
    const numero = stessa ? serieCorrente + 1 : statoEsercizio(verso, form, serieDopo).serieCorrente;
    const nome = nomeEsercizio(esercizi[stessa ? esercizioIdx : verso].esercizio);
    const versoInGruppo = !stessa && gruppi[verso] && gruppi[verso].lettera === gruppi[esercizioIdx]?.lettera;
    const prossimo = inGruppo && passo.fineGiro && (stessa || versoInGruppo)
      ? t('workoutLive.recupero.notificaGiro', { giro: numero, nome })
      : t('workoutLive.recupero.notifica', { nome, numero });
    const tipo = inGruppo ? (passo.fineGiro ? 'giro' : 'pausa') : null;
    avviaRecupero(passo.recuperoSecondi, !stessa, prossimo, esercizioIdx, { tipo, avvisa: tipo !== 'pausa' });
  };

  // A skipped set counts as done: the same step as a set (passoDopoSerie).
  // Outside a group nothing else changes and no rest starts. In a superset or
  // circuit it is kept on the member (saltate), and a skip that closes the
  // round starts the rest after the round only if someone did a set in it.
  const saltaSerie = () => {
    if (inviandoRef.current) return;
    riposaUnAttimo();
    const datiSaltata = {
      esercizioId: esercizioAttuale.esercizioId,
      ...(esercizioPrevistoCorrente != null && { esercizioPrevistoId: esercizioPrevistoCorrente }),
      serieNumero: numeroSerieAttivo,
      pesoEffettivo: 0,
      repEffettive: 0,
      completato: false,
      motivoSaltoEsercizio: 'Saltata'
    };
    const voce = registraSerie(datiSaltata);
    const nuoveSaltate = [...serieSaltate, rigaSaltata({ ...datiSaltata, idClient: voce.id })];
    setSerieSaltate(nuoveSaltate);
    const chiaveSaltate = chiaveSlotDi(esercizioAttuale);
    const nuoveSaltatePerEsercizio = {
      ...saltatePerEsercizio,
      [chiaveSaltate]: saltateNelSlot(esercizioAttuale, saltatePerEsercizio) + 1
    };
    setSaltatePerEsercizio(nuoveSaltatePerEsercizio);
    const inGruppo = Boolean(gruppi[esercizioIdx]);
    const eserciziDopo = inGruppo
      ? esercizi.map((es, i) => (i === esercizioIdx ? { ...es, saltate: (es.saltate ?? 0) + 1 } : es))
      : esercizi;
    if (inGruppo) setEserciziLive(eserciziDopo);
    const passo = passoDopoSerie(esercizi, fatteDopoQuesta(), esercizioIdx);
    const verso = passo.prossimoIdx;
    if (verso !== -1 && verso !== esercizioIdx) {
      salvaProgressi({ ...statoAttuale(), saltatePerEsercizio: nuoveSaltatePerEsercizio, serieSaltate: nuoveSaltate, eserciziLive: eserciziDopo, esercizioIdx: verso, ...statoEsercizio(verso, form) });
      aggiornaAggiustamentoSessione(esercizioIdx, null);
      cambiaEsercizio(verso);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      const formDopo = { ...form, rpe: null, alCedimento: false, secondi: '', inizioTempo: null };
      salvaProgressi({ ...statoAttuale(), saltatePerEsercizio: nuoveSaltatePerEsercizio, serieSaltate: nuoveSaltate, eserciziLive: eserciziDopo, serieCorrente: serieCorrente + 1, form: formDopo });
      setSerieCorrente(serieCorrente + 1);
      setForm(formDopo);
      aggiornaAggiustamentoSessione(esercizioIdx, null);
    }
    if (inGruppo && passo.fineGiro) {
      const letteraGruppo = gruppi[esercizioIdx].lettera;
      const qualcunoHaFatto = esercizi.some((es, i) => {
        if (i === esercizioIdx || gruppi[i]?.lettera !== letteraGruppo) return false;
        const fatte = contaSeriePerEsercizio(i);
        return (!(es.saltate > 0) && fatte >= serieCorrente)
          || serieCompletate.some(s => appartieneASlot(s, es) && diLavoro(s) && s.serieNumero === serieCorrente);
      });
      if (qualcunoHaFatto) avviaRecuperoDopo(passo, serieCompletate);
    }
  };

  const prossimoEsercizio = () => {
    // Go to the next NOT completed exercise
    if (prossimoIdx !== -1) {
      cambiaEsercizio(prossimoIdx);
    }
  };

  /**
   * Fields for a new exercise: weight, reps, effort, minutes, drop sets and
   * failure flag are cleared (the previous one's weight, with its plates,
   * would only be misleading: the placeholder shows the proposal or last
   * time's; effort always starts unmarked so untouched sets stay null).
   * Resistance stays.
   */
  const formPerNuovoEsercizio = (f) => ({ ...f, peso: '', rep: '', secondi: '', inizioTempo: null, rpe: null, minuti: '', drop: [], alCedimento: false, modalitaCarico: null });

  const formDaUltimaSerie = (f, es, ultima) => {
    const nuovo = formPerNuovoEsercizio(f);
    if (!ultima) return nuovo;
    if (supportaCaricoConSegno(es?.esercizio)) {
      const modo = modalitaDaPeso(ultima.pesoEffettivo, es.esercizio.tipoCarico);
      return {
        ...nuovo,
        modalitaCarico: modo,
        peso: ultima.pesoEffettivo === 0 ? '' : String(Math.abs(ultima.pesoEffettivo))
      };
    }
    return ultima.pesoEffettivo > 0 ? { ...nuovo, peso: String(ultima.pesoEffettivo) } : nuovo;
  };

  /**
   * Where an exercise starts again: the set after those already done today
   * (it used to start again from set 1, logging the same numbers twice), and
   * the fields for a new exercise with today's weight of this one, if any.
   */
  const statoEsercizio = (indice, f, serie = serieCompletate, lista = esercizi) => {
    const es = lista[indice];
    const fatteSlot = es ? serieFatteNelSlot(es, serie) : [];
    const fatteCorrenti = es
      ? serie.filter(s => s.esercizioId === es.esercizioId && appartieneASlot(s, es) && diLavoro(s))
      : [];
    const ultima = fatteCorrenti[fatteCorrenti.length - 1];
    return {
      // Skipped sets of a superset member count too (saltate, see fatteDi)
      serieCorrente: fatteSlot.length + (es?.saltate ?? 0) + 1,
      form: formDaUltimaSerie(f, es, ultima)
    };
  };

  /** Show another exercise without touching the rest. */
  const apriEsercizio = (nuovoIndice) => {
    const stato = statoEsercizio(nuovoIndice, form);
    setEsercizioIdx(nuovoIndice);
    setSerieCorrente(stato.serieCorrente);
    setForm(stato.form);
    setMostraSelettoreEsercizi(false);
    setMostraFoglioRiserva(false);
    setMostraVideo(false);
  };

  /** Swap current slot with a backup exercise or restore the planned one. */
  const applicaScambioSlot = (nuovaVoce) => {
    chiudiAvvisoEsercizio();
    const eserciziDopo = esercizi.map((es, i) => (i === esercizioIdx ? nuovaVoce : es));
    const fatteCorrenti = serieCompletate.filter(
      s => s.esercizioId === nuovaVoce.esercizioId && appartieneASlot(s, nuovaVoce) && diLavoro(s)
    );
    const ultima = fatteCorrenti[fatteCorrenti.length - 1];
    const nuovoForm = formDaUltimaSerie(form, nuovaVoce, ultima);
    setEserciziLive(eserciziDopo);
    setForm(nuovoForm);
    aggiornaAggiustamentoSessione(esercizioIdx, null);
    setMostraFoglioRiserva(false);
    setMostraVideo(false);
    salvaProgressi({ ...statoAttuale(), eserciziLive: eserciziDopo, form: nuovoForm });
  };

  const scegliRiserva = (nuovaRiserva) => {
    if (!esercizioAttuale) return;
    applicaScambioSlot(scambiaConRiserva(esercizioAttuale, nuovaRiserva));
  };

  const tornaAllOriginale = () => {
    if (!esercizioAttuale?.esercizioOriginale) return;
    applicaScambioSlot(ripristinaOriginale(esercizioAttuale));
  };

  // --- Sets of today (utils/ripresa.js, serieDiOggi) ---
  // One more because today there is strength to spare, one less: only this
  // workout changes, the plan stays as it is. Never fewer than those already done.
  const minimoSerieOggi = indice => limitaSerieOggi(1, fatteDi(indice));
  const cambiaSerieOggi = (indice, quante) => {
    chiudiAvvisoEsercizio();
    setEserciziLive(prev => prev.map((es, i) =>
      (i === indice ? { ...es, serieOggi: limitaSerieOggi(quante, fatteDi(indice)) } : es)));
  };
  const aggiungiSerieOggi = indice => cambiaSerieOggi(indice, (serieDiOggi(esercizi[indice]) ?? 0) + 1);
  const togliSerieOggi = indice => cambiaSerieOggi(indice, (serieDiOggi(esercizi[indice]) ?? 1) - 1);

  // From the bar at the top: back to the exercise just finished, for one more
  // set. The rest goes on, now between two sets of the same exercise
  const ancoraUnaSerie = () => {
    if (recuperoDi == null) return;
    aggiungiSerieOggi(recuperoDi);
    apriEsercizio(recuperoDi);
    setRecuperoInCima(false);
    if (recuperoRef.current) {
      recuperoRef.current = { ...recuperoRef.current, inCima: false };
      salvaRecupero(id, recuperoRef.current);
    }
  };

  // --- Swipe a set: delete (left) and copy (right) ---
  // Only while the workout is open on the phone: not once finished, nor with
  // "Termina" queued. The rows are the current exercise's sets.
  const scorriAttivo = !giaConclusa && !idChiusura && !mostraRiepilogo;
  const tipoDi = s => s.tipo ?? 'LAVORO';

  /**
   * Deletes a set done on the phone now (with its drop sets, the following
   * ones renumbered) and on the server when the notice expires. In a
   * superset or circuit the member simply has one set less: the turns are
   * counted from the sets, so they stay consistent.
   */
  const eliminaSerieFatta = (serie) => {
    if (!scorriAttivo || !serie.idClient) return;
    vistoSuggerimento();
    // A deletion still waiting goes now: the list below already counts it
    chiudiAvviso();
    const { serie: dopo, via } = rinumera(serieCompletate, serie.idClient);
    if (!via.length) return;
    const lavoro = diLavoro(serie);
    const corrente = Boolean(esercizioAttuale && appartieneASlot(serie, esercizioAttuale));
    const serieDopo = lavoro && corrente ? Math.max(1, serieCorrente - 1) : serieCorrente;
    salvaProgressi({ ...statoAttuale(), serieCompletate: dopo, serieCorrente: serieDopo });
    setSerieCompletate(dopo);
    setSerieCorrente(serieDopo);
    aggiornaAggiustamentoSessione(esercizioIdx, null);
    const messaggio = tipoDi(serie) === 'RISCALDAMENTO' ? t('workoutLive.scorri.eliminatoRiscaldamento')
      : tipoDi(serie) === 'DROP' ? t('workoutLive.scorri.eliminatoDrop')
        : tipoDi(serie) === 'CEDIMENTO' ? t('workoutLive.scorri.eliminatoCedimento', { numero: serie.serieNumero })
          : t('workoutLive.scorri.eliminata', { numero: serie.serieNumero });
    mostraAvviso({
      genere: 'elimina',
      idClient: serie.idClient,
      prima: serieCompletate,
      esercizioId: serie.esercizioId,
      esercizioPrevistoId: serie.esercizioPrevistoId ?? null,
      lavoro,
      messaggio
    });
  };

  /**
   * Logs the same set again as the exercise's next one, right away (so it
   * works offline too). It does not start the rest nor move to another
   * exercise; past today's sets it adds one. In a superset or circuit it is
   * one more set of this member only: the next step still comes from the
   * counts (passoDopoSerie). false if it could not be logged.
   */
  const copiaSerieFatta = (serie) => {
    if (!scorriAttivo || inviandoRef.current || !esercizioAttuale || serie.esercizioId !== esercizioAttuale.esercizioId) return false;
    const lavoro = diLavoro(serie);
    const oggiPrima = esercizioAttuale.serieOggi;
    const oggi = lavoro ? serieOggiDopoCopia(serieDiOggi(esercizioAttuale) ?? 0, fatteDi(esercizioIdx)) : null;
    if (lavoro && oggi == null) return false;
    const dati = copiaDi(serie, { prossimoNumero: numeroSerieAttivo, riscaldamenti: riscaldamenti.length });
    if (!dati) return false;
    vistoSuggerimento();
    riposaUnAttimo();
    const voce = registraSerie(dati);
    const nuoveCompletate = [...serieCompletate, { ...dati, idClient: voce.id, registrataIl: voce.il }];
    const alzata = lavoro && oggi !== serieDiOggi(esercizioAttuale);
    const eserciziDopo = alzata
      ? esercizi.map((es, i) => (i === esercizioIdx ? { ...es, serieOggi: oggi } : es))
      : esercizi;
    const serieDopo = lavoro ? serieCorrente + 1 : serieCorrente;
    salvaProgressi({ ...statoAttuale(), serieCompletate: nuoveCompletate, serieCorrente: serieDopo, eserciziLive: eserciziDopo });
    setSerieCompletate(nuoveCompletate);
    setSerieCorrente(serieDopo);
    if (alzata) setEserciziLive(eserciziDopo);
    mostraAvviso({
      genere: 'copia',
      idClient: voce.id,
      esercizioId: serie.esercizioId,
      esercizioPrevistoId: serie.esercizioPrevistoId ?? null,
      lavoro,
      ...(alzata && { indice: esercizioIdx, oggiPrima }),
      messaggio: tipoDi(serie) === 'CEDIMENTO'
        ? t('workoutLive.scorri.copiatoCedimento', { numero: dati.serieNumero })
        : lavoro ? t('workoutLive.scorri.copiata', { numero: dati.serieNumero })
          : t('workoutLive.scorri.copiatoRiscaldamento')
    });
    return true;
  };

  /** The rest in progress is of an exercise that is now at another place in the list (null: gone) */
  const spostaRecupero = (indice) => {
    setRecuperoDi(indice);
    if (!recuperoRef.current) return;
    recuperoRef.current = { ...recuperoRef.current, esercizio: indice };
    salvaRecupero(id, recuperoRef.current);
  };
  /** The load adjustments are kept by place in the list: they follow their exercise */
  const spostaAggiustamenti = (sposta) => setAggiustamentiSessione(prec => Object.fromEntries(
    Object.entries(prec).map(([i, proposta]) => [sposta(Number(i)), proposta]).filter(([i]) => i != null)));

  /**
   * Takes an exercise out of today's workout (utils/togliEsercizio.js), not
   * out of the plan. With sets done it asks first: they are deleted, on the
   * server when the notice expires. "Undo" puts everything back.
   */
  const togliDaOggi = (indice) => {
    if (!scorriAttivo || inviandoRef.current || elencoSuperato() || !puoTogliere(esercizi, serieCompletate, indice)) return;
    const nome = nomeEsercizio(esercizi[indice].esercizio);
    const quante = serieDaTogliere(esercizi, serieCompletate, indice).length;
    if (quante > 0 && !confirm(t('workoutLive.togliEsercizio.conferma', { nome, count: quante }))) return;
    // A deletion still waiting goes now: the lists below already count it
    chiudiAvviso();
    const { idClient, ...dopo } = togliEsercizio({ eserciziLive: esercizi, serieCompletate, serieSaltate, saltatePerEsercizio, esercizioIdx }, indice);
    const eraAperto = indice === esercizioIdx;
    const aperto = eraAperto
      ? statoEsercizio(dopo.esercizioIdx, form, dopo.serieCompletate, dopo.eserciziLive)
      : { serieCorrente, form };
    const prima = { eserciziLive: esercizi, serieCompletate, serieSaltate, saltatePerEsercizio };
    applicaElenco(dopo, aperto);
    spostaAggiustamenti(i => indiceDopo(i, indice));
    spostaRecupero(indiceDopo(recuperoDi, indice));
    if (eraAperto) {
      setMostraVideo(false);
      mettiRecuperoInCima();
    }
    setMostraSelettoreEsercizi(false);
    mostraAvviso({
      genere: 'esercizio',
      idClient,
      prima,
      indice,
      recuperoDi,
      // What was on screen, to go back to it if the exercise taken out was the one open
      ...(eraAperto && { aperto: { serieCorrente, form }, versoIdx: dopo.esercizioIdx }),
      messaggio: t('workoutLive.togliEsercizio.tolto', { nome })
    });
  };

  /** The workout's lists after an exercise taken out or put back, saved right away */
  function applicaElenco({ eserciziLive: lista, serieCompletate: fatte, serieSaltate: saltate, saltatePerEsercizio: perSlot, esercizioIdx: indice }, aperto) {
    salvaProgressi({
      ...statoAttuale(), eserciziLive: lista, serieCompletate: fatte, serieSaltate: saltate, saltatePerEsercizio: perSlot, esercizioIdx: indice, ...aperto
    });
    setEserciziLive(lista);
    setSerieCompletate(fatte);
    setSerieSaltate(saltate);
    setSaltatePerEsercizio(perSlot);
    setEsercizioIdx(indice);
    setSerieCorrente(aperto.serieCorrente);
    setForm(aperto.form);
  }

  /** "Undo" of an exercise taken out: back at its place, with its sets (nothing was sent) */
  const rimettiEsercizio = (a) => {
    // Still where the removal led: back to the exercise. Moved elsewhere since: stay there
    const torna = Boolean(a.aperto) && esercizioIdx === a.versoIdx;
    applicaElenco(
      { ...a.prima, esercizioIdx: torna ? a.indice : indicePrima(esercizioIdx, a.indice) },
      torna ? a.aperto : { serieCorrente, form }
    );
    spostaAggiustamenti(i => indicePrima(i, a.indice));
    spostaRecupero(a.recuperoDi);
  };

  /** "Undo": a deletion puts the set back (nothing was sent); a copy is deleted */
  const annullaAvviso = () => {
    const a = avvisoRef.current;
    scartaAvviso();
    if (!a) return;
    if (a.genere === 'esercizio') return rimettiEsercizio(a);
    const corrente = Boolean(esercizioAttuale && appartieneASlot({
      esercizioId: a.esercizioId,
      esercizioPrevistoId: a.esercizioPrevistoId ?? null
    }, esercizioAttuale));
    if (a.genere === 'elimina') {
      const serieDopo = a.lavoro && corrente ? serieCorrente + 1 : serieCorrente;
      salvaProgressi({ ...statoAttuale(), serieCompletate: a.prima, serieCorrente: serieDopo });
      setSerieCompletate(a.prima);
      setSerieCorrente(serieDopo);
      return;
    }
    const { serie: dopo } = rinumera(serieCompletate, a.idClient);
    const serieDopo = a.lavoro && corrente ? Math.max(1, serieCorrente - 1) : serieCorrente;
    const eserciziDopo = a.indice != null
      ? esercizi.map((es, i) => (i === a.indice ? { ...es, serieOggi: a.oggiPrima } : es))
      : esercizi;
    salvaProgressi({ ...statoAttuale(), serieCompletate: dopo, serieCorrente: serieDopo, eserciziLive: eserciziDopo });
    setSerieCompletate(dopo);
    setSerieCorrente(serieDopo);
    if (a.indice != null) setEserciziLive(eserciziDopo);
    inviaEliminazione(a.idClient);
  };

  /**
   * @param {number} secondi
   * @param {boolean} inCima - rest at the top, above the next exercise
   * @param {string} prossimo - what comes next, for the notification: "Panca piana · serie 2"
   * @param {number} esercizio - index of the exercise whose set starts it
   * @param {{ tipo?: 'giro'|'pausa'|null, avvisa?: boolean }} [opzioni] - tipo: in a superset or
   *   circuit, the rest after the round or a pause in it; avvisa: false for no end-of-rest push
   */
  const avviaRecupero = (secondi, inCima, prossimo, esercizio, { tipo = null, avvisa = true } = {}) => {
    const fine = adesso() + secondi * 1000;
    timer.avvia(secondi, { fine });
    setFineSenzaSuono(null);
    setDurataRecupero(secondi);
    setRecuperoAvviato(true);
    setRecuperoInCima(inCima);
    setRecuperoDi(esercizio);
    setTipoRecupero(tipo);
    // The app's timer stops with the screen locked: tell the server, with
    // this workout, where the tap on the notification comes back to. A
    // pause between two members of a round has no push (short, and you are
    // moving to the next machine): one still pending from before goes away
    if (push.iscritto && avvisa) {
      avvisoRecuperoRef.current = true;
      api.post('/notifiche/push/recupero', { secondi, prossimo, sessioneId: Number(id) }).catch(() => {});
    } else {
      annullaAvvisoRecupero();
    }
    // Kept on the phone: closed and reopened, the app finds the rest where the clock says
    recuperoRef.current = { fine, durata: secondi, inCima, avvisato: avvisoRecuperoRef.current, esercizio, tipo, prossimo };
    salvaRecupero(id, recuperoRef.current);
  };

  /** Rest interrupted or workout finished: no notification */
  const annullaAvvisoRecupero = () => {
    if (!avvisoRecuperoRef.current) return;
    avvisoRecuperoRef.current = false;
    api.delete('/notifiche/push/recupero').catch(() => {});
  };

  const fermaRecupero = () => {
    timer.resetta();
    setRecuperoAvviato(false);
    setRecuperoInCima(false);
    annullaAvvisoRecupero();
    recuperoRef.current = null;
    togliRecupero(id);
  };

  /**
   * The rest is about the body, not the exercise: if it is running it
   * keeps going, at the top, above the exercise just picked
   */
  function mettiRecuperoInCima() {
    if (!timerAttivo) return;
    setRecuperoInCima(true);
    if (recuperoRef.current) {
      recuperoRef.current = { ...recuperoRef.current, inCima: true };
      salvaRecupero(id, recuperoRef.current);
    }
  }

  const cambiaEsercizio = (nuovoIndice) => {
    apriEsercizio(nuovoIndice);
    mettiRecuperoInCima();
  };

  // "Termina" is queued after the sets: it is sent with them, or when the network is back.
  // The summary waits a little for the sending (for the records), then shows anyway.
  // `fine`: the end picked in FineAllenamento, in milliseconds
  const completaAllenamento = async (fine) => {
    if (chiudendo) return;
    setChiudendo(true);
    setFineScelta(fine);
    // A deletion waiting for its "Undo" goes before "Termina"
    chiudiAvviso();
    const voce = accoda(utenteId, {
      tipo: 'completa', sessione: perLaCoda(sessione), dati: { noteFinali: '', fine: new Date(fine).toISOString() }
    });
    try {
      await entro(inviaOra(utenteId), ATTESA_CHIUSURA_MS, 'Rete lenta');
    } catch {
      // No network, or a network that does not respond: it stays queued and is sent later
    }
    annullaAvvisoRecupero();
    chiudiNotificheRecupero();
    setIdChiusura(voce.id);
    setChiediFine(false);
    setMostraRiepilogo(true);
    setChiudendo(false);
    pulisciProgressi(); // Clear localStorage on completion
    wakeLock.disattiva();
  };

  // "Non salvarlo" (don't save it): a try, thrown away. Its sets still on the
  // phone are taken out first: sent after the delete they would find no
  // workout and become a past one, bringing back what was thrown away.
  const eliminaAllenamento = async () => {
    if (eliminando || !confirm(t('workoutLive.elimina.conferma'))) return;
    setEliminando(true);
    scartaAvviso();
    const voci = togliSessioneDallaCoda(utenteId, sessione.id);
    try {
      await api.delete(`/sessioni/${sessione.id}`);
    } catch (err) {
      // Already gone from the server: nothing left to delete
      if (err?.stato !== 404) {
        rimettiInCoda(utenteId, voci);
        setEliminando(false);
        alert(err instanceof TypeError ? t('workoutLive.elimina.senzaRete') : err.message);
        return;
      }
    }
    fermaRecupero();
    chiudiNotificheRecupero();
    pulisciProgressi();
    wakeLock.disattiva();
    naviga('/dashboard', { replace: true });
  };

  const tornaAllAllenamento = () => {
    setIdChiusura(null);
    setFineScelta(null);
    setMostraRiepilogo(false);
    salvaProgressi(statoAttuale());
    wakeLock.attiva();
  };

  // "Ho chiuso per sbaglio" (I closed it by mistake): the session goes back to in
  // progress and you start again from where you were, with the sets already done
  // (they are all still here, in memory)
  const riprendiAllenamento = async () => {
    // Closed without a network: "Termina" is still on the phone, removing it is enough
    if (togliDallaCoda(utenteId, [idChiusura])) {
      tornaAllAllenamento();
      return;
    }
    setRiprendendo(true);
    try {
      await api.patch(`/sessioni/${sessione.id}/riapri`);
      tornaAllAllenamento();
    } catch (err) {
      alert(err.message);
    } finally {
      setRiprendendo(false);
    }
  };

  // Finished, but still in time to resume it (the server says until when):
  // it goes back to in progress from the sets on the server
  const riprendiConclusa = async () => {
    setRiprendendo(true);
    try {
      await api.patch(`/sessioni/${id}/riapri`);
      const r = await api.get(`/sessioni/${id}`);
      ricostruisci(r.dati);
      setSessione(r.dati);
    } catch (err) {
      alert(err.message);
    } finally {
      setRiprendendo(false);
    }
  };

  if (caricamento) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[var(--bg-primario)]">
        <div className="w-12 h-12 border-4 border-[var(--bg-terziario)] border-t-[var(--accent)] rounded-full anima-ruota" />
      </div>
    );
  }

  if (giaConclusa) {
    const fine = new Date(sessione.dataFine);
    const ora = d => d.toLocaleTimeString(localeCorrente(), { hour: '2-digit', minute: '2-digit' });
    const riapribileFino = sessione.riapribileFinoA ? new Date(sessione.riapribileFinoA) : null;
    const riprendibile = riapribileFino && oraAttuale < riapribileFino;
    return (
      <div className="min-h-screen bg-[var(--bg-primario)] flex items-center justify-center p-4">
        <div className="glass-card p-8 max-w-md w-full text-center">
          <div className="w-14 h-14 rounded-2xl bg-[var(--accent-dim)] text-[var(--accent)] flex items-center justify-center mx-auto mb-4">
            <Flag size={28} aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold mb-2">{t('workoutLive.conclusa.titolo')}</h1>
          <p className="text-sm text-[var(--testo-secondario)]">
            {t('workoutLive.conclusa.testo', { giorno: formattaData(fine), ora: ora(fine) })}
          </p>
          {sessione.durataMinuti > 0 && (
            <p className="text-sm text-[var(--testo-secondario)] mt-1">
              {t('workoutLive.conclusa.durata', { durata: formattaDurata(sessione.durataMinuti) })}
            </p>
          )}
          <div className="flex flex-col gap-3 mt-6">
            <button onClick={() => naviga('/storico')} className="btn-primario w-full">
              {t('workoutLive.conclusa.storico')}
            </button>
            {riprendibile && (
              <>
                <button onClick={riprendiConclusa} disabled={riprendendo} className="btn-secondario w-full">
                  {riprendendo ? t('workoutLive.unAttimo') : t('workoutLive.conclusa.riprendi')}
                </button>
                <p className="text-[11px] text-[var(--testo-terziario)] -mt-1">
                  {t('workoutLive.conclusa.riprendiFino', { ora: ora(riapribileFino) })}
                </p>
              </>
            )}
            <button onClick={() => naviga('/dashboard')} className="text-sm text-[var(--testo-secondario)] hover:text-[var(--testo-primario)] py-2">
              {t('workoutLive.riepilogo.tornaDashboard')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Final summary
  if (mostraRiepilogo) {
    const volumeRiepilogo = chiusura.risposta?.dati?.volumeTotaleKg ?? volumeRiepilogoDi(serieCompletate, eserciziLive, sessione, utente?.pesoKg);
    const inizioRiepilogo = sessione?.dataInizio ? new Date(sessione.dataInizio).getTime() : tempoInizio;
    // Also when "Termina" is still queued offline: what the phone knows
    const eserciziRiepilogo = eserciziPerIdDi(eserciziLive, sessione);
    const datiCartolina = datiDalRiepilogo({
      titolo: titoloAllenamento(sessione),
      inizio: inizioRiepilogo,
      fine: fineChiusura?.getTime() ?? null,
      risposta: chiusura.risposta,
      volumeLocale: volumeRiepilogo,
      serie: serieCompletate.filter(diLavoro).length,
      esercizi: gruppiDaSerie(serieCompletate, idEs => eserciziRiepilogo.get(idEs))
    });
    return (
      <div className="min-h-screen bg-[var(--bg-primario)] flex items-center justify-center p-4">
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                    className="glass-card p-8 max-w-md w-full text-center">
          <div className="w-16 h-16 rounded-2xl bg-[var(--accent-dim)] text-[var(--accent)] flex items-center justify-center mx-auto mb-4">
            <Trophy size={32} aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold mb-2">{t('workoutLive.riepilogo.titolo')}</h1>
          {chiusura.inCoda && (
            <p className="text-xs text-[var(--testo-secondario)] px-3 py-2 rounded-[var(--raggio-md)] bg-[var(--bg-terziario)]">
              {t('workoutLive.riepilogo.senzaRete')}
            </p>
          )}
          <div className="grid grid-cols-2 gap-4 my-6">
            <div className="p-3 rounded-[var(--raggio-md)] bg-[var(--bg-terziario)]">
              <p className="text-2xl font-bold testo-gradient">{serieCompletate.filter(diLavoro).length}</p>
              <p className="text-xs text-[var(--testo-terziario)]">{t('workoutLive.riepilogo.serieCompletate')}</p>
            </div>
            <div className="p-3 rounded-[var(--raggio-md)] bg-[var(--bg-terziario)]">
              <p className="text-2xl font-bold testo-gradient">
                {formattaPeso(volumeRiepilogo)} kg
              </p>
              <p className="text-xs text-[var(--testo-terziario)]">{t('workoutLive.riepilogo.volumeTotale')}</p>
            </div>
          </div>

          {/* New records */}
          {nuoviRecord.length > 0 && (
            <div className="mb-6">
              <h3 className="text-lg font-bold text-[var(--successo)] mb-2">{t('workoutLive.riepilogo.nuoviRecord')}</h3>
              {nuoviRecord.map(r => (
                <div key={r.id} className="flex items-center justify-between p-2 rounded bg-[var(--successo-dim)]">
                  <span className="text-sm">{nomeEsercizio(r.esercizio)}</span>
                  <span className="font-bold text-[var(--successo)]">{formattaRecord(r, t)}</span>
                </div>
              ))}
            </div>
          )}

          <button onClick={() => setMostraCartolina(true)} className="btn-secondario w-full mb-3 flex items-center justify-center gap-2">
            <Share2 size={18} aria-hidden="true" />
            {t('workoutLive.riepilogo.condividi')}
          </button>
          <button onClick={() => naviga('/dashboard')} className="btn-primario w-full">
            {t('workoutLive.riepilogo.tornaDashboard')}
          </button>
          {finitoAllUltimaSerie ? (
            <p className="text-xs text-[var(--testo-terziario)] mt-3">
              {t('workoutLive.riepilogo.rimastoAperto', { ora: finitoAllUltimaSerie.toLocaleTimeString(localeCorrente(), { hour: '2-digit', minute: '2-digit' }) })}
            </p>
          ) : !chiusura.inCoda && fineChiusura && oraAttuale - fineChiusura > RIAPERTURA_MAX_MINUTI * 60 * 1000 ? (
            <p className="text-xs text-[var(--testo-terziario)] mt-3">
              {t('workoutLive.riepilogo.terminatoAlle', { ora: fineChiusura.toLocaleTimeString(localeCorrente(), { hour: '2-digit', minute: '2-digit' }) })}
            </p>
          ) : (
            <>
              <button onClick={riprendiAllenamento} disabled={riprendendo} className="btn-secondario w-full mt-3">
                {riprendendo ? t('workoutLive.unAttimo') : t('workoutLive.riepilogo.riprendi')}
              </button>
              <p className="text-[11px] text-[var(--testo-terziario)] mt-2">{t('workoutLive.riepilogo.riprendiEntro', { minuti: RIAPERTURA_MAX_MINUTI })}</p>
            </>
          )}
        </motion.div>
        <AnimatePresence>
          {mostraCartolina && <CartolinaAllenamento dati={datiCartolina} onChiudi={() => setMostraCartolina(false)} />}
        </AnimatePresence>
      </div>
    );
  }

  // Exercise search drawer: during the workout, and to pick the first
  // exercise of a free workout
  const cassettoRicerca = (
  <AnimatePresence>
    {mostraRicercaEsercizi && (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm"
        onClick={(e) => e.target === e.currentTarget && setMostraRicercaEsercizi(false)}
      >
        <motion.div
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', damping: 25, stiffness: 200 }}
          className="glass-card w-full max-w-lg rounded-t-3xl sm:rounded-3xl h-[85vh] flex flex-col overflow-hidden"
        >
          <div className="p-4 border-b border-[var(--bordo)] flex items-center justify-between sticky top-0 bg-[var(--bg-primario)]/90 backdrop-blur-md z-10">
            <h3 className="font-bold text-lg">{t('workoutLive.ricerca.titolo')}</h3>
            <button onClick={() => setMostraRicercaEsercizi(false)} aria-label={t('comune.chiudi')} className="w-8 h-8 flex items-center justify-center rounded-full bg-[var(--bg-terziario)] hover:bg-[var(--bordo-hover)] transition-colors"><X size={16} aria-hidden="true" /></button>
          </div>
          
          <div className="p-4 border-b border-[var(--bordo)]">
            <input
              type="text"
              placeholder={t('workoutLive.ricerca.cerca')}
              value={ricercaTesto}
              onChange={(e) => setRicercaTesto(e.target.value)}
              className="w-full bg-[var(--bg-terziario)] border border-[var(--bordo)] rounded-xl px-4 py-3 text-sm focus:border-[var(--accent)] outline-none"
              autoFocus
            />
          </div>

          <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-2" style={{ paddingBottom: 'calc(16px + var(--safe-bottom))' }}>
            {eserciziVisibili.map((es) => (
              <button
                key={es.id}
                onClick={() => aggiungiEsercizioExtra(es)}
                className="flex items-center justify-between p-3 rounded-xl border border-[var(--bordo)] bg-[var(--bg-terziario)] hover:border-[var(--accent)] hover:bg-[var(--accent-dim)] transition-colors text-left"
              >
                <div>
                  <p className="font-semibold text-sm flex items-center gap-1">{preferiti.has(es.id) && <span title={t('workoutLive.ricerca.preferito')} className="text-[var(--stella)] inline-flex shrink-0"><Star size={12} fill="currentColor" aria-hidden="true" /></span>}<span>{nomeEsercizio(es)}</span></p>
                  <p className="text-[10px] text-[var(--testo-terziario)] mt-0.5">{nomeGruppo(es.gruppoMuscoloPrimario)} · {es.attrezzatura?.nome ? nomeAttrezzatura(es.attrezzatura.nome) : t('workoutLive.ricerca.varie')}</p>
                </div>
                <Plus size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
              </button>
            ))}
{restanti > 0 && (
              <button onClick={mostraAltri} className="text-sm text-[var(--accent)] py-3 hover:underline">
                {t('workoutLive.ricerca.mostraAltri', { numero: formattaNumero(restanti) })}
              </button>
            )}
            {catalogoEsercizi.length > 0 && eserciziFiltrati.length === 0 && (
              <p className="text-center text-[var(--testo-terziario)] text-sm py-4">{t('workoutLive.ricerca.nessunoTrovato')}</p>
            )}
            {catalogoEsercizi.length === 0 && (
              <p className="text-center text-[var(--testo-terziario)] text-sm py-4">{t('workoutLive.ricerca.caricamento')}</p>
            )}
          </div>
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
  );

  // "Accoda una scheda": at the end of the plan, in the exercise picker and in
  // an empty free workout (which then starts from the first one appended)
  const foglioAccoda = (
    <FoglioAccodaScheda
      aperto={mostraAccoda}
      schedaInCorso={sessione?.scheda ?? null}
      eserciziLive={esercizi}
      onAccoda={accodaScheda}
      onChiudi={() => setMostraAccoda(false)}
    />
  );

  if (!esercizioAttuale) {
    // A free workout starts empty: the exercises are added one by one
    const libero = sessione && !sessione.schedaId;
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="glass-card p-8 text-center max-w-sm">
          <p className="text-[var(--testo-secondario)]">{libero ? t('workoutLive.libero.vuoto') : t('workoutLive.nessunEsercizio')}</p>
          {libero ? (
            <div className="flex flex-col gap-2 mt-4">
              <button onClick={apriRicerca} className="btn-primario">{t('workoutLive.libero.aggiungi')}</button>
              <button onClick={() => setMostraAccoda(true)} className="btn-secondario">
                <ListPlus size={16} className="shrink-0" aria-hidden="true" />
                {t('workoutLive.libero.accoda')}
              </button>
              <button onClick={() => naviga('/dashboard')} className="btn-secondario">{t('workoutLive.libero.esci')}</button>
            </div>
          ) : (
            <button onClick={() => naviga('/schede')} className="btn-primario mt-4">{t('workoutLive.tornaAlleSchede')}</button>
          )}
        </div>
        {cassettoRicerca}
        {foglioAccoda}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-primario)] flex flex-col"
         style={{ 
           paddingBottom: 'calc(16px + var(--safe-bottom))',
           paddingLeft: 'var(--safe-left)',
           paddingRight: 'var(--safe-right)'
         }}>
      {/* Top Bar */}
      <div className="flex items-center justify-between p-4 border-b border-[var(--bordo)]"
           style={{ paddingTop: 'calc(16px + var(--safe-top))' }}>
        <div>
          <button 
            onClick={() => setMostraSelettoreEsercizi(true)}
            className="flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors bg-[var(--accent-dim)] px-2 py-1 rounded-[var(--raggio-sm)]"
          >
            <span>{t('workoutLive.barra.esercizioNumero', { numero: esercizioIdx + 1, totale: esercizi.length })}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
        </div>
        <div className="flex items-center gap-2">
          {wakeLock.attivo && (
            <span className="text-xs text-[var(--successo)] inline-flex items-center gap-1">
              <Lock size={12} aria-hidden="true" />
              <span>{t('workoutLive.barra.schermoAttivo')}</span>
            </span>
          )}
          <button onClick={() => setChiediFine(true)} disabled={chiudendo}
                  className="text-sm font-medium text-[var(--pericolo)] px-3 py-1.5 rounded-[var(--raggio-md)] hover:bg-[var(--pericolo-dim)] disabled:opacity-60">
            {chiudendo ? t('workoutLive.unAttimo') : t('workoutLive.barra.termina')}
          </button>
        </div>
      </div>

      {codaFerma && (
        <p className="px-4 py-2 text-xs text-center text-[var(--testo-secondario)] bg-[var(--bg-terziario)] border-b border-[var(--bordo)]">
          {t('workoutLive.barra.codaFerma', { count: coda.quante })}
        </p>
      )}

      {/* Rest after the last set: it stays in view while you get ready for the next exercise */}
      {timerAttivo && recuperoInCima && timer.secondiRimasti > 0 && (
        <div className="sticky z-30 px-4 pt-3" style={{ top: 'var(--safe-top)' }}>
          <div className="max-w-lg mx-auto rounded-[var(--raggio-md)] border border-[var(--accent)]/40 bg-[var(--bg-secondario)] shadow-lg overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] uppercase tracking-wider text-[var(--testo-terziario)]">
                  {t(tipoRecupero === 'giro' ? 'workoutLive.recupero.dopoGiro' : tipoRecupero === 'pausa' ? 'workoutLive.recupero.pausa' : 'workoutLive.recupero.titolo')}
                </p>
                <p className="text-xs text-[var(--testo-secondario)] truncate">{t('workoutLive.recupero.prossimo', { nome: nomeConEtichetta(esercizioIdx) })}</p>
              </div>
              <p className="text-3xl font-extrabold tabular-nums leading-none testo-gradient" role="timer" aria-label={t('workoutLive.recupero.ariaTimer', { tempo: formattaTempo(timer.secondiRimasti) })}>
                {formattaTempo(timer.secondiRimasti)}
              </p>
              <button onClick={fermaRecupero}
                      className="text-xs font-medium text-[var(--accent)] px-3 py-1.5 rounded-full border border-[var(--accent)] hover:bg-[var(--accent-dim)] transition-colors shrink-0">
                {t('workoutLive.recupero.salta')}
              </button>
            </div>
            {recuperoDi != null && recuperoDi !== esercizioIdx && esercizi[recuperoDi] && esercizioCompletato(recuperoDi)
              && serieDiOggi(esercizi[recuperoDi]) < SERIE_MAX_OGGI && (
              <button onClick={ancoraUnaSerie}
                      className="w-full text-left px-4 pb-2.5 -mt-1 text-xs font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors truncate">
                {t('workoutLive.serieOggi.ancoraUna', { nome: nomeEsercizio(esercizi[recuperoDi].esercizio) })}
              </button>
            )}
            <div className="h-1 bg-[var(--bg-terziario)]">
              <div className="h-full bg-[var(--accent-pieno)] transition-[width] duration-1000 ease-linear"
                   style={{ width: `${(timer.secondiRimasti / (durataRecupero || 1)) * 100}%` }} />
            </div>
          </div>
        </div>
      )}

      {/* Current exercise */}
      <div className="flex-1 flex flex-col p-4 gap-4 max-w-lg mx-auto w-full">
        {/* Clock & Stopwatch */}
        <div className="flex items-center justify-between bg-[var(--bg-terziario)] p-3 rounded-[var(--raggio-md)] -mt-2 shadow-sm border border-[var(--bordo)]">
          {/* Left: Clock */}
          <div className="flex flex-col items-start">
            <span className="text-2xl font-bold tabular-nums leading-none text-[var(--testo-primario)]">{oreMinuti}</span>
            <span className="text-[10px] text-[var(--testo-terziario)] uppercase tracking-wider mt-1">{dataOdierna}</span>
          </div>

          {/* Right: Workout stopwatch */}
          <div className="flex flex-col items-end">
            <span className="text-2xl font-bold text-[var(--accent)] tabular-nums leading-none">{cronometro}</span>
            <span className="text-[10px] text-[var(--accent)] opacity-80 uppercase tracking-wider mt-1">{t('workoutLive.tempoAllenamento')}</span>
          </div>
        </div>

        {/* How busy is the gym: once per workout, in the flow of the page so it covers nothing */}
        {sessione && <BannerAffluenza key={sessione.id} sessione={sessione} utente={utente} />}

        {/* Exercise name */}
        <motion.div key={esercizioIdx} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}
                    className="text-center py-2">
          {/* In a superset or circuit: which one, the round, and what comes after this set */}
          {giro && (
            <div className="flex flex-col items-center gap-1 mb-2">
              <p className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--accent)] bg-[var(--accent-dim)] px-2.5 py-1 rounded-full">
                <span className="tabular-nums">{giro.etichetta}</span>
                <span aria-hidden="true">·</span>
                <span>{t(giro.tipo === 'superset' ? 'workoutLive.superset.giroSuperset' : 'workoutLive.superset.giroCircuito',
                  { lettera: giro.lettera, giro: giro.giro, giri: giro.giri })}</span>
              </p>
              {passoPrevisto && passoPrevisto.prossimoIdx !== -1 && passoPrevisto.prossimoIdx !== esercizioIdx && (
                <p className="text-xs text-[var(--testo-secondario)] max-w-full truncate">
                  {passoPrevisto.fineGiro && passoPrevisto.recuperoSecondi > 0
                    ? t('workoutLive.superset.poiRecupero', { tempo: formattaTempo(passoPrevisto.recuperoSecondi), nome: nomeConEtichetta(passoPrevisto.prossimoIdx) })
                    : t('workoutLive.superset.poi', { nome: nomeConEtichetta(passoPrevisto.prossimoIdx) })}
                </p>
              )}
            </div>
          )}
          <h2 className="text-xl md:text-2xl font-bold">{nomeEsercizio(esercizioAttuale.esercizio)}</h2>
          {esercizioAttuale.esercizioOriginale && (
            <p className="text-xs font-medium text-[var(--accent)] mt-0.5">
              {t('workoutLive.riserva.alPostoDi', { nome: nomeEsercizio(esercizioAttuale.esercizioOriginale.esercizio) })}
            </p>
          )}
          <p className="text-sm text-[var(--testo-terziario)] mt-1">
            {nomeGruppo(esercizioAttuale.esercizio.gruppoMuscoloPrimario)}
            {isCardio
              ? (() => {
                  const p = [];
                  if (esercizioAttuale.durataMinuti) p.push(`${esercizioAttuale.durataMinuti} min`);
                  if (esercizioAttuale.velocitaKmh != null) p.push(`${esercizioAttuale.velocitaKmh} km/h`);
                  if (esercizioAttuale.inclinazione != null) p.push(t('workoutLive.esercizio.inclinazione', { valore: esercizioAttuale.inclinazione }));
                  if (esercizioAttuale.livelloResistenza != null) p.push(t('workoutLive.esercizio.livello', { valore: esercizioAttuale.livelloResistenza }));
                  return p.length ? ' · ' + p.join(' · ') : '';
                })()
              // In a group the member's rest is a pause in the round, not after the
              // set: what comes next (and the rest after the round) is in the heading
              : giro
                ? ` · ${t('workoutLive.esercizio.riepilogoSerieGruppo', { serie: serieDiOggi(esercizioAttuale), rep: richiestaDellaVoce(esercizioAttuale) || esercizioAttuale.repTarget })}`
                : haRecupero(esercizioAttuale.recuperoSecondi)
                  ? ` · ${t('workoutLive.esercizio.riepilogoSerie', { serie: serieDiOggi(esercizioAttuale), rep: richiestaDellaVoce(esercizioAttuale) || esercizioAttuale.repTarget, secondi: esercizioAttuale.recuperoSecondi })}`
                  : ` · ${t('workoutLive.esercizio.riepilogoSerieSenzaRecupero', { serie: serieDiOggi(esercizioAttuale), rep: richiestaDellaVoce(esercizioAttuale) || esercizioAttuale.repTarget })}`}
          </p>
          {!isCardio && esercizioAttuale.rpeTarget != null && (() => {
            const obiettivo = formattaObiettivoSforzo(esercizioAttuale.rpeTarget, scalaSforzo);
            return obiettivo && (
              <p className="mt-1.5">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--accent-dim)] text-[var(--accent)]">
                  {t('workoutLive.sforzo.obiettivo', { valore: obiettivo })}
                </span>
              </p>
            );
          })()}
          {!giaConclusa && !isCardio && !esercizioAttuale.riscaldamento && (
            <div className="flex flex-wrap items-center justify-center gap-2 mt-2.5">
              {esercizioAttuale.esercizioOriginale && (
                <button
                  type="button"
                  onClick={tornaAllOriginale}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border border-[var(--accent)] bg-[var(--accent-dim)] text-[var(--accent)] hover:bg-[var(--accent-pieno)] hover:text-white transition-colors"
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  {t('workoutLive.riserva.torna', { nome: nomeEsercizio(esercizioAttuale.esercizioOriginale.esercizio) })}
                </button>
              )}
              <button
                type="button"
                onClick={() => setMostraFoglioRiserva(true)}
                aria-label={t('workoutLive.riserva.ariaPulsante', { nome: nomeEsercizio(esercizioOriginaleDi(esercizioAttuale)) })}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border border-[var(--bordo-light)] bg-[var(--bg-terziario)] text-[var(--testo-secondario)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
              >
                <Shuffle size={13} aria-hidden="true" />
                {esercizioAttuale.esercizioOriginale ? t('workoutLive.riserva.altra') : t('workoutLive.riserva.pulsante')}
              </button>
            </div>
          )}
        </motion.div>

        {/* Exercise video (YouTube embed) */}
        {esercizioAttuale.esercizio.linkVideo && (() => {
          const url = esercizioAttuale.esercizio.linkVideo;
          // Extract the videoId from youtu.be/ID, youtube.com/watch?v=ID, youtube.com/embed/ID
          const mShort = url.match(/youtu\.be\/([a-zA-Z0-9_-]+)/);
          const mLong = url.match(/[?&]v=([a-zA-Z0-9_-]+)/);
          const mEmbed = url.match(/embed\/([a-zA-Z0-9_-]+)/);
          const videoId = mShort?.[1] || mLong?.[1] || mEmbed?.[1];

          if (!videoId) return null;
          const embedUrl = `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1`;

          return (
            <div className="workout-video-sezione">
              <button
                onClick={() => setMostraVideo(v => !v)}
                className="workout-video-toggle"
              >
                <Video size={16} className="workout-video-toggle-icona shrink-0" aria-hidden="true" />
                <span>{mostraVideo ? t('workoutLive.video.nascondi') : t('workoutLive.video.mostra')}</span>
                <span className="workout-video-toggle-freccia">{mostraVideo ? '▲' : '▼'}</span>
              </button>
              <AnimatePresence>
                {mostraVideo && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.3, ease: 'easeInOut' }}
                    className="overflow-hidden"
                  >
                    <div className="workout-video-container">
                      <iframe
                        src={embedUrl}
                        className="workout-video-player"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        title={nomeEsercizio(esercizioAttuale.esercizio)}
                        frameBorder="0"
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })()}

        {/* Completed sets: warm-up, then each set with its drop sets */}
        {serieEsercizio.length > 0 && (
          <div className="flex flex-col gap-1">
            <button
              onClick={() => setMostraSerieCompletate(v => !v)}
              className="flex items-center justify-between px-3 py-2 rounded-[var(--raggio-md)] border border-[var(--bordo)] bg-[var(--bg-terziario)] hover:border-[var(--accent)] transition-colors"
            >
              <span className="text-sm font-medium text-[var(--testo-secondario)]">
                {t('workoutLive.serieFatte.titolo', { count: contaDiLavoro(serieEsercizio) })}
              </span>
              <span className="text-xs text-[var(--testo-terziario)]">{mostraSerieCompletate ? '▲' : '▼'}</span>
            </button>
            <AnimatePresence>
              {mostraSerieCompletate && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3, ease: 'easeInOut' }}
                  className="overflow-hidden"
                >
                  <div className="flex flex-col gap-1 pt-1">
                    {scorriAttivo && suggerimentoScorri && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[var(--raggio-sm)] border border-dashed border-[var(--bordo)] text-xs text-[var(--testo-secondario)]">
                        <span className="inline-flex items-center gap-1.5">
                          <ArrowLeftRight size={14} className="shrink-0" aria-hidden="true" />
                          {t('workoutLive.scorri.suggerimento')}
                        </span>
                        <button type="button" onClick={vistoSuggerimento} className="shrink-0 font-semibold text-[var(--accent)]">
                          {t('workoutLive.scorri.capito')}
                        </button>
                      </div>
                    )}
                    {serieEsercizio.map((s, i) => {
                      const esercizioSerie = s.esercizioId === esercizioAttuale.esercizioId
                        ? esercizioAttuale.esercizio
                        : s.esercizioId === esercizioAttuale.esercizioOriginale?.esercizioId
                          ? esercizioAttuale.esercizioOriginale.esercizio
                          : s.esercizio;
                      const nomeAltro = s.esercizioId !== esercizioAttuale.esercizioId
                        ? nomeEsercizio(esercizioSerie)
                        : null;
                      return (
                        <RigaSerieScorrevole
                          key={s.idClient ?? s.id ?? i}
                          attivo={scorriAttivo && Boolean(s.idClient)}
                          copiabile={s.tipo !== 'DROP' && s.esercizioId === esercizioAttuale.esercizioId}
                          onElimina={() => eliminaSerieFatta(s)}
                          onCopia={() => copiaSerieFatta(s)}
                          nome={s.tipo === 'RISCALDAMENTO'
                            ? t('workoutLive.scorri.nomeRiscaldamento', { numero: s.serieNumero })
                            : s.tipo === 'DROP' ? t('workoutLive.scorri.nomeDrop', { numero: s.serieNumero })
                              : s.tipo === 'CEDIMENTO' ? t('workoutLive.scorri.nomeCedimento', { numero: s.serieNumero ?? i + 1 })
                                : t('workoutLive.scorri.nomeSerie', { numero: s.serieNumero ?? i + 1 })}
                          classe={`${s.tipo === 'RISCALDAMENTO' ? 'bg-[var(--bg-terziario)]' : s.tipo === 'CEDIMENTO' ? 'bg-[var(--pericolo-dim)]' : 'bg-[var(--successo-dim)]'} ${s.tipo === 'DROP' ? 'ml-6' : ''}`}
                          etichetta={
                            <span className={`inline-flex items-center gap-1.5 flex-wrap ${s.tipo === 'RISCALDAMENTO' ? 'text-[var(--testo-secondario)]' : s.tipo === 'CEDIMENTO' ? 'text-[var(--pericolo)]' : 'text-[var(--successo)]'}`}>
                              {s.tipo === 'RISCALDAMENTO'
                                ? t('workoutLive.serieFatte.riscaldamento')
                                : s.tipo === 'DROP'
                                  ? t('workoutLive.drop.etichetta')
                                  : s.tipo === 'CEDIMENTO'
                                    ? (
                                      <>
                                        <span>{t('workoutLive.serieFatte.serieCedimento', { numero: s.serieNumero ?? i + 1 })}</span>
                                        <span
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[var(--pericolo-pieno)] text-white leading-none"
                                          title={t('workoutLive.cedimento.badgeTitolo')}
                                          aria-label={t('workoutLive.cedimento.badgeTitolo')}
                                        >
                                          <Zap size={10} aria-hidden="true" />
                                          {t('workoutLive.cedimento.badge')}
                                        </span>
                                      </>
                                    )
                                    : t('workoutLive.serieFatte.serie', { numero: s.serieNumero ?? i + 1 })}
                              {nomeAltro && <span className="text-[11px] font-normal text-[var(--testo-terziario)]"> · {nomeAltro}</span>}
                            </span>
                          }
                          valore={(() => {
                            const lato = s.perLato ? ` ${t('serieATempo.perLato')}` : '';
                            const base = s.durataMinuti
                              ? `${s.durataMinuti} min ${s.livelloResistenza ? t('workoutLive.serieFatte.livello', { livello: s.livelloResistenza }) : ''}`
                              : s.secondiEffettivi != null
                                ? `${testoSerieATempo(s)}${lato}`
                                : `${formattaCarico(s.pesoEffettivo, esercizioSerie?.tipoCarico, t)} × ${s.repEffettive}${lato}`;
                            const sforzoSerie = !s.durataMinuti && s.rpe != null
                              ? formattaObiettivoSforzo(s.rpe, scalaSforzo)
                              : null;
                            if (!sforzoSerie) return base;
                            const stato = s.tipo !== 'RISCALDAMENTO'
                              ? statoRispettoTarget(s.rpe, esercizioAttuale.rpeTarget)
                              : null;
                            const stile = stato === 'in_linea'
                              ? 'bg-[var(--successo-dim)] text-[var(--successo)] border-[var(--successo)]/40'
                              : stato === 'duro' || stato === 'leggero'
                                ? 'bg-[var(--avviso-dim)] text-[var(--avviso)] border-[var(--avviso)]/40'
                                : 'bg-[var(--bg-primario)] text-[var(--testo-secondario)] border-[var(--bordo-light)]';
                            const statoTesto = stato === 'in_linea'
                              ? t('workoutLive.sforzo.statoInLinea')
                              : stato === 'duro'
                                ? t('workoutLive.sforzo.statoDuro')
                                : stato === 'leggero'
                                  ? t('workoutLive.sforzo.statoLeggero')
                                  : null;
                            const simbolo = stato === 'in_linea' ? <Check size={10} aria-hidden="true" /> : stato === 'duro' ? '▲' : stato === 'leggero' ? '▼' : null;
                            return (
                              <span className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                                <span className="tabular-nums">{base}</span>
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[11px] font-semibold tabular-nums leading-none ${stile}`}
                                  title={statoTesto ? `${sforzoSerie} · ${statoTesto}` : sforzoSerie}
                                  aria-label={statoTesto ? `${sforzoSerie}, ${statoTesto}` : sforzoSerie}
                                >
                                  <span>{sforzoSerie}</span>
                                  {statoTesto && (
                                    <span className="text-[10px] font-medium inline-flex items-center gap-0.5">
                                      {simbolo} {statoTesto}
                                    </span>
                                  )}
                                </span>
                              </span>
                            );
                          })()}
                        />
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* The end of the rest when the beep could not play and no notification could be shown */}
        <div role="alert" className="fixed inset-x-4 z-50 flex justify-center pointer-events-none"
             style={{ top: 'calc(var(--safe-top) + 16px)' }}>
          {fineSenzaSuono && (
            <div className="pointer-events-auto flex items-center gap-3 w-full max-w-md px-4 py-3 rounded-[var(--raggio-md)] border border-[var(--accent)] bg-[var(--bg-secondario)] shadow-[var(--ombra-modale)]">
              <span className="flex-1 text-sm font-semibold text-[var(--testo-primario)]">{fineSenzaSuono}</span>
              <button type="button" onClick={() => setFineSenzaSuono(null)} className="shrink-0 text-sm font-semibold text-[var(--accent)]">
                {t('workoutLive.recupero.fineChiudi')}
              </button>
            </div>
          )}
        </div>

        {/* The notice after a set deleted or copied, with "Undo" (always in the page, so screen readers hear it) */}
        <div aria-live="polite" className="fixed inset-x-4 z-50 flex justify-center pointer-events-none"
             style={{ bottom: 'calc(var(--safe-bottom) + 16px)' }}>
          {avviso && (
            <div className="pointer-events-auto flex items-center gap-3 w-full max-w-md px-4 py-3 rounded-[var(--raggio-md)] border border-[var(--bordo)] bg-[var(--bg-secondario)] shadow-[var(--ombra-modale)]">
              <span className="flex-1 text-sm text-[var(--testo-primario)]">{avviso.messaggio}</span>
              <button type="button" onClick={annullaAvviso} className="shrink-0 text-sm font-semibold text-[var(--accent)]">
                {t('workoutLive.scorri.annulla')}
              </button>
            </div>
          )}
        </div>

        {/* Rest timer overlay */}
        <AnimatePresence>
          {timerAttivo && timer.secondiRimasti > 0 && !recuperoInCima && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="glass-card p-6 text-center"
            >
              <p className="text-xs text-[var(--testo-terziario)] mb-2">{t('workoutLive.recupero.titoloMaiuscolo')}</p>
              <p className="text-[120px] font-extrabold testo-gradient mb-4 leading-none tabular-nums tracking-tighter">
                {formattaTempo(timer.secondiRimasti)}
              </p>
              <div className="w-full h-2 rounded-full bg-[var(--bg-terziario)] overflow-hidden">
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: 'var(--accent)', width: `${(timer.secondiRimasti / (durataRecupero || 1)) * 100}%` }}
                  transition={{ duration: 0.5 }}
                />
              </div>
              <button onClick={fermaRecupero}
                      className="mt-4 text-sm text-[var(--accent)] font-medium px-4 py-1.5 rounded-full border border-[var(--accent)] hover:bg-[var(--accent-dim)] transition-colors">
                {t('workoutLive.recupero.saltaRecupero')}
              </button>
              {/* With the screen locked the timer stops: say so, and where to fix it */}
              {push.caricato && push.supportate && push.serverAttivo && !push.iscritto && push.permesso !== 'denied' && (
                <p className="mt-3 text-[11px] text-[var(--testo-terziario)]">
                  <Testo t="workoutLive.recupero.schermoBloccato"
                         componenti={{ link: <Link to="/profilo?tab=notifiche" className="text-[var(--accent)] underline" /> }} />
                </p>
              )}
              <div className="mt-4 pt-3 border-t border-[var(--bordo)]">
                <p className="text-xs text-[var(--testo-secondario)] font-semibold uppercase tracking-wider">
                  {serieCorrente <= serieDiOggi(esercizioAttuale)
                    ? t('workoutLive.recupero.prossimaSerie', { numero: serieCorrente, totale: serieDiOggi(esercizioAttuale) })
                    : (prossimoIdx !== -1
                        ? t('workoutLive.recupero.prossimoEsercizio', { nome: nomeEsercizio(esercizi[prossimoIdx].esercizio) })
                        : t('workoutLive.recupero.fineAllenamento'))}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Set input: when the rest timer is off, finished or moved to the top */}
        {(!timerAttivo || timer.secondiRimasti === 0 || recuperoInCima) && serieCorrente <= serieDiOggi(esercizioAttuale) && (
          <div className="flex flex-col gap-3">
            {/* Today's sets: one more or one less, only for this workout */}
            <div className="flex items-center justify-center gap-3">
              <button type="button" onClick={() => togliSerieOggi(esercizioIdx)}
                      disabled={serieDiOggi(esercizioAttuale) <= minimoSerieOggi(esercizioIdx)}
                      aria-label={t('workoutLive.serieOggi.togli')}
                      className="w-8 h-8 flex items-center justify-center rounded-full border border-[var(--bordo)] text-[var(--testo-secondario)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-30 disabled:hover:border-[var(--bordo)] disabled:hover:text-[var(--testo-secondario)] transition-colors">
                −
              </button>
              <p className="text-sm font-semibold text-center text-[var(--testo-secondario)] tabular-nums">
                {t('workoutLive.serieCorrente', { numero: serieCorrente, totale: serieDiOggi(esercizioAttuale) })}
              </p>
              <button type="button" onClick={() => aggiungiSerieOggi(esercizioIdx)}
                      disabled={serieDiOggi(esercizioAttuale) >= SERIE_MAX_OGGI}
                      aria-label={t('workoutLive.serieOggi.aggiungi')}
                      className="w-8 h-8 flex items-center justify-center rounded-full border border-[var(--bordo)] text-[var(--testo-secondario)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-30 transition-colors">
                +
              </button>
            </div>
            {/* Only for the plan's exercises: one added during the workout has no plan to compare with */}
            {esercizioAttuale.schedaId != null && esercizioAttuale.serieTarget != null && serieDiOggi(esercizioAttuale) !== esercizioAttuale.serieTarget && (
              <p className="text-[11px] text-center text-[var(--testo-terziario)] -mt-2">
                {t('workoutLive.serieOggi.soloOggi', { count: esercizioAttuale.serieTarget })}
              </p>
            )}

            {/* Today's proposal: up, same or deload, and why */}
            {proposta && (
              <button
                type="button"
                onClick={usaProposta}
                className="flex items-center justify-between gap-3 w-full px-3 py-2.5 rounded-[var(--raggio-md)] border text-left hover:border-[var(--accent)] transition-colors"
                style={{ borderColor: STILE_PROPOSTA[proposta.esito].bordo, background: STILE_PROPOSTA[proposta.esito].sfondo }}
              >
                <span className="min-w-0">
                  <span className="block text-[11px] font-semibold" style={{ color: STILE_PROPOSTA[proposta.esito].colore }}>
                    {t(STILE_PROPOSTA[proposta.esito].etichetta)}
                  </span>
                  <span className="block text-base font-bold tabular-nums">
                    {testoProposta}
                  </span>
                  <span className="block text-[11px] leading-snug text-[var(--testo-secondario)] mt-0.5">{proposta.motivo}</span>
                </span>
                <span className="text-xs font-bold text-[var(--accent)] shrink-0">{t('workoutLive.usa')}</span>
              </button>
            )}

            {/* Backup with no history of its own: show original's load without suggesting a number */}
            {!proposta && pesoOriginale != null && (
              <div className="flex items-center justify-center gap-2 px-3 py-2 rounded-[var(--raggio-md)] border border-[var(--bordo-light)] bg-[var(--bg-terziario)] text-xs text-[var(--testo-secondario)]">
                <Shuffle size={13} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
                <span>
                  {conSegno
                    ? t('workoutLive.riserva.sullOriginaleCarico', { carico: formattaCarico(pesoOriginale, tipoCaricoCorrente, t) })
                    : t('workoutLive.riserva.sullOriginale', { peso: formattaPeso(pesoOriginale) })}
                </span>
              </div>
            )}

            {/* Before the first set: the warm-up ramp, one tap per step done */}
            {rampa.length > 0 && (
              <div className="px-3 py-2.5 rounded-[var(--raggio-md)] border border-[var(--bordo)] bg-[var(--bg-terziario)]">
                <p className="text-[11px] text-[var(--testo-terziario)] mb-2">
                  {t('workoutLive.rampa', { peso: kg(pesoDiLavoro) })}
                </p>
                <div className="flex flex-wrap gap-2">
                  {rampa.map(passo => (
                    <button key={passo.peso} type="button" disabled={inviando}
                            onClick={() => registraRiscaldamento(passo.peso, passo.rep)}
                            className="px-3 py-1.5 rounded-full border border-[var(--bordo)] bg-[var(--bg-primario)] text-sm font-semibold tabular-nums hover:border-[var(--accent)] transition-colors disabled:opacity-60">
                      {kg(passo.peso)} kg × {passo.rep}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {conSegno && (
              <div
                role="radiogroup"
                aria-label={t('workoutLive.campi.modalitaCarico')}
                className="grid grid-cols-3 gap-1.5 p-1 rounded-[var(--raggio-md)] border border-[var(--bordo)] bg-[var(--bg-terziario)]"
              >
                {[
                  { id: 'corpo_libero', testo: t('carico.corpoLibero') },
                  { id: 'aggiunto', testo: t('carico.aggiunto') },
                  { id: 'assistito', testo: t('carico.assistito') }
                ].map(opzione => {
                  const attiva = modalitaCarico === opzione.id;
                  const classeAttiva = opzione.id === 'aggiunto'
                    ? 'bg-[var(--successo-dim)] text-[var(--successo)] border-[var(--successo)]/50 shadow-sm'
                    : opzione.id === 'assistito'
                      ? 'bg-[var(--accent-dim)] text-[var(--accent)] border-[var(--accent)]/50 shadow-sm'
                      : 'bg-[var(--bg-primario)] text-[var(--testo-primario)] border-[var(--bordo-light)] shadow-sm';
                  return (
                    <button
                      key={opzione.id}
                      type="button"
                      role="radio"
                      aria-checked={attiva}
                      onClick={() => cambiaModalitaCarico(opzione.id)}
                      className={`px-2 py-2 rounded-[calc(var(--raggio-md)-4px)] border text-xs font-semibold text-center leading-tight transition-colors ${
                        attiva
                          ? classeAttiva
                          : 'border-transparent text-[var(--testo-secondario)] hover:text-[var(--testo-primario)]'
                      }`}
                    >
                      {opzione.testo}
                    </button>
                  );
                })}
              </div>
            )}

            {!isCardio && aggiustamentoSessione && (
              <div
                role="status"
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-[var(--raggio-md)] border ${
                  aggiustamentoSessione.direzione === 'scendi'
                    ? 'border-[var(--avviso)]/50 bg-[var(--avviso-dim)]'
                    : 'border-[var(--accent)]/50 bg-[var(--accent-dim)]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className={`text-[11px] font-semibold leading-snug ${
                    aggiustamentoSessione.direzione === 'scendi' ? 'text-[var(--avviso)]' : 'text-[var(--accent)]'
                  }`}>
                    {aggiustamentoSessione.motivo}
                  </p>
                  <p className="text-xs font-bold text-[var(--testo-primario)] tabular-nums mt-0.5">
                    {t('workoutLive.aggiustamento.prova', {
                      carico: conSegno
                        ? formattaCarico(aggiustamentoSessione.peso, tipoCaricoCorrente, t)
                        : `${kg(aggiustamentoSessione.peso)} kg`
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={applicaAggiustamento}
                    className="px-2.5 py-1.5 rounded-[var(--raggio-sm)] bg-[var(--accent-pieno)] hover:bg-[var(--accent-hover)] text-white text-xs font-bold transition-colors"
                  >
                    {t('workoutLive.aggiustamento.applica')}
                  </button>
                  <button
                    type="button"
                    onClick={() => aggiornaAggiustamentoSessione(esercizioIdx, null)}
                    aria-label={t('workoutLive.aggiustamento.ignoraAria')}
                    className="w-7 h-7 flex items-center justify-center rounded-[var(--raggio-sm)] text-[var(--testo-terziario)] hover:text-[var(--testo-primario)]"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              {isCardio ? (
                <>
                  <div>
                    <label className="block text-xs text-[var(--testo-terziario)] mb-1 text-center">{t('workoutLive.campi.durata')}</label>
                    <input type="number" value={form.minuti} onChange={e => setForm(p => ({...p, minuti: e.target.value}))}
                           className="campo-input text-center text-3xl font-bold py-5" placeholder="0"
                           inputMode="numeric" min="0" />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--testo-terziario)] mb-1 text-center">{t('workoutLive.campi.resistenza')}</label>
                    <input type="number" value={form.resistenza} onChange={e => setForm(p => ({...p, resistenza: e.target.value}))}
                           className="campo-input text-center text-3xl font-bold py-5" placeholder="0"
                           inputMode="decimal" step="0.5" min="0" />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs text-[var(--testo-terziario)] mb-1 text-center">
                      {!conSegno
                        ? (aTempo ? t('serieATempo.cronometro.zavorra') : t('workoutLive.campi.peso'))
                        : modalitaCarico === 'aggiunto'
                          ? t('workoutLive.campi.pesoAggiunto')
                          : modalitaCarico === 'assistito'
                            ? t('workoutLive.campi.pesoAssistito')
                            : t('carico.corpoLibero')}
                    </label>
                    {conSegno && modalitaCarico === 'corpo_libero' ? (
                      <input type="number" value="0" disabled readOnly
                             aria-label={t('carico.corpoLibero')}
                             className="campo-input text-center text-3xl font-bold py-5 opacity-60 cursor-not-allowed" />
                    ) : (
                      <div className="relative">
                        {conSegno && (
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-2xl font-bold ${
                              modalitaCarico === 'assistito' ? 'text-[var(--accent)]' : 'text-[var(--successo)]'
                            }`}
                          >
                            {modalitaCarico === 'assistito' ? '−' : '+'}
                          </span>
                        )}
                        <input type="number" value={form.peso}
                               onChange={e => {
                                 const val = conSegno ? e.target.value.replace(/^-/, '') : e.target.value;
                                 setForm(p => ({ ...p, peso: val }));
                               }}
                               className={`campo-input text-center text-3xl font-bold py-5 ${conSegno ? 'px-8' : ''}`}
                               placeholder={placeholderPeso}
                               inputMode="decimal" step="0.5" min="0" />
                      </div>
                    )}
                  </div>
                  {aTempo ? (
                    <div>
                      <label className="block text-xs text-[var(--testo-terziario)] mb-1 text-center">{t('serieATempo.cronometro.secondiFatti')}</label>
                      <CronometroSerie
                        inizio={form.inizioTempo ?? null}
                        adesso={oraAttuale.getTime()}
                        forbice={forbiceTempo}
                        secondiTarget={esercizioAttuale.secondiTarget}
                        ultimaVolta={riferimento?.secondiEffettivi ?? null}
                      />
                    </div>
                  ) : (
                  <div>
                    <label className="block text-xs text-[var(--testo-terziario)] mb-1 text-center">
                      {esercizioAttuale.perLato ? `${t('workoutLive.campi.ripetizioni')} · ${t('serieATempo.perLato')}` : t('workoutLive.campi.ripetizioni')}
                    </label>
                    <input type="number" value={form.rep} onChange={e => setForm(p => ({...p, rep: e.target.value}))}
                           className="campo-input text-center text-3xl font-bold py-5" placeholder={riferimento && !riferimentoCardio ? String(riferimento.repEffettive) : '0'}
                           inputMode="numeric" min="0" />
                  </div>
                  )}
                </>
              )}
            </div>

            {aTempo && (
              <div className="flex items-center justify-between gap-3 text-xs text-[var(--testo-secondario)]">
                {inCorsoTempo ? (
                  <button type="button" onClick={azzeraCronometro} className="font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors">
                    {t('serieATempo.cronometro.annulla')}
                  </button>
                ) : (
                  <>
                    <label htmlFor="workout-secondi-manuali">{t('serieATempo.cronometro.oppureManuale')}</label>
                    <input id="workout-secondi-manuali" type="number" value={form.secondi ?? ''}
                           onChange={e => setForm(p => ({ ...p, secondi: e.target.value }))}
                           className="campo-input text-center text-lg font-bold py-2 w-24" placeholder="0"
                           inputMode="numeric" min="1" max={SECONDI_MAX} />
                  </>
                )}
              </div>
            )}

            {!isCardio && bilanciere && (
              <SceltaBilanciere
                key={esercizioAttuale.esercizioId}
                bilanciere={bilanciere}
                prima={dischi && (
                  <Testo t="workoutLive.dischi.perLato" valori={{ dischi: descriviDischi(dischi.perLato) }}
                         componenti={{ b: <strong className="text-[var(--testo-primario)]" /> }} />
                )}
                dopo={dischi?.mancano > 0 && <span className="text-[var(--avviso)]"> · {t('workoutLive.dischi.mancano', { kg: formattaNumero(dischi.mancano) })}</span>}
                onScegli={(tipo, peso) => scegliBilanciere(esercizioAttuale.esercizioId, tipo, peso)}
                onPredefinito={() => bilancierePredefinito(esercizioAttuale.esercizioId)}
              />
            )}

            {/* Drop sets: right after the set, with a lower weight, they are recorded together with it */}
            {!isCardio && !aTempo && (
              <div className="flex flex-col gap-2">
                {drop.map((d, i) => (
                  <div key={i} className="grid grid-cols-[3.5rem_1fr_1fr_2rem] gap-2 items-center">
                    <span className="text-xs font-semibold text-[var(--testo-secondario)]">{t('workoutLive.drop.etichetta')}</span>
                    <input type="number" value={d.peso} onChange={e => cambiaDrop(i, 'peso', e.target.value)}
                           className="campo-input text-center text-lg font-bold py-2" placeholder="kg"
                           inputMode="decimal" step="0.5" min={conSegno ? '-500' : '0'} aria-label={t('workoutLive.drop.ariaPeso', { numero: i + 1 })} />
                    <input type="number" value={d.rep} onChange={e => cambiaDrop(i, 'rep', e.target.value)}
                           className="campo-input text-center text-lg font-bold py-2" placeholder={t('workoutLive.drop.ripetizioniBreve')}
                           inputMode="numeric" min="0" aria-label={t('workoutLive.drop.ariaRipetizioni', { numero: i + 1 })} />
                    <button type="button" onClick={() => togliDrop(i)} aria-label={t('workoutLive.drop.ariaTogli', { numero: i + 1 })}
                            className="h-9 flex items-center justify-center rounded-[var(--raggio-sm)] text-[var(--testo-terziario)] hover:text-[var(--pericolo)]">
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
                {dropIncompleto && (
                  <p className="text-[11px] text-[var(--avviso)]">{t('workoutLive.drop.incompleto')}</p>
                )}
                <button type="button" onClick={aggiungiDrop}
                        className="self-start text-xs font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors">
                  {t('workoutLive.drop.aggiungi')}
                </button>
              </div>
            )}

            {/* To-failure toggle (non-cardio only): presets max effort RPE 10 */}
            {!isCardio && (
              <button
                type="button"
                role="switch"
                aria-checked={alCedimento}
                onClick={cambiaCedimento}
                className={`flex items-center justify-between gap-3 w-full px-3 py-2 rounded-[var(--raggio-md)] border text-left transition-colors ${
                  alCedimento
                    ? 'border-[var(--pericolo)] bg-[var(--pericolo-dim)] text-[var(--pericolo)]'
                    : 'border-[var(--bordo)] bg-[var(--bg-terziario)] text-[var(--testo-secondario)] hover:border-[var(--bordo-hover)]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Zap size={15} className="shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold">{t('workoutLive.cedimento.etichetta')}</span>
                  <span className="text-[11px] opacity-80 truncate">
                    {rirAttivo ? t('workoutLive.cedimento.suggerimentoRir') : t('workoutLive.cedimento.suggerimento')}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    alCedimento ? 'bg-[var(--pericolo-pieno)]' : 'bg-[var(--bg-primario)] border border-[var(--bordo-light)]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full shadow transition-transform ${
                      alCedimento ? 'bg-white translate-x-[18px]' : 'bg-[var(--testo-secondario)] translate-x-[3px]'
                    }`}
                  />
                </span>
              </button>
            )}

            {/* Effort slider (RPE 1-10 or RIR 5+..0) — starts empty ("Not logged") until touched */}
            {(() => {
              const segnato = form.rpe != null;
              const targetValido = !isCardio && esercizioAttuale.rpeTarget != null;
              const obiettivoFormattato = targetValido ? formattaObiettivoSforzo(esercizioAttuale.rpeTarget, scalaSforzo) : null;
              const valorePredefinitoCursore = targetValido ? esercizioAttuale.rpeTarget : 7;
              const valoreCursore = segnato ? form.rpe : valorePredefinitoCursore;
              const valoreSlider = rirAttivo ? Math.max(5, Math.min(10, valoreCursore)) : Math.max(1, Math.min(10, valoreCursore));
              const etichettaSforzo = segnato
                ? `${formattaSforzo(form.rpe, scalaSforzo)} — ${t(chiaveEtichettaSforzo(form.rpe, scalaSforzo))}`
                : t('workoutLive.sforzo.nonSegnato');
              const titoloSforzo = rirAttivo ? t('workoutLive.campi.rir') : t('workoutLive.campi.rpe');
              const attivaSforzoPredefinito = () => setForm(p => ({ ...p, rpe: valoreSlider }));
              const azzeraSforzo = () => setForm(p => ({ ...p, rpe: null, alCedimento: false }));

              return (
                <div className="rounded-[var(--raggio-md)] border border-[var(--bordo)] bg-[var(--bg-terziario)] p-3">
                  <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      <label htmlFor="workout-slider-sforzo" className="text-xs font-medium text-[var(--testo-secondario)]">
                        {titoloSforzo}
                      </label>
                      {obiettivoFormattato && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--accent-dim)] text-[var(--accent)] text-[10px] font-semibold leading-none">
                          {t('workoutLive.sforzo.obiettivo', { valore: obiettivoFormattato })}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {segnato ? (
                        <>
                          <span className="text-xs font-semibold text-[var(--accent)]">{etichettaSforzo}</span>
                          <button
                            type="button"
                            onClick={azzeraSforzo}
                            aria-label={t('workoutLive.sforzo.azzeraAria')}
                            title={t('workoutLive.sforzo.azzeraAria')}
                            className="w-5 h-5 inline-flex items-center justify-center rounded-full bg-[var(--bg-primario)] border border-[var(--bordo-light)] text-[10px] text-[var(--testo-terziario)] hover:text-[var(--pericolo)] hover:border-[var(--pericolo)] transition-colors"
                          >
                            <X size={11} aria-hidden="true" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={attivaSforzoPredefinito}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-[var(--bordo-light)] bg-[var(--bg-primario)] text-xs text-[var(--testo-terziario)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                        >
                          <span>{t('workoutLive.sforzo.nonSegnato')}</span>
                          <span className="font-semibold text-[var(--accent)]">{t('workoutLive.sforzo.segna')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    id="workout-slider-sforzo"
                    type="range"
                    min={rirAttivo ? 5 : 1}
                    max="10"
                    value={valoreSlider}
                    aria-label={titoloSforzo}
                    aria-valuetext={etichettaSforzo}
                    onPointerDown={() => {
                      if (!segnato) attivaSforzoPredefinito();
                    }}
                    onChange={e => setForm(p => ({ ...p, rpe: parseInt(e.target.value, 10) }))}
                    className={`w-full accent-[var(--accent)] transition-opacity ${segnato ? 'opacity-100' : 'opacity-45'}`}
                  />
                </div>
              );
            })()}

            {/* Action buttons — HUGE */}
            <div className="flex flex-col gap-2 mt-2">
              <button onClick={daAvviare ? avviaCronometro : completaSerie} disabled={inviando || (serieIncompleta && !daAvviare)}
                      className={`btn-enorme ${
                        serieIncompleta && !daAvviare
                          ? 'opacity-80 bg-[var(--pericolo-dim)] text-[var(--pericolo)] border border-[var(--pericolo)]/50 cursor-not-allowed'
                          : 'successo'
                      }`}>
                {daAvviare
                  ? t('serieATempo.cronometro.avvia')
                  : inCorsoTempo
                    ? t('serieATempo.cronometro.fattoConSecondi', { tempo: formattaTempo(statoCronometro(form.inizioTempo, oraAttuale.getTime(), forbiceTempo).passati) })
                    : drop.length > 0 ? t('workoutLive.azioni.serieCompletataConDrop', { count: drop.length }) : t('workoutLive.azioni.serieCompletata')}
              </button>

              {/* Before the first working set: the one just done was a warm-up */}
              {!isCardio && !aTempo && !lavoroIniziato && (
                <button onClick={riscaldamentoDalForm} disabled={inviando || !pesoFormValido || !form.rep}
                        className="text-sm font-medium text-[var(--testo-secondario)] py-1.5 hover:text-[var(--testo-primario)] transition-colors disabled:opacity-50">
                  {t('workoutLive.azioni.riscaldamento')}
                </button>
              )}

              <button onClick={saltaSerie} disabled={inviando}
                      className="btn-enorme disabled:opacity-60" style={{ background: 'var(--bg-terziario)', color: 'var(--testo-secondario)' }}>
                {t('workoutLive.azioni.saltaSerie')}
              </button>

              <button onClick={() => setMostraSelettoreEsercizi(true)}
                      className="btn-enorme mt-2" style={{ background: 'var(--bg-primario)', color: 'var(--testo-primario)', border: '1px solid var(--bordo)' }}>
                {t('workoutLive.azioni.cambiaEsercizio')}
              </button>
            </div>
          </div>
        )}

        {/* Next exercise / Complete */}
        {serieCorrente > serieDiOggi(esercizioAttuale) && (
          <div className="flex flex-col gap-3 mt-4">
            {/* Exercise done, and strength to spare: one more set, only today */}
            {serieDiOggi(esercizioAttuale) < SERIE_MAX_OGGI && (
              <button onClick={() => aggiungiSerieOggi(esercizioIdx)} className="btn-secondario w-full">
                {t('workoutLive.serieOggi.unaInPiu')}
              </button>
            )}
            {prossimoIdx !== -1 ? (
              <>
                <button onClick={prossimoEsercizio} className="btn-enorme">
                  {nomeEsercizio(esercizi[prossimoIdx].esercizio)} →
                </button>

                {/* Reminder of skipped exercises */}
                {eserciziSaltati.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-[var(--raggio-md)] border border-[var(--attenzione)] overflow-hidden"
                    style={{ background: 'var(--attenzione-dim, rgba(245,158,11,0.1))' }}
                  >
                    <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--attenzione)]/30">
                      <SkipForward size={15} className="shrink-0" style={{ color: 'var(--attenzione, #F59E0B)' }} aria-hidden="true" />
                      <span className="text-xs font-semibold" style={{ color: 'var(--attenzione, #F59E0B)' }}>
                        {t('workoutLive.eserciziDaFare', { count: eserciziSaltati.length })}
                      </span>
                    </div>
                    <div className="px-3 py-2 flex flex-col gap-1">
                      {eserciziSaltati.slice(0, 4).map(es => (
                        <button
                          key={es.idx}
                          onClick={() => cambiaEsercizio(es.idx)}
                          className="flex items-center justify-between text-xs py-1 hover:text-[var(--accent)] transition-colors"
                        >
                          <span className="text-[var(--testo-secondario)]">{nomeEsercizio(es.esercizio)}</span>
                          <span style={{ color: 'var(--attenzione, #F59E0B)' }}>{t('workoutLive.azioni.vai')}</span>
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </>
            ) : (
              <>
                {/* The plan is over: the workout can go on with an exercise or another plan */}
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={apriRicerca} className="btn-secondario w-full flex items-center justify-center gap-1.5">
                    <Plus size={16} className="shrink-0" aria-hidden="true" />
                    <span>{t('workoutLive.fine.aggiungiEsercizio')}</span>
                  </button>
                  <button onClick={() => setMostraAccoda(true)} className="btn-secondario w-full flex items-center justify-center gap-1.5">
                    <ListPlus size={16} className="shrink-0" aria-hidden="true" />
                    <span>{t('workoutLive.fine.accodaScheda')}</span>
                  </button>
                </div>
                <button onClick={() => setChiediFine(true)} disabled={chiudendo} className="btn-enorme successo disabled:opacity-60">
                  {chiudendo ? t('workoutLive.unAttimo') : t('workoutLive.azioni.completaAllenamento')}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Exercise picker drawer */}
      <AnimatePresence>
        {mostraSelettoreEsercizi && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm"
            onClick={(e) => e.target === e.currentTarget && setMostraSelettoreEsercizi(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="glass-card w-full max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[85vh] flex flex-col overflow-hidden"
            >
              <div className="p-4 border-b border-[var(--bordo)] flex items-center justify-between sticky top-0 bg-[var(--bg-primario)]/90 backdrop-blur-md z-10">
                <h3 className="font-bold text-lg">{t('workoutLive.selettore.titolo')}</h3>
                <button onClick={() => setMostraSelettoreEsercizi(false)} aria-label={t('comune.chiudi')} className="w-8 h-8 flex items-center justify-center rounded-full bg-[var(--bg-terziario)] hover:bg-[var(--bordo-hover)] transition-colors"><X size={16} aria-hidden="true" /></button>
              </div>
              <div className="p-4 overflow-y-auto flex flex-col gap-2" style={{ paddingBottom: 'calc(16px + var(--safe-bottom))' }}>
                {esercizi.map((es, idx) => {
                  const tutteSeriFatte = esercizioCompletato(idx);
                  const seriFatte = contaSeriePerEsercizio(idx);
                  const inCorso = idx === esercizioIdx;
                  const cardioItem = eCardioOriscaldamento(es);
                  return (
                    <div key={es.id || idx} className="flex items-center gap-1">
                      <button
                        onClick={() => { if (!elencoSuperato()) cambiaEsercizio(idx); }}
                        className={`flex-1 min-w-0 flex items-center gap-3 p-3 text-left rounded-xl border transition-all ${
                          inCorso
                            ? 'border-[var(--accent)] bg-[var(--accent-dim)]'
                            : tutteSeriFatte
                              ? 'border-[var(--successo)]/30 bg-[var(--successo-dim)]'
                              : 'border-transparent bg-[var(--bg-terziario)] hover:border-[var(--bordo-hover)]'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                          inCorso ? 'bg-[var(--accent-pieno)] text-white'
                          : tutteSeriFatte ? 'bg-[var(--successo)] text-white'
                          : 'bg-[var(--bg-primario)] text-[var(--testo-secondario)]'
                        }`}>
                          {tutteSeriFatte ? <Check size={14} aria-hidden="true" /> : idx + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={`font-semibold truncate ${
                            inCorso ? 'text-[var(--accent)]'
                            : tutteSeriFatte ? 'text-[var(--successo)]' : ''
                          }`}>
                            {nomeEsercizio(es.esercizio)}
                          </p>
                          {es.esercizioOriginale && (
                            <p className="text-[11px] text-[var(--accent)] truncate">
                              {t('workoutLive.riserva.alPostoDi', { nome: nomeEsercizio(es.esercizioOriginale.esercizio) })}
                            </p>
                          )}
                          <p className="text-xs text-[var(--testo-terziario)] mt-0.5">
                            {tutteSeriFatte
                              ? (cardioItem ? t('workoutLive.selettore.completato') : t('workoutLive.selettore.serieComplete', { fatte: seriFatte, count: serieDiOggi(es) ?? 0 }))
                              : seriFatte > 0
                                ? (cardioItem ? t('workoutLive.selettore.inCorso') : t('workoutLive.selettore.serieFatte', { fatte: seriFatte, count: serieDiOggi(es) ?? 0 }))
                                : (cardioItem ? (es.durataMinuti ? `${es.durataMinuti} min` : t('workoutLive.selettore.cardio')) : `${serieDiOggi(es)}x${richiestaDellaVoce(es) || es.repTarget}`)
                            }
                          </p>
                        </div>
                        {tutteSeriFatte && !inCorso && (
                          <CheckCircle2 size={18} className="text-[var(--successo)] shrink-0 mr-1" aria-hidden="true" />
                        )}
                      </button>
                      {scorriAttivo && puoTogliere(esercizi, serieCompletate, idx) && (
                        <button
                          type="button"
                          onClick={() => togliDaOggi(idx)}
                          aria-label={t('workoutLive.togliEsercizio.aria', { nome: nomeEsercizio(es.esercizio) })}
                          className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-[var(--testo-terziario)] hover:text-[var(--pericolo)] hover:bg-[var(--pericolo-dim)] transition-colors"
                        >
                          <Trash2 size={18} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <button
                    onClick={apriRicerca}
                    className="flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent-dim)] transition-colors"
                  >
                    {t('workoutLive.selettore.aggiungiExtra')}
                  </button>
                  <button
                    onClick={() => setMostraAccoda(true)}
                    className="flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent-dim)] transition-colors"
                  >
                    {t('workoutLive.selettore.accodaScheda')}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {cassettoRicerca}

      <FoglioRiserva
        aperto={mostraFoglioRiserva}
        esercizioOriginale={esercizioOriginaleDi(esercizioAttuale)}
        esercizioCorrenteId={esercizioAttuale?.esercizioId}
        voceScheda={esercizioAttuale}
        onScegli={scegliRiserva}
        onTornaOriginale={tornaAllOriginale}
        onChiudi={() => setMostraFoglioRiserva(false)}
      />

      {foglioAccoda}

      <AnimatePresence>
        {chiediFine && (
          <FineAllenamento
            inizio={sessione?.dataInizio ? new Date(sessione.dataInizio).getTime() : tempoInizio}
            serie={serieCompletate}
            inviando={chiudendo}
            eliminando={eliminando}
            onTermina={completaAllenamento}
            onElimina={eliminaAllenamento}
            onAnnulla={() => setChiediFine(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
