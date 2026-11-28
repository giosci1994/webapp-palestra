import { describe, it, expect, vi } from 'vitest';
import { puoSuonare, attivaAudio, sceltaSegnale, avvisoPerRecupero, alPrimoGesto, mostraNotificaFine, EVENTI_GESTO } from './segnaleFine.js';

/** An AudioContext stand-in: resume() starts it only if `permesso` */
function contestoFinto(state, { permesso = false } = {}) {
  const contesto = {
    state,
    resume: vi.fn(() => {
      if (!permesso) return new Promise(() => {}); // outside a gesture: never settles
      contesto.state = 'running';
      return Promise.resolve();
    })
  };
  return contesto;
}

describe('can the end-of-rest beep play?', () => {
  it('only with a running audio context', () => {
    expect(puoSuonare(null)).toBe(false);
    expect(puoSuonare(contestoFinto('suspended'))).toBe(false);
    expect(puoSuonare(contestoFinto('running'))).toBe(true);
  });

  it('no context (the page was reloaded): no beep', async () => {
    expect(await attivaAudio(null)).toBe(false);
  });

  it('a running context plays without being resumed', async () => {
    const contesto = contestoFinto('running');
    expect(await attivaAudio(contesto)).toBe(true);
    expect(contesto.resume).not.toHaveBeenCalled();
  });

  it('a suspended one is resumed when the browser allows it', async () => {
    expect(await attivaAudio(contestoFinto('suspended', { permesso: true }))).toBe(true);
  });

  it('without a gesture resume() never settles: it gives up after the wait', async () => {
    const contesto = contestoFinto('suspended');
    expect(await attivaAudio(contesto, 10)).toBe(false);
    expect(contesto.resume).toHaveBeenCalledOnce();
  });

  it('a closed one is not resumed', async () => {
    const contesto = contestoFinto('closed');
    expect(await attivaAudio(contesto)).toBe(false);
    expect(contesto.resume).not.toHaveBeenCalled();
  });
});

describe('how the end of the rest is told', () => {
  it('the beep when it can play', () => {
    expect(sceltaSegnale({ suona: true, permesso: 'granted' })).toBe('suono');
  });

  it('without the beep: the notification if allowed, otherwise the notice on screen', () => {
    expect(sceltaSegnale({ suona: false, permesso: 'granted' })).toBe('notifica');
    expect(sceltaSegnale({ suona: false, permesso: 'default' })).toBe('visivo');
    expect(sceltaSegnale({ suona: false, permesso: 'denied' })).toBe('visivo');
    expect(sceltaSegnale({ suona: false })).toBe('visivo');
  });
});

describe('the notice for one kind of rest', () => {
  it('a pause inside a round: no system notification (it has no push either), only the notice in the app', () => {
    expect(avvisoPerRecupero('notifica', 'pausa')).toBe('visivo');
    expect(avvisoPerRecupero('visivo', 'pausa')).toBe('visivo');
  });

  it('the rest after a round or a plain rest: the notification when allowed', () => {
    expect(avvisoPerRecupero('notifica', 'giro')).toBe('notifica');
    expect(avvisoPerRecupero('notifica', null)).toBe('notifica');
    expect(avvisoPerRecupero('notifica')).toBe('notifica');
    expect(avvisoPerRecupero('visivo', null)).toBe('visivo');
  });
});

describe('the audio prepared at the first gesture', () => {
  const tocca = (bersaglio, tipo = 'pointerup') => bersaglio.dispatchEvent(new Event(tipo));
  const attendi = () => new Promise(risolvi => setTimeout(risolvi, 0));

  it('once: after the audio is ready the next gestures do nothing', async () => {
    const bersaglio = new EventTarget();
    const prepara = vi.fn(() => Promise.resolve(true));
    alPrimoGesto(bersaglio, prepara);
    tocca(bersaglio);
    await attendi();
    tocca(bersaglio);
    tocca(bersaglio, 'keydown');
    await attendi();
    expect(prepara).toHaveBeenCalledOnce();
  });

  it('listens to every event that may start audio', async () => {
    for (const tipo of EVENTI_GESTO) {
      const bersaglio = new EventTarget();
      const prepara = vi.fn(() => true);
      alPrimoGesto(bersaglio, prepara);
      tocca(bersaglio, tipo);
      await attendi();
      expect(prepara).toHaveBeenCalledOnce();
    }
  });

  it('a gesture that could not start it (touch down) leaves it listening for the next', async () => {
    const bersaglio = new EventTarget();
    const prepara = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    alPrimoGesto(bersaglio, prepara);
    tocca(bersaglio, 'pointerdown');
    await attendi();
    tocca(bersaglio, 'pointerup');
    await attendi();
    tocca(bersaglio);
    await attendi();
    expect(prepara).toHaveBeenCalledTimes(2);
  });

  it('an error while preparing does not stop the next gestures', async () => {
    const bersaglio = new EventTarget();
    const prepara = vi.fn().mockRejectedValueOnce(new Error('no audio')).mockResolvedValue(true);
    alPrimoGesto(bersaglio, prepara);
    tocca(bersaglio);
    await attendi();
    tocca(bersaglio);
    await attendi();
    expect(prepara).toHaveBeenCalledTimes(2);
  });

  it('the cleanup removes every listener', async () => {
    const bersaglio = new EventTarget();
    const togli = vi.spyOn(bersaglio, 'removeEventListener');
    const prepara = vi.fn(() => true);
    const smetti = alPrimoGesto(bersaglio, prepara);
    smetti();
    smetti();
    expect(togli).toHaveBeenCalledTimes(EVENTI_GESTO.length);
    for (const tipo of EVENTI_GESTO) tocca(bersaglio, tipo);
    await attendi();
    expect(prepara).not.toHaveBeenCalled();
  });
});

describe('the end-of-rest notification shown by the page', () => {
  const contenuto = { titolo: '⏱️ Rest over', messaggio: 'Your turn: the next set', percorso: '/allenamento/7' };
  const ambiente = (permission, registrazione) => ({
    Notification: { permission },
    navigator: { serviceWorker: { getRegistration: () => Promise.resolve(registrazione) } }
  });

  it('with the permission: the same tag and icon as the push, so the push replaces it', async () => {
    const registrazione = { showNotification: vi.fn(() => Promise.resolve()) };
    expect(await mostraNotificaFine(contenuto, ambiente('granted', registrazione))).toBe(true);
    expect(registrazione.showNotification).toHaveBeenCalledWith('⏱️ Rest over', expect.objectContaining({
      body: 'Your turn: the next set',
      icon: '/icons/icon-192.png',
      tag: 'recupero',
      renotify: true,
      data: { percorso: '/allenamento/7' }
    }));
  });

  it('without the permission it shows nothing', async () => {
    const registrazione = { showNotification: vi.fn() };
    expect(await mostraNotificaFine(contenuto, ambiente('default', registrazione))).toBe(false);
    expect(registrazione.showNotification).not.toHaveBeenCalled();
  });

  it('without a service worker, or if showing fails: false, so the notice on screen takes over', async () => {
    expect(await mostraNotificaFine(contenuto, ambiente('granted', undefined))).toBe(false);
    const rotta = { showNotification: vi.fn(() => Promise.reject(new Error('no'))) };
    expect(await mostraNotificaFine(contenuto, ambiente('granted', rotta))).toBe(false);
    expect(await mostraNotificaFine(contenuto, {})).toBe(false);
  });
});
