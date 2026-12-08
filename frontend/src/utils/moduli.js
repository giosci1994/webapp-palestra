// ============================================
// GymMaster — Toggleable app modules
// ============================================
//
// Single registry of the optional app modules a user can hide in Profile ->
// Modules (Utente.moduliSpenti). Turning a module off removes it from the
// navigation menus, Home shortcuts, slides and widgets, and redirects its
// direct routes back to Home with a brief notice. All stored data is kept.

import {
  Trophy, Building, Bot, MessageCircle, Dumbbell, CalendarClock, Scale
} from 'lucide-react';

export const MODULO_GAMIFICATION = 'classifiche';

export const MODULI = [
  {
    chiave: MODULO_GAMIFICATION,
    chiaveTitolo: 'moduli.classifiche.titolo',
    chiaveDescrizione: 'moduli.classifiche.descrizione',
    Icona: Trophy,
    voceMenu: '/gamification',
    rotte: ['/gamification'],
    scorciatoieHome: ['/gamification'],
    slideHome: []
  },
  {
    chiave: 'affluenza',
    chiaveTitolo: 'moduli.affluenza.titolo',
    chiaveDescrizione: 'moduli.affluenza.descrizione',
    Icona: Building,
    voceMenu: null,
    rotte: [],
    scorciatoieHome: [],
    slideHome: []
  },
  {
    chiave: 'assistente',
    chiaveTitolo: 'moduli.assistente.titolo',
    chiaveDescrizione: 'moduli.assistente.descrizione',
    Icona: Bot,
    voceMenu: '/assistente',
    rotte: ['/assistente'],
    scorciatoieHome: [],
    slideHome: []
  },
  {
    chiave: 'chat',
    chiaveTitolo: 'moduli.chat.titolo',
    chiaveDescrizione: 'moduli.chat.descrizione',
    Icona: MessageCircle,
    voceMenu: '/chat',
    rotte: ['/chat', '/chat/:id'],
    scorciatoieHome: [],
    slideHome: ['messaggi']
  },
  {
    chiave: 'pt',
    chiaveTitolo: 'moduli.pt.titolo',
    chiaveDescrizione: 'moduli.pt.descrizione',
    chiaveDescrizionePt: 'moduli.pt.descrizionePerPt',
    Icona: Dumbbell,
    voceMenu: null,
    // For a personal trainer, turning off "pt" hides only the client side
    // (Find a trainer and public trainer profile), never their Trainer dashboard (/pt).
    rotte: ['/trova-pt', '/trainer/:id'],
    scorciatoieHome: [],
    slideHome: ['trova-pt']
  },
  {
    chiave: 'pianificazione',
    chiaveTitolo: 'moduli.pianificazione.titolo',
    chiaveDescrizione: 'moduli.pianificazione.descrizione',
    Icona: CalendarClock,
    voceMenu: '/pianificazione',
    rotte: ['/pianificazione'],
    scorciatoieHome: ['/pianificazione'],
    slideHome: ['consiglio-oggi']
  },
  {
    chiave: 'composizione',
    chiaveTitolo: 'moduli.composizione.titolo',
    chiaveDescrizione: 'moduli.composizione.descrizione',
    Icona: Scale,
    voceMenu: null,
    rotte: ['/composizione'],
    scorciatoieHome: [],
    slideHome: []
  }
];

export const CHIAVI_MODULI = MODULI.map(m => m.chiave);
const SET_MODULI = new Set(CHIAVI_MODULI);

export function moduloPerChiave(chiave) {
  return MODULI.find(m => m.chiave === chiave) || null;
}

function estraiElenco(valore) {
  if (!valore) return [];
  if (Array.isArray(valore)) return valore;
  if (typeof valore === 'string') {
    try {
      const letto = JSON.parse(valore);
      return Array.isArray(letto) ? letto : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Returns the canonical list of disabled module keys for `utente`, keeping
 * "classifiche" aligned with `gamificationAttiva`, which wins over `moduliSpenti`
 * (same rule as the backend's `moduliSpentiAllineati`).
 */
export function moduliSpentiDi(utente) {
  if (!utente) return [];
  const insieme = new Set(
    estraiElenco(utente.moduliSpenti).filter(v => typeof v === 'string' && SET_MODULI.has(v))
  );
  if (utente.gamificationAttiva === false) insieme.add(MODULO_GAMIFICATION);
  else if (utente.gamificationAttiva === true) insieme.delete(MODULO_GAMIFICATION);
  return CHIAVI_MODULI.filter(chiave => insieme.has(chiave));
}

/** True when `chiave` is enabled for `utente` (all modules are on by default). */
export function moduloAttivo(chiave, utente) {
  return !moduliSpentiDi(utente).includes(chiave);
}

/** Returns the updated list of disabled module keys after setting `chiave` to `attivo`. */
export function cambiaModulo(utente, chiave, attivo) {
  if (!SET_MODULI.has(chiave)) return moduliSpentiDi(utente);
  const insieme = new Set(moduliSpentiDi(utente));
  if (attivo) insieme.delete(chiave);
  else insieme.add(chiave);
  return CHIAVI_MODULI.filter(c => insieme.has(c));
}

/** Matches a route pattern like "/chat" or "/chat/:id" against a pathname. */
export function corrispondeRotta(modello, percorso) {
  const pulito = String(percorso || '').split('?')[0].replace(/\/+$/, '') || '/';
  const partiModello = modello.split('/').filter(Boolean);
  const partiPercorso = pulito.split('/').filter(Boolean);
  if (partiModello.length !== partiPercorso.length) return false;
  return partiModello.every((parte, i) => parte.startsWith(':') ? partiPercorso[i].length > 0 : parte === partiPercorso[i]);
}

/** Returns the module definition that owns `percorso`, or null if none does. */
export function moduloDaPercorso(percorso) {
  return MODULI.find(m => m.rotte.some(rotta => corrispondeRotta(rotta, percorso))) || null;
}

/** Filters Sidebar or mobile BottomNav entries (`{ percorso }`) by active modules. */
export function filtraVociMenu(voci, utente) {
  const spenti = new Set(moduliSpentiDi(utente));
  if (spenti.size === 0) return voci;
  const rotteSpente = new Set(
    MODULI.filter(m => spenti.has(m.chiave) && m.voceMenu).map(m => m.voceMenu)
  );
  return voci.filter(voce => !rotteSpente.has(voce.percorso));
}

/** Filters Home shortcut links (`{ link }`) by active modules. */
export function filtraScorciatoieHome(voci, utente) {
  const spenti = new Set(moduliSpentiDi(utente));
  if (spenti.size === 0) return voci;
  const linkSpenti = new Set(
    MODULI.filter(m => spenti.has(m.chiave)).flatMap(m => m.scorciatoieHome)
  );
  return voci.filter(voce => !linkSpenti.has(voce.link));
}

/** Filters Home action-carousel slides (`{ id, moduloSlide? }`) by active modules. */
export function filtraSlideHome(slide, utente) {
  const spenti = new Set(moduliSpentiDi(utente));
  if (spenti.size === 0) return slide;
  const slideSpente = new Set(
    MODULI.filter(m => spenti.has(m.chiave)).flatMap(m => m.slideHome)
  );
  return slide.filter(voce => {
    const chiaveSlide = voce.moduloSlide ?? voce.id;
    return !chiaveSlide || !slideSpente.has(chiaveSlide);
  });
}
