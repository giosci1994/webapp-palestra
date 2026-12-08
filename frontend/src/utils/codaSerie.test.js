import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  accoda, leggiCoda, togliDallaCoda, esitoErrore, sessionePassataDa, inviaCoda, inviaOra, rispostaPer, ascoltaCoda,
  togliSessioneDallaCoda, rimettiInCoda
} from './codaSerie.js';

/** An in-memory localStorage; `pieno` makes every write fail */
function archivioFinto({ pieno = false } = {}) {
  const valori = new Map();
  return {
    getItem: k => (valori.has(k) ? valori.get(k) : null),
    setItem: (k, v) => { if (pieno) throw new Error('QuotaExceededError'); valori.set(k, String(v)); },
    removeItem: k => { valori.delete(k); }
  };
}

// The in-memory queue (storage that cannot write) is per user: every test uses its own user
let ultimoUtente = 0;
let utente;
let archivio;
beforeEach(() => {
  utente = ++ultimoUtente;
  archivio = archivioFinto();
  vi.restoreAllMocks();
});

const SESSIONE = { id: 7, schedaId: 3, dataInizio: '2026-10-11T08:00:00.000Z' };
const alle = ora => new Date(`2026-10-11T${ora}:00.000Z`);
const serie = (ora, dati = {}, sessione = SESSIONE) => accoda(utente, {
  tipo: 'serie', sessione, dati: { esercizioId: 1, serieNumero: 1, pesoEffettivo: 80, repEffettive: 8, ...dati }
}, archivio, alle(ora));
const termina = (ora, sessione = SESSIONE) =>
  accoda(utente, { tipo: 'completa', sessione, dati: { noteFinali: '' } }, archivio, alle(ora));

/** An error like the ones from config/api.js: no stato if there is no network */
const errore = stato => Object.assign(new Error('errore'), stato ? { stato } : {});

/** A fake server: records the calls and answers with `risposta(percorso, opzioni)` */
function serverFinto(risposta = () => ({ successo: true })) {
  const chiamate = [];
  const chiama = vi.fn(async (percorso, opzioni) => {
    chiamate.push({ percorso, metodo: opzioni.metodo, body: opzioni.body });
    return risposta(percorso, opzioni);
  });
  return { chiama, chiamate };
}

describe('la coda sul telefono', () => {
  it('tiene le voci in ordine, ognuna con la sua chiave e l\'ora in cui e\' stata fatta', () => {
    const prima = serie('08:10');
    const seconda = serie('08:13', { serieNumero: 2 });
    const voci = leggiCoda(utente, archivio);
    expect(voci.map(v => v.id)).toEqual([prima.id, seconda.id]);
    expect(prima.id).not.toBe(seconda.id);
    expect(voci[1]).toMatchObject({ tipo: 'serie', il: '2026-10-11T08:13:00.000Z', dati: { serieNumero: 2 } });
  });

  it('mantiene rpe null senza convertirlo in numero tra coda e invio', async () => {
    const voce = serie('08:10', { rpe: null });
    expect(leggiCoda(utente, archivio)[0].dati.rpe).toBeNull();
    expect(sessionePassataDa([voce]).serie[0].rpe).toBeNull();
    const { chiama, chiamate } = serverFinto();
    await inviaCoda(utente, { chiama, archivio });
    expect(chiamate[0].body.rpe).toBeNull();
  });

  it('ogni utente ha la sua', () => {
    serie('08:10');
    expect(leggiCoda(utente + 1000, archivio)).toEqual([]);
  });

  it('toglie le voci indicate e dice se c\'erano', () => {
    const prima = serie('08:10');
    const seconda = serie('08:13');
    expect(togliDallaCoda(utente, [prima.id], archivio)).toBe(true);
    expect(togliDallaCoda(utente, [prima.id], archivio)).toBe(false);
    expect(leggiCoda(utente, archivio).map(v => v.id)).toEqual([seconda.id]);
  });

  it('se il telefono non lascia scrivere la tiene in memoria', () => {
    archivio = archivioFinto({ pieno: true });
    const voce = serie('08:10');
    expect(leggiCoda(utente, archivio).map(v => v.id)).toEqual([voce.id]);
  });

  it('un valore rovinato vale come coda vuota', () => {
    archivio.setItem(`gymmaster_coda_serie_${utente}`, '{rotto');
    expect(leggiCoda(utente, archivio)).toEqual([]);
  });

  it('a timed set per side travels as it was logged, seconds included', async () => {
    const tenuta = serie('08:10', { repEffettive: 0, pesoEffettivo: 10, secondiEffettivi: 45, perLato: true });
    const { chiama, chiamate } = serverFinto();
    expect(leggiCoda(utente, archivio)[0].dati).toMatchObject({ secondiEffettivi: 45, perLato: true, repEffettive: 0 });

    expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 1, rimaste: 0 });
    expect(chiamate[0].body).toMatchObject({ secondiEffettivi: 45, perLato: true, pesoEffettivo: 10, idClient: tenuta.id });
  });

  it('avvisa chi ascolta quando cambia', () => {
    const avvisa = vi.fn();
    const smetti = ascoltaCoda(avvisa);
    serie('08:10');
    smetti();
    serie('08:11');
    expect(avvisa).toHaveBeenCalledTimes(1);
  });
});

