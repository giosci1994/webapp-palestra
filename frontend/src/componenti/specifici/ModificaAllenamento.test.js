import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ModificaAllenamento from './ModificaAllenamento.jsx';
import { traduci } from '../../i18n/index.js';

const PANCA = { id: 1, nome: 'Bench Press', nomeIt: 'Panca piana', gruppoMuscoloPrimario: 'Petto' };

describe('ModificaAllenamento', () => {
  it('numbers failure sets together with working sets and labels the failure set type', () => {
    const html = renderToStaticMarkup(createElement(ModificaAllenamento, {
      sessione: {
        id: 10,
        titolo: 'Push',
        dataInizio: '2026-11-28T09:00:00Z',
        dataFine: '2026-11-28T10:00:00Z',
        durataMinuti: 60,
        esercizi: [{
          esercizio: PANCA,
          serie: [
            { id: 1, serieNumero: 1, tipo: 'RISCALDAMENTO', pesoEffettivo: 40, repEffettive: 10, rpe: null },
            { id: 2, serieNumero: 1, tipo: 'LAVORO', pesoEffettivo: 80, repEffettive: 8, rpe: 8 },
            { id: 3, serieNumero: 2, tipo: 'CEDIMENTO', pesoEffettivo: 85, repEffettive: 7, rpe: 10 },
            { id: 4, serieNumero: 2, tipo: 'DROP', pesoEffettivo: 60, repEffettive: 8, rpe: null },
            { id: 5, serieNumero: 3, tipo: 'LAVORO', pesoEffettivo: 80, repEffettive: 8, rpe: 9 }
          ]
        }]
      },
      onChiudi: () => {},
      onSalvato: () => {}
    }));

    expect(html).toContain(traduci('modificaAllenamento.cambiaTipoAria', {
      numero: 3,
      tipo: traduci('modificaAllenamento.tipo.CEDIMENTO')
    }));
    // Set 3 (CEDIMENTO) is numbered 2, and set 5 (LAVORO after CEDIMENTO) is numbered 3
    expect(html).toContain('<span>2</span>');
    expect(html).toContain('>3</button>');
  });
});
