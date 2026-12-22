// The menu of a set done (⋯: copy, delete) must be out of the box of the
// layer under the row: that layer is absolute and fills its box, so with the
// menu inside it covered "Copy" and "Delete" and took their taps.
import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// The menu opens with a tap and there is no DOM here: the component's only
// boolean state (menuAperto) starts open
vi.mock('react', async importOriginale => {
  const react = await importOriginale();
  return { ...react, useState: iniziale => react.useState(iniziale === false ? true : iniziale) };
});

const { default: RigaSerieScorrevole } = await import('./RigaSerieScorrevole.jsx');

const html = renderToStaticMarkup(createElement(RigaSerieScorrevole, {
  etichetta: 'Set 1', valore: '80 kg × 8', nome: 'set 1', classe: '', attivo: true, copiabile: true,
  onElimina: () => {}, onCopia: () => true
}));

/** The classes of the elements open around the position `fine` of the markup */
function antenati(markup, fine) {
  const VUOTI = /^(path|line|circle|rect|br|img|input)$/;
  const aperti = [];
  for (const [, chiuso, nome, attributi] of markup.slice(0, fine).matchAll(/<(\/?)([a-z]+)([^>]*)>/g)) {
    if (VUOTI.test(nome)) continue;
    if (chiuso) aperti.pop();
    else aperti.push(attributi.match(/class="([^"]*)"/)?.[1] ?? '');
  }
  return aperti;
}

describe('RigaSerieScorrevole', () => {
  it('the layer under the row covers the row and not the open menu', () => {
    const menu = html.indexOf('<div role="menu"');
    const strato = html.indexOf('absolute inset-0');
    expect(menu).toBeGreaterThan(-1);
    expect(strato).toBeGreaterThan(-1);
    const posizionato = classi => /\brelative\b/.test(classi);
    expect(antenati(html, html.lastIndexOf('<', strato)).some(posizionato)).toBe(true);
    expect(antenati(html, menu).some(posizionato)).toBe(false);
  });
});
