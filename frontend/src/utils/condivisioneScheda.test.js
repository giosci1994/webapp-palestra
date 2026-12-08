import { describe, it, expect } from 'vitest';
import {
  statoLinkCondiviso,
  puoCondividereScheda,
  modelloSchedaPubblica,
  destinazioneDopoAccesso
} from './condivisioneScheda.js';

describe('shared workout plan frontend', () => {
  it('shows an error instead of the plan for a revoked or expired link', () => {
    expect(statoLinkCondiviso({ dati: null, errore: 'Link scaduto' })).toBe('errore');
    expect(statoLinkCondiviso({ dati: null, errore: '' })).toBe('caricamento');
    expect(statoLinkCondiviso({ dati: { titolo: 'Shared' }, errore: '' })).toBe('pronta');
  });

  it('allows link management only to the plan owner', () => {
    const scheda = { creatore: { id: 10 } };
    expect(puoCondividereScheda(scheda, { id: 10 })).toBe(true);
    expect(puoCondividereScheda(scheda, { id: 11 })).toBe(false);
    expect(puoCondividereScheda(scheda, null)).toBe(false);
  });

  it('keeps private owner fields out of the public view model', () => {
    const modello = modelloSchedaPubblica({
      titolo: 'Shared', descrizione: null, livello: 'BASE', scadeIl: '2026-12-31T00:00:00.000Z', creatoreId: 99,
      creatore: { nome: 'Private Name', email: 'private-user' },
      esercizi: [{ serieTarget: 3, repTarget: '8-12', ordineEsecuzione: 1, note: null, esercizio: { nome: 'Bench Press', nomeIt: 'Panca piana' } }]
    });
    const testo = JSON.stringify(modello);
    expect(testo).not.toContain('Private Name');
    expect(testo).not.toContain('private-user');
    expect(testo).not.toContain('creatoreId');
    expect(modello.esercizi[0].esercizio.nomeIt).toBe('Panca piana');
    expect(modello.scadeIl).toBe('2026-12-31T00:00:00.000Z');
  });

  it('carries the progression rule of each exercise, with its maximum sets', () => {
    const modello = modelloSchedaPubblica({
      titolo: 'Shared', descrizione: null, livello: 'BASE', scadeIl: '2026-12-31T00:00:00.000Z',
      esercizi: [
        { serieTarget: 3, repTarget: '8-12', regolaProgressione: 'TRIPLA', serieMax: 5, ordineEsecuzione: 1, esercizio: { nome: 'Bench Press' } },
        { serieTarget: 3, repTarget: '8-12', regolaProgressione: null, serieMax: null, ordineEsecuzione: 2, esercizio: { nome: 'Row' } }
      ]
    });
    expect(modello.esercizi.map(e => [e.regolaProgressione, e.serieMax])).toEqual([['TRIPLA', 5], [null, null]]);
  });

  it('keeps the imported view independent from later source edits', () => {
    const sorgente = { titolo: 'Original', descrizione: null, livello: 'BASE', esercizi: [] };
    const modello = modelloSchedaPubblica(sorgente);
    sorgente.titolo = 'Changed later';
    expect(modello.titolo).toBe('Original');
  });

  it('returns to the shared link after login and rejects unrelated destinations', () => {
    expect(destinazioneDopoAccesso({ state: { da: '/condivisione/token-123' } })).toBe('/condivisione/token-123');
    expect(destinazioneDopoAccesso({ state: { da: 'https://example.test' } })).toBeNull();
    expect(destinazioneDopoAccesso({})).toBeNull();
  });
});
