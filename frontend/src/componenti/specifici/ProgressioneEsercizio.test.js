import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Suggerimento } from './ProgressioneEsercizio.jsx';
import { traduci } from '../../i18n/index.js';
import { nomeEsercizio } from '../../utils/formattatori.js';

const PANCA = { id: 10, nome: 'Bench Press', nomeIt: 'Panca piana' };

describe('ProgressioneEsercizio tooltip (Suggerimento)', () => {
  it('shows backup notice with planned exercise name when comeRiserva is true', () => {
    const html = renderToStaticMarkup(createElement(Suggerimento, {
      active: true,
      modo: 'peso',
      t: traduci,
      payload: [{
        payload: {
          data: '2026-11-28',
          peso: 70,
          rip: 10,
          stimato: 93.3,
          massimale: null,
          comeRiserva: true,
          esercizioPrevisto: PANCA
        }
      }]
    }));

    expect(html).toContain('70 kg × 10');
    expect(html).toContain(traduci('progressioneEsercizio.comeRiservaConNome', { nome: nomeEsercizio(PANCA) }));
  });

  it('shows generic backup notice when esercizioPrevisto is null', () => {
    const html = renderToStaticMarkup(createElement(Suggerimento, {
      active: true,
      modo: 'peso',
      t: traduci,
      payload: [{
        payload: {
          data: '2026-11-28',
          peso: 70,
          rip: 10,
          comeRiserva: true,
          esercizioPrevisto: null
        }
      }]
    }));

    expect(html).toContain(traduci('progressioneEsercizio.comeRiserva'));
  });

  it('omits backup notice for regular sets', () => {
    const html = renderToStaticMarkup(createElement(Suggerimento, {
      active: true,
      modo: 'peso',
      t: traduci,
      payload: [{
        payload: {
          data: '2026-11-28',
          peso: 75,
          rip: 8,
          comeRiserva: false,
          esercizioPrevisto: null
        }
      }]
    }));

    expect(html).not.toContain(traduci('progressioneEsercizio.comeRiserva'));
  });
});
