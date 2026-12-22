// ============================================
// GymMaster — Plans: deleting and copying
// ============================================

import prisma from '../config/database.js';
import { chiudiAperta } from './conclusioneSessione.service.js';
import { togliDalleRotazioni } from './rotazioni.service.js';
import { normalizzaGruppi } from '../utils/superset.js';
import { ErroreValidazione } from '../utils/errori.js';
import { t } from '../i18n/index.js';
import { SELEZIONE_CARDIO } from '../utils/macchineCardio.js';
import { eCardio } from './esercizi.service.js';
import { campiRegolaProgressione } from '../utils/regolaProgressione.js';

/** Reusable Prisma include for a plan exercise's ordered backup exercises */
export const INCLUDI_ALTERNATIVE = {
  orderBy: { ordine: 'asc' },
  include: {
    esercizio: {
      select: {
        id: true,
        nome: true,
        nomeIt: true,
        gruppoMuscoloPrimario: true,
        tipoCarico: true,
        attrezzatura: { select: { id: true, nome: true, categoria: true } }
      }
    }
  }
};

/**
 * Validates domain rules for backup exercises attached to plan entries:
 * every backup id must exist, and neither the main exercise nor any backup
 * can be cardio.
 *
 * @param {Array<{ esercizioId: number, alternative?: number[] | null }>} esercizi
 */
export async function verificaAlternativeScheda(esercizi = []) {
  const conAlternative = esercizi.filter(e => e.alternative?.length);
  if (conAlternative.length === 0) return;

  const altIds = [...new Set(conAlternative.flatMap(e => e.alternative))];
  const tuttiIds = [...new Set([...altIds, ...conAlternative.map(e => e.esercizioId)])];
  const righe = await prisma.esercizio.findMany({
    where: { id: { in: tuttiIds } },
    select: { id: true, ...SELEZIONE_CARDIO }
  });
  const mappa = new Map(righe.map(e => [e.id, e]));

  for (const id of altIds) {
    if (!mappa.has(id)) {
      throw new ErroreValidazione(t('schedeService.alternativaNonTrovata', { id }));
    }
  }
  for (const voce of conAlternative) {
    if (eCardio(mappa.get(voce.esercizioId))) {
      throw new ErroreValidazione(t('schedeService.cardioSenzaAlternative'));
    }
    for (const id of voce.alternative) {
      if (eCardio(mappa.get(id))) {
        throw new ErroreValidazione(t('schedeService.alternativaCardio'));
      }
    }
  }
}

/** Nested Prisma create data for an exercise's backup list, keeping order */
export function mappaAlternative(alternative) {
  if (!alternative?.length) return undefined;
  return {
    create: alternative.map((valore, ordine) => ({
      esercizioId: typeof valore === 'number' ? valore : valore.esercizioId,
      ordine
    }))
  };
}

/**
 * Deletes a plan and keeps the workouts done with it: they become free
 * workouts with the plan's name (the database empties their scheda_id, ON
 * DELETE SET NULL). Before, they went with the plan, and with them the
 * history, statistics and records of whoever had trained with it.
 * Its exercises and calendar entries go with it. Workouts still open on it
 * are closed first: the workout page needs the plan. The rotations it is in
 * go on from where they were.
 * @returns {Promise<boolean>} false if the plan does not exist
 */
export async function eliminaScheda(id) {
  const scheda = await prisma.schedaAllenamento.findUnique({ where: { id }, select: { titolo: true } });
  if (!scheda) return false;

  const aperte = await prisma.sessioneAllenamento.findMany({ where: { schedaId: id, dataFine: null }, select: { id: true } });
  for (const aperta of aperte) await chiudiAperta(aperta.id);

  // The time limit is for a global plan, in the rotations of many users
  await prisma.$transaction(async tx => {
    await togliDalleRotazioni(tx, id);
    await tx.sessioneAllenamento.updateMany({ where: { schedaId: id, titolo: null }, data: { titolo: scheda.titolo } });
    await tx.schedaAllenamento.delete({ where: { id } });
  }, { timeout: 30000 });
  return true;
}

