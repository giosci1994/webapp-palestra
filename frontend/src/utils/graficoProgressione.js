// ============================================
// GymMaster — The chart of an exercise's progress: its data
// ============================================

/** The effort switch appears only with at least two sessions that have effort. */
export function puoMostrareSforzo(punti = []) {
  return punti.filter(p => Number.isFinite(p.rpeMedio)).length >= 2;
}

/**
 * The chart's points with the weigh-ins laid over them, in date order: a day
 * with both gets `pesoCorporeo` on its point, a day with only the weigh-in
 * becomes a point of its own (the lines join across it with connectNulls).
 * Weigh-ins outside the chart's first and last day are left out.
 */
export function unisciConPesoCorporeo(punti = [], pesate = []) {
  if (!punti.length) return [];
  const primo = punti[0].data;
  const ultimo = punti[punti.length - 1].data;
  const perGiorno = new Map(punti.map(p => [p.data, { ...p }]));
  for (const { data, peso } of pesate) {
    if (data < primo || data > ultimo || peso == null) continue;
    const punto = perGiorno.get(data);
    if (punto) punto.pesoCorporeo = peso;
    else perGiorno.set(data, { data, pesoCorporeo: peso });
  }
  return [...perGiorno.values()].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
}