describe('esitoErrore', () => {
  it('senza rete, server giu\' o occupato, sessione da rinnovare: si riprova', () => {
    for (const stato of [undefined, 401, 408, 429, 500, 502, 503]) expect(esitoErrore(errore(stato))).toBe('riprova');
  });

  it("404: l'allenamento sul server non c'e' piu'", () => {
    expect(esitoErrore(errore(404))).toBe('sparita');
  });

  it('rifiutata per sempre: si scarta', () => {
    for (const stato of [400, 403, 409]) expect(esitoErrore(errore(stato))).toBe('scarta');
  });
});

describe('sessionePassataDa', () => {
  it('la durata arriva fino a "Termina", con le serie e le note', () => {
    const voci = [serie('08:10'), serie('08:40', { serieNumero: 2 }), termina('08:52')];
    expect(sessionePassataDa(voci)).toEqual({
      schedaId: 3,
      dataInizio: SESSIONE.dataInizio,
      durataMinuti: 52,
      noteFinali: null,
      serie: [voci[0].dati, voci[1].dati]
    });
  });

  it('senza "Termina" arriva fino all\'ultima serie, almeno un minuto', () => {
    expect(sessionePassataDa([serie('08:10'), serie('08:35')]).durataMinuti).toBe(35);
    expect(sessionePassataDa([serie('08:00')]).durataMinuti).toBe(1);
  });

  it('the end picked at "Termina" counts more than the moment it was tapped', () => {
    const chiusura = accoda(utente, {
      tipo: 'completa', sessione: SESSIONE, dati: { noteFinali: '', fine: alle('08:45').toISOString() }
    }, archivio, alle('11:30'));
    expect(sessionePassataDa([serie('08:10'), serie('08:40'), chiusura]).durataMinuti).toBe(45);
  });

  it('senza serie non c\'e\' niente da salvare', () => {
    expect(sessionePassataDa([termina('09:00')])).toBeNull();
  });
});

describe('inviaCoda', () => {
  it('manda le voci in ordine con chiave e ora, e le toglie dalla coda', async () => {
    const prima = serie('08:10');
    const fine = termina('08:50');
    const { chiama, chiamate } = serverFinto();

    expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 2, rimaste: 0 });
    expect(chiamate).toEqual([
      { percorso: '/sessioni/7/serie', metodo: 'POST', body: { ...prima.dati, idClient: prima.id, registrataIl: prima.il } },
      { percorso: '/sessioni/7/completa', metodo: 'PATCH', body: { noteFinali: '', conclusaIl: fine.il } }
    ]);
    expect(leggiCoda(utente, archivio)).toEqual([]);
  });

  it('conserva la risposta del server per chi la aspetta', async () => {
    const fine = termina('08:50');
    const { chiama } = serverFinto(() => ({ recordPersonali: [{ id: 1 }] }));
    await inviaCoda(utente, { chiama, archivio });
    expect(rispostaPer(fine.id)).toEqual({ recordPersonali: [{ id: 1 }] });
  });

  it('senza rete si ferma e tiene tutto, nello stesso ordine', async () => {
    serie('08:10');
    serie('08:13', { serieNumero: 2 });
    const chiama = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 0, rimaste: 2 });
    expect(chiama).toHaveBeenCalledTimes(1);
  });

  it('una voce rifiutata per sempre si scarta e le altre partono', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    serie('08:10');
    serie('08:13', { serieNumero: 2 });
    let prima = true;
    const { chiama, chiamate } = serverFinto(() => {
      if (prima) { prima = false; throw errore(400); }
      return {};
    });

    expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 1, rimaste: 0 });
    expect(chiamate).toHaveLength(2);
  });

  it("una voce aggiunta durante l'invio parte nello stesso giro", async () => {
    serie('08:10');
    const { chiama, chiamate } = serverFinto((percorso, opzioni) => {
      if (opzioni.body.serieNumero === 1) serie('08:13', { serieNumero: 2 });
      return {};
    });
    expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 2, rimaste: 0 });
    expect(chiamate.map(c => c.body.serieNumero)).toEqual([1, 2]);
  });

  describe("l'allenamento sul server non c'e' piu'", () => {
    const altra = { id: 9, schedaId: 4, dataInizio: '2026-10-11T07:00:00.000Z' };

    it('le sue voci diventano un allenamento passato; quelle degli altri partono come sempre', async () => {
      const voci = [serie('08:10'), serie('08:40', { serieNumero: 2 }), termina('08:50')];
      const dopo = serie('09:00', {}, altra);
      const { chiama, chiamate } = serverFinto((percorso) => {
        if (percorso.startsWith('/sessioni/7/')) throw errore(404);
        return { successo: true };
      });

      expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 4, rimaste: 0 });
      expect(chiamate.map(c => c.percorso)).toEqual(['/sessioni/7/serie', '/sessioni/passata', '/sessioni/9/serie']);
      expect(chiamate[1].body).toEqual(sessionePassataDa(voci));
      expect(chiamate[2].body.idClient).toBe(dopo.id);
    });

    it('senza rete per ricrearlo, le voci restano', async () => {
      serie('08:10');
      const { chiama } = serverFinto((percorso) => {
        throw percorso === '/sessioni/passata' ? new TypeError('Failed to fetch') : errore(404);
      });
      expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 0, rimaste: 1 });
    });

    it('con solo "Termina" in coda non c\'e\' niente da ricreare', async () => {
      termina('08:50');
      const { chiama, chiamate } = serverFinto(() => { throw errore(404); });
      expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 0, rimaste: 0 });
      expect(chiamate).toHaveLength(1);
    });
  });
});

