// ============================================
// GymMaster — Rotations: plans done in a fixed order (A, B, C, then A again)
// ============================================
//
// Nothing stores "where we are": the next plan is worked out from the last
// finished workout done with one of the rotation's plans. So a workout added,
// deleted or done late is always counted, and a free workout changes nothing.
// "Skip this one" is the only thing saved: it counts as a workout with that
// plan, done at that moment.
//
// `trainerId` in the options means a personal trainer is acting for a client:
// they reach only the rotations they set up, with the plans they assigned.

import prisma from '../config/database.js';
import { ErroreNonTrovato, ErroreValidazione } from '../utils/errori.js';
import { t } from '../i18n/index.js';

/** A, B, C… for the position in the rotation (at most 14 plans) */
export const letteraRotazione = indice => String.fromCharCode(65 + indice);

/** The plans a user can train with: their own (assigned ones too) and the global ones */
const visibilePer = utenteId => ({ OR: [{ creatoreId: utenteId }, { visibilita: 'GLOBALE' }] });
/** Those a trainer can put in a client's rotation: not the client's private ones */
const assegnabiliDa = (utenteId, trainerId) => ({ OR: [{ creatoreId: utenteId, assegnataDaPTId: trainerId }, { visibilita: 'GLOBALE' }] });
const sceglibili = (utenteId, trainerId) => (trainerId ? assegnabiliDa(utenteId, trainerId) : visibilePer(utenteId));

const doveRotazione = (utenteId, trainerId) => ({ utenteId, ...(trainerId && { creataDaId: trainerId }) });

// A plan that went from global back to personal is no longer the user's to see
const conSchede = utenteId => ({
  creataDa: { select: { id: true, nome: true } },
  schede: {
    where: { scheda: visibilePer(utenteId) },
    orderBy: { ordine: 'asc' },
    select: { scheda: { select: { id: true, titolo: true, _count: { select: { esercizi: true } } } } }
  }
});

/**
 * The plan to do next. A plan with no exercises cannot be trained: it is skipped.
 * @param {{ id: number, esercizi: number }[]} schede - in the rotation's order
 * @param {number|null} ultimaId - the plan done (or skipped) last
 */
export function prossimaScheda(schede, ultimaId) {
  const da = schede.findIndex(s => s.id === ultimaId) + 1; // 0, the first one, if there is none
  for (let i = 0; i < schede.length; i++) {
    const scheda = schede[(da + i) % schede.length];
    if (scheda.esercizi > 0) return scheda;
  }
  return null;
}

/** The plan done or skipped last, among those of the rotation */
async function ultimaFatta(rotazione, ids, adesso, db) {
  const sessione = await db.sessioneAllenamento.findFirst({
    where: { utenteId: rotazione.utenteId, schedaId: { in: ids }, dataFine: { not: null }, dataInizio: { lte: adesso } },
    orderBy: [{ dataFine: 'desc' }, { id: 'desc' }],
    select: { schedaId: true, dataFine: true }
  });
  const saltata = ids.includes(rotazione.saltataSchedaId) ? rotazione.saltataIl : null;
  if (saltata && (!sessione || saltata >= sessione.dataFine)) return rotazione.saltataSchedaId;
  return sessione?.schedaId ?? null;
}

/**
 * What to save when plans leave the rotation: if the one done or skipped last
 * goes, the plan before it takes its place, so the next one stays the same.
 */
async function tieniIlPunto(rotazione, restano, db) {
  const ids = rotazione.schede.map(v => v.scheda.id);
  const adesso = new Date();
  const ultima = await ultimaFatta(rotazione, ids, adesso, db);
  if (ultima === null || restano.includes(ultima)) return {};
  const i = ids.indexOf(ultima);
  const precedente = [...ids.slice(0, i).reverse(), ...ids.slice(i + 1).reverse()].find(id => restano.includes(id));
  return precedente ? { saltataSchedaId: precedente, saltataIl: adesso } : {};
}

/** To call in the transaction that deletes a plan, before deleting it */
export async function togliDalleRotazioni(tx, schedaId) {
  const rotazioni = await tx.rotazione.findMany({ where: { schede: { some: { schedaId } } }, select: { id: true, utenteId: true } });
  for (const { id, utenteId } of rotazioni) {
    const rotazione = await trova(tx, utenteId, id);
    const restano = rotazione.schede.map(v => v.scheda.id).filter(altra => altra !== schedaId);
    const data = await tieniIlPunto(rotazione, restano, tx);
    if (data.saltataSchedaId) await tx.rotazione.update({ where: { id }, data });
  }
}

/**
 * The rotation as the app gets it, with the next plan if it is active.
 * Inside a transaction pass its `db`: asking the pool for a second connection
 * while holding the lock leaves many requests waiting for each other.
 */
async function presenta(rotazione, adesso = new Date(), db = prisma) {
  const schede = rotazione.schede.map(({ scheda: { _count, ...s } }) => ({ ...s, esercizi: _count.esercizi }));
  const prossima = rotazione.attiva && schede.length > 0
    ? prossimaScheda(schede, await ultimaFatta(rotazione, schede.map(s => s.id), adesso, db))
    : null;
  return { id: rotazione.id, nome: rotazione.nome, attiva: rotazione.attiva, creataDa: rotazione.creataDa, schede, prossima };
}

