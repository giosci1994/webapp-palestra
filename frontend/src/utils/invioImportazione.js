// ============================================
// GymMaster — Sending the imported workouts
// One batch at a time, stopping at the first request that fails
// ============================================

/**
 * @param {object[][]} lotti - from dividiInLotti
 * @param {(sedute: object[]) => Promise<{ dati: { risultati: object[] } }>} invia
 * @param {(inviate: number) => void} [onAvanzamento]
 * @returns {Promise<{ importate: number, rifiutate: { chiave: string, errore: string }[], errore: Error | null }>}
 *   `errore` is the failed request's: that batch may have been saved anyway,
 *   so the caller reads the workouts' starts again before retrying
 */
export async function inviaLotti(lotti, invia, onAvanzamento = () => {}) {
  let importate = 0;
  let inviate = 0;
  const rifiutate = [];
  for (const lotto of lotti) {
    try {
      const { dati } = await invia(lotto.map(seduta => {
        const corpo = { ...seduta };
        delete corpo.duplicata;
        return corpo;
      }));
      for (const r of dati.risultati) {
        if (r.importata) importate++;
        else rifiutate.push({ chiave: r.chiave, errore: r.errore });
      }
    } catch (errore) {
      return { importate, rifiutate, errore };
    }
    inviate += lotto.length;
    onAvanzamento(inviate);
  }
  return { importate, rifiutate, errore: null };
}
