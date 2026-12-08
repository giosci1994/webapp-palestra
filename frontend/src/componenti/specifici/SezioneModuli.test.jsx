import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Routes, Route, Navigate } from 'react-router-dom';
import { traduci } from '../../i18n/index.js';

let statoAuth = {
  utente: { id: 1, nome: 'Alex', ruolo: 'UTENTE', gamificationAttiva: true, moduliSpenti: null },
  isAdmin: false,
  isPT: false,
  logout: () => {},
  aggiornaUtente: () => {}
};

vi.mock('../../contesti/AuthContesto.jsx', () => ({
  AuthProvider: ({ children }) => children,
  useAuth: () => statoAuth
}));

vi.mock('../../contesti/SocketContesto.jsx', () => ({
  SocketProvider: ({ children }) => children,
  useSocket: () => ({ on: () => () => {} })
}));

vi.mock('../../contesti/NotificheContesto.jsx', () => ({
  useNotifiche: () => ({
    notifiche: [],
    nonLette: 0,
    caricate: true,
    messaggiNonLetti: 0,
    apri: () => {},
    segnaTutteLette: () => {},
    elimina: () => {},
    eliminaTutte: () => {}
  })
}));

import SezioneModuli from './SezioneModuli.jsx';
import Sidebar from '../layout/Sidebar.jsx';
import BarraNavigazione from '../layout/BarraNavigazione.jsx';
import RottaModulo from '../comuni/RottaModulo.jsx';

describe('UI components with toggleable modules', () => {
  beforeEach(() => {
    statoAuth = {
      utente: { id: 1, nome: 'Alex', ruolo: 'UTENTE', gamificationAttiva: true, moduliSpenti: null },
      isAdmin: false,
      isPT: false,
      logout: () => {},
      aggiornaUtente: () => {}
    };
  });

  it('SezioneModuli renders all seven switches and reflects disabled modules and PT copy', () => {
    statoAuth.utente = {
      id: 1,
      nome: 'Alex',
      ruolo: 'UTENTE',
      gamificationAttiva: false,
      moduliSpenti: '["classifiche","chat"]'
    };

    const html = renderToStaticMarkup(createElement(SezioneModuli));
    expect(html).toContain(traduci('moduli.titolo'));
    expect(html).toContain(`aria-label="${traduci('moduli.classifiche.titolo')}"`);
    expect(html).toContain(`aria-label="${traduci('moduli.chat.titolo')}"`);
    expect(html).toContain(`aria-label="${traduci('moduli.affluenza.titolo')}"`);
    expect((html.match(/role="switch"/g) || []).length).toBe(7);
    expect((html.match(/aria-checked="false"/g) || []).length).toBe(2);
    expect((html.match(/aria-checked="true"/g) || []).length).toBe(5);

    statoAuth.isPT = true;
    statoAuth.utente = { id: 2, nome: 'Coach', ruolo: 'PERSONAL_TRAINER', moduliSpenti: '["pt"]' };
    const htmlPt = renderToStaticMarkup(createElement(SezioneModuli));
    expect(htmlPt).toContain(traduci('moduli.pt.descrizionePerPt'));
  });

  it('Sidebar and BarraNavigazione hide disabled modules while keeping Dashboard PT for trainers', () => {
    statoAuth.isPT = true;
    statoAuth.utente = {
      id: 2,
      nome: 'Coach',
      ruolo: 'PERSONAL_TRAINER',
      gamificationAttiva: false,
      moduliSpenti: '["classifiche","assistente","chat","pt","pianificazione"]'
    };

    const sidebarHtml = renderToStaticMarkup(
      createElement(MemoryRouter, { initialEntries: ['/dashboard'] },
        createElement(Sidebar, { isCollapsed: false, setIsCollapsed: () => {} })
      )
    );
    expect(sidebarHtml).toContain('href="/dashboard"');
    expect(sidebarHtml).toContain('href="/schede"');
    expect(sidebarHtml).toContain('href="/pt"');
    expect(sidebarHtml).not.toContain('href="/gamification"');
    expect(sidebarHtml).not.toContain('href="/assistente"');
    expect(sidebarHtml).not.toContain('href="/chat"');
    expect(sidebarHtml).not.toContain('href="/pianificazione"');

    const barraHtml = renderToStaticMarkup(
      createElement(MemoryRouter, { initialEntries: ['/dashboard'] }, createElement(BarraNavigazione))
    );
    expect(barraHtml).toContain('href="/dashboard"');
    expect(barraHtml).toContain('href="/schede"');
    expect(barraHtml).toContain('href="/allenamento"');
    expect(barraHtml).toContain('href="/profilo"');
    expect(barraHtml).not.toContain('href="/chat"');
  });

  it('RottaModulo redirects a disabled module route to /dashboard with moduloSpento state', () => {
    statoAuth.utente = {
      id: 1,
      nome: 'Alex',
      ruolo: 'UTENTE',
      gamificationAttiva: false,
      moduliSpenti: '["classifiche"]'
    };

    const elementoSpento = RottaModulo({
      modulo: 'classifiche',
      children: createElement('div', null, 'Classifiche')
    });
    expect(elementoSpento.type).toBe(Navigate);
    expect(elementoSpento.props).toEqual({
      to: '/dashboard',
      replace: true,
      state: { moduloSpento: 'classifiche' }
    });

    const htmlSpento = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/gamification'] },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/gamification',
            element: createElement(RottaModulo, { modulo: 'classifiche' }, createElement('div', null, 'Classifiche'))
          })
        )
      )
    );
    expect(htmlSpento).not.toContain('Classifiche');

    const htmlAttivo = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/assistente'] },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/assistente',
            element: createElement(RottaModulo, { modulo: 'assistente' }, createElement('div', null, 'Coach IA'))
          })
        )
      )
    );
    expect(htmlAttivo).toContain('Coach IA');
  });
});
