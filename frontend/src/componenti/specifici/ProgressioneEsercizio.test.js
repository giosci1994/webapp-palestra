import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Suggerimento } from './ProgressioneEsercizio.jsx';
import { puoMostrareSforzo, unisciConPesoCorporeo } from '../../utils/graficoProgressione.js';
import { formattaMediaSforzo } from '../../utils/sforzo.js';
import { formattaCaricoAsse, modoProgressione } from '../../utils/carico.js';
import { traduci } from '../../i18n/index.js';
import { nomeEsercizio, formattaNumero } from '../../utils/formattatori.js';

const PANCA = { id: 10, nome: 'Bench Press', nomeIt: 'Panca piana' };

describe('ProgressioneEsercizio tooltip (Suggerimento)', () => {
  it('shows backup notice with planned exercise name when comeRiserva is true', () => {
    const html = renderToStaticMarkup(createElement(Suggerimento, {
      active: true,
      modo: 'peso',
      t: traduci,
      payload: [{
        payload: {
          data: '2026-11-28',
          peso: 70,
          rip: 10,
          stimato: 93.3,
          massimale: null,
          comeRiserva: true,
          esercizioPrevisto: PANCA
        }
      }]
    }));

    expect(html).toContain('70 kg × 10');
    expect(html).toContain(traduci('progressioneEsercizio.comeRiservaConNome', { nome: nomeEsercizio(PANCA) }));
  });

  it('shows generic backup notice when esercizioPrevisto is null', () => {
    const html = renderToStaticMarkup(createElement(Suggerimento, {
      active: true,
      modo: 'peso',
      t: traduci,
      payload: [{
        payload: {
          data: '2026-11-28',
          peso: 70,
          rip: 10,
          comeRiserva: true,
          esercizioPrevisto: null
        }
      }]
    }));

    expect(html).toContain(traduci('progressioneEsercizio.comeRiserva'));
  });

  it('omits backup notice for regular sets', () => {
    const html = renderToStaticMarkup(createElement(Suggerimento, {
      active: true,
      modo: 'peso',
      t: traduci,
      payload: [{
        payload: {
          data: '2026-11-28',
          peso: 75,
          rip: 8,
          comeRiserva: false,
          esercizioPrevisto: null
        }
      }]
    }));

    expect(html).not.toContain(traduci('progressioneEsercizio.comeRiserva'));
  });

  it('selects peso mode for negative assisted progression and -15 -> 0 -> +10 transitions', () => {
    const soloAssistito = [
      { data: '2026-11-10', peso: -25, rip: 8, stimato: null, massimale: -25 },
      { data: '2026-11-17', peso: -20, rip: 8, stimato: null, massimale: -20 },
      { data: '2026-11-24', peso: -15, rip: 8, stimato: null, massimale: -15 }
    ];
    expect(modoProgressione(soloAssistito, 'ASSISTITO')).toBe('peso');

    const transizione = [
      { data: '2026-11-10', peso: -15, rip: 8, stimato: null, massimale: -15 },
      { data: '2026-11-17', peso: 0, rip: 8, stimato: null, massimale: 0 },
      { data: '2026-11-24', peso: 10, rip: 8, stimato: 12.7, massimale: 10 }
    ];
    expect(modoProgressione(transizione, 'CORPO_LIBERO')).toBe('peso');
    expect(modoProgressione([{ peso: 0, rip: 8 }, { peso: 0, rip: 10 }], 'CORPO_LIBERO')).toBe('rip');
    expect(transizione.map(p => formattaCaricoAsse(p.peso, 'CORPO_LIBERO'))).toEqual(['−15 kg', '0 kg', '+10 kg']);
  });

  it('formats negative, bodyweight zero, and added loads in the tooltip', () => {
    const htmlAssistito = renderToStaticMarkup(createElement(Suggerimento, {
      active: true,
      modo: 'peso',
      tipoCarico: 'ASSISTITO',
      t: traduci,
      payload: [{ payload: { data: '2026-11-10', peso: -15, rip: 8, stimato: null, massimale: -15 } }]
    }));
    expect(htmlAssistito).toContain('−15 kg × 8');
    expect(htmlAssistito).toContain('−15 kg');

    const htmlZero = renderToStaticMarkup(createElement(Suggerimento, {
      active: true,
      modo: 'peso',
      tipoCarico: 'CORPO_LIBERO',
      t: traduci,
      payload: [{ payload: { data: '2026-11-17', peso: 0, rip: 10, stimato: null, massimale: 0 } }]
    }));
    expect(htmlZero).toContain(`${traduci('carico.corpoLibero')} × 10`);

    const htmlAggiunto = renderToStaticMarkup(createElement(Suggerimento, {
      active: true,
      modo: 'peso',
      tipoCarico: 'CORPO_LIBERO',
      t: traduci,
      payload: [{ payload: { data: '2026-11-24', peso: 10, rip: 8, stimato: 12.5, massimale: 10 } }]
    }));
    expect(htmlAggiunto).toContain('+10 kg × 8');
    expect(htmlAggiunto).toContain('≈ +12.5 kg');
  });
});

