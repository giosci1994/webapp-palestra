// ============================================
// GymMaster — Dashboard
// Main hub: Activity and Statistics
// ============================================

import { useState, useEffect, useCallback, Suspense } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contesti/AuthContesto.jsx';
import { useAllenamentoInCorso } from '../contesti/AllenamentoInCorsoContesto.jsx';
import { api } from '../config/api.js';
import { formattaData, formattaDataRelativa, aStringaData, lunediDi, titoloAllenamento } from '../utils/formattatori.js';
import { dataDatiFermi, datiFermi, datiRecenti, testoFonte, testoLiveFonte } from '../utils/affluenza.js';
import { marcatoriCalendario, COLORI_CALENDARIO } from '../utils/marcatoriCalendario.js';
import {
  moduloAttivo, moduloPerChiave, filtraScorciatoieHome, filtraSlideHome
} from '../utils/moduli.js';
import { motion, AnimatePresence, MotionConfig, useMotionValue } from 'framer-motion';
import { 
  MessageCircle, ChevronRight, ClipboardList, History, 
  Trophy, Activity, Info, Edit2, Check, X, Bot, CalendarDays, Trash2, Library,
  Megaphone, Dumbbell, Users, Clock, BarChart3, Calendar, PlayCircle, Building,
  CalendarHeart, FileText, CheckCircle, CalendarClock, Repeat
} from 'lucide-react';
import CaroselloAzioni from '../componenti/specifici/CaroselloAzioni.jsx';
import MiglioriOrari from '../componenti/specifici/MiglioriOrari.jsx';
import Calendario from '../componenti/comuni/Calendario.jsx';
import SezioneCollassabile from '../componenti/comuni/SezioneCollassabile.jsx';
import { useTelefono } from '../hooks/useMediaQuery.js';
import { useLingua } from '../hooks/useLingua.js';
import { localeCorrente } from '../i18n/index.js';
import { caricaPagina } from '../utils/caricaPagina.js';
import Spinner from '../componenti/comuni/Spinner.jsx';
import './Dashboard.css';
import IsolaSchede from '../componenti/comuni/IsolaSchede.jsx';
import { useSchedeSfogliabili } from '../hooks/useSchedeSfogliabili.js';

// The Statistics tab (with all its charts) is loaded only when it is opened
const Statistiche = caricaPagina(() => import('./Statistiche.jsx'));

// The tab ids are compared in the code; what is shown for each is a translation key
const ETICHETTE_TAB = {
  'attività': 'dashboard.tab.attivita',
  'statistiche': 'dashboard.tab.statistiche',
  'il mio PT': 'dashboard.tab.ilMioPt'
};

// The icon of the advice, by its reason (the others get the robot)
const ICONE_CONSIGLIO = { oggi: CalendarClock, rotazione: Repeat };

