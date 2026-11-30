import { describe, it, expect } from 'vitest';
import {
  MAX_ALTERNATIVE,
  eCardioEsercizio,
  idOriginaleDi,
  esercizioOriginaleDi,
  alternativeDellaScheda,
  scambiaConRiserva,
  ripristinaOriginale,
  appartieneASlot,
  serieFatteNelSlot,
  serieRimanenti,
  prossimoNumeroSerie,
  chiaveSlotDi,
  chiaveSlotDiSerie,
  saltateNelSlot,
  statoRiservaCarico,
  unisciProposteECatalogo
} from './riserva.js';

const PANCA = { id: 10, nome: 'Bench Press', nomeIt: 'Panca piana', gruppoMuscoloPrimario: 'Petto', attrezzatura: { id: 1, nome: 'Bilanciere', categoria: 'PESI_LIBERI' } };
const CHEST_PRESS = { id: 20, nome: 'Chest Press', nomeIt: 'Chest Press', gruppoMuscoloPrimario: 'Petto', attrezzatura: { id: 2, nome: 'Chest Press Machine', categoria: 'MACCHINE' } };
const MANUBRI = { id: 30, nome: 'Dumbbell Press', nomeIt: 'Manubri piani', gruppoMuscoloPrimario: 'Petto', attrezzatura: { id: 3, nome: 'Manubri', categoria: 'PESI_LIBERI' } };
const TAPIS = { id: 40, nome: 'Treadmill', nomeIt: 'Tapis Roulant', gruppoMuscoloPrimario: 'Cardio', attrezzatura: { id: 4, nome: 'Tapis Roulant', categoria: 'CARDIO' } };

const VOCE_PANCA = {
  id: 101,
  schedaId: 5,
  esercizioId: PANCA.id,
  esercizio: PANCA,
  serieTarget: 4,
  repTarget: '8-12',
  recuperoSecondi: 90,
  note: 'Scapole addotte',
  gruppo: 1,
  alternative: [
    { id: 2, ordine: 1, esercizioId: MANUBRI.id, esercizio: MANUBRI },
    { id: 1, ordine: 0, esercizioId: CHEST_PRESS.id, esercizio: CHEST_PRESS }
  ]
};

describe('eCardioEsercizio', () => {
  it('detects cardio by muscle group or equipment category', () => {
    expect(eCardioEsercizio(PANCA)).toBe(false);
    expect(eCardioEsercizio(TAPIS)).toBe(true);
    expect(eCardioEsercizio({ gruppoMuscoloPrimario: 'Cardiovascolare' })).toBe(true);
    expect(eCardioEsercizio({ gruppoMuscoloPrimario: 'Altro', attrezzatura: { categoria: 'CARDIO' } })).toBe(true);
    expect(eCardioEsercizio(null)).toBe(false);
  });
});

describe('scambiaConRiserva & ripristinaOriginale', () => {
  it('swaps to backup preserving target sets, reps, rest, note, superset group and plan backups', () => {
    const scambiata = scambiaConRiserva(VOCE_PANCA, CHEST_PRESS);
    expect(scambiata.esercizioId).toBe(CHEST_PRESS.id);
    expect(scambiata.esercizio).toEqual(CHEST_PRESS);
    expect(scambiata.esercizioOriginale).toEqual({ esercizioId: PANCA.id, esercizio: PANCA });
    expect(scambiata.serieTarget).toBe(4);
    expect(scambiata.repTarget).toBe('8-12');
    expect(scambiata.recuperoSecondi).toBe(90);
    expect(scambiata.note).toBe('Scapole addotte');
    expect(scambiata.gruppo).toBe(1);
    expect(scambiata.alternative).toBe(VOCE_PANCA.alternative);
    expect(idOriginaleDi(scambiata)).toBe(PANCA.id);
    expect(esercizioOriginaleDi(scambiata)).toEqual(PANCA);
  });

  it('switching from one backup to another keeps the root planned exercise as esercizioOriginale', () => {
    const prima = scambiaConRiserva({ ...VOCE_PANCA, serieOggi: 5, saltate: 1 }, CHEST_PRESS);
    const seconda = scambiaConRiserva(prima, MANUBRI);
    expect(seconda.esercizioId).toBe(MANUBRI.id);
    expect(seconda.esercizioOriginale).toEqual({ esercizioId: PANCA.id, esercizio: PANCA });
    expect(seconda.serieOggi).toBe(5);
    expect(seconda.saltate).toBe(1);
    expect(seconda.gruppo).toBe(1);
  });

  it('restores the original exercise cleanly via ripristinaOriginale or selecting original id', () => {
    const scambiata = scambiaConRiserva(VOCE_PANCA, CHEST_PRESS);
    const ripristinata = ripristinaOriginale(scambiata);
    expect(ripristinata).toEqual(VOCE_PANCA);
    expect(ripristinata.esercizioOriginale).toBeUndefined();

    const viaScambio = scambiaConRiserva(scambiata, PANCA);
    expect(viaScambio).toEqual(VOCE_PANCA);
  });

  it('returns the same entry on invalid or no-op swaps', () => {
    expect(scambiaConRiserva(VOCE_PANCA, PANCA)).toBe(VOCE_PANCA);
    expect(scambiaConRiserva(VOCE_PANCA, null)).toBe(VOCE_PANCA);
    expect(ripristinaOriginale(VOCE_PANCA)).toBe(VOCE_PANCA);
  });
});