describe('ProgressioneEsercizio effort', () => {
  it('shows the effort switch only with at least two sessions that have effort', () => {
    expect(puoMostrareSforzo([])).toBe(false);
    expect(puoMostrareSforzo([{ rpeMedio: 8 }, { rpeMedio: null }])).toBe(false);
    expect(puoMostrareSforzo([{ rpeMedio: 8 }, { rpeMedio: 9 }, { rpeMedio: null }])).toBe(true);
  });

  it('adds mean effort in the selected scale to the tooltip only when active', () => {
    const punto = { data: '2026-11-28', peso: 80, rip: 8, rpeMedio: 8.4 };
    const attivo = renderToStaticMarkup(createElement(Suggerimento, {
      active: true, modo: 'peso', t: traduci, mostraSforzo: true, scalaSforzo: 'rir', payload: [{ payload: punto }]
    }));
    expect(attivo).toContain(formattaMediaSforzo(8.4, 'rir'));

    const spento = renderToStaticMarkup(createElement(Suggerimento, {
      active: true, modo: 'peso', t: traduci, mostraSforzo: false, scalaSforzo: 'rir', payload: [{ payload: punto }]
    }));
    expect(spento).not.toContain(formattaMediaSforzo(8.4, 'rir'));
  });
});

describe('ProgressioneEsercizio bodyweight', () => {
  const punti = [
    { data: '2026-10-05', peso: 80, rip: 8, stimato: 101, massimale: null },
    { data: '2026-10-09', peso: 82, rip: 8, stimato: 104, massimale: null },
    { data: '2026-10-12', peso: 85, rip: 5, stimato: 99, massimale: null }
  ];

  it('merges the weigh-ins in date order, on the workout days and as days of their own', () => {
    const pesate = [
      { data: '2026-10-04', peso: 90 },
      { data: '2026-10-09', peso: 79.4 },
      { data: '2026-10-06', peso: 80.6 },
      { data: '2026-10-13', peso: 82 }
    ];
    expect(unisciConPesoCorporeo(punti, pesate)).toEqual([
      punti[0],
      { data: '2026-10-06', pesoCorporeo: 80.6 },
      { ...punti[1], pesoCorporeo: 79.4 },
      punti[2]
    ]);
    // The points it was given stay as they were
    expect(punti[1].pesoCorporeo).toBeUndefined();
  });

  it('with no weigh-ins or no points the chart stays the same', () => {
    expect(unisciConPesoCorporeo(punti, [])).toEqual(punti);
    expect(unisciConPesoCorporeo([], [{ data: '2026-10-06', peso: 80 }])).toEqual([]);
  });

  it('the tooltip adds the bodyweight, and a weigh-in-only day shows just that', () => {
    const valore = `${formattaNumero(79.4)} kg`;
    const conAllenamento = renderToStaticMarkup(createElement(Suggerimento, {
      active: true,
      modo: 'peso',
      t: traduci,
      payload: [{ payload: { ...punti[1], pesoCorporeo: 79.4 } }]
    }));
    expect(conAllenamento).toContain('82 kg × 8');
    expect(conAllenamento).toContain(valore);

    const soloPesata = renderToStaticMarkup(createElement(Suggerimento, {
      active: true,
      modo: 'peso',
      t: traduci,
      payload: [{ payload: { data: '2026-10-06', pesoCorporeo: 79.4 } }]
    }));
    expect(soloPesata).toContain(valore);
    expect(soloPesata).not.toContain('×');
    expect(soloPesata).not.toContain(traduci('progressioneEsercizio.massimaleStimatoValore', { valore: '' }).split(':')[0]);
  });
});
