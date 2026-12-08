// ============================================
// GymMaster — Workout plan documents: the content shared by Word and PDF
// One source of truth for titles, guidelines, table rows, supersets, backup
// exercises, cardio and notes: the two formats only draw it, so they cannot
// drift apart.
// ============================================

import { t, linguaCorrente, localeDi } from '../i18n/index.js';
import { fusoCorrente } from '../utils/date.js';
import { gruppiDi } from '../utils/superset.js';
import { campiRegolaProgressione } from '../utils/regolaProgressione.js';

/** The muscle group in the current language; a name with no translation stays as it is. */
function nomeGruppo(nome) {
  const chiave = `gruppi.${nome}`;
  const testo = t(chiave);
  return testo !== chiave ? testo : nome;
}

/**
 * The exercise name in the current language (the same rule as the app): the
 * imported catalogue has English names and `nomeIt` with the translation; the
 * curated one has the Italian name in `nome`, often with the English one in
 * brackets ("Lat Machine (Lat Pulldown)"), and an empty `nomeIt`.
 */
export function nomeEsercizio(esercizio) {
  if (!esercizio) return '';
  if (linguaCorrente() === 'it') return esercizio.nomeIt || esercizio.nome || '';
  if (esercizio.nomeIt) return esercizio.nome || '';
  const traParentesi = esercizio.nome?.match(/\(([^)]+)\)\s*$/);
  return traParentesi ? traParentesi[1].trim() : esercizio.nome || '';
}

/** Backup exercises line under the exercise name, in the document's language */
function notaAlternative(voce) {
  if (!voce.alternative?.length) return null;
  const nomi = [...voce.alternative]
    .sort((a, b) => (a.ordine ?? 0) - (b.ordine ?? 0))
    .map(a => nomeEsercizio(a.esercizio))
    .filter(Boolean);
  return nomi.length ? t('schedaDocxService.riserva', { nomi: nomi.join(', ') }) : null;
}

/** Formats the optional effort target in the requested scale ("rpe" or "rir"). */
function formattaObiettivo(rpeTarget, scalaSforzo) {
  if (rpeTarget == null) return null;
  if (scalaSforzo === 'rir') {
    const rir = Math.min(5, Math.max(0, 10 - Math.round(rpeTarget)));
    return t('schedaDocxService.obiettivoRir', { valore: rir === 5 ? '5+' : String(rir) });
  }
  return t('schedaDocxService.obiettivoRpe', { valore: rpeTarget });
}

/** "4 x 8-10" (with optional effort target), or the description of the cardio entry, which has no sets. */
function serieEReps(voce, scalaSforzo) {
  const cardio = [];
  if (voce.durataMinuti) cardio.push(`${voce.durataMinuti} min`);
  if (voce.distanzaKm) cardio.push(`${voce.distanzaKm} km`);
  if (cardio.length > 0) return cardio.join(' · ');

  // What each set asks for: a time for a timed exercise ("30-60 s"), reps
  // for the others, "per side" when the reps are counted for each side
  const richiesta = voce.misura === 'TEMPO'
    ? (voce.secondiTarget ? t('schedaDocxService.secondi', { valore: voce.secondiTarget }) : null)
    : voce.repTarget;
  const perLato = voce.perLato && richiesta ? ` ${t('schedaDocxService.perLato')}` : '';

  let base;
  if (voce.serieTarget && richiesta) base = `${voce.serieTarget} x ${richiesta}${perLato}`;
  else if (voce.serieTarget) base = t('schedaDocxService.numeroSerie', { count: voce.serieTarget });
  else base = richiesta ? `${richiesta}${perLato}` : '—';

  const obiettivo = formattaObiettivo(voce.rpeTarget, scalaSforzo);
  return obiettivo && base !== '—' ? `${base} @ ${obiettivo}` : base;
}

/**
 * Rest in the template's notation: 90" instead of 90s. In a superset or
 * circuit a member's rest is the pause before the next member (often none:
 * "—"), and the last member's is the rest after the round.
 */
function recupero(voce, posto) {
  if (!voce.recuperoSecondi) return '—';
  if (posto?.ultimo) return t('schedaDocxService.recuperoDopoGiro', { secondi: voce.recuperoSecondi });
  return `${voce.recuperoSecondi}"`;
}

/**
 * On the first member of a superset or circuit: "Superset with A2 Rows,
 * 4 rounds". The rounds are the members' sets, when they are all the same.
 */
function notaGruppo(posto, esercizi) {
  if (!posto?.primo) return null;
  const altri = posto.indici.slice(1)
    .map((indice, k) => `${posto.lettera}${k + 2} ${nomeEsercizio(esercizi[indice].esercizio)}`)
    .join(', ');
  const serie = new Set(posto.indici.map(indice => esercizi[indice].serieTarget));
  const giri = serie.size === 1 ? [...serie][0] : null;
  const testo = t(`schedaDocxService.${posto.tipo}`, { altri });
  return giri ? `${testo}, ${t('schedaDocxService.giri', { count: giri })}` : testo;
}

/**
 * The "Technical Notes" column.
 *
 * First the superset or circuit the exercise opens, if any. Then, in order
 * of precedence: the note written for this exercise in this plan,
 * then the exercise's generic description, finally muscle group and
 * equipment. Plus the cardio parameters where needed.
 */