describe('inviaOra', () => {
  it('due invii chiesti insieme non mandano due volte la stessa voce', async () => {
    serie('08:10');
    serie('08:13', { serieNumero: 2 });
    const { chiama, chiamate } = serverFinto(async () => {
      await new Promise(risolvi => setTimeout(risolvi, 5));
      return {};
    });

    await Promise.all([inviaOra(utente, { chiama, archivio }), inviaOra(utente, { chiama, archivio })]);
    expect(chiamate.map(c => c.body.serieNumero)).toEqual([1, 2]);
  });
});

describe('a workout thrown away', () => {
  const ALTRA = { id: 8, schedaId: 3, dataInizio: '2026-10-11T09:00:00.000Z' };

  it('its queued entries leave the queue, those of other workouts stay', () => {
    const a = serie('08:10');
    const b = serie('09:10', {}, ALTRA);
    const c = termina('08:50');
    expect(togliSessioneDallaCoda(utente, 7, archivio)).toEqual([a, c]);
    expect(leggiCoda(utente, archivio)).toEqual([b]);
    // Nothing queued for it: nothing changes
    expect(togliSessioneDallaCoda(utente, 7, archivio)).toEqual([]);
    expect(leggiCoda(utente, archivio)).toEqual([b]);
  });

  it('if deleting does not go through, they go back in front, in their order', () => {
    const a = serie('08:10');
    const c = termina('08:50');
    const voci = togliSessioneDallaCoda(utente, 7, archivio);
    const b = serie('09:10', {}, ALTRA);
    rimettiInCoda(utente, voci, archivio);
    expect(leggiCoda(utente, archivio)).toEqual([a, c, b]);
    // Put back twice, still once each
    rimettiInCoda(utente, voci, archivio);
    expect(leggiCoda(utente, archivio)).toEqual([a, c, b]);
  });

  it('taken out, they cannot come back as a past workout', async () => {
    serie('08:10');
    togliSessioneDallaCoda(utente, 7, archivio);
    const { chiama, chiamate } = serverFinto();
    expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 0, rimaste: 0 });
    expect(chiamate).toEqual([]);
  });
});

