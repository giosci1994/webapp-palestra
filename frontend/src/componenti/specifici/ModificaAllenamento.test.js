import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ModificaAllenamento from './ModificaAllenamento.jsx';
import { traduci } from '../../i18n/index.js';
import { gruppiDaSessione, erroreSerie, serieDaInviare } from '../../utils/modificaAllenamento.js';
import { rirInRpe } from '../../utils/sforzo.js';

const PANCA = { id: 1, nome: 'Bench Press', nomeIt: 'Panca piana', gruppoMuscoloPrimario: 'Petto', tipoCarico: 'NORMALE' };
const TRAZIONI = { id: 2, nome: 'Pull Up', nomeIt: 'Trazioni alla sbarra', gruppoMuscoloPrimario: 'Schiena', tipoCarico: 'CORPO_LIBERO' };
const DIP_ASSISTITE = { id: 3, nome: 'Assisted Dip', nomeIt: 'Dip assistite', gruppoMuscoloPrimario: 'Petto', tipoCarico: 'ASSISTITO' };

const SESSIONE_ESEMPIO = {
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
};

describe('ModificaAllenamento', () => {
  it('numbers failure sets together with working sets and labels the failure set type', () => {
    const html = renderToStaticMarkup(createElement(ModificaAllenamento, {
      sessione: SESSIONE_ESEMPIO,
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

  it('shows RIR header, options 0..5+ and displays old RPE <= 5 as 5+ when scalaSforzo is "rir"', () => {
    const sessioneConBassoRpe = {
      ...SESSIONE_ESEMPIO,
      esercizi: [{
        esercizio: PANCA,
        serie: [
          { id: 1, serieNumero: 1, tipo: 'LAVORO', pesoEffettivo: 50, repEffettive: 12, rpe: 3 },
          { id: 2, serieNumero: 2, tipo: 'LAVORO', pesoEffettivo: 80, repEffettive: 8, rpe: 8 },
          { id: 3, serieNumero: 3, tipo: 'CEDIMENTO', pesoEffettivo: 85, repEffettive: 7, rpe: 10 }
        ]
      }]
    };

    const html = renderToStaticMarkup(createElement(ModificaAllenamento, {
      sessione: sessioneConBassoRpe,
      scalaSforzo: 'rir',
      onChiudi: () => {},
      onSalvato: () => {}
    }));

    expect(html).toContain(`<span>${traduci('modificaAllenamento.colonne.rir')}</span>`);
    expect(html).toContain(traduci('modificaAllenamento.aria.rir', { numero: 1 }));
    // Options —, 0..5+ (with RPE 10..5 values)
    expect(html).toContain('<option value="10">0</option>');
    expect(html).toContain('<option value="5">5+</option>');
    // First set has old rpe: 3 -> shown selected as 5+ (value="5")
    expect(html).toMatch(/<option[^>]*value="5"[^>]*selected=""[^>]*>5\+<\/option>/);
    // Second set has rpe: 8 -> shown selected as 2 (value="8")
    expect(html).toMatch(/<option[^>]*value="8"[^>]*selected=""[^>]*>2<\/option>/);
    // Third set has rpe: 10 -> shown selected as 0 (value="10")
    expect(html).toMatch(/<option[^>]*value="10"[^>]*selected=""[^>]*>0<\/option>/);
  });

  it('preserves an untouched old rpe <= 5 (e.g. 3) when saving other changes in RIR mode', () => {
    const gruppi = gruppiDaSessione({
      esercizi: [{
        esercizio: PANCA,
        serie: [
          { id: 1, serieNumero: 1, tipo: 'LAVORO', pesoEffettivo: 50, repEffettive: 12, rpe: 3 },
          { id: 2, serieNumero: 2, tipo: 'LAVORO', pesoEffettivo: 80, repEffettive: 8, rpe: 8 }
        ]
      }]
    });

    // User changes only set 2 to RIR 1 (RPE 9); set 1 is untouched
    gruppi[0].serie[1].rpe = String(rirInRpe(1));
    const daInviare = serieDaInviare(gruppi);

    expect(daInviare[0].rpe).toBe(3);
    expect(daInviare[1].rpe).toBe(9);
  });

  it('uses min="-500" for bodyweight/assisted sets and keeps min="0" for normal ones', () => {
    const gruppi = gruppiDaSessione({
      esercizi: [
        {
          esercizio: PANCA,
          serie: [{ id: 1, serieNumero: 1, tipo: 'LAVORO', pesoEffettivo: 80, repEffettive: 8, rpe: 8 }]
        },
        {
          esercizio: TRAZIONI,
          serie: [
            { id: 2, serieNumero: 1, tipo: 'LAVORO', pesoEffettivo: 0, repEffettive: 10, rpe: 7 },
            { id: 3, serieNumero: 2, tipo: 'LAVORO', pesoEffettivo: 15, repEffettive: 6, rpe: 9 }
          ]
        },
        {
          esercizio: DIP_ASSISTITE,
          serie: [{ id: 4, serieNumero: 1, tipo: 'LAVORO', pesoEffettivo: -20, repEffettive: 8, rpe: 8 }]
        }
      ]
    });

    expect(erroreSerie(gruppi, traduci)).toBeNull();
    gruppi[0].serie[0].peso = '-5';
    expect(erroreSerie(gruppi, traduci)).toBeTruthy();

    const html = renderToStaticMarkup(createElement(ModificaAllenamento, {
      sessione: {
        id: 22,
        titolo: 'Upper',
        dataInizio: '2026-11-28T09:00:00Z',
        dataFine: '2026-11-28T10:00:00Z',
        durataMinuti: 60,
        esercizi: [
          { esercizio: PANCA, serie: [{ id: 1, serieNumero: 1, tipo: 'LAVORO', pesoEffettivo: 80, repEffettive: 8, rpe: 8 }] },
          { esercizio: DIP_ASSISTITE, serie: [{ id: 2, serieNumero: 1, tipo: 'LAVORO', pesoEffettivo: -20, repEffettive: 8, rpe: 8 }] }
        ]
      },
      onChiudi: () => {},
      onSalvato: () => {}
    }));
    expect(html).toContain('min="0"');
    expect(html).toContain('min="-500"');
    expect(html).toContain('value="-20"');
    expect(html).toContain(traduci('modificaAllenamento.suggerimentoSegno'));
  });
});
