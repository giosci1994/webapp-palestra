import { describe, it, expect, vi } from 'vitest';
import { inviaLotti } from './invioImportazione.js';

const seduta = chiave => ({ chiave, duplicata: false, serie: [] });
const tutteImportate = async lotto => ({ dati: { risultati: lotto.map(s => ({ chiave: s.chiave, importata: true, id: 1 })) } });

describe('inviaLotti', () => {
  it('invia i lotti in ordine, senza il campo duplicata, e conta importate e rifiutate', async () => {
    const invia = vi.fn()
      .mockImplementationOnce(tutteImportate)
      .mockResolvedValueOnce({ dati: { risultati: [{ chiave: 'c', importata: false, errore: 'No' }] } });
    const avanzamento = vi.fn();
    const esito = await inviaLotti([[seduta('a'), seduta('b')], [seduta('c')]], invia, avanzamento);
    expect(invia.mock.calls[0][0]).toEqual([{ chiave: 'a', serie: [] }, { chiave: 'b', serie: [] }]);
    expect(avanzamento.mock.calls).toEqual([[2], [3]]);
    expect(esito).toEqual({ importate: 2, rifiutate: [{ chiave: 'c', errore: 'No' }], errore: null });
  });

  it('si ferma alla prima richiesta fallita', async () => {
    const senzaRete = new TypeError('offline');
    const invia = vi.fn().mockImplementationOnce(tutteImportate).mockRejectedValueOnce(senzaRete);
    const esito = await inviaLotti([[seduta('a')], [seduta('b')], [seduta('c')]], invia);
    expect(invia).toHaveBeenCalledTimes(2);
    expect(esito).toEqual({ importate: 1, rifiutate: [], errore: senzaRete });
  });
});
