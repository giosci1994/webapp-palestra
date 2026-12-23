// ============================================
// GymMaster — Data export
// Full copy of a user's data
// ============================================
//
// The right of access and the right to data portability (GDPR, art. 15 and
// 20) that the privacy policy promises: everything GymMaster keeps about a
// person, in a JSON file that any program can read.
//
// Two rules:
// - no secrets: password hash, session, verification and reset tokens,
//   Telegram link code;
// - of other users, only the name. Chats also contain the messages received,
//   because half a conversation is useless, but the other people's email and
//   profile are their data.
//
// For models without secrets every field is exported, so a column added
// tomorrow gets into the file on its own. The profile instead is listed field
// by field (CAMPI_PROFILO / CAMPI_RISERVATI), and a test checks that every
// column of Utente is in one of the two lists.

import prisma from '../config/database.js';
import { giornoLocale } from '../utils/date.js';
import { moduliSpentiAllineati } from '../utils/moduli.js';
import { t } from '../i18n/index.js';

// Changes when the file's structure changes
const VERSIONE_FORMATO = 1;

/** The Utente columns that go into the file */
export const CAMPI_PROFILO = [
  'id', 'email', 'nome', 'ruolo', 'stato', 'dataRegistrazione', 'emailVerificata', 'ultimoAccesso',
  'immagineProfilo', 'dataNascita', 'pesoKg', 'altezzaCm', 'genere', 'bio', 'obiettivoFitness', 'pesoObiettivoKg', 'ritmoSettimanaleKg',
  'preferenzeVisibilita', 'lingua', 'tema', 'scalaSforzo', 'linguaApp', 'fusoOrario', 'profiloCompletato', 'gamificationAttiva', 'moduliSpenti', 'puntiEsperienza',
  'ruoloRichiesto', 'accettazioneToS', 'accettazionePrivacy', 'consensoCookie', 'chatRetentionGiorni',
  'specializzazioni', 'anniEsperienza', 'certificazioni', 'contattoPubblico', 'tariffaIndicativa',
  'dataResetStatistiche', 'dataResetGamification'
];

/** The Utente columns left out, and why */
export const CAMPI_RISERVATI = {
  passwordHash: 'secret',
  tokenVerificaEmail: 'secret',
  tokenVerificaScadenza: 'only used by the verification token',
  tokenResetPassword: 'secret',
  tokenResetScadenza: 'only used by the reset token',
  palestraId: "replaced by the gym's data"
};

// Profile fields saved as JSON text: in the file they become objects again
const CAMPI_JSON = ['preferenzeVisibilita', 'consensoCookie', 'specializzazioni', 'moduliSpenti'];

// How an exercise appears everywhere in the file
const ESERCIZIO = { select: { nome: true, nomeIt: true, gruppoMuscoloPrimario: true, tipoCarico: true } };
// Another user appears only by name
const SOLO_NOME = { select: { nome: true } };

function leggiJson(testo) {
  if (testo == null) return null;
  try { return JSON.parse(testo); } catch { return testo; }
}

const nomeDi = utente => utente?.nome ?? null;

