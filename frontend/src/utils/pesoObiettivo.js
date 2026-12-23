// ============================================
// GymMaster — Weight goal
// The real pace of the last 4 weeks against the chosen one, and when the goal
// is reached at that pace. Pure functions.
// ============================================

import { numeroValido, ultimiDueValori } from './misurazioni.js';

const GIORNO = 24 * 60 * 60 * 1000;

/** Same limits as the server (utenti.schema.js) */
export const PESO_OBIETTIVO_KG = { min: 30, max: 300 };
/** The fastest pace, in kg per week, when losing (-1) and when gaining (1) */
export const RITMO_MASSIMO_KG = { '-1': 1.5, 1: 1 };

/** The days the real pace is worked out on */
export const FINESTRA_GIORNI = 28;
/** With weigh-ins closer than this the pace would be water and meals */
const DISTANZA_MINIMA_GIORNI = 7;
/** Under this pace (kg per week) the weight is steady */
const RITMO_FERMO = 0.05;
/** Closer than this the goal is reached: scales do not agree on less */
const TOLLERANZA_KG = 0.1;
/** Past this a date would mean nothing */
const STIMA_MASSIMA_GIORNI = 730;

const arrotonda = (n, decimali) => {
  const r = Number(n.toFixed(decimali));
  return r === 0 ? 0 : r;
};

/** Which way the goal is: -1 to lose, 1 to gain, 0 if the weight is already that */
export const versoObiettivo = (attuale, obiettivo) => Math.sign(arrotonda(obiettivo - attuale, 2));

/**
 * The real pace in kg per week: the slope of the line that fits best the
 * weigh-ins of the last 4 weeks, so one odd day does not decide it. null with
 * fewer than two, or all within a week.
 */
export function ritmoReale(lista, adesso = Date.now()) {
  const punti = (Array.isArray(lista) ? lista : [])
    .map(m => ({ giorno: (new Date(m?.data).getTime() - adesso) / GIORNO, peso: numeroValido(m?.peso) }))
    .filter(p => p.peso != null && p.giorno >= -FINESTRA_GIORNI && p.giorno <= 1);
  if (punti.length < 2) return null;
  const giorni = punti.map(p => p.giorno);
  if (Math.max(...giorni) - Math.min(...giorni) < DISTANZA_MINIMA_GIORNI) return null;

  const media = valori => valori.reduce((s, v) => s + v, 0) / valori.length;
  const [giornoMedio, pesoMedio] = [media(giorni), media(punti.map(p => p.peso))];
  const alGiorno = punti.reduce((s, p) => s + (p.giorno - giornoMedio) * (p.peso - pesoMedio), 0)
    / punti.reduce((s, p) => s + (p.giorno - giornoMedio) ** 2, 0);
  return arrotonda(alGiorno * 7, 2);
}

/**
 * How it is going towards the goal.
 * @param {object} p
 * @param {object[]} p.lista - the measurements
 * @param {number|null} p.obiettivo - the weight goal, kg
 * @param {number|null} [p.scelto] - the chosen pace, kg per week (negative to lose)
 * @returns {{ attuale: number|null, mancano: number|null, ritmo: number|null, arrivo: Date|null,
 *   esito: 'senzaPeso'|'raggiunto'|'pochiDati'|'fermo'|'versoSbagliato'|'lontano'|'arrivo' }}
 *   mancano: the kg to go, with their sign; arrivo: only with esito 'arrivo'
 */
export function situazioneObiettivo({ lista, obiettivo, scelto = null, adesso = Date.now() }) {
  const { attuale, data } = ultimiDueValori(lista, 'peso');
  const ritmo = ritmoReale(lista, adesso);
  const base = { attuale, mancano: null, ritmo, arrivo: null };
  if (attuale == null) return { ...base, esito: 'senzaPeso' };

  const mancano = arrotonda(obiettivo - attuale, 2);
  // Someone losing weight who is now under the goal has reached it, not to gain back
  // Without a chosen pace: the recent weigh-ins went from one side of the goal to the other
  const superato = scelto
    ? mancano * scelto <= 0
    : (lista ?? []).some(m => {
      const peso = numeroValido(m?.peso);
      return peso != null && new Date(m.data).getTime() >= adesso - FINESTRA_GIORNI * GIORNO && (obiettivo - peso) * mancano < 0;
    });
  if (superato || Math.abs(mancano) <= TOLLERANZA_KG) return { ...base, mancano, esito: 'raggiunto' };
  if (ritmo == null) return { ...base, mancano, esito: 'pochiDati' };
  if (Math.abs(ritmo) < RITMO_FERMO) return { ...base, mancano, esito: 'fermo' };
  if (ritmo * mancano < 0) return { ...base, mancano, esito: 'versoSbagliato' };

  const giorni = (mancano / ritmo) * 7;
  if (giorni > STIMA_MASSIMA_GIORNI) return { ...base, mancano, esito: 'lontano' };
  const arrivo = new Date(Math.max(new Date(data).getTime() + giorni * GIORNO, adesso));
  return { ...base, mancano, arrivo, esito: 'arrivo' };
}

/**
 * Which way the goal typed in the form is. The saved goal keeps the way it was
 * chosen for: someone losing weight who is now under it did not ask to gain.
 * @param {{ obiettivo: number|null, scelto: number|null }} [salvato]
 */
export function versoModulo(peso, attuale, salvato) {
  const nuovo = numeroValido(peso);
  if (nuovo == null || attuale == null) return 0;
  return salvato?.scelto && salvato.obiettivo === nuovo ? Math.sign(salvato.scelto) : versoObiettivo(attuale, nuovo);
}

/**
 * The goal form's values, ready for the server. The pace is typed without a
 * sign: which way it goes depends on the weight now.
 * @returns {{ dati?: { pesoObiettivoKg: number, ritmoSettimanaleKg: number|null }, errore?: 'peso'|'ritmo', massimo?: number }}
 */
export function leggiModuloObiettivo({ peso, ritmo }, attuale, salvato) {
  const pesoObiettivoKg = numeroValido(peso);
  if (pesoObiettivoKg == null || pesoObiettivoKg < PESO_OBIETTIVO_KG.min || pesoObiettivoKg > PESO_OBIETTIVO_KG.max) {
    return { errore: 'peso' };
  }
  const verso = versoModulo(peso, attuale, salvato);
  const passo = numeroValido(ritmo);
  if (!verso || passo == null || passo === 0) return { dati: { pesoObiettivoKg, ritmoSettimanaleKg: null } };
  const massimo = RITMO_MASSIMO_KG[verso];
  if (passo < 0 || passo > massimo) return { errore: 'ritmo', massimo };
  return { dati: { pesoObiettivoKg, ritmoSettimanaleKg: verso * passo } };
}
