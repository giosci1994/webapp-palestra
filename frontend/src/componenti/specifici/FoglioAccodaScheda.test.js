import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { traduci } from '../../i18n/index.js';

vi.mock('../../contesti/AuthContesto.jsx', () => ({ useAuth: () => ({ utente: { id: 7 } }) }));

const { default: FoglioAccodaScheda } = await import('./FoglioAccodaScheda.jsx');

const SCHEDA = {
  id: 1,
  titolo: 'Push day',
  esercizi: [{ id: 11, esercizioId: 1, esercizio: { id: 1, nome: 'Bench Press' }, serieTarget: 3, repTarget: '8-12' }]
};
const foglio = props => renderToStaticMarkup(createElement(FoglioAccodaScheda, {
  aperto: true, schedaInCorso: SCHEDA, eserciziLive: SCHEDA.esercizi, onAccoda: () => {}, onChiudi: () => {}, ...props
}));

describe('FoglioAccodaScheda', () => {
  it('renders nothing when closed', () => {
    expect(foglio({ aperto: false })).toBe('');
  });

  it('opens on the list: this workout\'s plan is there at once, the others are loading', () => {
    const html = foglio();
    expect(html).toContain(traduci('workoutLive.accoda.titolo'));
    expect(html).toContain('Push day');
    expect(html).toContain(traduci('workoutLive.accoda.tipo.questa'));
    expect(html).toContain(traduci('workoutLive.accoda.esercizi', { count: 1 }));
    expect(html).toContain(traduci('workoutLive.accoda.caricamento'));
  });

  it('a free workout opens with only the loading list', () => {
    const html = foglio({ schedaInCorso: null, eserciziLive: [] });
    expect(html).not.toContain('Push day');
    expect(html).toContain(traduci('workoutLive.accoda.caricamento'));
  });
});
