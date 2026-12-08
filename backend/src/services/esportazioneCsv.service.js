// ============================================
// GymMaster — CSV export
// Portable workout and body-measurement files
// ============================================

import prisma from '../config/database.js';
import { ErroreValidazione } from '../utils/errori.js';
import { t } from '../i18n/index.js';
import { nomeFileEsportazione } from './esportazioneDati.service.js';

export const TIPI_ESPORTAZIONE_CSV = ['allenamenti', 'misurazioni'];

export const COLONNE_ALLENAMENTI = [
  'workout_start', 'workout_end', 'workout_title', 'exercise_name', 'exercise_name_it',
  'set_number', 'set_type', 'completed', 'weight', 'weight_unit', 'reps', 'rpe',
  'distance_km', 'duration_minutes', 'set_notes', 'workout_notes', 'superset_group',
  // Added later: at the end, so the columns before keep their place
  'duration_seconds', 'per_side'
];

// Every non-id field of MisurazioneCorporea, with explicit units where applicable.
export const CAMPI_MISURAZIONI = [
  ['data', 'date'],
  ['peso', 'weight_kg'],
  ['bmi', 'bmi'],
  ['grassoCorporeoPct', 'body_fat_pct'],
  ['muscoloScheletricoPct', 'skeletal_muscle_pct'],
  ['massaMagraKg', 'lean_mass_kg'],
  ['grassoSottocutaneoPct', 'subcutaneous_fat_pct'],
  ['grassoViscerale', 'visceral_fat_level'],
  ['acquaPct', 'water_pct'],
  ['massaMuscolareKg', 'muscle_mass_kg'],
  ['massaOsseaKg', 'bone_mass_kg'],
  ['proteinePct', 'protein_pct'],
  ['bmr', 'bmr_kcal'],
  ['etaMetabolica', 'metabolic_age_years'],
  ['colloCm', 'neck_cm'],
  ['spalleCm', 'shoulders_cm'],
  ['pettoCm', 'chest_cm'],
  ['vitaCm', 'waist_cm'],
  ['fianchiCm', 'hips_cm'],
  ['braccioSxCm', 'left_arm_cm'],
  ['braccioDxCm', 'right_arm_cm'],
  ['cosciaSxCm', 'left_thigh_cm'],
  ['cosciaDxCm', 'right_thigh_cm'],
  ['polpaccioCm', 'calf_cm'],
  ['note', 'notes'],
  ['creatoIl', 'created_at'],
  // Added later: at the end, so the columns before keep their place
  ['massaGrassaKg', 'fat_mass_kg'],
  ['muscoloScheletricoKg', 'skeletal_muscle_kg'],
  ['massaAcquaKg', 'water_mass_kg'],
  ['massaProteicaKg', 'protein_mass_kg'],
  ['massaMuscolarePct', 'muscle_pct'],
  ['massaOsseaPct', 'bone_pct']
];

/** RFC 4180 escaping, plus spreadsheet-formula protection for text only. */
export function cellaCsv(valore) {
  if (valore === null || valore === undefined) return '';
  let testo;
  if (valore instanceof Date) testo = valore.toISOString();
  else if (typeof valore === 'number') return String(valore);
  else {
    testo = String(valore);
    if (/^[=+\-@\t\r]/.test(testo)) testo = `'${testo}`;
  }
  return /[",\r\n]/.test(testo) ? `"${testo.replaceAll('"', '""')}"` : testo;
}

export function rigaCsv(valori) {
  return valori.map(cellaCsv).join(',');
}

function documentoCsv(righe) {
  return `\uFEFF${righe.map(rigaCsv).join('\r\n')}\r\n`;
}

/** One row per set, and one row with empty set columns for a workout without sets. */
export function csvAllenamenti(sessioni) {
  const righe = [COLONNE_ALLENAMENTI];
  for (const sessione of sessioni) {
    const comuni = [
      sessione.dataInizio,
      sessione.dataFine,
      sessione.titolo || sessione.scheda?.titolo || ''
    ];
    const righeSerie = sessione.logSerie.length > 0 ? sessione.logSerie : [null];
    for (const serie of righeSerie) {
      righe.push([
        ...comuni,
        serie?.esercizio?.nome ?? null,
        serie?.esercizio?.nomeIt ?? null,
        serie?.serieNumero ?? null,
        serie?.tipo ?? null,
        serie?.completato ?? null,
        serie?.pesoEffettivo ?? null,
        serie ? 'kg' : null,
        serie?.repEffettive ?? null,
        serie?.rpe ?? null,
        serie?.distanzaKm ?? null,
        serie?.durataMinuti ?? null,
        serie?.noteSerie ?? null,
        sessione.noteFinali,
        serie?.gruppo ?? null,
        serie?.secondiEffettivi ?? null,
        serie ? serie.perLato === true : null
      ]);
    }
  }
  return documentoCsv(righe);
}

export function csvMisurazioni(misurazioni) {
  return documentoCsv([
    CAMPI_MISURAZIONI.map(([, intestazione]) => intestazione),
    ...misurazioni.map(misurazione => CAMPI_MISURAZIONI.map(([campo]) => misurazione[campo]))
  ]);
}

/** Queries only the requesting user's data and builds the selected CSV. */
export async function generaEsportazioneCsv(utenteId, tipo) {
  if (!TIPI_ESPORTAZIONE_CSV.includes(tipo)) {
    throw new ErroreValidazione(t('utentiController.tipoEsportazioneCsvNonValido'));
  }
  if (tipo === 'allenamenti') {
    const sessioni = await prisma.sessioneAllenamento.findMany({
      where: { utenteId },
      orderBy: [{ dataInizio: 'asc' }, { id: 'asc' }],
      include: {
        scheda: { select: { titolo: true } },
        logSerie: {
          orderBy: { id: 'asc' },
          include: { esercizio: { select: { nome: true, nomeIt: true } } }
        }
      }
    });
    return csvAllenamenti(sessioni);
  }
  const misurazioni = await prisma.misurazioneCorporea.findMany({
    where: { utenteId },
    orderBy: [{ data: 'asc' }, { id: 'asc' }]
  });
  return csvMisurazioni(misurazioni);
}

/** Same dated name as the JSON export, with the data type and CSV extension. */
export function nomeFileEsportazioneCsv(tipo, adesso = new Date()) {
  return nomeFileEsportazione(adesso).replace(/\.json$/, `-${tipo}.csv`);
}