// Shared fitness data queries (plans, workouts, records, measurements,
// schedule, favourites, barbells, rotations) used by both the full GDPR export and the
// read-only fitness endpoint.
async function caricaDatiFitness(utenteId) {
  const doveUtente = { where: { utenteId } };
  const [
    schede, sessioni, recordPersonali, misurazioni, pianificazione, preferiti, schedePreferite, bilancieri, rotazioni
  ] = await Promise.all([
    // The user's own plans (PT-assigned ones included, they belong to the
    // client) and the global plans they actually use: trained, scheduled,
    // saved as favourite or in a rotation. Not the whole global catalogue.
    prisma.schedaAllenamento.findMany({
      where: {
        OR: [
          { creatoreId: utenteId },
          { sessioni: { some: { utenteId } } },
          { pianificazioni: { some: { utenteId } } },
          { preferitaDa: { some: { utenteId } } },
          { rotazioni: { some: { rotazione: { utenteId } } } }
        ]
      },
      orderBy: { creatoIl: 'asc' },
      include: {
        creatore: SOLO_NOME,
        assegnataDaPT: SOLO_NOME,
        esercizi: {
          orderBy: { ordineEsecuzione: 'asc' },
          include: {
            esercizio: ESERCIZIO,
            alternative: { orderBy: { ordine: 'asc' }, include: { esercizio: ESERCIZIO } }
          }
        }
      }
    }),
    prisma.sessioneAllenamento.findMany({
      ...doveUtente,
      orderBy: { dataInizio: 'asc' },
      include: {
        scheda: { select: { titolo: true } },
        logSerie: {
          orderBy: [{ esercizioId: 'asc' }, { serieNumero: 'asc' }],
          include: { esercizio: ESERCIZIO, esercizioPrevisto: ESERCIZIO }
        },
        commentoPT: { include: { autore: SOLO_NOME } }
      }
    }),
    prisma.recordPersonale.findMany({ ...doveUtente, orderBy: { dataRecord: 'asc' }, include: { esercizio: ESERCIZIO } }),
    prisma.misurazioneCorporea.findMany({ ...doveUtente, orderBy: { data: 'asc' } }),
    prisma.allenamentoPianificato.findMany({
      ...doveUtente,
      orderBy: { data: 'asc' },
      include: { scheda: { select: { titolo: true } }, creatoDa: SOLO_NOME }
    }),
    prisma.esercizioPreferito.findMany({
      where: { utenteId },
      orderBy: { creatoIl: 'asc' },
      select: { creatoIl: true, esercizio: ESERCIZIO }
    }),
    prisma.schedaPreferita.findMany({
      where: { utenteId },
      orderBy: { creatoIl: 'asc' },
      select: { creatoIl: true, scheda: { select: { id: true, titolo: true } } }
    }),
    prisma.bilanciereEsercizio.findMany({
      where: { utenteId },
      orderBy: { esercizioId: 'asc' },
      select: { tipo: true, peso: true, aggiornatoIl: true, esercizio: ESERCIZIO }
    }),
    prisma.rotazione.findMany({
      ...doveUtente,
      orderBy: { id: 'asc' },
      include: {
        creataDa: SOLO_NOME,
        schede: { orderBy: { ordine: 'asc' }, select: { scheda: { select: { id: true, titolo: true } } } }
      }
    })
  ]);

  return {
    schede: schede.map(({ creatore, assegnataDaPT, ...scheda }) => ({
      ...scheda, creataDa: nomeDi(creatore), assegnataDa: nomeDi(assegnataDaPT)
    })),
    allenamenti: sessioni.map(({ scheda, logSerie, ...sessione }) => ({
      ...sessione, scheda: scheda?.titolo ?? null, serie: logSerie
    })),
    recordPersonali,
    misurazioni,
    pianificazione: pianificazione.map(({ scheda, creatoDa, ...voce }) => ({
      ...voce, scheda: scheda.titolo, programmatoDa: nomeDi(creatoDa)
    })),
    eserciziPreferiti: preferiti.map(({ esercizio, creatoIl }) => ({ ...esercizio, aggiuntoIl: creatoIl })),
    schedePreferite: schedePreferite.map(({ scheda, creatoIl }) => ({ ...scheda, aggiuntaIl: creatoIl })),
    bilancieri,
    rotazioni: rotazioni.map(({ creataDa, schede: voci, ...rotazione }) => ({
      ...rotazione, creataDa: nomeDi(creataDa), schede: voci.map(v => v.scheda)
    }))
  };
}

/** Fitness data only, for the read-only API endpoint (no email, chat, AI, devices or PT client data) */
export async function esportaDatiAllenamento(utenteId) {
  const [profilo, datiFitness] = await Promise.all([
    prisma.utente.findUnique({
      where: { id: utenteId },
      select: {
        id: true,
        nome: true,
        pesoKg: true,
        altezzaCm: true,
        genere: true,
        dataNascita: true,
        obiettivoFitness: true,
        scalaSforzo: true,
        lingua: true,
        fusoOrario: true,
        puntiEsperienza: true,
        palestra: { select: { nomeCatena: true, citta: true, indirizzo: true, nazione: true } }
      }
    }),
    caricaDatiFitness(utenteId)
  ]);

  return {
    formato: 'gymmaster-dati-allenamento',
    versioneFormato: VERSIONE_FORMATO,
    esportatoIl: new Date().toISOString(),
    profilo,
    ...datiFitness
  };
}

