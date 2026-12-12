import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { traduci } from '../../i18n/index.js';

vi.mock('../../contesti/AuthContesto.jsx', () => ({ useAuth: () => ({ utente: { id: 7 } }) }));

const { default: FoglioAccodaScheda, PiedeAccoda } = await import('./FoglioAccodaScheda.jsx');

const SCHEDA = {
  id: 1,
  titolo: 'Push day',
  esercizi: [{ id: 11, esercizioId: 1, esercizio: { id: 1, nome: 'Bench Press' }, serieTarget: 3, repTarget: '8-12' }]
};
// renderToStaticMarkup escapes quotes and apostrophes (the EN text has them): compare the decoded text
const decodifica = html => html.replaceAll('&#x27;', "'").replaceAll('&quot;', '"');

const foglio = props => decodifica(renderToStaticMarkup(createElement(FoglioAccodaScheda, {
  aperto: true, schedaInCorso: SCHEDA, eserciziLive: SCHEDA.esercizi, onAccoda: () => {}, onChiudi: () => {}, ...props
})));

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

describe('PiedeAccoda', () => {
  const piede = props => decodifica(renderToStaticMarkup(createElement(PiedeAccoda, { quante: 4, onConferma: () => {}, onRiprova: () => {}, ...props })));

  it('while the plan\'s full entries load the button is off, with a spinner', () => {
    const html = piede({ stato: 'caricamento' });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-busy="true"/);
    expect(html).toContain('anima-ruota');
    expect(html).toContain(traduci('workoutLive.accoda.caricamentoEsercizi'));
    expect(html).not.toContain(traduci('workoutLive.accoda.conferma', { count: 4 }));
  });

  it('when they do not load: a message with Retry, and the button stays off', () => {
    const html = piede({ stato: 'errore' });
    expect(html).toContain('role="alert"');
    expect(html).toContain(traduci('workoutLive.accoda.erroreDettaglio'));
    expect(html).toContain(traduci('workoutLive.accoda.riprova'));
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-busy="false"/);
  });

  it('ready: the button appends the exercises ticked', () => {
    const html = piede({ stato: 'pronte' });
    expect(html).toContain(traduci('workoutLive.accoda.conferma', { count: 4 }));
    expect(html).not.toMatch(/<button[^>]*disabled=""/);
    expect(html).not.toContain('role="alert"');
  });

  it('ready but nothing ticked: off', () => {
    expect(piede({ stato: 'pronte', quante: 0 })).toContain(traduci('workoutLive.accoda.nessunoScelto'));
  });
});
