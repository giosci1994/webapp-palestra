// ============================================
// GymMaster — Load progression
// ============================================
//
// The weight to use today, worked out from how the last few times went, with
// double progression: you work within a rep range ("8-12").
// - All sets at the top of the range: the weight goes up one step and you
//   start again from the bottom.
// - Otherwise, same weight, going for one more rep.
// - Three times in a row at the same weight without even reaching the bottom
//   of the range, or with no rep progress while effort rises or stays at the
//   limit: deload by 10% (rounded down to the equipment step) and build back up.
// Every suggestion says why, in the current language (progressione.* texts).
//
// An exercise can use another rule (EsercizioScheda.regolaProgressione):
// - LINEARE: fixed reps (the bottom of the range). All sets done: the weight
//   goes up one step. Deload as above.
// - TRIPLA: reps up to the top of the range, then one more set (up to
//   serieMax), then the weight goes up one step and it starts again from
//   serieTarget sets. Deload as above.
// - TEMPO (timed exercises only): once the time is reached, +5 s the next
//   time, up to the longest of the range; then one step of ballast and back
//   to the shortest time.
// No rule, or DOPPIA: the double progression above, unchanged.
//
// At a gym that has set its dumbbells (`manubri`, from manubriPer), a step is
// the next dumbbell there is, up or down, and every weight proposed is one of
// them. With the heaviest one already in hand, it stays there.

import { bilanciereDi } from './dischi.js';
import { dischiDi, manubrioPer, manubrioSopra, manubrioSotto } from './pesiPalestra.js';
import { localeCorrente, traduci } from '../i18n/index.js';
import { formattaObiettivoSforzo, isSforzoAffidabile, statoRispettoTarget } from './sforzo.js';

/** How many times in a row below the range, at the same weight, before deloading */
export const FALLIMENTI_PRIMA_DELLO_SCARICO = 3;
const SCARICO = 0.9;

/** The rules a plan entry can choose (null or DOPPIA: double progression) */
export const REGOLE_PROGRESSIONE = ['DOPPIA', 'LINEARE', 'TRIPLA', 'TEMPO'];

/** Seconds added to a timed set each time the time is reached */
export const PASSO_SECONDI = 5;

const kg = n => n.toLocaleString(localeCorrente(), { maximumFractionDigits: 2 });

/** "8-12" → { min: 8, max: 12 }; "10" or 10 → { min: 10, max: 10 }; anything else → null */
export function leggiForbice(repTarget) {
  const testo = String(repTarget ?? '').trim();
  const forbice = testo.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
  if (forbice) {
    const [min, max] = [Number(forbice[1]), Number(forbice[2])].sort((a, b) => a - b);
    return min > 0 ? { min, max } : null;
  }
  return /^\d+$/.test(testo) && Number(testo) > 0 ? { min: Number(testo), max: Number(testo) } : null;
}

/**
 * The rule that applies to a plan entry: LINEARE, TRIPLA, TEMPO, or null for
 * the double progression. A rule the entry cannot follow (TEMPO on an exercise
 * by reps, TRIPLA without serieMax above serieTarget) falls back to null.
 */
export function regolaDellaVoce(voce) {
  const aTempo = voce?.misura === 'TEMPO';
  switch (voce?.regolaProgressione) {
    case 'TEMPO': return aTempo ? 'TEMPO' : null;
    case 'LINEARE': return aTempo ? null : 'LINEARE';
    case 'TRIPLA': return !aTempo && voce.serieMax > voce.serieTarget ? 'TRIPLA' : null;
    default: return null;
  }
}

/** "Progression: triple, up to 5 sets" for a plan entry with a rule of its own; '' for the double one */
export function testoRegola(voce) {
  const regola = regolaDellaVoce(voce);
  if (!regola) return '';
  const nome = traduci(`progressione.regola.dettaglio.${regola.toLowerCase()}`, { serieMax: voce.serieMax });
  return traduci('progressione.regola.riga', { regola: nome });
}

/** The rules a plan entry can choose, by how it is measured (the timed one only for a timed exercise) */
export const regolePerMisura = misura => (misura === 'TEMPO' ? ['DOPPIA', 'TEMPO'] : ['DOPPIA', 'LINEARE', 'TRIPLA']);

/** The most sets of a triple progression the plan editor offers (the server's limit) */
export const SERIE_MAX_PROGRESSIONE = 20;