describe('slot sets, remaining sets and next set number', () => {
  const scambiata = scambiaConRiserva(VOCE_PANCA, CHEST_PRESS);
  const serie = [
    { esercizioId: PANCA.id, tipo: 'RISCALDAMENTO', serieNumero: 1, pesoEffettivo: 40 },
    { esercizioId: PANCA.id, tipo: 'LAVORO', serieNumero: 1, pesoEffettivo: 80 },
    { esercizioId: CHEST_PRESS.id, esercizioPrevistoId: PANCA.id, tipo: 'LAVORO', serieNumero: 1, pesoEffettivo: 70 },
    { esercizioId: CHEST_PRESS.id, esercizioPrevistoId: PANCA.id, tipo: 'DROP', serieNumero: 1, pesoEffettivo: 50 },
    // Unrelated set on Chest Press as extra exercise (no esercizioPrevistoId)
    { esercizioId: CHEST_PRESS.id, tipo: 'LAVORO', serieNumero: 2, pesoEffettivo: 75 }
  ];

  it('counts only working sets belonging to the slot (original + backup)', () => {
    expect(appartieneASlot(serie[1], scambiata)).toBe(true);
    expect(appartieneASlot(serie[2], scambiata)).toBe(true);
    expect(appartieneASlot(serie[4], scambiata)).toBe(false);
    expect(serieFatteNelSlot(scambiata, serie)).toHaveLength(2);
    expect(serieRimanenti(scambiata, serie)).toBe(2);
    expect(serieRimanenti({ ...scambiata, serieOggi: 3, saltate: 1 }, serie)).toBe(0);
  });

  it('numbers backup sets from 1 and keeps original numbering when returning', () => {
    const slotMix = [
      { esercizioId: PANCA.id, tipo: 'LAVORO', serieNumero: 1, pesoEffettivo: 80 },
      { esercizioId: CHEST_PRESS.id, esercizioPrevistoId: PANCA.id, tipo: 'LAVORO', serieNumero: 1, pesoEffettivo: 70 }
    ];
    // Backup currently has 1 set done -> next is 2 (even if slot is on set 3/4)
    expect(prossimoNumeroSerie(scambiata, slotMix, 3)).toBe(2);
    // Returning to original after 1 backup set -> original has 1 done, so next is 2 (slot progress 3)
    const tornata = ripristinaOriginale(scambiata);
    expect(prossimoNumeroSerie(tornata, slotMix, 3)).toBe(2);
    // Including skips on the backup exercise
    expect(prossimoNumeroSerie(scambiata, slotMix, 4, { [CHEST_PRESS.id]: 1 })).toBe(3);
    // Untouched exercise preserves serieCorrente (including non-grouped skips)
    expect(prossimoNumeroSerie(VOCE_PANCA, [slotMix[0]], 3)).toBe(3);
  });

  describe('when the backup is also planned in another slot', () => {
    // Chest press is the plan's next exercise and the bench press backup today
    const VOCE_CHEST = { id: 102, esercizioId: CHEST_PRESS.id, esercizio: CHEST_PRESS, serieTarget: 3 };
    const nelSuoSlot = [
      { esercizioId: CHEST_PRESS.id, tipo: 'LAVORO', serieNumero: 1 },
      { esercizioId: CHEST_PRESS.id, tipo: 'LAVORO', serieNumero: 2 },
      { esercizioId: CHEST_PRESS.id, tipo: 'LAVORO', serieNumero: 3 }
    ];

    it('numbers the backup sets of this slot only, from 1', () => {
      expect(prossimoNumeroSerie(scambiata, nelSuoSlot, 1)).toBe(1);
      const unaComeRiserva = [...nelSuoSlot, { esercizioId: CHEST_PRESS.id, esercizioPrevistoId: PANCA.id, tipo: 'LAVORO', serieNumero: 1 }];
      expect(prossimoNumeroSerie(scambiata, unaComeRiserva, 2)).toBe(2);
    });

    it('skips count per slot: those of the planned chest press do not move the backup', () => {
      const saltate = { [chiaveSlotDi(VOCE_CHEST)]: 2 };
      expect(prossimoNumeroSerie(scambiata, [], 1, saltate)).toBe(1);
      expect(prossimoNumeroSerie(scambiata, [], 2, { ...saltate, [chiaveSlotDi(scambiata)]: 1 })).toBe(2);
    });

    it('the planned chest press keeps its own numbering', () => {
      const conRiserva = [{ esercizioId: CHEST_PRESS.id, esercizioPrevistoId: PANCA.id, tipo: 'LAVORO', serieNumero: 1 }];
      expect(prossimoNumeroSerie(VOCE_CHEST, conRiserva, 1)).toBe(1);
    });
  });

  it('skips saved by an older version (by exercise id) are not lost by a new skip', () => {
    const vecchie = { [CHEST_PRESS.id]: 2 };
    expect(saltateNelSlot(scambiata, vecchie)).toBe(2);
    // The workout screen adds a skip from saltateNelSlot, as WorkoutLive does
    const dopo = { ...vecchie, [chiaveSlotDi(scambiata)]: saltateNelSlot(scambiata, vecchie) + 1 };
    expect(saltateNelSlot(scambiata, dopo)).toBe(3);
    expect(prossimoNumeroSerie(scambiata, [], 4, dopo)).toBe(4);
    expect(saltateNelSlot(scambiata, {})).toBe(0);
  });

  it('a set and the entry showing it have the same slot key', () => {
    const riserva = { esercizioId: CHEST_PRESS.id, esercizioPrevistoId: PANCA.id };
    expect(chiaveSlotDiSerie(riserva)).toBe(chiaveSlotDi(scambiata));
    expect(chiaveSlotDiSerie({ esercizioId: PANCA.id, esercizioPrevistoId: null })).toBe(chiaveSlotDi(VOCE_PANCA));
    expect(chiaveSlotDi(scambiata)).not.toBe(chiaveSlotDi({ esercizioId: CHEST_PRESS.id }));
  });
});

