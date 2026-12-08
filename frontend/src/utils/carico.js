import { formattaPeso } from './formattatori.js';

export const TIPI_CARICO = ['NORMALE', 'CORPO_LIBERO', 'ASSISTITO'];

const estraiTipo = (valore) => (typeof valore === 'string' ? valore : valore?.tipoCarico ?? 'NORMALE');

/** True if the exercise accepts 0 and signed loads (bodyweight / assisted). */
export const supportaCaricoConSegno = (esercizioOrTipo) => {
  const tipo = estraiTipo(esercizioOrTipo);
  return tipo === 'CORPO_LIBERO' || tipo === 'ASSISTITO';
};

/** Determines the UI load mode from a stored weight and exercise type. */
export const modalitaDaPeso = (peso, tipoCarico) => {
  if (peso == null || peso === '' || !Number.isFinite(Number(peso))) {
    return estraiTipo(tipoCarico) === 'ASSISTITO' ? 'assistito' : 'corpo_libero';
  }
  const valore = Number(peso);
  if (valore > 0) return 'aggiunto';
  if (valore < 0) return 'assistito';
  return 'corpo_libero';
};

/** Converts UI mode + positive keypad magnitude into a signed kg load. */
export const pesoDaModalita = (modalita, valoreAssoluto) => {
  if (modalita === 'corpo_libero') return 0;
  if (valoreAssoluto == null || (typeof valoreAssoluto === 'string' && valoreAssoluto.trim() === '')) return null;
  const num = Number(valoreAssoluto);
  if (!Number.isFinite(num)) return null;
  const abs = Math.abs(num);
  if (abs === 0) return 0;
  return modalita === 'assistito' ? -abs : abs;
};

/** Effective kg used for volume calculations (bodyweight + signed delta). */
export const pesoPerVolume = (serie, pesoCorporeoUtente = null) => {
  const peso = Number(serie?.pesoEffettivo) || 0;
  if (!supportaCaricoConSegno(serie?.esercizio)) return Math.max(0, peso);
  return Math.max(0, (pesoCorporeoUtente ?? 0) + peso);
};

/** Human-readable load string: +15 kg, −20 kg, Bodyweight, or 80 kg. */
export const formattaCarico = (peso, tipoCarico, t) => {
  const num = peso == null || peso === '' ? 0 : Number(peso);
  const sicuro = Number.isFinite(num) ? num : 0;
  if (!supportaCaricoConSegno(tipoCarico)) {
    return `${formattaPeso(sicuro)} kg`;
  }
  if (sicuro > 0) return `+${formattaPeso(sicuro)} kg`;
  if (sicuro < 0) return `−${formattaPeso(Math.abs(sicuro))} kg`;
  return t ? t('carico.corpoLibero') : 'Corpo libero';
};

/** Compact axis label for charts (+10 kg, 0 kg, −20 kg). */
export const formattaCaricoAsse = (peso, tipoCarico) => {
  const num = peso == null || peso === '' ? 0 : Number(peso);
  const sicuro = Number.isFinite(num) ? num : 0;
  if (!supportaCaricoConSegno(tipoCarico)) return `${formattaPeso(sicuro)} kg`;
  if (sicuro > 0) return `+${formattaPeso(sicuro)} kg`;
  if (sicuro < 0) return `−${formattaPeso(Math.abs(sicuro))} kg`;
  return '0 kg';
};

/**
 * Chart mode for exercise progression: signed weights count even when negative.
 * A timed exercise (plank) is always in seconds: its weight is only ballast.
 */
export const modoProgressione = (punti = [], tipoCarico = 'NORMALE', aTempo = false) => {
  if (aTempo) return 'secondi';
  const conSegno = supportaCaricoConSegno(tipoCarico);
  if (conSegno ? punti.some(p => p.peso !== 0) : punti.some(p => p.peso > 0)) return 'peso';
  return punti.some(p => p.minuti > 0) ? 'minuti' : 'rip';
};
