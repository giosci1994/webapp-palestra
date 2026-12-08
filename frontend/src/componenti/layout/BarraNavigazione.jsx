// ============================================
// GymMaster — Mobile navigation bar
// Bottom navigation with 5 tabs. The chat tab is also the notification
// centre (the bell is in the desktop sidebar): its badge counts unread
// messages and notifications
// ============================================

import { NavLink, useLocation } from 'react-router-dom';
import { Home, ClipboardList, Dumbbell, MessageCircle, User } from 'lucide-react';
import { useAuth } from '../../contesti/AuthContesto.jsx';
import { useLingua } from '../../hooks/useLingua.js';
import { useNotifiche } from '../../contesti/NotificheContesto.jsx';
import { testoContatore } from '../../utils/notifiche.js';
import { sostituisceStoria } from '../../utils/gestoPagine.js';
import { filtraVociMenu } from '../../utils/moduli.js';

// `chiave` is a translation key, shown with t() when rendering.
// The same order as PAGINE_ISOLA (utils/gestoPagine.js): the swipe between pages follows it.
const TABS = [
  { percorso: '/dashboard', Icona: Home, chiave: 'barraNavigazione.home' },
  { percorso: '/schede', Icona: ClipboardList, chiave: 'barraNavigazione.schede' },
  { percorso: '/allenamento', Icona: Dumbbell, chiave: 'barraNavigazione.allenamento', principale: true },
  { percorso: '/chat', Icona: MessageCircle, chiave: 'barraNavigazione.chat', daLeggere: true },
  { percorso: '/profilo', Icona: User, chiave: 'barraNavigazione.profilo' }
];

export default function BarraNavigazione() {
  const { t } = useLingua();
  const { utente } = useAuth();
  const { pathname } = useLocation();
  const { nonLette, messaggiNonLetti } = useNotifiche();
  const daLeggere = nonLette + messaggiNonLetti;
  const tabsVisibili = filtraVociMenu(TABS, utente);
  const percorsiIsola = tabsVisibili.map(tab => tab.percorso);

  // The tabs must not pile up in the history: otherwise the "back" swipe
  // walks back through every tab already opened instead of going back to
  // the home, like any app does.
  //
  // Rule: only one entry is pushed, the home one. From the home the chosen
  // tab is pushed (back -> home); from any other page the tab replaces the
  // current entry; the home always replaces.
  // So the history stays [home] or [home, tab] (the swipe between pages uses the same rule).
  const sostituisci = (percorso) => sostituisceStoria(pathname, percorso, percorsiIsola);

  return (
    <nav className="md:hidden fixed z-50 w-[calc(100%-2rem)] left-4 border border-[var(--vetro-bordo)] rounded-[32px] shadow-[var(--ombra-modale)]"
         style={{
           bottom: 'calc(24px + var(--safe-bottom))',
           background: 'var(--vetro)',
           backdropFilter: 'blur(24px)',
           WebkitBackdropFilter: 'blur(24px)',
         }}>
      <div className="flex items-center justify-around h-[48px] px-2">
        {tabsVisibili.map((tab) => {
          const { Icona } = tab;
          return (
            <NavLink
              key={tab.percorso}
              to={tab.percorso}
              replace={sostituisci(tab.percorso)}
              aria-label={tab.daLeggere && daLeggere > 0
                ? `${t(tab.chiave)}, ${t('barraNavigazione.daLeggere', { count: daLeggere })}`
                : t(tab.chiave)}
              className={({ isActive }) =>
                `flex items-center justify-center rounded-full transition-all duration-200 ${
                  tab.principale ? 'z-10' : 'p-2 min-w-[44px] min-h-[44px]'
                } ${
                  isActive && !tab.principale
                    ? 'text-[var(--accent)] bg-[var(--accent-dim)]'
                    : !tab.principale ? 'text-[var(--testo-terziario)] hover:text-[var(--testo-secondario)] hover:bg-[var(--velo)]' : ''
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {tab.principale ? (
                    <div className={`w-[56px] h-[56px] rounded-full flex items-center justify-center shadow-xl transition-all ${
                      isActive
                        ? 'bg-[var(--accent-pieno)] shadow-[var(--ombra-accent)] text-white'
                        : 'bg-[var(--bg-terziario)] text-[var(--testo-primario)] border-[2px] border-[var(--bg-secondario)]'
                    }`}>
                      <Icona size={28} />
                    </div>
                  ) : (
                    <span className="relative flex">
                      <Icona size={24} className={isActive ? 'text-[var(--accent)] drop-shadow-[0_0_8px_var(--accent)]' : ''} />
                      {tab.daLeggere && daLeggere > 0 && (
                        <span
                          className="absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center"
                          style={{ background: 'var(--pericolo-pieno)', color: '#fff' }}
                        >
                          {testoContatore(daLeggere)}
                        </span>
                      )}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
