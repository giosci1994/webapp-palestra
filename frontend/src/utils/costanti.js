// ============================================
// GymMaster — Constants and mappings
// ============================================

/** Muscle group mapping → Lucide icon name + color */
export const GRUPPI_MUSCOLARI = {
  'Petto': { icona: 'HeartPulse', colore: '#EF4444' },
  'Schiena': { icona: 'Shield', colore: '#3B82F6' },
  'Dorsali': { icona: 'Layers', colore: '#2563EB' },
  'Spalle': { icona: 'BicepsFlexed', colore: '#F59E0B' },
  'Bicipiti': { icona: 'BicepsFlexed', colore: '#10B981' },
  'Tricipiti': { icona: 'Dumbbell', colore: '#8B5CF6' },
  'Quadricipiti': { icona: 'Activity', colore: '#EC4899' },
  'Femorali': { icona: 'Activity', colore: '#DB2777' },
  'Glutei': { icona: 'Flame', colore: '#D946EF' },
  'Polpacci': { icona: 'Footprints', colore: '#14B8A6' },
  'Addominali': { icona: 'Target', colore: '#06B6D4' },
  'Core': { icona: 'Target', colore: '#0891B2' },
  'Trapezio': { icona: 'TrendingUp', colore: '#6366F1' },
  'Avambracci': { icona: 'Hand', colore: '#84CC16' },
  "Flessori dell'Anca": { icona: 'RefreshCw', colore: '#F97316' },
  'Abduttori': { icona: 'ArrowLeftRight', colore: '#A855F7' },
  'Adduttori': { icona: 'ArrowLeftRight', colore: '#7C3AED' },
  'Tibiali': { icona: 'Footprints', colore: '#0D9488' },
  'Cardiovascolare': { icona: 'Heart', colore: '#EF4444' },
  'Funzionale': { icona: 'Zap', colore: '#F97316' },
  'Tutto il corpo': { icona: 'PersonStanding', colore: '#6B7280' },
};

/** The longest title of a plan, PT appointment or PT announcement: the server refuses longer ones (schede.schema.js, pt.schema.js) */
export const TITOLO_MASSIMO = 100;

/** The longest note of an exercise in a plan: the server refuses longer ones (schede.schema.js) */
export const NOTE_MASSIME = 500;

/**
 * The longest free-text note or description (a workout's final notes, body
 * measurements, plan and PT appointment descriptions, PT appointment notes,
 * PT announcement content, chat messages and the like): the server refuses
 * longer ones (middleware/validazione.js)
 */
export const TESTO_LIBERO_MASSIMO = 2000;

/** The longest user bio (Profile and PT onboarding): the server refuses longer ones (utenti.schema.js, utenti.service.js) */
export const BIO_MASSIMA = 200;

/** The longest note of a progress photo: the server refuses longer ones (fotoProgressi.schema.js) */
export const NOTA_FOTO_MASSIMA = 200;

/** The longest message to the AI assistant: the server refuses longer ones (services/assistente.service.js) */
export const MESSAGGIO_AI_MASSIMO = 1000;

/** The longest reps text in a plan ("8-12", "10-8-6-4"): the server refuses longer ones (schede.schema.js) */
export const RIPETIZIONI_MASSIME = 30;

/**
 * Scale for the muscle map: how many sets a muscle has received.
 * A single hue (the accent one) with increasing lightness: on a dark
 * background little blends into the background, a lot lights up. Steps in
 * OKLCH L 0.42 → 0.83, validated as an ordered scale on the card surface
 * (#0a0a14): monotonic lightness, minimum jump of 0.06 between steps, the
 * darkest step at 2.2:1 from the background.
 */
// The colours are CSS variables (index.css, --scala-1…5): the light theme has its own steps, dark for a lot.
export const SCALA_ALLENAMENTO = ['var(--scala-1)', 'var(--scala-2)', 'var(--scala-3)', 'var(--scala-4)', 'var(--scala-5)'];