/** All of the user's data, ready for JSON.stringify */
export async function esportaDatiUtente(utenteId) {
  const doveUtente = { where: { utenteId } };

  const [
    datiFitness, utente, notifiche,
    partecipazioni, conversazioniAI, suggerimenti, richiesteInviate, richiesteRicevute,
    iscrizioni, appuntamentiCliente, annunciRicevuti,
    clienti, appuntamentiTrainer, annunciPubblicati, schedeAssegnate, commentiScritti, dispositivi, passkey, tokenPersonali, notifichePush,
    segnalazioniAffluenza, fotoProgressi
  ] = await Promise.all([
    caricaDatiFitness(utenteId),
    prisma.utente.findUnique({
      where: { id: utenteId },
      select: {
        ...Object.fromEntries(CAMPI_PROFILO.map(campo => [campo, true])),
        palestra: { select: { nomeCatena: true, citta: true, indirizzo: true, nazione: true } },
        collegamentoTelegram: { select: { telegramChatId: true, collegatoIl: true } }
      }
    }),
    prisma.allenamentoNotifica.findMany({ ...doveUtente, orderBy: { creatoIl: 'asc' } }),
    prisma.partecipanteChat.findMany({
      ...doveUtente,
      include: {
        conversazione: {
          include: {
            partecipanti: { include: { utente: SOLO_NOME } },
            messaggi: { orderBy: { inviatoIl: 'asc' }, include: { mittente: SOLO_NOME } }
          }
        }
      }
    }),
    prisma.conversazioneAI.findMany({
      ...doveUtente,
      orderBy: { creatoIl: 'asc' },
      include: { messaggi: { orderBy: { inviatoIl: 'asc' } } }
    }),
    prisma.suggerimentoEsercizio.findMany({ ...doveUtente, orderBy: { creatoIl: 'asc' }, include: { esercizio: ESERCIZIO } }),
    prisma.richiestaContatto.findMany({ where: { mittenteId: utenteId }, include: { destinatario: SOLO_NOME } }),
    prisma.richiestaContatto.findMany({ where: { destinatarioId: utenteId }, include: { mittente: SOLO_NOME } }),
    // The personal trainer's notes on the client are the trainer's own: they go in the trainer's file, not here
    prisma.iscrizionePT.findMany({ ...doveUtente, omit: { notePT: true }, include: { trainer: SOLO_NOME } }),
    prisma.appuntamentoPT.findMany({ where: { clienteId: utenteId }, orderBy: { dataOra: 'asc' }, include: { trainer: SOLO_NOME } }),
    prisma.annuncioPT.findMany({ where: { destinatarioId: utenteId }, orderBy: { creatoIl: 'asc' }, include: { trainer: SOLO_NOME } }),
    prisma.iscrizionePT.findMany({ where: { trainerId: utenteId }, include: { utente: SOLO_NOME } }),
    prisma.appuntamentoPT.findMany({ where: { trainerId: utenteId }, orderBy: { dataOra: 'asc' }, include: { cliente: SOLO_NOME } }),
    prisma.annuncioPT.findMany({ where: { trainerId: utenteId }, orderBy: { creatoIl: 'asc' }, include: { destinatario: SOLO_NOME } }),
    prisma.schedaAllenamento.findMany({
      where: { assegnataDaPTId: utenteId },
      orderBy: { creatoIl: 'asc' },
      select: { id: true, titolo: true, creatoIl: true, creatore: SOLO_NOME }
    }),
    // The trainer's comments on the clients' workouts are the trainer's own
    prisma.commentoPT.findMany({
      where: { autoreId: utenteId },
      orderBy: { aggiornatoIl: 'asc' },
      include: { sessione: { select: { dataInizio: true, utente: SOLO_NOME } } }
    }),
    // The open sessions, without the tokens: only where from and when
    prisma.refreshToken.findMany({
      where: { utenteId, revocato: false },
      orderBy: { iniziataIl: 'asc' },
      select: { dispositivo: true, iniziataIl: true, creato: true, scadenza: true }
    }),
    // The passkeys, without keys: only name and dates
    prisma.passkey.findMany({
      where: { utenteId },
      orderBy: { creataIl: 'asc' },
      select: { nome: true, sincronizzata: true, creataIl: true, ultimoUso: true }
    }),
    // Personal read-only API tokens, without fingerprint: only metadata
    prisma.tokenPersonale.findMany({
      where: { utenteId },
      orderBy: { creatoIl: 'asc' },
      select: { nome: true, prefisso: true, creatoIl: true, ultimoUso: true }
    }),
    // The devices that receive push notifications, without the subscription (endpoint and keys)
    prisma.iscrizionePush.findMany({
      where: { utenteId },
      orderBy: { creataIl: 'asc' },
      select: { dispositivo: true, creataIl: true }
    }),
    // How busy the gym was, as this user said during their workouts
    prisma.segnalazioneAffluenza.findMany({
      where: { utenteId },
      orderBy: { istante: 'asc' },
      include: { palestra: { select: { nomeCatena: true, citta: true } } }
    }),
    // The progress photos, without the images: those are in their own ZIP file
    // (GET /foto-progressi/esportazione)
    prisma.fotoProgresso.findMany({
      where: { utenteId },
      orderBy: [{ data: 'asc' }, { id: 'asc' }],
      select: { data: true, nota: true, creatoIl: true }
    })
  ]);

  const { palestra, collegamentoTelegram, ...campi } = utente;
  campi.moduliSpenti = moduliSpentiAllineati(campi);
  const profilo = {
    ...campi,
    ...Object.fromEntries(CAMPI_JSON.map(campo => [campo, leggiJson(campi[campo])])),
    palestra,
    // The Telegram chat id is a BigInt, which JSON cannot write
    telegram: collegamentoTelegram && {
      collegatoIl: collegamentoTelegram.collegatoIl,
      chatId: collegamentoTelegram.telegramChatId?.toString() ?? null
    }
  };

  return {
    formato: 'gymmaster-esportazione-dati',
    versioneFormato: VERSIONE_FORMATO,
    esportatoIl: new Date().toISOString(),
    // In the language of the request that asked for the file
    nota: t('esportazioneDatiService.nota'),
    profilo,
    schede: datiFitness.schede,
    allenamenti: datiFitness.allenamenti,
    recordPersonali: datiFitness.recordPersonali,
    misurazioni: datiFitness.misurazioni,
    fotoProgressi,
    pianificazione: datiFitness.pianificazione,
    notifiche,
    chat: partecipazioni.map(({ conversazione }) => ({
      id: conversazione.id,
      tipo: conversazione.tipo,
      creatoIl: conversazione.creatoIl,
      partecipanti: conversazione.partecipanti.map(p => p.utente.nome),
      messaggi: conversazione.messaggi.map(m => ({
        mittente: m.mittente.nome,
        tuo: m.mittenteId === utenteId,
        contenuto: m.contenuto,
        inviatoIl: m.inviatoIl,
        letto: m.letto
      }))
    })),
    assistente: conversazioniAI,
    suggerimentiEsercizi: suggerimenti,
    eserciziPreferiti: datiFitness.eserciziPreferiti,
    schedePreferite: datiFitness.schedePreferite,
    bilancieri: datiFitness.bilancieri,
    rotazioni: datiFitness.rotazioni,
    dispositivi: dispositivi.map(({ creato, ...d }) => ({ ...d, ultimoUso: creato })),
    passkey,
    tokenPersonali,
    notifichePush,
    segnalazioniAffluenza,
    richiesteContatto: {
      inviate: richiesteInviate.map(({ destinatario, ...r }) => ({ ...r, a: destinatario.nome })),
      ricevute: richiesteRicevute.map(({ mittente, ...r }) => ({ ...r, da: mittente.nome }))
    },
    personalTrainer: {
      iscrizioni: iscrizioni.map(({ trainer, ...i }) => ({ ...i, trainer: trainer.nome })),
      appuntamenti: appuntamentiCliente.map(({ trainer, ...a }) => ({ ...a, trainer: trainer.nome })),
      annunciRicevuti: annunciRicevuti.map(({ trainer, ...a }) => ({ ...a, trainer: trainer.nome }))
    },
    comePersonalTrainer: {
      clienti: clienti.map(({ utente: cliente, ...i }) => ({ ...i, cliente: cliente.nome })),
      appuntamenti: appuntamentiTrainer.map(({ cliente, ...a }) => ({ ...a, cliente: cliente.nome })),
      annunci: annunciPubblicati.map(({ destinatario, ...a }) => ({ ...a, destinatario: nomeDi(destinatario) })),
      schedeAssegnate: schedeAssegnate.map(({ creatore, ...s }) => ({ ...s, cliente: creatore.nome })),
      commenti: commentiScritti.map(({ sessione, ...c }) => ({ ...c, cliente: sessione.utente.nome, allenamentoIl: sessione.dataInizio }))
    }
  };
}

/** File name: gymmaster-dati-2026-10-10.json, with the Copenhagen day */
export function nomeFileEsportazione(adesso = new Date()) {
  return `gymmaster-dati-${giornoLocale(adesso).toISOString().slice(0, 10)}.json`;
}