function note(voce, notaDelGruppo = null) {
  const parti = [];

  if (notaDelGruppo) parti.push(notaDelGruppo);

  if (voce.riscaldamento) parti.push(t('schedaDocxService.riscaldamento'));

  // The progression rule, when it is not the default double progression
  const regola = campiRegolaProgressione(voce);
  if (regola.regolaProgressione) {
    parti.push(t('schedaDocxService.progressione', {
      regola: t(`schedaDocxService.regole.${regola.regolaProgressione}`, { serieMax: regola.serieMax })
    }));
  }

  const cardio = [];
  if (voce.velocitaKmh) cardio.push(`${voce.velocitaKmh} km/h`);
  if (voce.inclinazione) cardio.push(t('schedaDocxService.pendenza', { valore: voce.inclinazione }));
  if (voce.livelloResistenza) cardio.push(t('schedaDocxService.resistenza', { valore: voce.livelloResistenza }));
  if (cardio.length > 0) parti.push(cardio.join(', '));

  // The note written for this plan takes precedence: it is the specific
  // instruction, while the exercise's description is generic.
  const nota = voce.note?.trim();
  const descrizione = voce.esercizio?.descrizione?.trim();
  if (nota) {
    parti.push(nota);
  } else if (descrizione) {
    parti.push(descrizione);
  } else {
    const gruppo = voce.esercizio?.gruppoMuscoloPrimario;
    const contesto = [gruppo && nomeGruppo(gruppo), voce.esercizio?.attrezzatura?.nome]
      .filter(Boolean).join(' · ');
    if (contesto) parti.push(contesto);
  }

  return parti.join(' — ') || '—';
}

/** The rows of a plan's table: label and name, backup line, sets, rest, notes. */
function righeTabella(esercizi, scalaSforzo) {
  // Superset or circuit of each entry: A1, A2... (null outside a group)
  const posti = gruppiDi(esercizi);
  return esercizi.map((voce, i) => {
    const nome = nomeEsercizio(voce.esercizio);
    return {
      esercizio: posti[i] ? `${posti[i].etichetta} · ${nome}` : nome,
      riserva: notaAlternative(voce),
      serieReps: serieEReps(voce, scalaSforzo),
      recupero: recupero(voce, posti[i]),
      note: note(voce, notaGruppo(posti[i], esercizi))
    };
  });
}

/**
 * Splits a description into guidelines: if it has several lines, or items
 * separated by a "." or ";" followed by two or more spaces, it becomes a
 * bulleted list (`elenco: true`); otherwise it stays one paragraph.
 */
function lineeGuida(testo) {
  const voci = testo.split(/\r?\n|(?<=[.;])\s{2,}/).map(v => v.trim()).filter(Boolean);
  return voci.length <= 1 ? { elenco: false, voci: [testo.trim()] } : { elenco: true, voci };
}

/**
 * Everything a plan document says, in the current language, ready to be
 * drawn by the Word or the PDF export.
 *
 * With several plans each one becomes a numbered session, which is how a
 * weekly program is normally written: not one plan repeated every day, but
 * different sessions spread over the week.
 *
 * @param {object[]} schede - Plans with `esercizi[].esercizio` included
 * @param {{titolo?: string, sottotitolo?: string, scalaSforzo?: string | null}} [opzioni]
 */
export function preparaDocumento(schede, opzioni = {}) {
  const multipla = schede.length > 1;

  const titolo = opzioni.titolo?.trim()
    || (multipla ? t('schedaDocxService.titoloProgramma') : (schede[0]?.titolo || t('schedaDocxService.titoloScheda')));

  const totaleEsercizi = schede.reduce((somma, s) => somma + (s.esercizi?.length || 0), 0);
  const livello = schede[0]?.livello;
  const chiaveLivello = `schedaDocxService.livelli.${livello}`;
  const sottotitolo = opzioni.sottotitolo?.trim() || (multipla
    ? t('schedaDocxService.sottotitoloProgramma', { sedute: schede.length, count: totaleEsercizi })
    : [livello && t('schedaDocxService.livello', { livello: t(chiaveLivello) !== chiaveLivello ? t(chiaveLivello) : livello }),
       schede[0]?.creatore?.nome && t('schedaDocxService.creataDa', { nome: schede[0].creatore.nome }),
       t('schedaDocxService.conteggioEsercizi', { count: totaleEsercizi })].filter(Boolean).join('  ·  '));

  // The plans' descriptions become the guidelines at the top of the document.
  // The sessions of one program often share the same instructions: repeating
  // them once per plan would make the document unreadable.
  const descrizioni = [...new Set(schede.map(s => s.descrizione?.trim()).filter(Boolean))];

  const sessioni = schede.map((scheda, i) => ({
    titolo: multipla
      ? t('schedaDocxService.sessione', { numero: i + 1, titolo: scheda.titolo })
      : t('schedaDocxService.elencoEsercizi'),
    righe: righeTabella(scheda.esercizi || [], opzioni.scalaSforzo)
  }));

  return {
    titolo,
    sottotitolo,
    lineeGuida: descrizioni.map(lineeGuida),
    sessioni,
    testi: {
      lineeGuida: t('schedaDocxService.lineeGuida'),
      schedaVuota: t('schedaDocxService.schedaVuota'),
      note: t('schedaDocxService.note'),
      intestazioni: ['esercizio', 'serieReps', 'recupero', 'noteTecniche']
        .map(chiave => t(`schedaDocxService.intestazioni.${chiave}`)),
      esportataIl: t('schedaDocxService.esportataIl', {
        data: new Date().toLocaleDateString(localeDi(), { timeZone: fusoCorrente() })
      })
    }
  };
}

/** Safe file name: only harmless characters, so no title can tamper with the HTTP header. */
export function nomeFileDocumento(titolo, estensione = 'docx') {
  const nomePredefinito = t('schedaDocxService.nomeFile');
  const base = (titolo || nomePredefinito)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')   // strips the accents
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .trim().replace(/\s+/g, '-')
    .slice(0, 60) || nomePredefinito;
  return `${base}.${estensione}`;
}