/** Muscle never trained: neutral gray, it recedes behind the scale. */
export const COLORE_NON_ALLENATO = 'var(--non-allenato)';

/** Step 1-5 of the scale for a number of sets (0: never trained). */
export function gradinoAllenamento(serie, massimo) {
  if (!serie || !massimo) return 0;
  return Math.min(SCALA_ALLENAMENTO.length, Math.max(1, Math.ceil(SCALA_ALLENAMENTO.length * serie / massimo)));
}

/**
 * "Recovery" view of the muscle map: how long since you last trained a muscle.
 * Colors validated as a categorical palette on the card surface
 * (#0a0a14): lightness within the band for a dark background, minimum chroma,
 * separation also for people with color vision deficiency (worst pair
 * amber/green, deltaE 8.9) and contrast >= 3:1. "Trascurato" (neglected) is a
 * cool blue: a second warm color next to the amber would be confused with it.
 */
// etichetta and dettaglio are translation keys: show them with t()
export const STATI_RECUPERO = {
  recupero: { etichetta: 'costanti.recupero.recupero', dettaglio: 'costanti.recupero.recuperoDettaglio', colore: 'var(--recupero-recupero)' },
  pronto: { etichetta: 'costanti.recupero.pronto', dettaglio: 'costanti.recupero.prontoDettaglio', colore: 'var(--recupero-pronto)' },
  trascurato: { etichetta: 'costanti.recupero.trascurato', dettaglio: 'costanti.recupero.trascuratoDettaglio', colore: 'var(--recupero-trascurato)' },
};

/**
 * Recovery state of a muscle group; null if never trained.
 * Only direct work causes fatigue: a muscle involved as a secondary one (the
 * quads in knee raises) is not "in recupero" (recovering), but that work is
 * enough not to count it as neglected.
 * @param {string|null} ultimaData - last time it worked, even as a secondary muscle
 * @param {string|null} ultimaDataDiretta - last time as a primary muscle
 */
export function statoRecupero(ultimaData, ultimaDataDiretta, adesso) {
  if (!ultimaData) return null;
  const ore = (data) => (adesso - new Date(data).getTime()) / 3600000;
  if (ultimaDataDiretta && ore(ultimaDataDiretta) < 48) return 'recupero';
  if (ore(ultimaData) <= 14 * 24) return 'pronto';
  return 'trascurato';
}

/** Plan levels; label is a translation key: show it with t() */
export const LIVELLI = {
  BASE: { label: 'costanti.livelli.BASE', colore: 'successo' },
  INTERMEDIO: { label: 'costanti.livelli.INTERMEDIO', colore: 'avviso' },
  AVANZATO: { label: 'costanti.livelli.AVANZATO', colore: 'pericolo' }
};

/** Roles; label is a translation key: show it with t() */
export const RUOLI = {
  UTENTE: { label: 'costanti.ruoli.UTENTE', colore: 'accent' },
  PERSONAL_TRAINER: { label: 'costanti.ruoli.PERSONAL_TRAINER', colore: 'avviso' },
  SUPERADMIN: { label: 'costanti.ruoli.SUPERADMIN', colore: 'pericolo' }
};

/** RPE scale labels: translation keys, show them with t() */
export const RPE_LABELS = Object.fromEntries(
  Array.from({ length: 10 }, (_, i) => [i + 1, `costanti.rpe.${i + 1}`])
);

/**
 * Beyond this duration a workout was almost certainly left open by mistake
 * (app closed without "Termina", closed the next morning): the history flags
 * it and offers to fix it.
 */
export const DURATA_SOSPETTA_MINUTI = 240;

/** How long after the end a workout closed by mistake can be resumed (same as in the backend) */
export const RIAPERTURA_MAX_MINUTI = 30;

/** The project's Buy Me a Coffee page, for those who want to support it (Profile → Billing) */
export const LINK_DONAZIONI = 'https://buymeacoffee.com/giosci1994u';