/** The default maximum when the triple rule is picked: two sets more than planned */
const serieMaxDiBase = serieTarget => Math.min(SERIE_MAX_PROGRESSIONE, (Number(serieTarget) || 3) + 2);

/**
 * A plan entry of the editor with a rule picked: 'DOPPIA' (or '') clears it.
 * The maximum sets stay only with the triple rule, and get a default there.
 * A rule the entry's measure cannot follow leaves it as it was.
 */
export function conRegola(voce, regola, serieMax) {
  const scelta = regola && regola !== 'DOPPIA' ? regola : null;
  if (scelta && !regolePerMisura(voce.misura).includes(scelta)) return voce;
  return {
    ...voce,
    regolaProgressione: scelta,
    serieMax: scelta === 'TRIPLA' ? (serieMax ?? voce.serieMax ?? serieMaxDiBase(voce.serieTarget)) : null
  };
}

/** An editor entry measured another way: a rule the new measure cannot follow is dropped */
export function conMisura(voce, misura) {
  const regola = voce.regolaProgressione;
  const resta = !regola || regola === 'DOPPIA' || regolePerMisura(misura).includes(regola);
  return { ...voce, misura, ...(resta ? {} : { regolaProgressione: null, serieMax: null }) };
}

/**
 * "Apply to all exercises of the plan": the rule on every entry that can
 * follow it (the timed rule only on the timed exercises, the others only on
 * the ones by reps, the double one on all). With the triple rule, an entry
 * whose sets reach the maximum gets one set more than its own.
 * @param {object[]} voci - the editor's entries
 * @param {(voce: object) => boolean} [esclusa] - entries that have no progression (cardio, warm-up)
 */
export function applicaRegolaATutte(voci, regola, serieMax, esclusa = () => false) {
  return voci.map(voce => {
    if (esclusa(voce)) return voce;
    const maxVoce = regola === 'TRIPLA' ? Math.max(Number(serieMax) || 0, (Number(voce.serieTarget) || 3) + 1) : undefined;
    return conRegola(voce, regola, maxVoce);
  });
}

/** What an editor entry sends to the server: the rule (null for the double one) and the maximum sets */
export function campiRegolaPerInvio(voce) {
  const regola = voce.regolaProgressione && voce.regolaProgressione !== 'DOPPIA' ? voce.regolaProgressione : null;
  const valida = regola && regolePerMisura(voce.misura).includes(regola);
  return {
    regolaProgressione: valida ? regola : null,
    serieMax: valida && regola === 'TRIPLA' ? Number(voce.serieMax) || null : null
  };
}

const centesimi = n => Math.round(n * 100) / 100;

/**
 * The equipment's weight step: the smallest plates (of the user's gym, if it
 * has set them), the dumbbells, the weight stack. The dumbbells a gym has set
 * have no fixed step: the functions below take them as `manubri`.
 */
export function incrementoPer(esercizio, palestra = null) {
  const attrezzatura = esercizio?.attrezzatura;
  const nome = attrezzatura?.nome || '';
  if (bilanciereDi(esercizio)) return 2 * (dischiDi(palestra)?.at(-1) ?? 1.25); // one plate per side
  if (/manubri/i.test(nome)) return 2;
  if (/kettlebell/i.test(nome)) return 4;
  if (['MACCHINE', 'CAVI'].includes(attrezzatura?.categoria)) return 5;
  return 2.5;
}

/** Weight, reps and mean effort of the working sets: those at the session's highest weight */
function serieDiLavoro(seduta) {
  const peso = Math.max(...seduta.serie.map(s => s.pesoEffettivo));
  const lavoro = seduta.serie.filter(s => s.pesoEffettivo === peso);
  const sforzi = isSforzoAffidabile(seduta.data) ? lavoro.map(s => s.rpe).filter(Number.isFinite) : [];
  return {
    peso,
    ripetizioni: lavoro.map(s => s.repEffettive),
    sforzoMedio: sforzi.length ? sforzi.reduce((totale, rpe) => totale + rpe, 0) / sforzi.length : null
  };
}

const ripetizioniSenzaProgresso = (recente, precedente) =>
  recente.ripetizioni.length <= precedente.ripetizioni.length &&
  recente.ripetizioni.every((rip, i) => rip <= precedente.ripetizioni[i]);

