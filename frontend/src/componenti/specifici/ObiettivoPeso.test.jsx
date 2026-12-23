import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ObiettivoPeso from './ObiettivoPeso.jsx';
import { scegli } from '../../i18n/index.js';

beforeEach(() => scegli('it'));
afterEach(() => scegli('it'));

const giorniFa = n => new Date(Date.now() - n * 86400000).toISOString();
const lista = [{ id: 2, peso: 80, data: giorniFa(0) }, { id: 1, peso: 81, data: giorniFa(14) }];
const scheda = props => renderToStaticMarkup(createElement(ObiettivoPeso, { lista, obiettivo: 78, scelto: -0.75, ...props }));

describe('ObiettivoPeso', () => {
  it('shows the real pace, the chosen one and when it gets there', () => {
    const html = scheda({ onSalva: () => {} });
    expect(html).toContain('-0,5');
    expect(html).toContain('-0,75');
    expect(html).toContain('Ancora 2 kg. A questo ritmo arrivi verso il');
    expect(html).toContain('aria-label="Modifica');
  });

  it('the trainer reads it, in the third person, and cannot change it', () => {
    const html = scheda();
    expect(html).toContain('ci arriva verso il');
    expect(html).not.toContain('<button');
  });

  it('without a goal: the owner can set one, the trainer sees nothing', () => {
    expect(scheda({ obiettivo: null, scelto: null, onSalva: () => {} })).toContain('Imposta un obiettivo');
    expect(scheda({ obiettivo: null, scelto: null })).toBe('');
  });

  it('gives no date when the weight goes the other way', () => {
    const html = scheda({ obiettivo: 85, scelto: 0.5, onSalva: () => {} });
    expect(html).toContain('verso opposto');
    expect(html).not.toContain('arrivi');
  });
});
