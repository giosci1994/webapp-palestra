import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import MenuScarica from './MenuScarica.jsx';
import { traduci } from '../../i18n/index.js';

const disegna = props => renderToStaticMarkup(createElement(MenuScarica, { onScegli: () => {}, scaricando: null, ...props }));

describe('MenuScarica', () => {
  it('closed: one Download button that opens a menu', () => {
    const html = disegna();
    expect(html).toContain(traduci('dettaglioScheda.scarica'));
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="menuitem"');
  });

  it('open: PDF first, then Word, each with its description', () => {
    const html = disegna({ apertoAllInizio: true });
    expect(html.match(/role="menuitem"/g)).toHaveLength(2);
    expect(html.indexOf('PDF')).toBeLessThan(html.indexOf('Word'));
    expect(html).toContain(traduci('dettaglioScheda.descrizionePdf'));
    expect(html).toContain(traduci('dettaglioScheda.descrizioneWord'));
  });

  it('while a file is being prepared the button says so and is disabled', () => {
    const html = disegna({ scaricando: 'pdf' });
    expect(html).toContain(traduci('dettaglioScheda.preparo'));
    expect(html).toContain('disabled=""');
  });
});