/** Three recent sessions at the same load, with no rep progress and rising or limit effort. */
function derivaSforzo(sedute) {
  if (sedute.length < 3) return null;
  const cronologiche = [sedute[2], sedute[1], sedute[0]];
  if (cronologiche.some(s => s.peso !== cronologiche[0].peso || !Number.isFinite(s.sforzoMedio))) return null;
  for (let i = 1; i < cronologiche.length; i++) {
    if (!ripetizioniSenzaProgresso(cronologiche[i], cronologiche[i - 1])) return null;
  }
  const medie = cronologiche.map(s => s.sforzoMedio);
  const inSalita = medie[0] < medie[1] && medie[1] < medie[2];
  return inSalita || medie.every(rpe => rpe >= 9) ? { medie, inSalita } : null;
}

/** The deload's weight: with the gym's dumbbells, the heaviest up to 90%, or the lightest there is */
const pesoDiScarico = (peso, incremento, manubri) => (manubri
  ? manubri.findLast(m => m <= peso * SCARICO) ?? manubri[0]
  : centesimi(Math.max(incremento, Math.floor((peso * SCARICO) / incremento) * incremento)));

/** With the gym's dumbbells, a deload needs a lighter one */
const puoScaricare = (peso, manubri) => !manubri || manubrioSotto(manubri, peso) != null;

/**
 * The same weight as last time, which may have been lifted at another gym:
 * the dumbbell of this one that does not weigh more, and the reason says so.
 */
function colManubrioCheCe(proposta, manubri) {
  if (!proposta || !manubri || !(proposta.peso > 0)) return proposta;
  const peso = manubrioPer(manubri, proposta.peso);
  if (peso === proposta.peso) return proposta;
  return { ...proposta, peso, motivo: `${proposta.motivo}. ${traduci('progressione.motivo.manubrioDaUsare', { peso: kg(peso) })}` };
}

/**
 * The deload proposal, worded as what to do: today's weight and reps first,
 * then when the old weight comes back, and the reason last. Leading with the
 * old weight made it read like "keep going at that weight".
 */
function propostaScarico({ peso, forbice, incremento, manubri, perche, parametri }) {
  const scaricato = pesoDiScarico(peso, incremento, manubri);
  const { min, max } = forbice;
  // The weight to come back to: with dumbbells, one the gym has and not above
  // the old one. If that is today's, there is nothing to come back to
  const meta = manubri ? manubrioPer(manubri, peso) : peso;
  const passoDopo = manubri ? manubrioSopra(manubri, scaricato) ?? scaricato : scaricato + incremento;
  const ritorno = meta === scaricato && manubri ? null : passoDopo >= meta
    ? traduci('progressione.scarico.torna', { peso: kg(meta), max })
    : traduci(`progressione.scarico.${manubri ? 'risaliManubrio' : 'risali'}`, { peso: kg(meta), max, incremento: kg(incremento) });
  return {
    peso: scaricato,
    ripetizioni: forbice,
    esito: 'scarico',
    motivo: [
      traduci('progressione.scarico.oggi', { peso: kg(scaricato), ripetizioni: min === max ? min : `${min}-${max}` }),
      ritorno,
      traduci(`progressione.scarico.${perche}`, { peso: kg(peso), ...parametri })
    ].filter(Boolean).join(' ')
  };
}

function mediaSforzoPerMotivo(rpe, scalaSforzo) {
  const valore = scalaSforzo === 'rir' ? Math.max(0, 10 - rpe) : rpe;
  return `${scalaSforzo === 'rir' ? 'RIR' : 'RPE'} ${kg(Math.round(valore * 10) / 10)}`;
}

/** Below the range: fewer sets than planned at the working weight, or some below the minimum */
const sottoForbice = ({ ripetizioni }, serieTarget, { min }) =>
  ripetizioni.length < serieTarget || ripetizioni.slice(0, serieTarget).some(r => r < min);

/** The sets at the highest weight of a timed session, with the seconds held */
function serieATempoDiLavoro(seduta) {
  const tempo = seduta.serie.filter(s => s.secondiEffettivi != null);
  if (!tempo.length) return null;
  const peso = Math.max(...tempo.map(s => s.pesoEffettivo ?? 0));
  return { peso, secondi: tempo.filter(s => (s.pesoEffettivo ?? 0) === peso).map(s => s.secondiEffettivi) };
}

const testoSecondi = n => traduci('serieATempo.secondi', { n });

