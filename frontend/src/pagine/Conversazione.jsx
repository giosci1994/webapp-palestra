// ============================================
// GymMaster — Conversation page
// Real-time chat with Socket.io
// ============================================

import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useAuth } from '../contesti/AuthContesto.jsx';
import { useSocket } from '../contesti/SocketContesto.jsx';
import { api } from '../config/api.js';
import { formattaDataRelativa } from '../utils/formattatori.js';
import { conNuovoMessaggio } from '../utils/messaggiChat.js';
import { TESTO_LIBERO_MASSIMO } from '../utils/costanti.js';
import { useLingua } from '../hooks/useLingua.js';
import { localeCorrente } from '../i18n/index.js';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, ArrowLeft } from 'lucide-react';

export default function Conversazione() {
  const { t } = useLingua();
  const { id } = useParams();
  const { utente } = useAuth();
  const { emit, on, connesso } = useSocket();

  const [messaggi, setMessaggi] = useState([]);
  const [testo, setTesto] = useState('');
  const [caricamento, setCaricamento] = useState(true);
  const [staScrivendo, setStaScrivendo] = useState(false);
  const [nomeAltro, setNomeAltro] = useState('');
  const [altroId, setAltroId] = useState(null);
  const [altroOnline, setAltroOnline] = useState(false);
  const [altroUltimoAccesso, setAltroUltimoAccesso] = useState(null);
  const [viewportHeight, setViewportHeight] = useState('100dvh');

  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const timeoutScrittura = useRef(null);

  const conversazioneId = parseInt(id);

  // Load the messages
  useEffect(() => {
    const caricaMessaggi = async () => {
      try {
        const risposta = await api.get(`/chat/conversazioni/${id}/messaggi`);
        setMessaggi(risposta.dati?.messaggi || []);

        // Load the conversation info for the name
        const convRisposta = await api.get('/chat/conversazioni');
        const conv = (convRisposta.dati || []).find(c => c.id === conversazioneId);
        if (conv) {
          const altro = conv.partecipanti?.find(p => p.utente?.id !== utente.id)?.utente;
          setNomeAltro(altro?.nome || '');
          setAltroId(altro?.id || null);
        }
      } catch (err) {
        console.error('Errore caricamento messaggi:', err);
      } finally {
        setCaricamento(false);
      }
    };

    caricaMessaggi();
  }, [id, conversazioneId, utente.id]);

  // Real presence of the other user: asks for the status and listens for changes
  useEffect(() => {
    if (!altroId) return;
    emit('presenza:richiedi', { utenteId: altroId });
    const cleanup = on('presenza:cambio', ({ utenteId: uid, online, ultimoAccesso }) => {
      if (uid !== altroId) return;
      setAltroOnline(!!online);
      if (ultimoAccesso) setAltroUltimoAccesso(ultimoAccesso);
    });
    return cleanup;
  }, [altroId, connesso, emit, on]);

  // Fit the height to the mobile keyboard (Visual Viewport API)
  useEffect(() => {
    const handleResize = () => {
      if (window.visualViewport) {
        setViewportHeight(`${window.visualViewport.height}px`);
        window.scrollTo(0, 0); // force scroll to the top for iOS
      } else {
        setViewportHeight(`${window.innerHeight}px`);
      }
    };
    
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleResize);
      handleResize();
    } else {
      window.addEventListener('resize', handleResize);
      handleResize();
    }
    
    return () => {
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', handleResize);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // Socket.io: join the conversation's room and lock the global scroll
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    
    if (connesso) {
      emit('chat:entra_conversazione', { conversazioneId });
    }

    return () => {
      document.body.style.overflow = '';
      if (connesso) emit('chat:esci_conversazione', { conversazioneId });
    };
  }, [connesso, conversazioneId, emit]);

  // Socket.io: listen for new messages
  useEffect(() => {
    if (!connesso) return;

    // Only a message of this conversation, once
    const cleanup1 = on('chat:nuovo_messaggio', (dati) => {
      setMessaggi(prev => conNuovoMessaggio(prev, dati?.messaggio, conversazioneId));
    });

    // Typing: the server sends the conversation too, the same check
    const cleanup2 = on('chat:sta_scrivendo', (dati) => {
      if (dati?.conversazioneId !== conversazioneId) return;
      if (dati.utenteId !== utente.id) {
        setStaScrivendo(true);
        clearTimeout(timeoutScrittura.current);
        timeoutScrittura.current = setTimeout(() => setStaScrivendo(false), 3000);
      }
    });

    const cleanup3 = on('chat:smesso_scrivere', (dati) => {
      if (dati?.conversazioneId !== conversazioneId) return;
      if (dati.utenteId !== utente.id) setStaScrivendo(false);
    });

    return () => { cleanup1(); cleanup2(); cleanup3(); };
  }, [connesso, conversazioneId, utente.id, on]);

  // Auto-scroll to the bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messaggi, staScrivendo]);

  // Send a message
  const inviaMessaggio = useCallback(() => {
    const contenuto = testo.trim();
    if (!contenuto || !connesso) return;

    emit('chat:invia_messaggio', { conversazioneId, contenuto }, (risposta) => {
      if (risposta?.errore) {
        alert(risposta.errore);
      }
    });

    emit('chat:smesso_scrivere', { conversazioneId });
    setTesto('');
    inputRef.current?.focus();
  }, [testo, connesso, conversazioneId, emit]);

  // Handle "typing..."
  const gestisciInput = (e) => {
    setTesto(e.target.value);
    emit('chat:sta_scrivendo', { conversazioneId });
    clearTimeout(timeoutScrittura.current);
    timeoutScrittura.current = setTimeout(() => {
      emit('chat:smesso_scrivere', { conversazioneId });
    }, 2000);
  };

  // Send with Enter
  const gestisciTasto = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      inviaMessaggio();
    }
  };

  // Group messages by date
  const raggruppaPerData = (msgs) => {
    const gruppi = [];
    let dataCorrente = null;

    msgs.forEach(msg => {
      const data = new Date(msg.inviatoIl).toLocaleDateString(localeCorrente());
      if (data !== dataCorrente) {
        gruppi.push({ tipo: 'data', valore: data });
        dataCorrente = data;
      }
      gruppi.push({ tipo: 'messaggio', valore: msg });
    });

    return gruppi;
  };

  if (caricamento) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-10 h-10 border-3 border-[var(--bg-terziario)] border-t-[var(--accent)] rounded-full anima-ruota" />
      </div>
    );
  }

  const elementiChat = raggruppaPerData(messaggi);
  // The other user's name; the placeholder only if the server gave none
  const nomeVisibile = nomeAltro || t('conversazione.utente');

  return (
    <div className="relative z-[60] bg-[var(--bg-primario)] flex flex-col w-full mx-auto border-x-0 md:border-x border-[var(--bordo)] rounded-[var(--raggio-lg)] overflow-hidden"
         style={{ height: viewportHeight }}>
      {/* Header */}
      <div className="flex items-center gap-3 px-6 py-4 border-b border-[var(--bordo)] shrink-0"
           style={{ background: 'var(--bg-secondario)', paddingTop: 'calc(16px + var(--safe-top))' }}>
        <Link to="/chat" className="text-[var(--testo-terziario)] hover:text-[var(--testo-primario)] text-lg">
          <ArrowLeft size={20} />
        </Link>
        <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0"
             style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
          {nomeVisibile.charAt(0)?.toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm truncate">{nomeVisibile}</p>
          <p className="text-[10px] text-[var(--testo-terziario)] flex items-center gap-1">
            {staScrivendo
              ? t('conversazione.staScrivendo')
              : altroOnline
                ? (
                  <>
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--successo)]" aria-hidden="true" />
                    <span>{t('conversazione.online')}</span>
                  </>
                )
                : altroUltimoAccesso
                  ? t('conversazione.visto', { quando: formattaDataRelativa(altroUltimoAccesso) })
                  : (
                    <>
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--testo-terziario)]" aria-hidden="true" />
                      <span>{t('conversazione.offline')}</span>
                    </>
                  )}
          </p>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-6 py-6 flex flex-col gap-2 no-scrollbar">
        {elementiChat.map((el, i) => {
          if (el.tipo === 'data') {
            return (
              <div key={`data-${i}`} className="flex justify-center my-4">
                <span className="text-[10px] text-[var(--testo-terziario)] px-3 py-1 rounded-full bg-[var(--bg-terziario)]">
                  {el.valore}
                </span>
              </div>
            );
          }

          const msg = el.valore;
          const mio = msg.mittenteId === utente.id;

          return (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              className={`flex ${mio ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] px-5 py-3 rounded-2xl text-sm leading-relaxed shadow-sm ${
                  mio
                    ? 'bg-[var(--accent-pieno)] text-white rounded-br-md'
                    : 'bg-[var(--bg-terziario)] text-[var(--testo-primario)] rounded-bl-md'
                }`}
              >
                <p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{msg.contenuto}</p>
                <p className={`text-[10px] mt-1.5 ${mio ? 'text-white/60' : 'text-[var(--testo-terziario)]'}`}>
                  {new Date(msg.inviatoIl).toLocaleTimeString(localeCorrente(), { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </motion.div>
          );
        })}

        {/* "Typing" indicator */}
        <AnimatePresence>
          {staScrivendo && (
            <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                        className="flex justify-start">
              <div className="px-5 py-3 rounded-2xl bg-[var(--bg-terziario)] rounded-bl-md shadow-sm">
                <div className="flex gap-1">
                  <span className="w-2 h-2 rounded-full bg-[var(--testo-terziario)] anima-pulsa" style={{ animationDelay: '0s' }} />
                  <span className="w-2 h-2 rounded-full bg-[var(--testo-terziario)] anima-pulsa" style={{ animationDelay: '0.2s' }} />
                  <span className="w-2 h-2 rounded-full bg-[var(--testo-terziario)] anima-pulsa" style={{ animationDelay: '0.4s' }} />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Message input */}
      <div className="px-6 py-4 border-t border-[var(--bordo)] shrink-0"
           style={{ background: 'var(--bg-secondario)', paddingBottom: 'calc(16px + var(--safe-bottom))' }}>
        <div className="flex items-end gap-2 relative">
          <textarea
            ref={inputRef}
            value={testo}
            onChange={gestisciInput}
            onKeyDown={gestisciTasto}
            onFocus={() => setTimeout(() => window.scrollTo(0, 0), 100)}
            maxLength={TESTO_LIBERO_MASSIMO}
            placeholder={t('conversazione.scriviMessaggio')}
            rows={1}
            className="campo-input flex-1 resize-none min-h-[48px] max-h-[120px] rounded-[24px] pr-12 text-[16px]"
            style={{ paddingTop: '12px', paddingBottom: '12px' }}
          />
          <button onClick={inviaMessaggio}
                  disabled={!testo.trim() || !connesso}
                  className="absolute right-1.5 bottom-1.5 w-9 h-9 flex items-center justify-center rounded-full text-white transition-all disabled:opacity-50 disabled:scale-95 shadow-md"
                  style={{ background: testo.trim() ? 'var(--accent)' : 'var(--testo-terziario)' }}>
            <Send size={16} className="ml-0.5" />
          </button>
        </div>
        {!connesso && (
          <p className="text-xs text-[var(--avviso)] mt-2 text-center font-medium">{t('conversazione.connessione')}</p>
        )}
      </div>
    </div>
  );
}
