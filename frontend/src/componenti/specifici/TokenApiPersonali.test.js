import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import TokenApiPersonali from './TokenApiPersonali.jsx';
import { traduci } from '../../i18n/index.js';

const disegna = (props = {}) =>
  renderToStaticMarkup(createElement(TokenApiPersonali, { origine: 'https://gym.test', ...props }));

describe('TokenApiPersonali', () => {
  it('shows endpoint info and loading state before tokens arrive', () => {
    const html = disegna();
    expect(html).toContain(traduci('profilo.tokenApi.titolo'));
    expect(html).toContain('GET https://gym.test/api/v1/utenti/dati-allenamento');
    expect(html).toContain('Authorization: Bearer gm_ro_...');
    expect(html).toContain(traduci('comune.caricamento'));
  });

  it('shows empty state and enabled input when user has 0 tokens', () => {
    const html = disegna({ datiIniziali: [] });
    expect(html).toContain(traduci('profilo.tokenApi.nessuno'));
    expect(html).toContain(traduci('profilo.tokenApi.conteggio', { count: 0, max: 5 }));
  });

  it('renders active tokens with prefix, never-used vs relative last-used, and one-time token banner', () => {
    const adesso = new Date().toISOString();
    const html = disegna({
      datiIniziali: [
        { id: 1, nome: 'Claude', prefisso: 'gm_ro_11112222', creatoIl: adesso, ultimoUso: null },
        { id: 2, nome: 'Script Sync', prefisso: 'gm_ro_33334444', creatoIl: adesso, ultimoUso: adesso }
      ],
      tokenCreatoIniziale: {
        id: 1,
        nome: 'Claude',
        token: 'gm_ro_11112222abcdef1234567890'
      }
    });
    expect(html).toContain('Claude');
    expect(html).toContain('gm_ro_11112222…');
    expect(html).toContain('gm_ro_11112222abcdef1234567890');
    expect(html).toContain(traduci('profilo.tokenApi.appenaCreatoNota'));
    expect(html).toContain('Script Sync');
    expect(html).toContain('gm_ro_33334444…');
    expect(html).toContain(traduci('profilo.tokenApi.revoca'));
  });

  it('disables input and generate button when reaching 5/5 tokens', () => {
    const adesso = new Date().toISOString();
    const cinque = Array.from({ length: 5 }, (_, i) => ({
      id: i + 1,
      nome: `Token ${i + 1}`,
      prefisso: `gm_ro_0000000${i}`,
      creatoIl: adesso,
      ultimoUso: null
    }));
    const html = disegna({ datiIniziali: cinque });
    expect(html).toContain(traduci('profilo.tokenApi.conteggio', { count: 5, max: 5 }));
    expect(html).toContain(traduci('profilo.tokenApi.limiteRaggiunto', { max: 5 }));
    expect(html).toContain('disabled=""');
  });
});
