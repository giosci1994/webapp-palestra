// The short in-memory cache of the crowd aggregates: an entry answers for its
// duration after the instant it was computed for, then expires; a new report
// drops it; every gym has its own entries; concurrent reads share a query and
// a failed one is not kept.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { creaCache, DURATA_CELLE_MS, DURATA_LIVE_MS } from '../../src/utils/cacheAffluenza.js';

const T0 = new Date('2026-11-29T17:00:00Z');
const piu = ms => new Date(T0.getTime() + ms);

/** A computation that counts its calls and returns the call number */
const contatore = () => {
  let chiamate = 0;
  const calcola = async () => ++chiamate;
  return { calcola, chiamate: () => chiamate };
};

describe('the crowd cache', () => {
  it('lasts 60 s for the cells and 30 s for the live value', () => {
    assert.deepEqual([DURATA_CELLE_MS, DURATA_LIVE_MS], [60 * 1000, 30 * 1000]);
  });

  it('answers from memory within the duration, computes again after it', async () => {
    const cache = creaCache(60 * 1000);
    const c = contatore();
    assert.equal(await cache.leggi(1, T0, c.calcola), 1);
    assert.equal(await cache.leggi(1, piu(59 * 1000), c.calcola), 1);
    assert.equal(c.chiamate(), 1);
    assert.equal(await cache.leggi(1, piu(60 * 1000), c.calcola), 2);
    assert.equal(c.chiamate(), 2);
  });

  it('a past instant is computed again and does not replace the newer entry', async () => {
    const cache = creaCache(60 * 1000);
    const c = contatore();
    await cache.leggi(1, T0, c.calcola);
    assert.equal(await cache.leggi(1, piu(-1000), c.calcola), 2);
    assert.equal(await cache.leggi(1, piu(1000), c.calcola), 1);
  });

  it('invalidation drops only that gym', async () => {
    const cache = creaCache(60 * 1000);
    const c = contatore();
    await cache.leggi(1, T0, c.calcola);
    await cache.leggi(2, T0, c.calcola);
    cache.invalida(1);
    assert.equal(await cache.leggi(1, piu(1000), c.calcola), 3);
    assert.equal(await cache.leggi(2, piu(1000), c.calcola), 2);
    cache.svuota();
    assert.equal(cache.dimensione, 0);
  });

  it('keeps the gyms apart', async () => {
    const cache = creaCache(60 * 1000);
    assert.equal(await cache.leggi(1, T0, async () => 'uno'), 'uno');
    assert.equal(await cache.leggi(2, T0, async () => 'due'), 'due');
    assert.equal(await cache.leggi(1, piu(1000), async () => 'altro'), 'uno');
    assert.equal(cache.dimensione, 2);
  });

  it('concurrent reads share one query, and a failure is not kept', async () => {
    const cache = creaCache(60 * 1000);
    const c = contatore();
    const [a, b] = await Promise.all([cache.leggi(1, T0, c.calcola), cache.leggi(1, T0, c.calcola)]);
    assert.deepEqual([a, b, c.chiamate()], [1, 1, 1]);

    await assert.rejects(cache.leggi(2, T0, async () => { throw new Error('database down'); }));
    assert.equal(await cache.leggi(2, piu(1000), async () => 'ripreso'), 'ripreso');
  });
});
