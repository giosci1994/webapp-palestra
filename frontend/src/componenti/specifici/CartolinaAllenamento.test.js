import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import CartolinaAllenamento from './CartolinaAllenamento.jsx';
import { traduci as traduciTesto } from '../../i18n/index.js';

// As the markup writes it: the apostrophe is escaped
const traduci = (...a) => traduciTesto(...a).replace(/'/g, '&#x27;');

const dati = {
  titolo: 'Push A', inizio: '2026-12-08T17:30:00.000Z', durataMinuti: 65, volumeKg: 12450, serie: 18,
  record: [{ pesoMaxRaggiunto: 100, esercizio: { nome: 'Bench Press' } }]
};
const disegna = d => renderToStaticMarkup(createElement(CartolinaAllenamento, { dati: d, onChiudi: () => {} }));

describe('CartolinaAllenamento', () => {
  it('a dialog with a ticked box for every detail', () => {
    const html = disegna(dati);
    expect(html).toContain('role="dialog"');
    expect(html).toContain(traduci('cartolinaAllenamento.titolo'));
    for (const d of ['titolo', 'data', 'durata', 'volume', 'serie', 'record']) {
      expect(html).toContain(traduci(`cartolinaAllenamento.dettagli.${d}`));
    }
    expect(html.match(/type="checkbox"/g)).toHaveLength(6);
    expect(html.match(/checked=""/g)).toHaveLength(6);
  });

  it('nothing is drawn or offered before the picture is ready', () => {
    const html = disegna(dati);
    expect(html).toContain(traduci('cartolinaAllenamento.preparo'));
    expect(html).not.toContain('<img');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*class="btn-primario/);
  });

  it('no records box for a workout without records', () => {
    const html = disegna({ ...dati, record: [] });
    expect(html).not.toContain(traduci('cartolinaAllenamento.dettagli.record'));
    expect(html.match(/type="checkbox"/g)).toHaveLength(5);
  });

  it('without Web Share (the test runner) the button downloads the picture', () => {
    expect(disegna(dati)).toContain(traduci('cartolinaAllenamento.scarica'));
  });

  it('story and square formats, the story chosen first', () => {
    const html = disegna(dati);
    expect(html).toContain(traduci('cartolinaAllenamento.formati.storia'));
    expect(html).toContain(traduci('cartolinaAllenamento.formati.quadrato'));
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain('aspect-[9/16]');
  });

  it('a background photo from the gallery, only images, kept on the phone', () => {
    const html = disegna(dati);
    expect(html).toContain(traduci('cartolinaAllenamento.sfondo.aggiungi'));
    expect(html).toContain('accept="image/*"');
    expect(html).toContain(traduci('cartolinaAllenamento.sfondo.nota'));
    expect(html).not.toContain(traduci('cartolinaAllenamento.sfondo.togli'));
  });

  it('a box for the loads of each exercise when there are exercises', () => {
    const html = disegna({ ...dati, esercizi: [{ esercizio: { nome: 'Bench Press' }, serie: [{ tipo: 'LAVORO', pesoEffettivo: 80, repEffettive: 8 }] }] });
    expect(html).toContain(traduci('cartolinaAllenamento.dettagli.esercizi'));
    expect(html.match(/type="checkbox"/g)).toHaveLength(7);
  });
});