export default function Dashboard() {
  const { t } = useLingua();
  const { utente, isAdmin } = useAuth();
  const { avvia } = useAllenamentoInCorso();
  const location = useLocation();
  const navigate = useNavigate();

  const affluenzaAttiva = moduloAttivo('affluenza', utente);
  const chatAttiva = moduloAttivo('chat', utente);
  const ptAttivo = moduloAttivo('pt', utente);
  const pianificazioneAttiva = moduloAttivo('pianificazione', utente);

  const moduloDaStato = location.state?.moduloSpento || null;
  const haModuloSpentoInStato = Boolean(moduloDaStato);
  const [chiaveAvvisoChiuso, setChiaveAvvisoChiuso] = useState(null);
  const avvisoModulo = moduloDaStato && chiaveAvvisoChiuso !== location.key
    ? moduloPerChiave(moduloDaStato)
    : null;

  const chiudiAvvisoModulo = useCallback(() => {
    setChiaveAvvisoChiuso(location.key);
    if (haModuloSpentoInStato) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.key, location.pathname, haModuloSpentoInStato, navigate]);

  useEffect(() => {
    if (!avvisoModulo) return;
    const timer = setTimeout(chiudiAvvisoModulo, 6000);
    return () => clearTimeout(timer);
  }, [avvisoModulo, chiudiAvvisoModulo]);
  
  const [tabAttivo, setTabAttivo] = useState('attività');
  // Fractional tab position, shared by the island and the swipeable panel
  const posizioneSchede = useMotionValue(0);
  // Horizontal offset of the tab panel while the finger moves it
  const xPannello = useMotionValue(0);
  const [sessioniRecenti, setSessioniRecenti] = useState([]);
  const [caricamento, setCaricamento] = useState(true);
  
  // Banner state
  const [banner, setBanner] = useState({ visibile: false, testo: '' });
  const [editBanner, setEditBanner] = useState(false);
  const [tempBannerTesto, setTempBannerTesto] = useState('');
  
  // Suggestion on which plan to do, computed by the server from rested muscles
  const [consiglio, setConsiglio] = useState(null);
  const [avviando, setAvviando] = useState(false);

  // Personal trainer info for a member
  const [mioPTDash, setMioPTDash] = useState(null);
  const [senzaPT, setSenzaPT] = useState(false);
  const [ptDashboard, setPtDashboard] = useState(null);

  // Calendar: besides the completed workouts it shows the scheduled ones,
  // which used to not appear at all.
  const [dataCalendario, setDataCalendario] = useState(new Date());
  const [pianificati, setPianificati] = useState([]);
  const telefonoDash = useTelefono();
  const [modoCalendarioScelto, setModoCalendarioScelto] = useState(null);
  const modoCalendario = modoCalendarioScelto ?? (telefonoDash ? 'settimana' : 'mese');

  // Unread messages: the messages slide appears only if there are some
  const [messaggiNonLetti, setMessaggiNonLetti] = useState(0);

  // Gym crowd level
  const [affluenza, setAffluenza] = useState(null);
  const [affluenzaCaricamento, setAffluenzaCaricamento] = useState(false);

  // Reload when the period shown changes: the calendar must stay up to date
  // even when scrolling back and forth between months.
  useEffect(() => {
    if (!pianificazioneAttiva) return;
    let da, a;
    if (modoCalendario === 'mese') {
      da = new Date(dataCalendario.getFullYear(), dataCalendario.getMonth(), 1);
      a = new Date(dataCalendario.getFullYear(), dataCalendario.getMonth() + 1, 0);
    } else {
      da = lunediDi(dataCalendario);
      a = new Date(da); a.setDate(a.getDate() + 6);
    }
    let annullato = false;
    api.get(`/pianificazione?da=${aStringaData(da)}&a=${aStringaData(a)}`)
      .then(r => { if (!annullato) setPianificati(r.dati || []); })
      .catch(() => { if (!annullato) setPianificati([]); });
    return () => { annullato = true; };
  }, [dataCalendario, modoCalendario, pianificazioneAttiva]);

  const palestraId = utente?.palestraId || utente?.palestra?.id;

  // Load the gym crowd level data
  const caricaAffluenza = useCallback((idPalestra) => {
    if (!idPalestra) return;
    setAffluenzaCaricamento(true);
    api.get(`/palestre/${idPalestra}/affluenza`)
      .then(res => { if (res.dati) setAffluenza(res.dati); })
      .catch(() => setAffluenza(null))
      .finally(() => setAffluenzaCaricamento(false));
  }, []);

  // On first load with the spinner; once an activity is deleted, the data
  // updates in place
  const caricaDati = useCallback(() => Promise.all([
    api.get('/sessioni?limite=30'),
    api.get('/banner').catch(() => ({ dati: { visibile: false, testo: '' } })),
    api.get('/statistiche/consiglio').catch(() => ({ dati: null }))
  ])
    .then(([resSess, resBanner, resConsiglio]) => {
      if (chatAttiva) {
        api.get('/chat/non-letti')
          .then(r => setMessaggiNonLetti(r.dati?.totale || 0))
          .catch(() => setMessaggiNonLetti(0));
      }

      if (ptAttivo) {
        api.get('/utenti/mio-pt').then(r => {
          if (r.dati?.stato === 'ATTIVA') setMioPTDash(r.dati);
          setSenzaPT(!r.dati);
        }).catch(() => {});
      }

      if (affluenzaAttiva) {
        caricaAffluenza(palestraId);
      }

      setSessioniRecenti(resSess.dati || []);
      if (resBanner.dati) {
        setBanner(resBanner.dati);
        setTempBannerTesto(resBanner.dati.testo);
      }

      setConsiglio(resConsiglio.dati || null);
    })
    .catch(err => console.error('Error loading the dashboard:', err))
    .finally(() => setCaricamento(false)), [palestraId, caricaAffluenza, chatAttiva, ptAttivo, affluenzaAttiva, setTempBannerTesto]);

  useEffect(() => {
    caricaDati();
  }, [caricaDati]);

  // Poll the crowd level every 5 minutes while the module is active
  useEffect(() => {
    if (!palestraId || !affluenzaAttiva) return;
    const intervallo = setInterval(() => caricaAffluenza(palestraId), 5 * 60 * 1000);
    return () => clearInterval(intervallo);
  }, [palestraId, caricaAffluenza, affluenzaAttiva]);

  const caricaDatiPT = async () => {
    try {
      const res = await api.get('/utenti/mio-pt/dashboard');
      if (res.dati) setPtDashboard(res.dati);
    } catch (err) {
      console.error('Error loading the personal trainer data:', err);
    }
  };

  const salvaBanner = async (visibile) => {
    try {
      const nuovoBanner = { visibile, testo: tempBannerTesto };
      await api.put('/admin/banner', nuovoBanner);
      setBanner(nuovoBanner);
      setEditBanner(false);
    } catch {
      alert(t('dashboard.banner.erroreSalvataggio'));
    }
  };

  const avviaAllenamento = async (schedaId) => {
    try {
      setAvviando(true);
      // With another workout open the user chooses first (AllenamentoInCorsoContesto)
      if (!(await avvia(schedaId))) setAvviando(false);
    } catch (err) {
      alert(err.message);
      setAvviando(false);
    }
  };

  const eliminaSessione = async (id, e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm(t('dashboard.confermaEliminaAttivita'))) return;
    try {
      await api.delete(`/sessioni/${id}`);
      setSessioniRecenti(prev => prev.filter(s => s.id !== id));
      // We reload the data to update the calendar and the statistics
      caricaDati();
    } catch (err) {
      alert(err.response?.data?.errore || t('dashboard.erroreEliminazione'));
    }
  };

  // Calendar dots: green done, violet scheduled, grey skipped (utils/marcatoriCalendario.js)
  const marcatori = marcatoriCalendario(sessioniRecenti, pianificazioneAttiva ? pianificati : []);


  const ora = new Date().getHours();
  const saluto = ora < 12 ? t('dashboard.saluto.mattina') : ora < 18 ? t('dashboard.saluto.pomeriggio') : t('dashboard.saluto.sera');

  // The tabs shown, in order (the PT one only when the module is on and the user has a trainer)
  const schede = ['attività', 'statistiche', ...(ptAttivo && mioPTDash ? ['il mio PT'] : [])];
  const tabCorrente = schede.includes(tabAttivo) ? tabAttivo : 'attività';
  const indiceTab = Math.max(schede.indexOf(tabCorrente), 0);
  const cambiaTab = (tab) => {
    setTabAttivo(tab);
    if (tab === 'il mio PT' && !ptDashboard) caricaDatiPT();
  };
  useSchedeSfogliabili({
    indice: indiceTab, conteggio: schede.length, progresso: posizioneSchede, x: xPannello,
    onCambia: (i) => cambiaTab(schede[i])
  });

  if (caricamento) {
    return (
      <div aria-busy="true" className="dash-combinata py-4 md:py-8 pb-12">
        {/* Header */}
        <div className="mb-8 md:mb-12">
          <div className="h-10 w-56 rounded-xl bg-[var(--bg-terziario)] animate-pulse" />
        </div>
        {/* Tabs */}
        <div className="h-12 w-full max-w-xs rounded-[32px] bg-[var(--bg-terziario)] animate-pulse mb-8" />
        {/* Card */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_350px] gap-8">
          <div className="flex flex-col gap-8">
            {[0, 1, 2].map((i) => (
              <div key={i} className="glass-card p-card-inner">
                <div className="h-5 w-40 rounded bg-[var(--bg-terziario)] animate-pulse mb-4" />
                <div className="h-4 w-full rounded bg-[var(--bg-terziario)] animate-pulse mb-2" />
                <div className="h-4 w-2/3 rounded bg-[var(--bg-terziario)] animate-pulse" />
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-8">
            {[0, 1].map((i) => (
              <div key={i} className="glass-card p-card-inner h-48 animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Contextual prompts of the dashboard, gathered in a single sliding banner.
  // Each entry joins the list only when it really makes sense to show it: if
  // none is left, CaroselloAzioni renders nothing.
  const slideAzioni = filtraSlideHome([
    ...(senzaPT && !isAdmin && utente?.ruolo !== 'PERSONAL_TRAINER' ? [{
      id: 'trova-pt',
      moduloSlide: 'trova-pt',
      Icona: Dumbbell,
      titolo: t('dashboard.slide.trovaPt.titolo'),
      sottotitolo: t('dashboard.slide.trovaPt.sottotitolo'),
      etichetta: t('dashboard.slide.trovaPt.etichetta'),
      a: '/trova-pt'
    }] : []),
    ...(chatAttiva && messaggiNonLetti > 0 ? [{
      id: 'messaggi',
      moduloSlide: 'messaggi',
      Icona: MessageCircle,
      titolo: t('dashboard.slide.messaggi.titolo', { count: messaggiNonLetti }),
      sottotitolo: t('dashboard.slide.messaggi.sottotitolo'),
      etichetta: t('dashboard.slide.messaggi.etichetta'),
      a: '/chat'
    }] : []),
    // "Inizia scheda" (start plan) goes through "Allenati ora", with the plan
    // already open: from there it starts with one tap, and an accidental tap on
    // the banner does not create an empty workout
    ...(consiglio ? [{
      id: 'consiglio-ai',
      moduloSlide: consiglio.motivo === 'oggi' ? 'consiglio-oggi' : null,
      Icona: ICONE_CONSIGLIO[consiglio.motivo] || Bot,
      titolo: consiglio.scheda?.titolo || t('dashboard.slide.consiglio.oggiRecupero'),
      sottotitolo: consiglio.testo,
      etichetta: consiglio.scheda ? t('dashboard.slide.consiglio.iniziaScheda') : t('dashboard.slide.consiglio.vediRecupero'),
      a: consiglio.scheda ? `/allenamento?scheda=${consiglio.scheda.id}` : '/statistiche'
    }] : [])
  ], utente);


  return (
    <MotionConfig reducedMotion="user">
    <div className="dash-combinata py-4 md:py-8 pb-12">
      {/* Greeting header */}
      <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="dash-saluto mb-8 md:mb-12 relative">
        <h1 className="dash-titolo relative z-10">
          {saluto} <br className="md:hidden" /><span className="dash-nome">{utente?.nome?.split(' ')[0]}</span>
        </h1>
      </motion.div>

      {/* Brief notice when redirected from a disabled module route */}
      <AnimatePresence>
        {avvisoModulo && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mb-6 glass-card px-4 py-3 flex items-center justify-between gap-3 border border-[var(--bordo-light)]"
          >
            <div className="flex items-center gap-3 min-w-0 text-sm">
              <Info size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
              <span className="text-[var(--testo-primario)]">
                {t('moduli.avvisoRottaSpenta', { modulo: t(avvisoModulo.chiaveTitolo) })}{' '}
                <Link to="/profilo" className="font-semibold text-[var(--accent)] hover:underline">
                  {t('moduli.gestisciNelProfilo')}
                </Link>
              </span>
            </div>
            <button
              type="button"
              onClick={chiudiAvvisoModulo}
              aria-label={t('comune.chiudi')}
              className="p-1 text-[var(--testo-terziario)] hover:text-[var(--testo-primario)] rounded transition-colors shrink-0"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Announcements banner */}
      <AnimatePresence>
        {(banner.visibile || isAdmin) && (
          <motion.div 
            initial={{ opacity: 0, height: 0 }} 
            animate={{ opacity: 1, height: 'auto' }} 
            exit={{ opacity: 0, height: 0 }}
            className="mb-8 md:mb-12"
          >
            <div className={`dash-banner border rounded-[var(--raggio-lg)] p-card-inner flex flex-col relative overflow-hidden transition-colors ${!banner.visibile ? 'bg-transparent border-dashed border-[var(--testo-terziario)] opacity-50' : 'bg-[var(--accent-dim)] border-[var(--accent-glow)]'}`}>
              
              
              <div className="flex items-start justify-between gap-4 z-10">
                <div className="flex items-center gap-4 w-full">
                  <Info className={`dash-banner-icona shrink-0 ${banner.visibile ? 'text-[var(--accent)]' : 'text-[var(--testo-terziario)]'}`} size={22} />
                  
                  {editBanner ? (
                    <input 
                      type="text" 
                      value={tempBannerTesto}
                      onChange={(e) => setTempBannerTesto(e.target.value)}
                      className="flex-1 bg-black/20 border border-[var(--bordo-light)] rounded px-4 py-3 text-base md:text-lg outline-none focus:border-[var(--accent)]"
                      placeholder={t('dashboard.banner.placeholder')}
                      aria-label={t('dashboard.banner.placeholder')}
                      autoFocus
                    />
                  ) : (
                    <span className={`text-base md:text-xl font-medium flex-1 ${banner.visibile ? 'text-[var(--testo-primario)]' : 'text-[var(--testo-terziario)]'}`}>
                      {banner.testo || (isAdmin ? t('dashboard.banner.vuoto') : "")}
                      {!banner.visibile && isAdmin && ` ${t('dashboard.banner.nascosto')}`}
                    </span>
                  )}
                </div>
                
                {/* Admin controls */}
                {isAdmin && (
                  <div className="flex gap-2 shrink-0">
                    {editBanner ? (
                      <>
                        <button onClick={() => salvaBanner(true)} className="p-1.5 bg-[var(--successo-dim)] text-[var(--successo)] rounded hover:bg-[var(--successo)] hover:text-white transition-colors" title={t('dashboard.banner.salvaMostra')} aria-label={t('dashboard.banner.salvaMostra')}>
                          <Check size={16} />
                        </button>
                        <button onClick={() => salvaBanner(false)} className="p-1.5 bg-[var(--pericolo-dim)] text-[var(--pericolo)] rounded hover:bg-[var(--pericolo-pieno)] hover:text-white transition-colors" title={t('dashboard.banner.salvaNascondi')} aria-label={t('dashboard.banner.salvaNascondi')}>
                          <X size={16} />
                        </button>
                      </>
                    ) : (
                      <button onClick={() => setEditBanner(true)} aria-label={t('comune.modifica')} className="p-1.5 bg-[var(--bg-terziario)] text-[var(--testo-secondario)] rounded hover:text-[var(--testo-primario)] transition-colors">
                        <Edit2 size={16} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Contextual prompts gathered in a single sliding banner */}
      <CaroselloAzioni slide={slideAzioni} />

      {/* Tabs: the Kokonut UI island (IsolaSchede), coloured with the app accent */}
      <div style={{ paddingTop: '15px', paddingBottom: '25px', width: '100%' }}>
        <IsolaSchede
          idBase="dash-scheda"
          idPannello="dash-pannello"
          label={t('dashboard.schede')}
          value={tabCorrente}
          onChange={cambiaTab}
          progresso={posizioneSchede}
          items={schede.map((tab) => ({
            id: tab,
            title: t(ETICHETTE_TAB[tab]),
            icon: tab === 'attività' ? Activity : tab === 'statistiche' ? BarChart3 : Dumbbell
          }))}
        />
      </div>

      {/* Tabs content: the panel of the island. The page's swipe moves through
          the tabs first (PaginaSfogliabile), the panel follows the finger */}
      <motion.div role="tabpanel" id="dash-pannello" aria-labelledby={`dash-scheda-${indiceTab}`} style={{ x: xPannello }}>
      <AnimatePresence mode="wait">
        {tabCorrente === 'attività' && (
          <motion.div 
            key="attività"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 lg:grid-cols-[1fr_350px] gap-8"
          >
            {/* Main column */}
            <div className="flex flex-col gap-8">
              
              {/* Train and manage plans */}
              <SezioneCollassabile chiave="allenati" titolo={t('dashboard.allenati.titolo')} Icona={Activity}>
                <div className="flex flex-col">
                  {filtraScorciatoieHome([
                    { etichetta: t('dashboard.allenati.gestioneSchede'), icona: ClipboardList, link: '/schede' },
                    // The only way to the calendar from a phone: the mobile navigation
                    // bar has five fixed entries, and the sidebar with the
                    // "Pianificazione" entry only appears from md up.
                    { etichetta: t('dashboard.allenati.pianificaAllenamenti'), icona: CalendarClock, link: '/pianificazione' },
                    { etichetta: t('dashboard.allenati.catalogoEsercizi'), icona: Library, link: '/catalogo' },
                    { etichetta: t('dashboard.allenati.storicoAllenamenti'), icona: History, link: '/storico' },
                    { etichetta: t('dashboard.allenati.classifiche'), icona: Trophy, link: '/gamification' }
                  ], utente).map((item, i, arr) => (
                    <Link key={i} to={item.link} className={`flex items-center justify-between px-card-inner border-b border-[var(--bordo-light)] last:border-0 hover:bg-[var(--bg-terziario)] transition-colors group py-5 ${i === arr.length - 1 ? 'card-list-ultimo' : ''}`}>
                      <div className="flex items-center gap-4">
                        <item.icona className="text-[var(--testo-secondario)] group-hover:text-[var(--testo-primario)] transition-colors" size={24} />
                        <span className="font-medium text-base text-[var(--testo-secondario)] group-hover:text-[var(--testo-primario)] transition-colors">{item.etichetta}</span>
                      </div>
                      <ChevronRight className="text-[var(--testo-terziario)] group-hover:text-[var(--testo-primario)] transition-colors" size={24} />
                    </Link>
                  ))}
                </div>
              </SezioneCollassabile>

              {/* Latest activity (Recent Workouts) */}
              <SezioneCollassabile chiave="ultime-attivita" titolo={t('dashboard.ultimeAttivita.titolo')} Icona={History}>
                
                <div className="text-center text-[var(--testo-terziario)] flex items-center justify-center">
                  {sessioniRecenti.slice(0,3).length > 0 ? (
                    <ul className="w-full text-left">
                      {sessioniRecenti.slice(0,3).map((sessione, sIdx, sArr) => (
                        <li key={sessione.id} className={`px-card-inner border-b border-[var(--bordo-light)] last:border-0 flex justify-between items-center group py-5 ${sIdx === sArr.length - 1 ? 'card-list-ultimo' : ''}`}>
                          <div>
                            <p className="text-[var(--testo-primario)] font-medium text-base">{titoloAllenamento(sessione)}</p>
                            <p className="text-xs text-[var(--testo-terziario)] mt-1">{formattaDataRelativa(sessione.dataInizio)}</p>
                          </div>
                          <button 
                            onClick={(e) => eliminaSessione(sessione.id, e)}
                            className="p-2 text-[var(--testo-terziario)] hover:text-[var(--pericolo)] hover:bg-[var(--pericolo-dim)] rounded-full transition-colors"
                            title={t('dashboard.ultimeAttivita.elimina')}
                            aria-label={`${t('dashboard.ultimeAttivita.elimina')}: ${titoloAllenamento(sessione)}`}
                          >
                            <Trash2 size={18} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="py-10 px-card-inner flex flex-col items-center text-center gap-3 w-full">
                      <div className="w-14 h-14 rounded-2xl bg-[var(--accent-dim)] flex items-center justify-center">
                        <Dumbbell size={26} className="text-[var(--accent)]" />
                      </div>
                      <div>
                        <p className="font-semibold text-[var(--testo-primario)]">{t('dashboard.ultimeAttivita.vuotoTitolo')}</p>
                        <p className="text-sm text-[var(--testo-terziario)] mt-1">{t('dashboard.ultimeAttivita.vuotoTesto')}</p>
                      </div>
                      <Link to="/schede" style={{ color: '#fff' }} className="mt-1 w-full sm:w-auto text-center px-5 py-2.5 rounded-lg bg-[var(--accent-pieno)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold transition-colors shadow-[var(--ombra-accent)]">
                        {t('dashboard.ultimeAttivita.vaiAlleSchede')}
                      </Link>
                    </div>
                  )}
                </div>
              </SezioneCollassabile>

            </div>

            {/* Side column */}
            <div className="flex flex-col gap-8">
              
              {/* Best times to train (from the crowd level readings) */}
              {affluenzaAttiva && <MiglioriOrari palestraId={utente?.palestraId || utente?.palestra?.id} />}

              {/* Calendar: completed and scheduled workouts */}
              <SezioneCollassabile chiave="calendario" titolo={t('dashboard.calendario.titolo')} Icona={CalendarDays}>
                <div className="p-card-inner">
                  <Calendario
                    modo={modoCalendario}
                    ancora={dataCalendario}
                    onCambiaAncora={setDataCalendario}
                    onCambiaModo={setModoCalendarioScelto}
                    marcatori={marcatori}
                  />

                  <div className="flex items-center gap-3 mt-5 pt-4 border-t border-[var(--bordo-light)] text-xs text-[var(--testo-terziario)] flex-wrap">
                    {(pianificazioneAttiva ? ['completato', 'inProgramma', 'saltato'] : ['completato']).map(tipo => (
                      <span key={tipo} className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: COLORI_CALENDARIO[tipo] }} /> {t(`dashboard.calendario.${tipo}`)}</span>
                    ))}
                  </div>

                  <div className="mt-4 pt-3 border-t border-[var(--bordo-light)] flex items-center justify-between gap-3 text-sm">
                    {pianificazioneAttiva ? (
                      <Link to="/pianificazione" className="font-semibold text-[var(--accent)] hover:underline">{t('dashboard.calendario.pianifica')}</Link>
                    ) : <span />}
                    <Link to="/storico" className="font-semibold text-[var(--testo-secondario)] hover:text-[var(--testo-primario)] transition-colors">{t('dashboard.calendario.storico')}</Link>
                  </div>
                </div>
              </SezioneCollassabile>

              {/* Gym crowd level widget */}
              {affluenzaAttiva && (utente?.palestraId || utente?.palestra?.id) && (
                <div className="glass-card flex flex-col overflow-hidden">
                  <div className="p-card-inner pb-4 flex items-center gap-3">
                    <Building size={22} className="text-[var(--accent)]" />
                    <div className="flex-1 min-w-0">
                      <h3 className="dash-h3">{t('dashboard.affluenza.titolo')}</h3>
                      <p className="text-xs text-[var(--testo-terziario)] truncate">
                        {utente?.palestra?.nomeCatena || t('dashboard.affluenza.latuaPalestra')}
                      </p>
                    </div>
                    {/* Hidden when the data is stale: it would look like the level right now */}
                    {affluenza?.livelloColore && affluenza.livelloColore !== 'grigio' && !datiFermi(affluenza.ultimoAggiornamento) && (
                      <span className={`dash-livello px-2.5 py-1 rounded-full text-xs ${
                        affluenza.livelloColore === 'verde' ? 'bg-[var(--livello-basso-dim)] text-[var(--livello-basso-testo)]' :
                        affluenza.livelloColore === 'giallo' ? 'bg-[var(--livello-medio-dim)] text-[var(--livello-medio-testo)]' :
                        affluenza.livelloColore === 'rosso' ? 'bg-[var(--livello-alto-dim)] text-[var(--livello-alto-testo)]' :
                        'bg-[var(--bg-terziario)] text-[var(--testo-terziario)]'
                      }`}>
                        {affluenza.livelloTesto}
                      </span>
                    )}
                  </div>
                  <div className="px-6 pb-6">
                    {affluenzaCaricamento ? (
                      <div className="flex justify-center py-6" role="status" aria-busy="true">
                        <div className="w-6 h-6 border-2 border-[var(--bg-terziario)] border-t-[var(--accent)] rounded-full anima-ruota" />
                      </div>
                    ) : affluenza?.graficoGiornata?.length > 0 || testoLiveFonte(affluenza, t) ? (
                      <>
                        {/* Crowd level chart — "popular times" style. Only real hours come
                            from the server: the users' live value, when the current hour has
                            no row, is drawn from the live fields; with no rows at all only
                            the live box below shows */}
                        {affluenza.graficoGiornata?.length > 0 && (() => {
                          const liveUtenti = affluenza.liveFonte === 'utenti' ? affluenza.liveLivello : null;
                          const ore = Array.from({ length: 24 }, (_, ora) => {
                            const dato = affluenza.graficoGiornata.find(d => d.ora === ora);
                            const isOra = ora === affluenza.oraCorrente;
                            return { ora, livello: dato?.live ?? dato?.livello ?? (isOra ? liveUtenti : null) ?? 0, isOra };
                          });
                          const maxLivello = Math.max(1, ...ore.map(o => o.livello));
                          const livelloBarra = (liv) => liv <= 30 ? 'basso' : liv <= 60 ? 'medio' : 'alto';
                          return (
                            <div className="mb-2" role="img" aria-label={`${t('dashboard.affluenza.titolo')}: ${affluenza.livelloTesto || ''} ${affluenza.liveDescrizione || testoLiveFonte(affluenza, t) || ''}`.trim()}>
                              {/* current hour marker */}
                              <div className="flex gap-[3px] h-3 mb-1">
                                {ore.map(({ ora, isOra }) => (
                                  <div key={ora} className="flex-1 flex items-end justify-center">
                                    {isOra && <span className="block w-0 h-0" style={{ borderLeft: '4px solid transparent', borderRight: '4px solid transparent', borderTop: '6px solid var(--testo-primario)' }} />}
                                  </div>
                                ))}
                              </div>
                              {/* bars with a background track */}
                              <div className="dash-barre flex items-end gap-[3px] h-28">
                                {ore.map(({ ora, livello, isOra }) => {
                                                                    const pct = livello > 0 ? Math.max(7, Math.round((livello / maxLivello) * 100)) : 3;
                                  return (
                                    <div key={ora} title={`${ora}:00 — ${livello}%`}
                                         className={`dash-binario flex-1 h-full flex items-end overflow-hidden ${isOra ? 'dash-ora' : ''}`}>
                                      <motion.div
                                        className="dash-barra w-full" data-livello={livello > 0 ? livelloBarra(livello) : undefined}
                                        initial={{ scaleY: 0 }}
                                        animate={{ scaleY: 1 }}
                                        transition={{ duration: 0.5, delay: ora * 0.012, ease: [0.22, 1, 0.36, 1] }}
                                        style={{ height: `${pct}%`, transformOrigin: 'bottom' }}
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                              {/* hours axis */}
                              <div className="dash-asse flex gap-[3px] mt-2 text-[11px] text-[var(--testo-terziario)]">
                                {ore.map(({ ora }) => (
                                  <div key={ora} className="flex-1 text-center">{ora % 6 === 0 ? String(ora).padStart(2, '0') : ''}</div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                        {/* Live description — prominent. Comes either from Google (within
                            90 minutes) or from recent user reports (last 45 minutes); hidden
                            when the data is stale, like the level badge */}
                        {(affluenza.liveDescrizione || testoLiveFonte(affluenza, t)) && !datiFermi(affluenza.ultimoAggiornamento) && (
                          <div className={`mt-3 p-3 rounded-xl flex items-center gap-3 border ${
                            affluenza.livelloColore === 'verde' ? 'bg-[var(--livello-basso-dim)] border-[var(--livello-basso-dim)]' :
                            affluenza.livelloColore === 'giallo' ? 'bg-[var(--livello-medio-dim)] border-[var(--livello-medio-dim)]' :
                            affluenza.livelloColore === 'rosso' ? 'bg-[var(--livello-alto-dim)] border-[var(--livello-alto-dim)]' :
                            'bg-[var(--bg-terziario)] border-[var(--bordo-light)]'
                          }`}>
                            <span className={`dash-punto-live w-2.5 h-2.5 rounded-full shrink-0 ${
                              affluenza.livelloColore === 'verde' ? 'bg-[var(--livello-basso)]' :
                              affluenza.livelloColore === 'giallo' ? 'bg-[var(--livello-medio)]' :
                              affluenza.livelloColore === 'rosso' ? 'bg-[var(--livello-alto)]' :
                              'bg-[var(--testo-terziario)]'
                            }`} />
                            <div className="min-w-0">
                              <p className="text-xs text-[var(--testo-secondario)]">{t('dashboard.affluenza.tempoReale')}</p>
                              <p className={`text-sm font-semibold ${
                                affluenza.livelloColore === 'verde' ? 'text-[var(--livello-basso-testo)]' :
                                affluenza.livelloColore === 'giallo' ? 'text-[var(--livello-medio-testo)]' :
                                affluenza.livelloColore === 'rosso' ? 'text-[var(--livello-alto-testo)]' :
                                'text-[var(--testo-primario)]'
                              }`}>
                                {affluenza.liveDescrizione || (affluenza.liveLivello != null ? `${affluenza.livelloTesto} · ${affluenza.liveLivello}%` : affluenza.livelloTesto)}
                              </p>
                              {testoLiveFonte(affluenza, t) && (
                                <p className="text-xs text-[var(--testo-secondario)] mt-0.5">{testoLiveFonte(affluenza, t)}</p>
                              )}
                            </div>
                          </div>
                        )}
                        {/* Source / update timestamp: user-reported cells show their
                            report count; Google-only keeps the update time or stale notice */}
                        {testoFonte(affluenza, t) && (
                          <p className="text-xs text-[var(--testo-terziario)] mt-3">
                            {testoFonte(affluenza, t)}
                          </p>
                        )}
                        {/* Stale notice: with user cells too it follows Google's own
                            date, so recent reports do not hide a stopped scraper */}
                        {dataDatiFermi(affluenza) ? (
                          <p className={`text-xs text-[var(--testo-terziario)] ${testoFonte(affluenza, t) ? 'mt-1' : 'mt-3'}`}>
                            {t('dashboard.affluenza.datiFermi', { data: formattaData(dataDatiFermi(affluenza)) })}
                          </p>
                        ) : !testoFonte(affluenza, t) && affluenza.aggiornatoIl && (
                          <p className="text-xs text-[var(--testo-terziario)] mt-3 text-right tabular-nums">
                            {datiRecenti(affluenza.aggiornatoIl)
                              ? t('dashboard.affluenza.aggiornato', { ora: new Date(affluenza.aggiornatoIl).toLocaleTimeString(localeCorrente(), { hour: '2-digit', minute: '2-digit' }) })
                              : t('dashboard.affluenza.datiDel', { data: formattaData(affluenza.aggiornatoIl, true) })}
                          </p>
                        )}
                      </>
                    ) : (
                      <div className="text-center py-6">
                        <p className="text-xs text-[var(--testo-terziario)]">{t('dashboard.affluenza.nonDisponibile')}</p>
                        <p className="text-[10px] text-[var(--testo-terziario)] mt-1">{t('dashboard.affluenza.aggiornamentoBreve')}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

            </div>
          </motion.div>
        )}

        {tabCorrente === 'statistiche' && (
          <motion.div 
            key="statistiche"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="w-full"
          >
            <Suspense fallback={<div className="flex justify-center py-16"><Spinner /></div>}>
              <Statistiche />
            </Suspense>
          </motion.div>
        )}

        {tabCorrente === 'il mio PT' && ptDashboard && (
          <motion.div
            key="il-mio-pt"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 lg:grid-cols-[1fr_350px] gap-8"
          >
            {/* Personal trainer main column */}
            <div className="flex flex-col gap-8">

              {/* 1. Personal trainer profile */}
              <div className="glass-card overflow-hidden">
                <div className="p-card-inner flex items-center gap-3 border-b border-[var(--bordo-light)]">
                  <Users size={20} className="text-[var(--accent)]" />
                  <h3 className="font-bold text-lg">{t('dashboard.pt.titolo')}</h3>
                </div>
                <div className="p-6">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-2xl flex items-center justify-center text-2xl font-bold shrink-0 overflow-hidden" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
                      {ptDashboard.trainer?.immagineProfilo
                        ? <img src={ptDashboard.trainer.immagineProfilo} alt="" className="w-full h-full object-cover" />
                        : ptDashboard.trainer?.nome?.charAt(0)?.toUpperCase()}
                    </div>
                    <div>
                      <p className="font-bold text-lg">{ptDashboard.trainer?.nome}</p>
                      <p className="text-xs text-[var(--testo-terziario)]">
                        {t('dashboard.pt.clienti', { count: ptDashboard.trainer?._count?.clientiComePT || 0 })} · {t('dashboard.pt.iscrittoDa', { count: ptDashboard.giorniIscritto ?? 0 })}
                      </p>
                      {ptDashboard.trainer?.bio && (
                        <p className="text-sm text-[var(--testo-secondario)] mt-2">{ptDashboard.trainer.bio}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Announcements board */}
              <div className="glass-card overflow-hidden">
                <div className="p-card-inner flex items-center gap-3 border-b border-[var(--bordo-light)]">
                  <Megaphone size={20} className="text-[var(--avviso)]" />
                  <h3 className="font-bold text-lg">{t('dashboard.pt.bacheca')}</h3>
                  {ptDashboard.annunci?.length > 0 && (
                    <span className="bg-[var(--avviso-dim)] text-[var(--avviso)] text-[10px] font-bold px-2 py-0.5 rounded-full">
                      {ptDashboard.annunci.length}
                    </span>
                  )}
                </div>
                <div className="divide-y divide-[var(--bordo-light)]">
                  {ptDashboard.annunci?.length > 0 ? ptDashboard.annunci.slice(0, 10).map((a, aIdx, aArr) => (
                    <div key={a.id} className={`px-card-inner py-5 ${aIdx === aArr.length - 1 ? 'card-list-ultimo' : ''}`}>
                      <div className="flex items-center gap-2 mb-1.5">
                        {a.priorita === 'urgente' && <span className="w-2 h-2 rounded-full bg-[var(--pericolo-pieno)] shrink-0" />}
                        {a.priorita === 'importante' && <span className="w-2 h-2 rounded-full bg-[var(--avviso)] shrink-0" />}
                        <h4 className="font-bold text-sm">{a.titolo}</h4>
                        <span className="text-[10px] text-[var(--testo-terziario)] ml-auto">
                          {formattaDataRelativa(a.creatoIl)}
                        </span>
                      </div>
                      <p className="text-sm text-[var(--testo-secondario)] leading-relaxed">{a.contenuto}</p>
                    </div>
                  )) : (
                    <p className="p-card-inner text-center text-sm text-[var(--testo-terziario)]">{t('dashboard.pt.nessunAnnuncio')}</p>
                  )}
                </div>
              </div>

              {/* 3. Assigned plans */}
              <div className="glass-card overflow-hidden">
                <div className="p-card-inner flex items-center gap-3 border-b border-[var(--bordo-light)]">
                  <ClipboardList size={20} className="text-[var(--accent)]" />
                  <h3 className="font-bold text-lg">{t('dashboard.pt.schede')}</h3>
                </div>
                <div className="divide-y divide-[var(--bordo-light)]">
                  {ptDashboard.schedeAssegnate?.length > 0 ? ptDashboard.schedeAssegnate.map((s, sIdx, sArr) => (
                    <div key={s.id} className={`px-card-inner flex items-center justify-between group hover:bg-[var(--bg-terziario)] transition-colors py-5 ${sIdx === sArr.length - 1 ? 'card-list-ultimo' : ''}`}>
                      <div>
                        <p className="font-semibold text-sm">{s.titolo}</p>
                        <p className="text-xs text-[var(--testo-terziario)] mt-0.5">
                          {t('comune.esercizi', { count: s.esercizi?.length || 0 })} · {t('dashboard.pt.sessioniCompletate', { count: s._count?.sessioni || 0 })}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Link to={`/schede/${s.id}`} className="text-xs text-[var(--testo-terziario)] hover:text-[var(--accent)] transition-colors">{t('dashboard.pt.dettagli')}</Link>
                        <button onClick={() => avviaAllenamento(s.id)} disabled={avviando} aria-label={`${t('dashboard.slide.consiglio.iniziaScheda')}: ${s.titolo}`}
                          className="p-2 rounded-lg bg-[var(--accent-dim)] text-[var(--accent)] hover:bg-[var(--accent-pieno)] hover:text-white transition-colors">
                          <PlayCircle size={18} />
                        </button>
                      </div>
                    </div>
                  )) : (
                    <p className="p-card-inner text-center text-sm text-[var(--testo-terziario)]">{t('dashboard.pt.nessunaScheda')}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Personal trainer side column */}
            <div className="flex flex-col gap-8">

              {/* 4. Appointments calendar */}
              <div className="glass-card overflow-hidden">
                <div className="p-card-inner flex items-center gap-3 border-b border-[var(--bordo-light)]">
                  <Calendar size={20} className="text-[var(--successo)]" />
                  <h3 className="font-bold text-lg">{t('dashboard.pt.appuntamenti')}</h3>
                </div>
                <div className="divide-y divide-[var(--bordo-light)]">
                  {ptDashboard.appuntamenti?.length > 0 ? ptDashboard.appuntamenti.map((a, i, arr) => {
                    const data = new Date(a.dataOra);
                    const isProssimo = i === 0;
                    return (
                      <div key={a.id} className={`px-card-inner flex items-center gap-4 ${isProssimo ? 'bg-[var(--successo-dim)]' : ''} py-5 ${i === arr.length - 1 ? 'card-list-ultimo' : ''}`}>
                        <div className={`w-12 h-14 rounded-xl flex flex-col items-center justify-center shrink-0 ${isProssimo ? 'bg-[var(--successo-dim)] text-[var(--successo)]' : 'bg-[var(--bg-terziario)] text-[var(--testo-secondario)]'}`}>
                          <span className="text-[10px] font-bold uppercase">{data.toLocaleDateString(localeCorrente(), { month: 'short' })}</span>
                          <span className="text-lg font-extrabold leading-none">{data.getDate()}</span>
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-sm truncate">{a.titolo}</p>
                          <p className="text-xs text-[var(--testo-terziario)]">
                            <Clock size={10} className="inline mr-1" />
                            {data.toLocaleTimeString(localeCorrente(), { hour: '2-digit', minute: '2-digit' })}
                            {a.durataMinuti && ` · ${a.durataMinuti} min`}
                          </p>
                          {a.note && <p className="text-xs text-[var(--testo-terziario)] mt-1 truncate">{a.note}</p>}
                        </div>
                      </div>
                    );
                  }) : (
                    <p className="p-card-inner text-center text-sm text-[var(--testo-terziario)]">{t('dashboard.pt.nessunAppuntamento')}</p>
                  )}
                </div>
              </div>

              {/* 5. Statistics summary */}
              <div className="glass-card overflow-hidden">
                <div className="p-card-inner flex items-center gap-3 border-b border-[var(--bordo-light)]">
                  <BarChart3 size={20} className="text-[var(--accent)]" />
                  <h3 className="font-bold text-lg">{t('dashboard.pt.riepilogo')}</h3>
                </div>
                <div className="p-card-inner grid grid-cols-2 gap-4">
                  {[
                    { label: t('dashboard.pt.giorniIscritto'), value: ptDashboard.giorniIscritto, icon: <CalendarHeart size={22} className="mx-auto text-[var(--accent)]" /> },
                    { label: t('dashboard.pt.schedeRicevute'), value: ptDashboard.statistiche?.schedeAssegnate || 0, icon: <FileText size={22} className="mx-auto text-[var(--info)]" /> },
                    { label: t('dashboard.pt.appuntamentiFatti'), value: ptDashboard.statistiche?.appuntamentiCompletati || 0, icon: <CheckCircle size={22} className="mx-auto text-[var(--successo)]" /> },
                    { label: t('dashboard.pt.prossimiAppuntamenti'), value: ptDashboard.statistiche?.appuntamentiFuturi || 0, icon: <CalendarClock size={22} className="mx-auto text-[var(--avviso)]" /> },
                  ].map((stat, i) => (
                    <div key={i} className="text-center p-4 rounded-xl bg-[var(--bg-terziario)] border border-[var(--bordo-light)]">
                      <span className="block mb-2">{stat.icon}</span>
                      <p className="text-2xl font-extrabold">{stat.value}</p>
                      <p className="text-xs text-[var(--testo-terziario)] mt-1">{stat.label}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {tabAttivo === 'il mio PT' && !ptDashboard && (
          <div className="flex justify-center items-center py-32">
            <div className="w-12 h-12 border-4 border-[var(--bg-terziario)] border-t-[var(--accent)] rounded-full anima-ruota" />
          </div>
        )}
      </AnimatePresence>
      </motion.div>
    </div>
    </MotionConfig>
  );
}

