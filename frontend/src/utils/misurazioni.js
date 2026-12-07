// ============================================
// GymMaster — Body measurement helpers
// Pure functions for field definitions, chart series, circumferences summary
// and history row formatting.
// ============================================

export const CAMPI_BILANCIA = [
  { k: 'peso', label: 'composizioneCorporea.campi.peso', unita: 'kg', step: '0.1' },
  // In the form the fields after weight sit two per row: each % on the left, its kg on the right
  { k: 'grassoCorporeoPct', label: 'composizioneCorporea.campi.grassoCorporeoPct', unita: '%', step: '0.1' },
  { k: 'massaGrassaKg', label: 'composizioneCorporea.campi.massaGrassaKg', unita: 'kg', step: '0.1' },
  { k: 'massaMuscolarePct', label: 'composizioneCorporea.campi.massaMuscolarePct', unita: '%', step: '0.1' },
  { k: 'massaMuscolareKg', label: 'composizioneCorporea.campi.massaMuscolareKg', unita: 'kg', step: '0.1' },
  { k: 'muscoloScheletricoPct', label: 'composizioneCorporea.campi.muscoloScheletricoPct', unita: '%', step: '0.1' },
  { k: 'muscoloScheletricoKg', label: 'composizioneCorporea.campi.muscoloScheletricoKg', unita: 'kg', step: '0.1' },
  { k: 'acquaPct', label: 'composizioneCorporea.campi.acquaPct', unita: '%', step: '0.1' },
  { k: 'massaAcquaKg', label: 'composizioneCorporea.campi.massaAcquaKg', unita: 'kg', step: '0.1' },
  { k: 'proteinePct', label: 'composizioneCorporea.campi.proteinePct', unita: '%', step: '0.1' },
  { k: 'massaProteicaKg', label: 'composizioneCorporea.campi.massaProteicaKg', unita: 'kg', step: '0.1' },
  { k: 'massaOsseaPct', label: 'composizioneCorporea.campi.massaOsseaPct', unita: '%', step: '0.1' },
  { k: 'massaOsseaKg', label: 'composizioneCorporea.campi.massaOsseaKg', unita: 'kg', step: '0.1' },
  { k: 'massaMagraKg', label: 'composizioneCorporea.campi.massaMagraKg', unita: 'kg', step: '0.1' },
  { k: 'grassoSottocutaneoPct', label: 'composizioneCorporea.campi.grassoSottocutaneoPct', unita: '%', step: '0.1' },
  { k: 'grassoViscerale', label: 'composizioneCorporea.campi.grassoViscerale', unitaChiave: 'composizioneCorporea.unita.livello', step: '1' },
  { k: 'bmr', label: 'composizioneCorporea.campi.bmr', unita: 'kcal', step: '1' },
  { k: 'etaMetabolica', label: 'composizioneCorporea.campi.etaMetabolica', unitaChiave: 'composizioneCorporea.unita.anni', step: '1' },
];

export const CAMPI_CIRCONFERENZE = [
  { k: 'colloCm', label: 'composizioneCorporea.campi.colloCm', unita: 'cm', step: '0.1' },
  { k: 'spalleCm', label: 'composizioneCorporea.campi.spalleCm', unita: 'cm', step: '0.1' },
  { k: 'pettoCm', label: 'composizioneCorporea.campi.pettoCm', unita: 'cm', step: '0.1' },
  { k: 'vitaCm', label: 'composizioneCorporea.campi.vitaCm', unita: 'cm', step: '0.1' },
  { k: 'fianchiCm', label: 'composizioneCorporea.campi.fianchiCm', unita: 'cm', step: '0.1' },
  { k: 'braccioSxCm', label: 'composizioneCorporea.campi.braccioSxCm', unita: 'cm', step: '0.1' },
  { k: 'braccioDxCm', label: 'composizioneCorporea.campi.braccioDxCm', unita: 'cm', step: '0.1' },
  { k: 'cosciaSxCm', label: 'composizioneCorporea.campi.cosciaSxCm', unita: 'cm', step: '0.1' },
  { k: 'cosciaDxCm', label: 'composizioneCorporea.campi.cosciaDxCm', unita: 'cm', step: '0.1' },
  { k: 'polpaccioCm', label: 'composizioneCorporea.campi.polpaccioCm', unita: 'cm', step: '0.1' },
];

export const CAMPI_MISURAZIONE = [...CAMPI_BILANCIA, ...CAMPI_CIRCONFERENZE];

export const FORM_MISURAZIONE_VUOTO = Object.fromEntries(CAMPI_MISURAZIONE.map(c => [c.k, '']));

export const METRICHE_GRAFICO = [
  { k: 'peso', label: 'composizioneCorporea.campi.peso', labelBreve: 'composizioneCorporea.riepilogo.peso', unita: 'kg', colore: 'var(--accent)', circonferenza: false },
  { k: 'grassoCorporeoPct', label: 'composizioneCorporea.campi.grassoCorporeoPct', labelBreve: 'composizioneCorporea.riepilogo.grasso', unita: '%', colore: 'var(--avviso)', circonferenza: false },
  { k: 'massaMuscolareKg', label: 'composizioneCorporea.campi.massaMuscolareKg', labelBreve: 'composizioneCorporea.riepilogo.massaMuscolare', unita: 'kg', colore: 'var(--successo)', circonferenza: false },
  ...CAMPI_CIRCONFERENZE.map(c => ({
    k: c.k,
    label: c.label,
    labelBreve: c.label,
    unita: c.unita,
    colore: 'var(--accent-alt)',
    circonferenza: true
  }))
];

