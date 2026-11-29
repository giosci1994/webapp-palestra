import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FoglioRiserva from './FoglioRiserva.jsx';
import { traduci } from '../../i18n/index.js';
import { nomeEsercizio } from '../../utils/formattatori.js';

const PANCA = { id: 10, nome: 'Bench Press', nomeIt: 'Panca piana', gruppoMuscoloPrimario: 'Petto', attrezzatura: { id: 1, nome: 'Bilanciere', categoria: 'PESI_LIBERI' } };
const CHEST_PRESS = { id: 20, nome: 'Chest Press', nomeIt: 'Chest Press', gruppoMuscoloPrimario: 'Petto', attrezzatura: { id: 2, nome: 'Chest Press Machine', categoria: 'MACCHINE' } };
const MANUBRI = { id: 30, nome: 'Dumbbell Press', nomeIt: 'Manubri piani', gruppoMuscoloPrimario: 'Petto', attrezzatura: { id: 3, nome: 'Manubri', categoria: 'PESI_LIBERI' } };
const CROCI = { id: 40, nome: 'Cable Fly', nomeIt: 'Croci ai cavi', gruppoMuscoloPrimario: 'Petto', attrezzatura: { id: 4, nome: 'Cavi', categoria: 'CAVI' } };

const VOCE = {
  id: 1,
  esercizioId: PANCA.id,
  esercizio: PANCA,
  alternative: [
    { id: 1, ordine: 0, esercizioId: CHEST_PRESS.id, esercizio: CHEST_PRESS },
    { id: 2, ordine: 1, esercizioId: MANUBRI.id, esercizio: MANUBRI }
  ]
};

describe('FoglioRiserva', () => {
  it('renders nothing when closed', () => {
    const html = renderToStaticMarkup(createElement(FoglioRiserva, {
      aperto: false,
      esercizioOriginale: PANCA,
      esercizioCorrenteId: PANCA.id,
      voceScheda: VOCE,
      onScegli: () => {},
      onChiudi: () => {}
    }));
    expect(html).toBe('');
  });

  it('renders plan backups first and deduplicated catalog proposals below', () => {
    const html = renderToStaticMarkup(createElement(FoglioRiserva, {
      aperto: true,
      esercizioOriginale: PANCA,
      esercizioCorrenteId: PANCA.id,
      voceScheda: VOCE,
      onScegli: () => {},
      onChiudi: () => {},
      proposteIniziali: [CHEST_PRESS, CROCI]
    }));

    expect(html).toContain(traduci('workoutLive.riserva.dellaScheda'));
    expect(html).toContain(traduci('workoutLive.riserva.dalCatalogo'));
    expect(html).toContain(nomeEsercizio(CHEST_PRESS));
    expect(html).toContain(nomeEsercizio(MANUBRI));
    expect(html).toContain(nomeEsercizio(CROCI));
    // Chest Press stays only in the plan section, not duplicated in catalog proposals
    const sezioneCatalogo = html.slice(html.indexOf(traduci('workoutLive.riserva.dalCatalogo')));
    expect(sezioneCatalogo).not.toContain('Chest Press');
    expect(sezioneCatalogo).toContain(nomeEsercizio(CROCI));
    expect(html.indexOf(nomeEsercizio(MANUBRI))).toBeLessThan(html.indexOf(nomeEsercizio(CROCI)));
  });

  it('shows active badge and return-to-original action when swapped', () => {
    const html = renderToStaticMarkup(createElement(FoglioRiserva, {
      aperto: true,
      esercizioOriginale: PANCA,
      esercizioCorrenteId: CHEST_PRESS.id,
      voceScheda: VOCE,
      onScegli: () => {},
      onTornaOriginale: () => {},
      onChiudi: () => {},
      proposteIniziali: [CROCI]
    }));

    expect(html).toContain(traduci('workoutLive.riserva.inUso'));
    expect(html).toContain(traduci('workoutLive.riserva.torna', { nome: nomeEsercizio(PANCA) }));
  });
});