describe('eliminaSerie: una serie tolta con lo scorrimento', () => {
  const elimina = (ora, voce) => accoda(utente, {
    tipo: 'eliminaSerie', sessione: SESSIONE, dati: { idClient: voce.id }
  }, archivio, alle(ora));

  it('parte dopo la serie, in ordine, come DELETE con la chiave della serie', async () => {
    const prima = serie('08:10');
    elimina('08:11', prima);
    const { chiama, chiamate } = serverFinto();
    expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 2, rimaste: 0 });
    expect(chiamate.map(c => `${c.metodo} ${c.percorso}`)).toEqual([
      'POST /sessioni/7/serie', `DELETE /sessioni/7/serie/${prima.id}`
    ]);
    expect(chiamate[1].body).toBeUndefined();
  });

  it("senza rete resta in coda dopo la serie", async () => {
    const prima = serie('08:10');
    elimina('08:11', prima);
    const chiama = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 0, rimaste: 2 });
    expect(leggiCoda(utente, archivio).map(v => v.tipo)).toEqual(['serie', 'eliminaSerie']);
  });

  it("l'allenamento passato non ha le serie eliminate, e le altre sono rinumerate", () => {
    const uno = serie('08:10', { serieNumero: 1, tipo: 'LAVORO' });
    const drop = serie('08:11', { serieNumero: 1, tipo: 'DROP', pesoEffettivo: 60 });
    const due = serie('08:15', { serieNumero: 2, tipo: 'LAVORO' });
    const tre = serie('08:20', { serieNumero: 3, tipo: 'LAVORO' });
    const via = elimina('08:21', uno);
    // Logged after the deletion: the phone has already given it the next number
    const dopo = serie('08:25', { serieNumero: 3, tipo: 'LAVORO' });
    expect(sessionePassataDa([uno, drop, due, tre, via, dopo]).serie).toEqual([
      { ...due.dati, serieNumero: 1 },
      { ...tre.dati, serieNumero: 2 },
      dopo.dati
    ]);
  });

  it("un'eliminazione di una serie gia' inviata non cambia l'allenamento passato", () => {
    const uno = serie('08:10');
    const voci = [uno, accoda(utente, { tipo: 'eliminaSerie', sessione: SESSIONE, dati: { idClient: 'gia-inviata-1234' } }, archivio)];
    expect(sessionePassataDa(voci).serie).toEqual([uno.dati]);
  });

  it('con tutte le serie eliminate non resta niente da salvare', () => {
    const uno = serie('08:10');
    expect(sessionePassataDa([uno, elimina('08:11', uno)])).toBeNull();
  });
});

describe('esercizioPrevistoId (backup sets in offline queue)', () => {
  it('invia esercizioPrevistoId nella chiamata POST /sessioni/:id/serie', async () => {
    const riserva = serie('08:10', { esercizioId: 20, esercizioPrevistoId: 10, serieNumero: 1 });
    const { chiama, chiamate } = serverFinto();
    expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 1, rimaste: 0 });
    expect(chiamate[0]).toEqual({
      percorso: '/sessioni/7/serie',
      metodo: 'POST',
      body: { ...riserva.dati, esercizioPrevistoId: 10, idClient: riserva.id, registrataIl: riserva.il }
    });
  });

  it('conserva esercizioPrevistoId in sessionePassataDa anche dopo eliminazioni e rinumerazioni', () => {
    const sOrig = serie('08:10', { esercizioId: 10, serieNumero: 1, pesoEffettivo: 80 });
    const sRiserva1 = serie('08:15', { esercizioId: 20, esercizioPrevistoId: 10, serieNumero: 1, pesoEffettivo: 70 });
    const sRiserva2 = serie('08:20', { esercizioId: 20, esercizioPrevistoId: 10, serieNumero: 2, pesoEffettivo: 70 });
    const via1 = accoda(utente, { tipo: 'eliminaSerie', sessione: SESSIONE, dati: { idClient: sRiserva1.id } }, archivio, alle('08:21'));
    const fine = termina('08:30');

    const passata = sessionePassataDa([sOrig, sRiserva1, sRiserva2, via1, fine]);
    expect(passata.serie).toEqual([
      sOrig.dati,
      { ...sRiserva2.dati, serieNumero: 1, esercizioPrevistoId: 10 }
    ]);
  });

  it('conserva pesoEffettivo 0, +15 e -20 in coda e in sessionePassataDa', async () => {
    const sZero = serie('08:10', { esercizioId: 11, serieNumero: 1, pesoEffettivo: 0, repEffettive: 10 });
    const sPiu = serie('08:15', { esercizioId: 11, serieNumero: 2, pesoEffettivo: 15, repEffettive: 6 });
    const sMeno = serie('08:20', { esercizioId: 12, serieNumero: 1, pesoEffettivo: -20, repEffettive: 8 });

    const passata = sessionePassataDa([sZero, sPiu, sMeno, termina('08:30')]);
    expect(passata.serie.map(s => s.pesoEffettivo)).toEqual([0, 15, -20]);

    const { chiama, chiamate } = serverFinto();
    expect(await inviaCoda(utente, { chiama, archivio })).toEqual({ inviate: 4, rimaste: 0 });
    expect(chiamate.slice(0, 3).map(c => c.body.pesoEffettivo)).toEqual([0, 15, -20]);
  });
});
