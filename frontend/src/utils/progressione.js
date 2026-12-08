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

import { bilanciereDi } from './dischi.js';
import { localeCorrente, traduci } from '../i18n/index.js';
import { formattaObiettivoSforzo, isSforzoAffidabile, statoRispettoTarget } from './sforzo.js';

/** How many times in a row below the range, at the same weight, before deloading */
export const FALLIMENTI_PRIMA_DELLO_SCARICO = 3;
const SCARICO = 0.9;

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

/** The equipment's weight step: the smallest plates, the dumbbells, the weight stack */
export function incrementoPer(esercizio) {
  const attrezzatura = esercizio?.attrezzatura;
  const nome = attrezzatura?.nome || '';
  if (bilanciereDi(esercizio)) return 2.5;        // two 1.25 plates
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

const pesoDiScarico = (peso, incremento) =>
  Math.max(incremento, Math.floor((peso * SCARICO) / incremento) * incremento);

/**
 * The deload proposal, worded as what to do: today's weight and reps first,
 * then when the old weight comes back, and the reason last. Leading with the
 * old weight made it read like "keep going at that weight".
 */
function propostaScarico({ peso, forbice, incremento, perche, parametri }) {
  const scaricato = pesoDiScarico(peso, incremento);
  const { min, max } = forbice;
  const ritorno = scaricato + incremento >= peso
    ? traduci('progressione.scarico.torna', { peso: kg(peso), max })
    : traduci('progressione.scarico.risali', { peso: kg(peso), max, incremento: kg(incremento) });
  return {
    peso: scaricato,
    ripetizioni: forbice,
    esito: 'scarico',
    motivo: [
      traduci('progressione.scarico.oggi', { peso: kg(scaricato), ripetizioni: min === max ? min : `${min}-${max}` }),
      ritorno,
      traduci(`progressione.scarico.${perche}`, { peso: kg(peso), ...parametri })
    ].join(' ')
  };
}

function mediaSforzoPerMotivo(rpe, scalaSforzo) {
  const valore = scalaSforzo === 'rir' ? Math.max(0, 10 - rpe) : rpe;
  return `${scalaSforzo === 'rir' ? 'RIR' : 'RPE'} ${kg(Math.round(valore * 10) / 10)}`;
}

/** Below the range: fewer sets than planned at the working weight, or some below the minimum */
const sottoForbice = ({ ripetizioni }, serieTarget, { min }) =>
  ripetizioni.length < serieTarget || ripetizioni.slice(0, serieTarget).some(r => r < min);

/**
 * @param {object} p
 * @param {{ data: string, serie: { pesoEffettivo: number, repEffettive: number, rpe?: number|null }[] }[]} p.storico
 *   the exercise's last sessions, most recent first, with the completed sets
 * @param {number} p.serieTarget
 * @param {string|number} p.repTarget
 * @param {number} p.incremento - the weight step (incrementoPer)
 * @param {'rpe'|'rir'} [p.scalaSforzo='rpe']
 * @returns {{ peso: number, ripetizioni: { min: number, max: number }, esito: 'sali'|'resta'|'scarico', motivo: string } | null}
 *   null if there is nothing to suggest: first time, bodyweight, reps without a range
 */
export function propostaCarico({ storico = [], serieTarget = 3, repTarget, incremento = 2.5, scalaSforzo = 'rpe' }) {
  const forbice = leggiForbice(repTarget);
  if (!forbice) return null;
  const sedute = storico.filter(s => s.serie?.length).map(serieDiLavoro);
  if (!sedute.length || sedute[0].peso <= 0) return null;

  const ultima = sedute[0];
  const fatte = ultima.ripetizioni.slice(0, serieTarget);
  // What the "motivo" sentences say about the last time
  const ultimaVolta = { fatte: fatte.join('-'), peso: kg(ultima.peso) };

  const deriva = derivaSforzo(sedute);
  if (deriva) {
    const sforzi = deriva.medie.map(rpe => mediaSforzoPerMotivo(rpe, scalaSforzo)).join(' → ');
    return propostaScarico({
      peso: ultima.peso, forbice, incremento,
      perche: deriva.inSalita ? 'percheDerivaSforzo' : 'percheSforzoLimite',
      parametri: { volte: 3, sforzi }
    });
  }

  if (fatte.length >= serieTarget && fatte.every(r => r >= forbice.max)) {
    return {
      peso: ultima.peso + incremento,
      ripetizioni: forbice,
      esito: 'sali',
      motivo: traduci('progressione.motivo.sali', { ...ultimaVolta, incremento: kg(incremento) })
    };
  }

  if (sottoForbice(ultima, serieTarget, forbice)) {
    // The times in a row below the range, at the same weight
    let difficili = 0;
    for (const seduta of sedute) {
      if (seduta.peso !== ultima.peso || !sottoForbice(seduta, serieTarget, forbice)) break;
      difficili++;
    }
    if (difficili >= FALLIMENTI_PRIMA_DELLO_SCARICO) {
      return propostaScarico({
        peso: ultima.peso, forbice, incremento,
        perche: 'perche', parametri: { volte: difficili, min: forbice.min }
      });
    }
    return {
      peso: ultima.peso,
      ripetizioni: forbice,
      esito: 'resta',
      motivo: traduci('progressione.motivo.restaSottoForbice', { ...ultimaVolta, min: forbice.min })
    };
  }

  return {
    peso: ultima.peso,
    ripetizioni: forbice,
    esito: 'resta',
    motivo: traduci('progressione.motivo.restaUnaInPiu', { ...ultimaVolta, max: forbice.max })
  };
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
 * needs to go down.
 *
 * @param {object} p
 * @param {number} p.peso - logged weight of the set just completed
 * @param {number|null|undefined} p.rpeFatto - canonical RPE (1..10) logged
 * @param {number|null|undefined} p.rpeTarget - canonical RPE target (1..10)
 * @param {number} [p.incremento=2.5] - equipment weight step (incrementoPer)
 * @param {'NORMALE'|'CORPO_LIBERO'|'ASSISTITO'} [p.tipoCarico='NORMALE']
 * @param {'rpe'|'rir'} [p.scalaSforzo='rpe']
 * @returns {{ peso: number, delta: number, direzione: 'scendi'|'sali', motivo: string } | null}
 */
export function propostaAggiustamentoSessione({
  peso,
  rpeFatto,
  rpeTarget,
  incremento = 2.5,
  tipoCarico = 'NORMALE',
  scalaSforzo = 'rpe'
}) {
  if (!Number.isFinite(peso) || !Number.isFinite(incremento) || incremento <= 0) return null;
  const stato = statoRispettoTarget(rpeFatto, rpeTarget);
  if (stato !== 'duro' && stato !== 'leggero') return null;
  if (stato === 'duro' && tipoCarico === 'NORMALE' && peso <= 0) return null;

  const grezzo = stato === 'duro'
    ? (tipoCarico === 'NORMALE' ? Math.max(0, peso - incremento) : peso - incremento)
    : peso + incremento;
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
