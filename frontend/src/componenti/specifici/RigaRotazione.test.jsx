import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import RigaRotazione from './RigaRotazione.jsx';
import EditorRotazione from './EditorRotazione.jsx';
import { scegli } from '../../i18n/index.js';

beforeEach(() => scegli('it'));
afterEach(() => scegli('it'));

const schede = ['Push', 'Pull', 'Legs'].map((titolo, i) => ({ id: i + 1, titolo, esercizi: 4 }));
const riga = dati => renderToStaticMarkup(createElement(RigaRotazione, {
  rotazione: { id: 1, nome: 'PPL', attiva: true, schede, prossima: schede[1], ...dati },
  onAttiva: () => {}, onModifica: () => {}
}, 'AZIONI'));

describe('RigaRotazione', () => {
  it('marks the next plan, with its letter and the actions', () => {
    const html = riga();
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toContain('B · Pull');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('AZIONI');
  });

  it('off: no next and no actions', () => {
    const html = riga({ attiva: false, prossima: null });
    expect(html).toContain('Usa questa');
    expect(html).not.toContain('aria-current');
    expect(html).not.toContain('AZIONI');
  });

  it('with all its plans deleted it says so', () => {
    expect(riga({ schede: [], prossima: null })).toContain('non ci sono più');
  });
});

describe('EditorRotazione', () => {
  const editor = props => renderToStaticMarkup(createElement(EditorRotazione, {
    disponibili: schede, onSalva: () => {}, onChiudi: () => {}, ...props
  }));

  it('new: nothing chosen, so it cannot be saved yet', () => {
    const html = editor();
    expect(html).toContain('Scegli almeno due schede');
    expect(html).toMatch(/disabled=""[^>]*>Crea e attiva/);
  });

  it('existing: its plans in order, the others to add, and it can be deleted', () => {
    const html = editor({ rotazione: { id: 1, nome: 'PPL', schede: [schede[2], schede[0]] }, onElimina: () => {} });
    expect(html.indexOf('Legs')).toBeLessThan(html.indexOf('Push'));
    expect(html).toContain('aria-label="Sposta giù Legs"');
    expect(html).toContain('aria-label="Elimina rotazione"');
    expect(html).not.toMatch(/disabled=""[^>]*>Salva/);
  });

  it('says what to do when there are not enough plans', () => {
    expect(editor({ disponibili: [schede[0]], avviso: 'Prima crea' })).toContain('Prima crea');
    expect(editor({ avviso: 'Prima crea' })).not.toContain('Prima crea');
  });
});