/**
 * Timed rule: the shortest set of the last time is what was reached on every
 * set. Below the shortest time of the range: same load, aim for it. Otherwise
 * +PASSO_SECONDI on it, up to the longest time. Once the longest is reached:
 * one more step of ballast and back to the shortest. Three times in a row
 * below the shortest time with ballast: deload of the ballast (10%, to the
 * equipment step) and back to the shortest; with no ballast there is nothing
 * to take off, so it stays and aims for the shortest.
 */
function propostaTempo({ storico = [], serieTarget = 3, secondiTarget = null, incremento = 2.5, manubri = null }) {
  const forbice = leggiForbice(secondiTarget);
  if (!forbice) return null;
  const sedute = storico.map(serieATempoDiLavoro).filter(Boolean);
  if (!sedute.length) return null;

  const ultima = sedute[0];
  const fatte = ultima.secondi.slice(0, serieTarget);
  const piuCorta = Math.min(...fatte);
  // With ballast, "with 5 kg"; without, nothing
  const carico = ultima.peso > 0 ? ` ${traduci('progressione.motivo.conZavorra', { peso: kg(ultima.peso) })}` : '';
  const ultimaVolta = { fatte: fatte.map(testoSecondi).join(' / '), carico };
  const base = { ripetizioni: null };

  if (fatte.length < serieTarget || piuCorta < forbice.min) {
    // The times in a row below the shortest time, with the same ballast
    const sotto = s => s.secondi.slice(0, serieTarget).length < serieTarget || Math.min(...s.secondi.slice(0, serieTarget)) < forbice.min;
    let difficili = 0;
    for (const seduta of sedute) {
      if (seduta.peso !== ultima.peso || !sotto(seduta)) break;
      difficili++;
    }
    if (difficili >= FALLIMENTI_PRIMA_DELLO_SCARICO && ultima.peso > 0) {
      // Unlike the reps' deload, the ballast can go down to none: one step of ballast goes to 0 kg
      const scaricato = manubri
        ? manubri.findLast(m => m <= ultima.peso * SCARICO) ?? manubrioSotto(manubri, ultima.peso) ?? 0
        : centesimi(Math.floor((ultima.peso * SCARICO) / incremento) * incremento);
      return {
        ...base, peso: scaricato, secondi: forbice.min, esito: 'scarico',
        motivo: traduci(scaricato > 0 ? 'progressione.motivo.tempoScarico' : 'progressione.motivo.tempoScaricoSenzaZavorra', { peso: kg(scaricato), min: forbice.min, volte: difficili, zavorra: kg(ultima.peso) })
      };
    }
    return {
      ...base, peso: ultima.peso, secondi: forbice.min, esito: 'resta',
      motivo: traduci('progressione.motivo.tempoResta', { ...ultimaVolta, min: forbice.min })
    };
  }
  if (piuCorta >= forbice.max) {
    const peso = manubri ? manubrioSopra(manubri, ultima.peso) : centesimi(ultima.peso + incremento);
    if (peso == null) {
      return {
        ...base, peso: manubri.at(-1), secondi: forbice.max, esito: 'resta',
        motivo: traduci('progressione.motivo.tempoManubrio', { ...ultimaVolta, max: forbice.max, massimo: kg(manubri.at(-1)) })
      };
    }
    return {
      ...base, peso, secondi: forbice.min, esito: 'sali',
      motivo: traduci('progressione.motivo.tempoZavorra', { ...ultimaVolta, max: forbice.max, incremento: kg(centesimi(peso - ultima.peso)), min: forbice.min })
    };
  }
  const secondi = Math.min(forbice.max, piuCorta + PASSO_SECONDI);
  return {
    ...base, peso: ultima.peso, secondi, esito: 'sali',
    motivo: traduci('progressione.motivo.tempoSali', { ...ultimaVolta, passo: secondi - piuCorta, secondi: testoSecondi(secondi) })
  };
}

/**
 * @param {object} p
 * @param {{ data: string, serie: { pesoEffettivo: number, repEffettive: number, secondiEffettivi?: number|null, rpe?: number|null }[] }[]} p.storico
 *   the exercise's last sessions, most recent first, with the completed sets
 * @param {number} p.serieTarget
 * @param {string|number} p.repTarget
 * @param {number} p.incremento - the weight step (incrementoPer)
 * @param {number[]|null} [p.manubri] - the gym's dumbbells, for an exercise that uses them (manubriPer)
 * @param {'rpe'|'rir'} [p.scalaSforzo='rpe']
 * @param {'LINEARE'|'TRIPLA'|'TEMPO'|null} [p.regola] - the plan entry's rule (regolaDellaVoce); null: double progression
 * @param {number} [p.serieMax] - the most sets of the triple progression
 * @param {string|number} [p.secondiTarget] - the target time ("30-60") of the timed rule
 * @returns {{ peso: number, ripetizioni: { min: number, max: number } | null, esito: 'sali'|'resta'|'scarico', motivo: string, serie?: number, secondi?: number } | null}
 *   null if there is nothing to suggest: first time, bodyweight, reps without a range.
 *   `serie` comes with the triple rule (the sets to do today), `secondi` with
 *   the timed one (the time to hold today, with `peso` as the ballast and
 *   `ripetizioni` null)
 */
