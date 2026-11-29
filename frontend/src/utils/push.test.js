import { describe, it, expect } from 'vitest';
import { chiaveInByte, supportoPush, entro, chiudiNotificheRecupero, provaDispositivo } from './push.js';

describe('chiaveInByte', () => {
  it('decodifica il base64url senza padding delle chiavi VAPID', () => {
    // "GymMaster!" in base64url: R3ltTWFzdGVyIQ (without "==")
    expect(Array.from(chiaveInByte('R3ltTWFzdGVyIQ'))).toEqual([...'GymMaster!'].map(c => c.charCodeAt(0)));
    // The characters specific to base64url: - and _ instead of + and /
    expect(Array.from(chiaveInByte('-_8'))).toEqual([0xfb, 0xff]);
  });

  it('una chiave VAPID pubblica vera e\' di 65 byte', () => {
    const chiave = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
    expect(chiaveInByte(chiave)).toHaveLength(65);
  });
});

describe('supportoPush', () => {
  const ambiente = ({ userAgent = 'Mozilla/5.0 (Linux; Android 14)', completo = true, standalone = false } = {}) => ({
    navigator: { userAgent, standalone, ...(completo && { serviceWorker: {} }) },
    ...(completo && { PushManager: {}, Notification: {} }),
    matchMedia: () => ({ matches: standalone })
  });

  it('con service worker, PushManager e Notification le push ci sono', () => {
    expect(supportoPush(ambiente())).toEqual({ supportate: true });
  });

  it('su iPhone nel browser bisogna aggiungere l\'app alla schermata Home', () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)';
    expect(supportoPush(ambiente({ userAgent: iphone, completo: false }))).toEqual({ supportate: false, motivo: 'iphone-da-installare' });
  });

  it('un browser senza push resta senza', () => {
    expect(supportoPush(ambiente({ completo: false }))).toEqual({ supportate: false, motivo: 'browser' });
  });
});

describe('entro', () => {
  it('lascia passare la promessa in tempo', async () => {
    await expect(entro(Promise.resolve(42), 50, 'troppo lenta')).resolves.toBe(42);
  });

  it('oltre il limite rifiuta col messaggio', async () => {
    await expect(entro(new Promise(() => {}), 20, 'troppo lenta')).rejects.toThrow('troppo lenta');
  });
});

describe('chiudiNotificheRecupero', () => {
  const ambiente = (registrazione) => ({ navigator: { serviceWorker: { getRegistration: async () => registrazione } } });

  it('closes the end-of-rest notifications still showing, and only those', async () => {
    const chiuse = [];
    const chiesti = [];
    const notifica = nome => ({ close: () => chiuse.push(nome) });
    await chiudiNotificheRecupero(ambiente({
      getNotifications: async (filtro) => { chiesti.push(filtro); return [notifica('a'), notifica('b')]; }
    }));
    expect(chiesti).toEqual([{ tag: 'recupero' }]);
    expect(chiuse).toEqual(['a', 'b']);
  });

  it('without a service worker or notifications it does nothing, and does not fail', async () => {
    await expect(chiudiNotificheRecupero({ navigator: {} })).resolves.toBeUndefined();
    await expect(chiudiNotificheRecupero(ambiente(undefined))).resolves.toBeUndefined();
    await expect(chiudiNotificheRecupero(ambiente({ getNotifications: async () => { throw new Error('no'); } }))).resolves.toBeUndefined();
  });
});

describe('provaDispositivo', () => {
  const finte = (dati) => {
    const chiamate = [];
    const api = { post: async (percorso, corpo) => { chiamate.push([percorso, corpo]); return { successo: true, dati }; } };
    const iscrizione = { endpoint: 'https://fcm.googleapis.com/fcm/send/questo', tolte: 0, unsubscribe: async () => { iscrizione.tolte++; return true; } };
    return { api, iscrizione, chiamate };
  };

  it('sends this device\'s endpoint and, if it reaches it, keeps the subscription', async () => {
    const { api, iscrizione, chiamate } = finte({ raggiunti: 2, revocate: 0, revocataQuesta: false });
    expect(await provaDispositivo(api, iscrizione)).toEqual({ raggiunti: 2, rifiutata: false });
    expect(chiamate).toEqual([['/notifiche/push/prova', { endpoint: iscrizione.endpoint }]]);
    expect(iscrizione.tolte).toBe(0);
  });

  it('a subscription rejected by the phone is removed from the browser too', async () => {
    const { api, iscrizione } = finte({ raggiunti: 0, revocate: 1, revocataQuesta: true });
    expect(await provaDispositivo(api, iscrizione)).toEqual({ raggiunti: 0, rifiutata: true });
    expect(iscrizione.tolte).toBe(1);
  });

  it('another device\'s rejected subscription is not this one\'s; an older server answers only raggiunti', async () => {
    const { api, iscrizione } = finte({ raggiunti: 1, revocate: 1, revocataQuesta: false });
    expect(await provaDispositivo(api, iscrizione)).toEqual({ raggiunti: 1, rifiutata: false });
    expect(await provaDispositivo(finte({ raggiunti: 0 }).api, iscrizione)).toEqual({ raggiunti: 0, rifiutata: false });
    expect(iscrizione.tolte).toBe(0);
  });

  it('without a subscription in the browser it sends no endpoint', async () => {
    const { api, chiamate } = finte({ raggiunti: 0, revocate: 0, revocataQuesta: false });
    expect(await provaDispositivo(api, null)).toEqual({ raggiunti: 0, rifiutata: false });
    expect(chiamate[0][1]).toBeUndefined();
  });
});