/** The user's rotations, the active one first */
export async function elencoRotazioni(utenteId, { trainerId } = {}) {
  const rotazioni = await prisma.rotazione.findMany({
    where: doveRotazione(utenteId, trainerId),
    include: conSchede(utenteId),
    orderBy: [{ attiva: 'desc' }, { id: 'desc' }]
  });
  return Promise.all(rotazioni.map(r => presenta(r)));
}

/** The active rotation with its next plan, or null */
export async function rotazioneAttiva(utenteId, adesso = new Date()) {
  const rotazione = await prisma.rotazione.findFirst({ where: { utenteId, attiva: true }, include: conSchede(utenteId) });
  return rotazione && presenta(rotazione, adesso);
}

/** The plans to choose from; those without exercises are left out */
export async function schedePerRotazione(utenteId, { trainerId } = {}) {
  const schede = await prisma.schedaAllenamento.findMany({
    where: { ...sceglibili(utenteId, trainerId), esercizi: { some: {} } },
    orderBy: { creatoIl: 'desc' },
    select: { id: true, titolo: true, visibilita: true, _count: { select: { esercizi: true } } }
  });
  return schede.map(({ _count, ...s }) => ({ ...s, esercizi: _count.esercizi }));
}

async function trova(db, utenteId, id, trainerId) {
  const rotazione = await db.rotazione.findFirst({
    where: { id, ...doveRotazione(utenteId, trainerId) }, include: conSchede(utenteId)
  });
  if (!rotazione) throw new ErroreNonTrovato(t('rotazioniService.nonTrovata'));
  return rotazione;
}

/** 404 unless every plan can be chosen, or was already in the rotation */
async function verificaSchede(db, utenteId, ids, trainerId, presenti = []) {
  const nuove = ids.filter(id => !presenti.includes(id));
  const trovate = await db.schedaAllenamento.count({ where: { id: { in: nuove }, ...sceglibili(utenteId, trainerId) } });
  if (trovate !== nuove.length) throw new ErroreNonTrovato(t('rotazioniService.schedaNonDisponibile'));
}

/**
 * One change at a time per user: the lock on their row keeps two requests at
 * the same instant from leaving two active rotations.
 */
const inEsclusiva = (utenteId, azione) => prisma.$transaction(async tx => {
  await tx.$queryRaw`SELECT id FROM utenti WHERE id = ${utenteId} FOR UPDATE`;
  return azione(tx);
});

const spegniAltre = (tx, utenteId, id) => tx.rotazione.updateMany({
  where: { utenteId, attiva: true, id: { not: id } }, data: { attiva: false }
});

const voci = ids => ids.map((schedaId, i) => ({ schedaId, ordine: i + 1 }));

export async function creaRotazione(utenteId, { nome, schede, attiva = true }, { trainerId } = {}) {
  const creata = await inEsclusiva(utenteId, async tx => {
    await verificaSchede(tx, utenteId, schede, trainerId);
    const rotazione = await tx.rotazione.create({
      data: { utenteId, nome, attiva, creataDaId: trainerId ?? null, schede: { create: voci(schede) } },
      include: conSchede(utenteId)
    });
    if (attiva) await spegniAltre(tx, utenteId, rotazione.id);
    return rotazione;
  });
  return presenta(creata);
}

export async function modificaRotazione(utenteId, id, { nome, schede, attiva }, { trainerId } = {}) {
  const { aggiornata, appenaAttivata } = await inEsclusiva(utenteId, async tx => {
    const prima = await trova(tx, utenteId, id, trainerId);
    let punto = {};
    if (schede) {
      await verificaSchede(tx, utenteId, schede, trainerId, prima.schede.map(v => v.scheda.id));
      punto = await tieniIlPunto(prima, schede, tx);
      await tx.rotazioneScheda.deleteMany({ where: { rotazioneId: id } });
    }
    if (attiva) await spegniAltre(tx, utenteId, id);
    const dopo = await tx.rotazione.update({
      where: { id },
      data: { nome, attiva, ...punto, ...(schede && { schede: { create: voci(schede) } }) },
      include: conSchede(utenteId)
    });
    return { aggiornata: dopo, appenaAttivata: dopo.attiva && !prima.attiva };
  });
  return { rotazione: await presenta(aggiornata), appenaAttivata };
}

/**
 * "Skip this one": moves on by one plan. The app sends the plan it shows: if
 * it is no longer the next one (a double tap, another phone) nothing changes.
 */
export async function saltaScheda(utenteId, id, schedaId) {
  const rotazione = await inEsclusiva(utenteId, async tx => {
    const attuale = await trova(tx, utenteId, id);
    if (!attuale.attiva) throw new ErroreValidazione(t('rotazioniService.nonAttiva'));
    const { prossima } = await presenta(attuale, new Date(), tx);
    if (prossima?.id !== schedaId) return attuale;
    return tx.rotazione.update({
      where: { id }, data: { saltataSchedaId: schedaId, saltataIl: new Date() }, include: conSchede(utenteId)
    });
  });
  return presenta(rotazione);
}

export async function eliminaRotazione(utenteId, id, { trainerId } = {}) {
  const { count } = await prisma.rotazione.deleteMany({ where: { id, ...doveRotazione(utenteId, trainerId) } });
  if (count === 0) throw new ErroreNonTrovato(t('rotazioniService.nonTrovata'));
}
