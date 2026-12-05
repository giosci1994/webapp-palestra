import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ImportaAllenamenti from './ImportaAllenamenti.jsx';
import { traduci } from '../../i18n/index.js';

const STRONG = [
  'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE',
  '2024-01-31 18:05:00,Push,45m,Bench Press,1,80,8,0,0,,,',
  '2024-01-31 18:05:00,Push,45m,Chest Fly (Cable),1,20,12,0,0,,,',
  '2024-02-02 18:00:00,Pull,45m,Bench Press,1,82,8,0,0,,,',
  '2024-02-03 18:00:00,Solo cavi,45m,Chest Fly (Cable),1,20,12,0,0,,,'
].join('\n');
const CATALOGO = [
  { id: 1, nome: 'Bench Press', nomeIt: 'Panca piana' },
  { id: 2, nome: 'Cable Chest Fly', nomeIt: 'Croci ai cavi' }
];
const disegna = props => renderToStaticMarkup(createElement(ImportaAllenamenti, {
  testoIniziale: STRONG, catalogoIniziale: CATALOGO, iniziIniziali: [], ...props
}));
const t = (chiave, valori) => traduci(`importaAllenamenti.${chiave}`, valori);
/** Workouts' boxes, in order: [checked, disabled] */
const caselle = html => [...html.matchAll(/<input type="checkbox"[^>]*>/g)].map(([c]) => [c.includes('checked=""'), c.includes('disabled=""')]);

describe('ImportaAllenamenti', () => {
  it('senza file mostra solo la scelta', () => {
    const html = disegna({ testoIniziale: null, catalogoIniziale: null, iniziIniziali: null });
    expect(html).toContain(t('scegliFile'));
    expect(html).not.toContain('checkbox');
  });

  it('chiede le unità di Strong, propone i nomi simili e non li sceglie da solo', () => {
    const html = disegna();
    expect(html).toContain(t('peso'));
    expect(html).toContain(t('serieFuori', { count: 2 }).replace("'", '&#x27;'));
    expect(html).toContain(t('serieDi', { numero: 1, totale: 2 }));
    // The workout with only the unmatched exercise has nothing to import
    expect(caselle(html)).toEqual([[true, false], [true, false], [false, true]]);
    expect(html).toContain(t('importa', { count: 2 }));
  });

  it('una seduta già presente è visibile ma deselezionata', () => {
    const html = disegna({ iniziIniziali: [new Date(2024, 0, 31, 18, 5).toISOString()] });
    expect(html).toContain(t('giaPresente'));
    expect(caselle(html)[0]).toEqual([false, false]);
    expect(html).toContain(t('importa', { count: 1 }));
  });

  it('dice quando il file non è riconosciuto', () => {
    const html = disegna({ testoIniziale: 'a,b\n1,2' });
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('checkbox');
  });

  it('senza gli allenamenti già presenti non si importa', () => {
    expect(disegna({ iniziIniziali: null })).not.toContain('checkbox');
  });
});