export function propostaCarico(opzioni) {
  const { manubri = null } = opzioni;
  const proposta = opzioni.regola === 'TEMPO' ? propostaTempo(opzioni) : propostaRipetizioni(opzioni);
  return colManubrioCheCe(proposta, manubri);
}

/** The rules by reps: double, linear and triple */
function propostaRipetizioni({
  storico = [], serieTarget = 3, repTarget, incremento = 2.5, manubri = null, scalaSforzo = 'rpe',
  regola = null, serieMax = null
}) {
  const forbiceTarget = leggiForbice(repTarget);
  if (!forbiceTarget) return null;
  const lineare = regola === 'LINEARE';
  const tripla = regola === 'TRIPLA' && serieMax > serieTarget;
  // Linear: the reps are fixed at the bottom of the range
  const forbice = lineare ? { min: forbiceTarget.min, max: forbiceTarget.min } : forbiceTarget;
  const sedute = storico.filter(s => s.serie?.length).map(serieDiLavoro);
  if (!sedute.length || sedute[0].peso <= 0) return null;

  const ultima = sedute[0];
  // Triple: the sets the last time asked for, from the sets it was done in
  const serieOra = tripla ? Math.min(serieMax, Math.max(serieTarget, ultima.ripetizioni.length)) : serieTarget;
  const fatte = ultima.ripetizioni.slice(0, serieOra);
  // What the "motivo" sentences say about the last time
  const ultimaVolta = { fatte: fatte.join('-'), peso: kg(ultima.peso) };
  const conSerie = (proposta, serie) => (tripla ? { ...proposta, serie } : proposta);

  const deriva = derivaSforzo(sedute);
  if (deriva && puoScaricare(ultima.peso, manubri)) {
    const sforzi = deriva.medie.map(rpe => mediaSforzoPerMotivo(rpe, scalaSforzo)).join(' → ');
    return conSerie(propostaScarico({
      peso: ultima.peso, forbice, incremento, manubri,
      perche: deriva.inSalita ? 'percheDerivaSforzo' : 'percheSforzoLimite',
      parametri: { volte: 3, sforzi }
    }), serieTarget);
  }

  if (fatte.length >= serieOra && fatte.every(r => r >= forbice.max)) {
    // Triple: first one more set, the weight goes up only with all of them
    if (tripla && serieOra < serieMax) {
      return {
        peso: ultima.peso,
        ripetizioni: forbice,
        serie: serieOra + 1,
        esito: 'sali',
        motivo: traduci('progressione.motivo.saliSerie', { ...ultimaVolta, serie: serieOra + 1 })
      };
    }
    const peso = manubri ? manubrioSopra(manubri, ultima.peso) : centesimi(ultima.peso + incremento);
    if (peso == null) {
      // The gym has nothing heavier: same sets, more reps
      return conSerie({
        peso: manubri.at(-1),
        ripetizioni: forbice,
        esito: 'resta',
        motivo: traduci('progressione.motivo.saliManubrio', { ...ultimaVolta, massimo: kg(manubri.at(-1)) })
      }, serieOra);
    }
    const chiave = tripla ? 'saliTripla' : lineare ? 'saliLineare' : 'sali';
    return conSerie({
      peso,
      ripetizioni: forbice,
      esito: 'sali',
      motivo: traduci(`progressione.motivo.${chiave}`, { ...ultimaVolta, incremento: kg(centesimi(peso - ultima.peso)), min: forbice.min, serie: serieTarget })
    }, serieTarget);
  }

  if (sottoForbice(ultima, serieTarget, forbice)) {
    // The times in a row below the range, at the same weight
    let difficili = 0;
    for (const seduta of sedute) {
      if (seduta.peso !== ultima.peso || !sottoForbice(seduta, serieTarget, forbice)) break;
      difficili++;
    }
    if (difficili >= FALLIMENTI_PRIMA_DELLO_SCARICO && puoScaricare(ultima.peso, manubri)) {
      return conSerie(propostaScarico({
        peso: ultima.peso, forbice, incremento, manubri,
        perche: 'perche', parametri: { volte: difficili, min: forbice.min }
      }), serieTarget);
    }
    return conSerie({
      peso: ultima.peso,
      ripetizioni: forbice,
      esito: 'resta',
      motivo: traduci('progressione.motivo.restaSottoForbice', { ...ultimaVolta, min: forbice.min })
    }, serieOra);
  }

  return conSerie({
    peso: ultima.peso,
    ripetizioni: forbice,
    esito: 'resta',
    motivo: traduci('progressione.motivo.restaUnaInPiu', { ...ultimaVolta, max: forbice.max })
  }, serieOra);
}

