import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ElencoPesi from './ElencoPesi.jsx';
import { pesiConScritti } from '../../utils/pesiPalestra.js';
import { scegli } from '../../i18n/index.js';

beforeEach(() => scegli('it'));
afterEach(() => scegli('it'));

const mostra = valore => renderToStaticMarkup(createElement(ElencoPesi, {
  etichetta: 'Dischi (kg)', vuoto: 'Vuoto: quelli standard', esempio: '20', massimo: 50, onCambia: () => {}, valore
}));

describe('ElencoPesi', () => {
  it('one pill per weight, each with its remove label', () => {
    const html = mostra({ pesi: [2.5, 20], testo: '' });
    expect(html).toContain('aria-label="Togli 2,5 kg"');
    expect(html).toContain('aria-label="Togli 20 kg"');
    expect(html).not.toContain('Vuoto: quelli standard');
  });

  it('empty: it says what applies', () => {
    expect(mostra({ pesi: [], testo: '' })).toContain('Vuoto: quelli standard');
  });

  it('a wrong weight: the error with the limit', () => {
    expect(mostra({ pesi: [], testo: '80', errore: true })).toContain('tra 0 e 50 kg');
  });

  it('what is written but not added is saved too, unless it is wrong', () => {
    expect(pesiConScritti({ pesi: [20], testo: '10 2,5' }, 50)).toEqual([2.5, 10, 20]);
    expect(pesiConScritti({ pesi: [20], testo: '' }, 50)).toEqual([20]);
    expect(pesiConScritti({ pesi: [20], testo: '80' }, 50)).toBeNull();
  });
});
