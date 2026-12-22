// Rotations: plans done in a fixed order (A, B, C, then A again). The server
// works out the next one (backend/src/services/rotazioni.service.js).

export const SCHEDE_MINIME = 2;
export const SCHEDE_MASSIME = 14;

/** A, B, C… for the position in the rotation */
export const letteraRotazione = indice => String.fromCharCode(65 + indice);

/** The list with the entry at `indice` moved by `direzione` (-1 up, 1 down) */
export function spostaScheda(schede, indice, direzione) {
  const arrivo = indice + direzione;
  if (arrivo < 0 || arrivo >= schede.length) return schede;
  const nuove = [...schede];
  [nuove[indice], nuove[arrivo]] = [nuove[arrivo], nuove[indice]];
  return nuove;
}

/** The plans still to choose from, filtered by the text typed */
export function schedeDaAggiungere(disponibili, scelte, testo = '') {
  const dentro = new Set(scelte.map(s => s.id));
  const cercato = testo.trim().toLowerCase();
  return disponibili.filter(s => !dentro.has(s.id) && s.titolo.toLowerCase().includes(cercato));
}

/** Whether the rotation can be saved: a name and enough plans */
export const rotazioneValida = (nome, schede) =>
  nome.trim().length > 0 && schede.length >= SCHEDE_MINIME && schede.length <= SCHEDE_MASSIME;
