import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SelettoreRiserve from './SelettoreRiserve.jsx';
import { traduci } from '../../i18n/index.js';
import { nomeEsercizio } from '../../utils/formattatori.js';

const PANCA = { id: 10, nome: 'Bench Press', nomeIt: 'Panca piana', gruppoMuscoloPrimario: 'Petto' };
const CHEST_PRESS = { id: 20, nome: 'Chest Press', nomeIt: 'Chest Press', gruppoMuscoloPrimario: 'Petto' };
const MANUBRI = { id: 30, nome: 'Dumbbell Press', nomeIt: 'Manubri piani', gruppoMuscoloPrimario: 'Petto' };
const CROCI = { id: 40, nome: 'Cable Fly', nomeIt: 'Croci ai cavi', gruppoMuscoloPrimario: 'Petto' };

describe('SelettoreRiserve', () => {
  it('shows selected backups and add button when below limit of 3', () => {
    const html = renderToStaticMarkup(createElement(SelettoreRiserve, {
      esercizioId: PANCA.id,
      esercizioNome: nomeEsercizio(PANCA),
      alternative: [CHEST_PRESS, MANUBRI],
      catalogo: [PANCA, CHEST_PRESS, MANUBRI, CROCI],
      onCambia: () => {}
    }));

    expect(html).toContain(traduci('creaScheda.riserva.etichetta'));
    expect(html).toContain(nomeEsercizio(CHEST_PRESS));
    expect(html).toContain(nomeEsercizio(MANUBRI));
    expect(html).toContain(traduci('creaScheda.riserva.aggiungi'));
    expect(html).toContain(traduci('creaScheda.riserva.rimuoviAria', { nome: nomeEsercizio(CHEST_PRESS) }));
  });

  it('hides the add button once 3 backups are selected', () => {
    const html = renderToStaticMarkup(createElement(SelettoreRiserve, {
      esercizioId: PANCA.id,
      esercizioNome: nomeEsercizio(PANCA),
      alternative: [CHEST_PRESS, MANUBRI, CROCI],
      catalogo: [],
      onCambia: () => {}
    }));

    expect(html).toContain(nomeEsercizio(CHEST_PRESS));
    expect(html).toContain(nomeEsercizio(MANUBRI));
    expect(html).toContain(nomeEsercizio(CROCI));
    expect(html).not.toContain(traduci('creaScheda.riserva.aggiungi'));
  });
});