/**
 * Plan entries as the client sent them, with `perLato` filled in when it was
 * not sent: on for an exercise the catalogue marks as unilateral, off
 * otherwise. An entry that states it keeps its value.
 */
export async function conPerLatoDiBase(esercizi = []) {
  const senza = esercizi.filter(e => e.perLato === undefined);
  if (senza.length === 0) return esercizi;
  const unilaterali = new Set((await prisma.esercizio.findMany({
    where: { id: { in: [...new Set(senza.map(e => e.esercizioId))] }, laterality: 'Unilateral' },
    select: { id: true }
  })).map(e => e.id));
  return esercizi.map(e => (e.perLato === undefined ? { ...e, perLato: unilaterali.has(e.esercizioId) } : e));
}

/**
 * How an entry is measured (reps or time held), its target time and whether
 * the reps are per side. A timed exercise with no target time gets 30-60
 * seconds, as reps get 8-12; the target time of one by reps is dropped.
 */
export function campiMisura(e) {
  const aTempo = e.misura === 'TEMPO';
  return {
    misura: aTempo ? 'TEMPO' : 'RIPETIZIONI',
    secondiTarget: aTempo ? (e.secondiTarget !== undefined ? e.secondiTarget?.trim() || null : '30-60') : null,
    perLato: !!e.perLato
  };
}

// Maps an exercise entry (from the client) to EsercizioScheda data, keeping
// the cardio fields (duration/speed/incline/resistance/distance + warm-up),
// the superset group (already passed through normalizzaGruppi) and backups.
export function mappaEsercizioScheda(e, ordine) {
  const alternative = mappaAlternative(e.alternative);
  return {
    esercizioId: e.esercizioId,
    serieTarget: e.serieTarget != null ? e.serieTarget : 3,
    // A timed exercise has seconds, not reps
    repTarget: e.repTarget !== undefined ? e.repTarget : (e.misura === 'TEMPO' ? null : '8-12'),
    ...campiMisura(e),
    ...campiRegolaProgressione(e),
    recuperoSecondi: e.recuperoSecondi != null ? e.recuperoSecondi : 90,
    rpeTarget: e.rpeTarget != null ? e.rpeTarget : null,
    ordineEsecuzione: ordine,
    gruppo: e.gruppo ?? null,
    note: e.note?.trim() || null,
    riscaldamento: !!e.riscaldamento,
    durataMinuti: e.durataMinuti != null ? e.durataMinuti : null,
    velocitaKmh: e.velocitaKmh != null ? e.velocitaKmh : null,
    inclinazione: e.inclinazione != null ? e.inclinazione : null,
    livelloResistenza: e.livelloResistenza != null ? e.livelloResistenza : null,
    distanzaKm: e.distanzaKm != null ? e.distanzaKm : null,
    ...(alternative ? { alternative } : {})
  };
}

/**
 * The exercises of an existing plan as create data for a copy: same order
 * (renumbered from 1), superset groups, notes, warm-up, cardio targets and
 * backup exercises. Used both when a user clones a plan and when a trainer
 * assigns one to a client, so the two copies cannot drift apart again (the
 * assigned copy used to lose the notes and the cardio fields).
 */
export function copiaEserciziScheda(esercizi) {
  const ordinati = [...esercizi].sort((a, b) => a.ordineEsecuzione - b.ordineEsecuzione);
  return normalizzaGruppi(ordinati).map((e, i) => mappaEsercizioScheda({
    ...e,
    alternative: e.alternative
      ? [...e.alternative]
          .sort((a, b) => (a.ordine ?? 0) - (b.ordine ?? 0))
          .map(a => (typeof a === 'number' ? a : a.esercizioId))
      : undefined
  }, i + 1));
}
