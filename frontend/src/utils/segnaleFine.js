// ============================================
// GymMaster — The end-of-rest signal when the audio cannot play
// ============================================
//
// On Android the browser may close the page while the app is in the
// background and reload it when the user comes back: the rest carries on
// from the phone's storage (utils/recupero.js), but the AudioContext that the
// tap on "Serie completata" had prepared is gone, and a new one cannot start
// without a user gesture. With the app in front the service worker does not
// show the end-of-rest push either (public/sw-push.js): the rest ended in
// silence. So the audio is prepared again at the user's first gesture, and if
// at the end it still cannot play, the page shows the notification itself
// (same tag as the push: one replaces the other) or, without permission, a
// notice on screen.

/** How long to wait for AudioContext.resume(): without a gesture it never settles */
export const ATTESA_AUDIO_MS = 300;

/**
 * The events that may start audio: per the HTML spec a touch "activates"
 * the page only on pointerup/touchend, a mouse on pointerdown, a key on keydown.
 */
export const EVENTI_GESTO = ['pointerdown', 'pointerup', 'touchend', 'keydown'];

/** Whether the beep can play now */
export function puoSuonare(contesto) {
  return contesto?.state === 'running';
}

/**
 * Tries to get the audio running: true if it plays. A suspended context is
 * resumed, waiting at most `attesaMs` (outside a gesture the promise stays
 * pending, so it cannot be awaited alone).
 */
export async function attivaAudio(contesto, attesaMs = ATTESA_AUDIO_MS) {
  if (!contesto) return false;
  if (puoSuonare(contesto)) return true;
  if (contesto.state === 'closed') return false;
  try {
    let timer;
    await Promise.race([
      contesto.resume(),
      new Promise(risolvi => { timer = setTimeout(risolvi, attesaMs); })
    ]).finally(() => clearTimeout(timer));
  } catch {
    // Not allowed: the state says so
  }
  return puoSuonare(contesto);
}

/**
 * How to tell the user the rest is over: the beep, or, if it cannot play,
 * a local notification (only with the permission) or a notice in the app.
 * @param {{ suona: boolean, permesso?: string }} stato - permesso: Notification.permission
 * @returns {'suono' | 'notifica' | 'visivo'}
 */
export function sceltaSegnale({ suona, permesso }) {
  if (suona) return 'suono';
  return permesso === 'granted' ? 'notifica' : 'visivo';
}

/**
 * The same choice for one rest: a pause between two members of a round has
 * no end-of-rest push (short, and you are moving to the next machine), so
 * the page shows no system notification for it either, only the notice in
 * the app.
 * @param {'notifica' | 'visivo'} modo - from sceltaSegnale
 * @param {'giro' | 'pausa' | null} [tipo] - the rest's kind (utils/recupero.js)
 * @returns {'notifica' | 'visivo'}
 */
export function avvisoPerRecupero(modo, tipo) {
  return modo === 'notifica' && tipo !== 'pausa' ? 'notifica' : 'visivo';
}

/**
 * Calls `prepara` at the user's gestures on `bersaglio` until it answers
 * true (the audio is running), then stops listening. Listening in the
 * capture phase, so a component that stops the event does not hide it.
 * @param {EventTarget} bersaglio
 * @param {() => boolean | Promise<boolean>} prepara
 * @returns {() => void} stops listening
 */
export function alPrimoGesto(bersaglio, prepara) {
  let finito = false;
  const smetti = () => {
    if (finito) return;
    finito = true;
    for (const evento of EVENTI_GESTO) bersaglio.removeEventListener(evento, gestisci, true);
  };
  async function gestisci() {
    if (finito) return;
    const pronto = await Promise.resolve().then(prepara).catch(() => false);
    if (pronto) smetti();
  }
  for (const evento of EVENTI_GESTO) bersaglio.addEventListener(evento, gestisci, { capture: true, passive: true });
  return smetti;
}

/**
 * The end-of-rest notification shown by the page: the same title, text,
 * icon and tag as the push (backend push.service.js, public/sw-push.js), so
 * if the push arrives too it replaces this one instead of adding another.
 * @param {{ titolo: string, messaggio: string, percorso: string }} contenuto
 * @returns {Promise<boolean>} true if shown
 */
export async function mostraNotificaFine(contenuto, ambiente = globalThis) {
  try {
    if (ambiente.Notification?.permission !== 'granted') return false;
    const registrazione = await ambiente.navigator?.serviceWorker?.getRegistration?.();
    if (!registrazione?.showNotification) return false;
    await registrazione.showNotification(contenuto.titolo, {
      body: contenuto.messaggio,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: 'recupero',
      renotify: true,
      vibrate: [200, 100, 200],
      data: { percorso: contenuto.percorso }
    });
    return true;
  } catch {
    return false;
  }
}