export function numeroValido(valore) {
  if (valore === null || valore === undefined || valore === '') return null;
  const n = Number(valore);
  return Number.isFinite(n) ? n : null;
}

function tempoDi(misurazione) {
  const t = new Date(misurazione?.data).getTime();
  return Number.isFinite(t) ? t : 0;
}

function ordinaCrescente(lista) {
  if (!Array.isArray(lista)) return [];
  // Reverse first so tied dates from a descending backend list end up chronological
  return [...lista].reverse().sort((a, b) => tempoDi(a) - tempoDi(b) || ((a?.id ?? 0) - (b?.id ?? 0)));
}

function ordinaDecrescente(lista) {
  if (!Array.isArray(lista)) return [];
  return [...lista].sort((a, b) => tempoDi(b) - tempoDi(a) || ((b?.id ?? 0) - (a?.id ?? 0)));
}

/** Rounds (attuale - precedente) to 1 decimal, normalizing -0 to 0. */
export function calcolaDelta(attuale, precedente) {
  const a = numeroValido(attuale);
  const p = numeroValido(precedente);
  if (a == null || p == null) return null;
  const d = Math.round((a - p) * 10) / 10;
  return Object.is(d, -0) ? 0 : d;
}

/** Formats a measurement number according to the given locale. */
export function formattaValoreMisura(valore, locale = 'it-IT') {
  const n = numeroValido(valore);
  if (n == null) return '';
  return n.toLocaleString(locale, { maximumFractionDigits: 2 });
}

/** Metrics with at least 2 valid values in the list, in display order. */
export function metricheDisponibili(lista) {
  if (!Array.isArray(lista) || lista.length < 2) return [];
  return METRICHE_GRAFICO.filter(m => {
    let conteggio = 0;
    for (const voce of lista) {
      if (numeroValido(voce?.[m.k]) != null) {
        conteggio += 1;
        if (conteggio >= 2) return true;
      }
    }
    return false;
  });
}

/** Ascending chronological series for the selected metric. */
export function datiGrafico(lista, metrica, locale = 'it-IT') {
  if (!metrica) return [];
  return ordinaCrescente(lista)
    .map(m => {
      const valore = numeroValido(m?.[metrica]);
      if (valore == null) return null;
      const dataObj = new Date(m.data);
      return {
        id: m.id,
        dataIso: m.data,
        data: dataObj.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' }),
        dataEstesa: dataObj.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' }),
        valore
      };
    })
    .filter(Boolean);
}

/**
 * Latest two non-null values for a given field or extractor across measurements,
 * scanning from newest to oldest so a weight-only row never blanks out circumferences.
 */
export function ultimiDueValori(lista, chiaveOEstrai) {
  const estrai = typeof chiaveOEstrai === 'function' ? chiaveOEstrai : (m) => m?.[chiaveOEstrai];
  let attuale = null;
  let precedente = null;
  let data = null;

  for (const m of ordinaDecrescente(lista)) {
    const val = numeroValido(estrai(m));
    if (val == null) continue;
    if (attuale == null) {
      attuale = val;
      data = m?.data ?? null;
    } else {
      precedente = val;
      break;
    }
  }
  return { attuale, precedente, data };
}

/** Latest and previous values for each circumference that has at least one value. */
export function riepilogoCirconferenze(lista) {
  return CAMPI_CIRCONFERENZE
    .map(c => {
      const { attuale, precedente, data } = ultimiDueValori(lista, c.k);
      if (attuale == null) return null;
      return {
        k: c.k,
        label: c.label,
        unita: c.unita,
        attuale,
        precedente,
        delta: calcolaDelta(attuale, precedente),
        data
      };
    })
    .filter(Boolean);
}

/** Formats the summary line of a history measurement including circumferences. */
export function riassuntoStorico(misurazione, { t, bmi = null, locale = 'it-IT' } = {}) {
  if (!misurazione) return '';
  const parti = [];
  const peso = numeroValido(misurazione.peso);
  if (peso != null) parti.push(`${formattaValoreMisura(peso, locale)} kg`);

  const bmiVal = numeroValido(bmi);
  if (bmiVal != null) parti.push(`BMI ${formattaValoreMisura(bmiVal, locale)}`);

  const grasso = numeroValido(misurazione.grassoCorporeoPct);
  if (grasso != null) {
    parti.push(t('composizioneCorporea.voce.grasso', { valore: formattaValoreMisura(grasso, locale) }));
  }

  const muscolo = numeroValido(misurazione.massaMuscolareKg);
  if (muscolo != null) {
    parti.push(t('composizioneCorporea.voce.muscolo', { valore: formattaValoreMisura(muscolo, locale) }));
  }

  for (const c of CAMPI_CIRCONFERENZE) {
    const val = numeroValido(misurazione[c.k]);
    if (val != null) {
      parti.push(t('composizioneCorporea.voce.circonferenza', {
        nome: t(c.label),
        valore: formattaValoreMisura(val, locale)
      }));
    }
  }

  return parti.join(' · ');
}
