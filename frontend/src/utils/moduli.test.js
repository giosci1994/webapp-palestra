import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import {
  MODULI,
  CHIAVI_MODULI,
  moduliSpentiDi,
  moduloAttivo,
  cambiaModulo,
  corrispondeRotta,
  moduloDaPercorso,
  filtraVociMenu,
  filtraScorciatoieHome,
  filtraSlideHome,
  moduloPerChiave
} from './moduli.js';
import { mostraBannerAffluenza } from './bannerAffluenza.js';
import { esisteChiave, traduci } from '../i18n/index.js';

// Minimal standalone route guard test harness matching App.jsx's RottaModulo + Home notice
function GuardiaModulo({ modulo, utente, children }) {
  const location = useLocation();
  if (utente && !moduloAttivo(modulo, utente)) {
    const info = moduloPerChiave(modulo);
    return createElement(
      'div',
      { 'data-rotta': '/dashboard', 'data-da': location.pathname, role: 'status' },
      traduci('moduli.avvisoRottaSpenta', { modulo: traduci(info.chiaveTitolo) })
    );
  }
  return children;
}

describe('toggleable app modules (utils/moduli.js)', () => {
  it('defines all seven optional modules with valid translation keys', () => {
    expect(CHIAVI_MODULI).toEqual([
      'classifiche',
      'affluenza',
      'assistente',
      'chat',
      'pt',
      'pianificazione',
      'composizione'
    ]);
    for (const m of MODULI) {
      expect(esisteChiave(m.chiaveTitolo)).toBe(true);
      expect(esisteChiave(m.chiaveDescrizione)).toBe(true);
      if (m.chiaveDescrizionePt) {
        expect(esisteChiave(m.chiaveDescrizionePt)).toBe(true);
      }
    }
  });

  it('has all modules on by default and keeps "classifiche" aligned with gamificationAttiva', () => {
    expect(moduliSpentiDi(null)).toEqual([]);
    expect(moduliSpentiDi({ id: 1 })).toEqual([]);
    for (const chiave of CHIAVI_MODULI) {
      expect(moduloAttivo(chiave, { id: 1 })).toBe(true);
    }

    // Legacy gamificationAttiva = false aligns "classifiche" as disabled
    expect(moduliSpentiDi({ gamificationAttiva: false, moduliSpenti: null })).toEqual(['classifiche']);
    expect(moduloAttivo('classifiche', { gamificationAttiva: false })).toBe(false);

    // gamificationAttiva wins over moduliSpenti, like the backend (moduliSpentiAllineati)
    expect(moduliSpentiDi({ gamificationAttiva: true, moduliSpenti: '["classifiche","chat"]' })).toEqual(['chat']);
    expect(moduloAttivo('classifiche', { gamificationAttiva: true, moduliSpenti: '["classifiche"]' })).toBe(true);
    expect(moduliSpentiDi({ gamificationAttiva: false, moduliSpenti: '["chat"]' })).toEqual(['classifiche', 'chat']);
    // Without gamificationAttiva, moduliSpenti is used as it is
    expect(moduliSpentiDi({ moduliSpenti: '["classifiche"]' })).toEqual(['classifiche']);

    // JSON string and array forms both parse and ignore unknown keys
    expect(moduliSpentiDi({ moduliSpenti: '["chat","ignota","affluenza"]' })).toEqual(['affluenza', 'chat']);
    expect(moduliSpentiDi({ moduliSpenti: ['composizione', 'pt'] })).toEqual(['pt', 'composizione']);

    // Toggling off and back on returns canonical order
    const u = { moduliSpenti: '["chat"]' };
    expect(cambiaModulo(u, 'affluenza', false)).toEqual(['affluenza', 'chat']);
    expect(cambiaModulo(u, 'chat', true)).toEqual([]);
  });

  it('hides disabled modules from desktop Sidebar, mobile BottomNav, Home shortcuts and Home slides', () => {
    const menuSidebar = [
      { percorso: '/dashboard' },
      { percorso: '/schede' },
      { percorso: '/pianificazione' },
      { percorso: '/catalogo' },
      { percorso: '/allenamento' },
      { percorso: '/storico' },
      { percorso: '/statistiche' },
      { percorso: '/chat' },
      { percorso: '/assistente' },
      { percorso: '/gamification' }
    ];
    const barraMobile = [
      { percorso: '/dashboard' },
      { percorso: '/schede' },
      { percorso: '/allenamento' },
      { percorso: '/chat' },
      { percorso: '/profilo' }
    ];
    const scorciatoieHome = [
      { link: '/schede' },
      { link: '/pianificazione' },
      { link: '/catalogo' },
      { link: '/storico' },
      { link: '/gamification' }
    ];
    const slideHome = [
      { id: 'trova-pt', moduloSlide: 'trova-pt' },
      { id: 'messaggi', moduloSlide: 'messaggi' },
      { id: 'consiglio-ai', moduloSlide: 'consiglio-oggi' },
      { id: 'consiglio-riposo', moduloSlide: null }
    ];

    const utente = {
      moduliSpenti: JSON.stringify(['classifiche', 'assistente', 'chat', 'pt', 'pianificazione'])
    };

    expect(filtraVociMenu(menuSidebar, utente).map(v => v.percorso)).toEqual([
      '/dashboard', '/schede', '/catalogo', '/allenamento', '/storico', '/statistiche'
    ]);
    expect(filtraVociMenu(barraMobile, utente).map(v => v.percorso)).toEqual([
      '/dashboard', '/schede', '/allenamento', '/profilo'
    ]);
    expect(filtraScorciatoieHome(scorciatoieHome, utente).map(v => v.link)).toEqual([
      '/schede', '/catalogo', '/storico'
    ]);
    expect(filtraSlideHome(slideHome, utente).map(v => v.id)).toEqual([
      'consiglio-riposo'
    ]);
  });

  it('matches direct routes of disabled modules, keeps /pt active for trainers and redirects with notice', () => {
    expect(corrispondeRotta('/chat/:id', '/chat/42')).toBe(true);
    expect(corrispondeRotta('/chat/:id', '/chat')).toBe(false);
    expect(moduloDaPercorso('/gamification')?.chiave).toBe('classifiche');
    expect(moduloDaPercorso('/assistente')?.chiave).toBe('assistente');
    expect(moduloDaPercorso('/chat')?.chiave).toBe('chat');
    expect(moduloDaPercorso('/chat/99')?.chiave).toBe('chat');
    expect(moduloDaPercorso('/trova-pt')?.chiave).toBe('pt');
    expect(moduloDaPercorso('/trainer/7')?.chiave).toBe('pt');
    expect(moduloDaPercorso('/pianificazione')?.chiave).toBe('pianificazione');
    expect(moduloDaPercorso('/composizione')?.chiave).toBe('composizione');
    // A PT's own Dashboard PT (/pt) is never turned off by the client "pt" module
    expect(moduloDaPercorso('/pt')).toBeNull();
    expect(moduloDaPercorso('/dashboard')).toBeNull();

    const utenteConModuloSpento = { moduliSpenti: '["assistente","pt"]' };
    const htmlSpento = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/assistente'] },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/assistente',
            element: createElement(
              GuardiaModulo,
              { modulo: 'assistente', utente: utenteConModuloSpento },
              createElement('div', null, 'Pagina Assistente')
            )
          })
        )
      )
    );
    expect(htmlSpento).not.toContain('Pagina Assistente');
    expect(htmlSpento).toContain('data-rotta="/dashboard"');
    // renderToString escapes quotes (the EN text has them), so compare the decoded text
    expect(htmlSpento.replaceAll('&quot;', '"')).toContain(traduci('moduli.avvisoRottaSpenta', { modulo: traduci('moduli.assistente.titolo') }));
  });

  it('hides the workout crowd-level prompt when affluenza is disabled', () => {
    const adesso = Date.parse('2026-12-08T14:00:00Z');
    const sessione = { id: 10, dataInizio: '2026-12-08T13:30:00Z', dataFine: null, affluenzaSegnalata: false };
    expect(mostraBannerAffluenza({ sessione, utente: { id: 1, palestraId: 3 }, adesso })).toBe(true);
    expect(mostraBannerAffluenza({
      sessione,
      utente: { id: 1, palestraId: 3, moduliSpenti: '["affluenza"]' },
      adesso
    })).toBe(false);
  });
});
