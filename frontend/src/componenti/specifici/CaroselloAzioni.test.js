import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import CaroselloAzioni from './CaroselloAzioni.jsx';
import { traduci } from '../../i18n/index.js';

const render = (slide) => renderToStaticMarkup(
  createElement(MemoryRouter, null, createElement(CaroselloAzioni, { slide }))
);

describe('CaroselloAzioni', () => {
  it('renders nothing when there are no slides', () => {
    expect(render([])).toBe('');
  });

  it('constrains the stacked grid and each slide so long titles truncate without clipping the right border', () => {
    const html = render([
      {
        id: 'trova-pt',
        titolo: 'Trova un Personal Trainer',
        sottotitolo: 'Scegli un professionista',
        etichetta: 'Scopri',
        a: '/trova-pt'
      },
      {
        id: 'consiglio-ai',
        titolo: 'Gambe Toniche · Quadricipiti & Glutei',
        sottotitolo: 'Quadricipiti e Glutei riposano da più di due settimane.',
        etichetta: 'Inizia scheda',
        onClick: () => {}
      }
    ]);

    // Single constrained column track (`minmax(0, 1fr)`) instead of an implicit `auto` track
    expect(html).toContain('class="grid grid-cols-1"');
    // Every stacked slide drops its automatic minimum width inside the grid cell
    const slideMatches = html.match(/class="col-start-1 row-start-1 min-w-0"/g) || [];
    expect(slideMatches).toHaveLength(2);
    // Title truncation remains inside a min-w-0 flex item and indicators render for multiple slides
    expect(html).toContain('class="flex-1 min-w-0 relative text-left"');
    expect(html).toContain('class="font-bold text-sm md:text-base truncate"');
    expect(html).toContain(`aria-label="${traduci('caroselloAzioni.precedente')}"`);
    expect(html).toContain(`aria-label="${traduci('caroselloAzioni.successiva')}"`);
  });

  it('hides indicators when there is only one slide', () => {
    const html = render([
      {
        id: 'unica',
        titolo: 'Gambe Toniche · Quadricipiti & Glutei',
        sottotitolo: 'Quadricipiti e Glutei riposano da più di due settimane.',
        etichetta: 'Inizia scheda',
        a: '/allenamento?scheda=1'
      }
    ]);

    expect(html).toContain('class="grid grid-cols-1"');
    expect(html).not.toContain(`aria-label="${traduci('caroselloAzioni.precedente')}"`);
  });
});