describe('statoRiservaCarico', () => {
  const scambiata = scambiaConRiserva(VOCE_PANCA, CHEST_PRESS);

  it('shows original weight reference without automatic proposal when backup has no history', () => {
    const stato = statoRiservaCarico({
      voce: scambiata,
      ultimiCarichi: {
        [PANCA.id]: {
          serie: [
            { serieNumero: 1, pesoEffettivo: 75, repEffettive: 10 },
            { serieNumero: 2, pesoEffettivo: 80, repEffettive: 8 }
          ]
        }
      },
      serieCompletate: [],
      serieCorrente: 2
    });
    expect(stato).toEqual({ carico: null, pesoOriginale: 80, usaStoriaPropria: false });
  });

  it('prefers weight logged today on the original if present', () => {
    const stato = statoRiservaCarico({
      voce: scambiata,
      ultimiCarichi: { [PANCA.id]: { serie: [{ serieNumero: 1, pesoEffettivo: 75 }] } },
      serieCompletate: [{ esercizioId: PANCA.id, tipo: 'LAVORO', pesoEffettivo: 82.5 }],
      serieCorrente: 2
    });
    expect(stato).toEqual({ carico: null, pesoOriginale: 82.5, usaStoriaPropria: false });
  });

  it('uses the backup own history from the second time onwards', () => {
    const storiaBackup = { serie: [{ serieNumero: 1, pesoEffettivo: 70, repEffettive: 10 }], storico: [] };
    const stato = statoRiservaCarico({
      voce: scambiata,
      ultimiCarichi: {
        [PANCA.id]: { serie: [{ serieNumero: 1, pesoEffettivo: 80 }] },
        [CHEST_PRESS.id]: storiaBackup
      },
      serieCompletate: [],
      serieCorrente: 1
    });
    expect(stato).toEqual({ carico: storiaBackup, pesoOriginale: null, usaStoriaPropria: true });
  });

  it('returns null pesoOriginale when neither exercise has weight history', () => {
    expect(statoRiservaCarico({ voce: scambiata, ultimiCarichi: {}, serieCompletate: [] })).toEqual({
      carico: null,
      pesoOriginale: null,
      usaStoriaPropria: false
    });
  });
});

describe('alternativeDellaScheda & unisciProposteECatalogo', () => {
  it('sorts plan backups by ordine and caps at MAX_ALTERNATIVE', () => {
    expect(alternativeDellaScheda(VOCE_PANCA).map(e => e.id)).toEqual([CHEST_PRESS.id, MANUBRI.id]);
    const quattro = {
      alternative: [1, 2, 3, 4].map(id => ({ ordine: id, esercizio: { id } }))
    };
    expect(alternativeDellaScheda(quattro)).toHaveLength(MAX_ALTERNATIVE);
  });

  it('puts proposals first, excludes self/cardio/selected and prioritizes favorites in the rest', () => {
    const altri = { id: 50, nome: 'Cable Fly', gruppoMuscoloPrimario: 'Petto' };
    const pref = { id: 60, nome: 'Push Up', gruppoMuscoloPrimario: 'Petto' };
    const res = unisciProposteECatalogo([PANCA, CHEST_PRESS, TAPIS, altri, pref], [MANUBRI, TAPIS, PANCA], {
      escludiIds: new Set([PANCA.id, CHEST_PRESS.id]),
      preferiti: new Set([pref.id])
    });
    expect(res.proposte.map(e => e.id)).toEqual([MANUBRI.id]);
    expect(res.resto.map(e => e.id)).toEqual([pref.id, altri.id]);
    expect(res.tutti.map(e => e.id)).toEqual([MANUBRI.id, pref.id, altri.id]);
  });
});