/** Keep each exercise's pending in-session proposal while moving through a superset. */
export function aggiornaAggiustamentiPerEsercizio(aggiustamenti = {}, indice, proposta) {
  const nuovo = { ...aggiustamenti };
  if (proposta) nuovo[indice] = proposta;
  else delete nuovo[indice];
  return nuovo;
}

/**
 * In-session weight adjustment for the next set of an exercise with an effort
 * target: suggests ±1 equipment step when logged effort differs from the target
 * by at least 2 RPE/RIR points. Never returns a proposal when either effort is
 * missing, weight is not finite, or a normal exercise is already at 0 kg and
 * needs to go down. With the gym's dumbbells, the step is the next one there
 * is, and there is no proposal past the last one.
 *
 * @param {object} p
 * @param {number} p.peso - logged weight of the set just completed
 * @param {number|null|undefined} p.rpeFatto - canonical RPE (1..10) logged
 * @param {number|null|undefined} p.rpeTarget - canonical RPE target (1..10)
 * @param {number} [p.incremento=2.5] - equipment weight step (incrementoPer)
 * @param {number[]|null} [p.manubri] - the gym's dumbbells (manubriPer)
 * @param {'NORMALE'|'CORPO_LIBERO'|'ASSISTITO'} [p.tipoCarico='NORMALE']
 * @param {'rpe'|'rir'} [p.scalaSforzo='rpe']
 * @returns {{ peso: number, delta: number, direzione: 'scendi'|'sali', motivo: string } | null}
 */
export function propostaAggiustamentoSessione({
  peso,
  rpeFatto,
  rpeTarget,
  incremento = 2.5,
  manubri = null,
  tipoCarico = 'NORMALE',
  scalaSforzo = 'rpe'
}) {
  if (!Number.isFinite(peso) || !Number.isFinite(incremento) || incremento <= 0) return null;
  const stato = statoRispettoTarget(rpeFatto, rpeTarget);
  if (stato !== 'duro' && stato !== 'leggero') return null;
  if (stato === 'duro' && tipoCarico === 'NORMALE' && peso <= 0) return null;

  let grezzo;
  if (manubri && (stato === 'duro' ? peso > 0 : peso >= 0)) {
    // Under the lightest dumbbell: bodyweight, if the exercise can be done without
    const sotto = () => manubrioSotto(manubri, peso) ?? (tipoCarico === 'NORMALE' ? peso : 0);
    grezzo = stato === 'duro' ? sotto() : manubrioSopra(manubri, peso) ?? peso;
  } else {
    // The equipment's step; also below 0 kg (assistance), where there are no dumbbells
    grezzo = stato === 'duro'
      ? (tipoCarico === 'NORMALE' ? Math.max(0, peso - incremento) : peso - incremento)
      : peso + incremento;
  }
  const nuovoPeso = Math.round(grezzo * 100) / 100;
  if (nuovoPeso === peso) return null;

  const delta = Math.round((nuovoPeso - peso) * 100) / 100;
  const direzione = stato === 'duro' ? 'scendi' : 'sali';
  const fatto = formattaObiettivoSforzo(rpeFatto, scalaSforzo);
  const obiettivo = formattaObiettivoSforzo(rpeTarget, scalaSforzo);
  const motivo = traduci(
    stato === 'duro' ? 'progressione.motivo.aggiustamentoDuro' : 'progressione.motivo.aggiustamentoLeggero',
    { fatto, obiettivo }
  );

  return { peso: nuovoPeso, delta, direzione, motivo };
}
