import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DATA_SFORZO_AFFIDABILE } from '../../src/utils/massimali.js';
import { DATA_PRE_TAGLIO, dataSforzoRecente } from '../supporto/date-sforzo.js';

const GIORNO = 24 * 60 * 60 * 1000;

describe('recent effort fixtures', () => {
  for (const iso of ['2026-11-30T12:00:00.000Z', '2026-12-09T12:00:00.000Z', '2027-12-31T12:00:00.000Z']) {
    it(`stays after the cutoff and inside 7/30-day windows at ${iso}`, () => {
      const adesso = new Date(iso);
      const date = [0, 1, 2, 3].map(giorni => dataSforzoRecente(giorni, adesso));
      for (const data of date) {
        assert.ok(data > DATA_SFORZO_AFFIDABILE);
        assert.ok(data >= new Date(adesso.getTime() - 7 * GIORNO));
        assert.ok(data >= new Date(adesso.getTime() - 30 * GIORNO));
      }
      assert.equal(new Set(date.map(data => data.getTime())).size, 4);
      assert.ok(DATA_PRE_TAGLIO < DATA_SFORZO_AFFIDABILE);
      if (iso.startsWith('2027')) assert.ok(DATA_PRE_TAGLIO < new Date(adesso.getTime() - 30 * GIORNO));
    });
  }

  it('uses future dates before the cutoff, which the routes include with their lower-only bounds', () => {
    const adesso = new Date('2026-11-30T12:00:00.000Z');
    const data = dataSforzoRecente(0, adesso);
    assert.ok(data > adesso);
    assert.ok(data >= new Date(adesso.getTime() - 7 * GIORNO));
    assert.ok(data >= new Date(adesso.getTime() - 30 * GIORNO));
  });
});
