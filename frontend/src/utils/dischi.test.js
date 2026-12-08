import { describe, it, expect, beforeEach } from 'vitest';
import { bilanciereDi, dischiPerLato, descriviDischi, pesoAltroValido, TIPI_BILANCIERE } from './dischi.js';
import { scegli, traduci } from '../i18n/index.js';

beforeEach(() => scegli('it'));

describe('bilanciereDi', () => {
  const con = nome => ({ attrezzatura: { nome } });

  it('riconosce le barre del catalogo e il loro peso a vuoto', () => {
    expect(bilanciereDi(con('Bilanciere Olimpico')).peso).toBe(20);
    expect(bilanciereDi(con('Bilanciere EZ')).peso).toBe(10);
    expect(bilanciereDi(con('Trap Bar (Hex Bar)')).peso).toBe(25);
  });

  it('il nome della barra e\' una chiave di traduzione', () => {
    expect(traduci(bilanciereDi(con('Bilanciere Olimpico')).nome)).toBe('bilanciere olimpico');
    expect(traduci(bilanciereDi(con('Bilanciere Olimpico')).nome, {}, 'en')).toBe('Olympic barbell');
    expect(traduci(bilanciereDi(con('Bilanciere EZ')).nome)).toBe('bilanciere EZ');
    expect(traduci(bilanciereDi(con('Trap Bar (Hex Bar)')).nome, {}, 'en')).toBe('trap bar');
  });

  it('niente bilanciere per manubri, macchine o esercizi senza attrezzatura', () => {
    expect(bilanciereDi(con('Manubri (Set)'))).toBeNull();
    expect(bilanciereDi(con('Smith Machine'))).toBeNull();
    expect(bilanciereDi({})).toBeNull();
    expect(bilanciereDi(null)).toBeNull();
  });
});

describe('bilanciereDi con la scelta dell\'utente', () => {
  const olimpico = { attrezzatura: { nome: 'Bilanciere Olimpico' } };

  it('senza scelta resta quello dell\'attrezzatura', () => {
    expect(bilanciereDi(olimpico)).toMatchObject({ tipo: 'olimpico', peso: 20, scelto: false });
    expect(bilanciereDi(olimpico, null)).toMatchObject({ tipo: 'olimpico', peso: 20, scelto: false });
  });

  it('un tipo noto usa il suo peso', () => {
    expect(bilanciereDi(olimpico, { tipo: 'olimpicoDonna', peso: 15 })).toMatchObject({ tipo: 'olimpicoDonna', peso: 15, scelto: true });
    expect(bilanciereDi(olimpico, { tipo: 'tecnico', peso: 99 })).toMatchObject({ tipo: 'tecnico', peso: 10, scelto: true });
    // Picked on the phone, before the server answers: no weight yet
    expect(bilanciereDi(olimpico, { tipo: 'ez' })).toMatchObject({ tipo: 'ez', peso: 10, scelto: true });
    expect(traduci(bilanciereDi(olimpico, { tipo: 'olimpicoDonna', peso: 15 }).nome)).toBe('bilanciere olimpico femminile');
  });

  it('«altro» usa il peso scelto', () => {
    expect(bilanciereDi(olimpico, { tipo: 'altro', peso: 7.5 })).toMatchObject({ tipo: 'altro', peso: 7.5, scelto: true });
  });

  it('una scelta non valida non conta', () => {
    expect(bilanciereDi(olimpico, { tipo: 'smith', peso: 15 })).toMatchObject({ tipo: 'olimpico', scelto: false });
    expect(bilanciereDi(olimpico, { tipo: 'altro', peso: 0 })).toMatchObject({ tipo: 'olimpico', scelto: false });
    expect(bilanciereDi(olimpico, { tipo: 'altro' })).toMatchObject({ tipo: 'olimpico', scelto: false });
  });

  it('ogni tipo ha il nome e l\'etichetta in tutte e due le lingue', () => {
    for (const { tipo, nome } of TIPI_BILANCIERE) {
      for (const lingua of ['it', 'en']) {
        expect(traduci(nome, {}, lingua)).not.toBe(nome);
        expect(traduci(`dischi.scelta.${tipo}`, {}, lingua)).not.toBe(`dischi.scelta.${tipo}`);
      }
    }
  });
});

describe('pesoAltroValido', () => {
  it('accetta da 1 a 50 kg, con la virgola o il punto', () => {
    expect(pesoAltroValido('7,5')).toBe(7.5);
    expect(pesoAltroValido('12.5')).toBe(12.5);
    expect(pesoAltroValido('1')).toBe(1);
    expect(pesoAltroValido(50)).toBe(50);
  });

  it('rifiuta il vuoto, i testi e i pesi fuori dai limiti', () => {
    for (const valore of ['', '  ', null, undefined, 'dieci', '0.5', '51']) {
      expect(pesoAltroValido(valore)).toBeNull();
    }
  });
});

describe('dischiPerLato', () => {
  it('scompone il peso dei dischi a meta\' per lato, dai piu\' pesanti', () => {
    expect(dischiPerLato(100)).toEqual({ perLato: [25, 15], mancano: 0 });
    expect(dischiPerLato(62.5)).toEqual({ perLato: [20, 1.25], mancano: 0 });
    expect(dischiPerLato(140)).toEqual({ perLato: [25, 25, 10], mancano: 0 });
  });

  it('tiene conto del peso della barra', () => {
    expect(dischiPerLato(40, 10)).toEqual({ perLato: [15], mancano: 0 }); // EZ
    expect(dischiPerLato(45, 15)).toEqual({ perLato: [15], mancano: 0 }); // women's bar
    expect(dischiPerLato(85, 25)).toEqual({ perLato: [25, 5], mancano: 0 }); // trap bar
  });

  it('dice quanto manca se il peso non si compone coi dischi', () => {
    expect(dischiPerLato(61)).toEqual({ perLato: [20], mancano: 1 });
    expect(dischiPerLato(23)).toEqual({ perLato: [1.25], mancano: 0.5 });
  });

  it('niente dischi se il peso non supera la barra, o non e\' un numero', () => {
    expect(dischiPerLato(20)).toBeNull();
    expect(dischiPerLato(15)).toBeNull();
    expect(dischiPerLato('')).toBeNull();
    expect(dischiPerLato('abc')).toBeNull();
  });

  it('accetta il peso come stringa, come arriva dal campo', () => {
    expect(dischiPerLato('60')).toEqual({ perLato: [20], mancano: 0 });
  });
});

describe('descriviDischi', () => {
  it('raggruppa i dischi uguali e usa la virgola', () => {
    expect(descriviDischi([25, 25, 10, 2.5])).toBe('2 × 25 + 10 + 2,5');
    expect(descriviDischi([1.25])).toBe('1,25');
  });

  it('in inglese usa il punto decimale', () => {
    scegli('en');
    expect(descriviDischi([25, 25, 10, 2.5])).toBe('2 × 25 + 10 + 2.5');
    expect(descriviDischi([1.25])).toBe('1.25');
  });
});
