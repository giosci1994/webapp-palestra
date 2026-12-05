import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sessioneDaAprire, apriSessioneDiretta } from './aperturaDiretta.js';
import { api } from '../config/api.js';

vi.mock('../config/api.js', () => ({ api: { get: vi.fn() } }));

const conParametro = valore => new URLSearchParams(valore === undefined ? '' : `sessione=${valore}`);

describe('apertura diretta dallo storico (?sessione=)', () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it('reads the id only from a numeric sessione parameter', () => {
    expect(sessioneDaAprire(conParametro('42'))).toBe(42);
    expect(sessioneDaAprire(conParametro('abc'))).toBeNull();
    expect(sessioneDaAprire(conParametro('0'))).toBeNull();
    expect(sessioneDaAprire(conParametro())).toBeNull();
  });

  it('fetches the workout of the link and opens it in the page', async () => {
    api.get.mockResolvedValue({ dati: { id: 42, titolo: 'Push' } });
    const apri = vi.fn();
    apriSessioneDiretta(conParametro('42'), apri);
    expect(api.get).toHaveBeenCalledWith('/sessioni/42');
    await vi.waitFor(() => expect(apri).toHaveBeenCalledWith({ id: 42, titolo: 'Push' }));
  });

  it('without the parameter nothing is fetched', () => {
    apriSessioneDiretta(conParametro(), vi.fn());
    expect(api.get).not.toHaveBeenCalled();
  });

  it('a cancelled opening (the page was left) sets nothing', async () => {
    api.get.mockResolvedValue({ dati: { id: 7 } });
    const apri = vi.fn();
    const annulla = apriSessioneDiretta(conParametro('7'), apri);
    annulla();
    await vi.waitFor(() => expect(api.get).toHaveBeenCalled());
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(apri).not.toHaveBeenCalled();
  });

  it('an old link (the workout is gone) opens nothing', async () => {
    api.get.mockRejectedValue(new Error('Not found'));
    const apri = vi.fn();
    apriSessioneDiretta(conParametro('9'), apri);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(apri).not.toHaveBeenCalled();
  });
});
