import test from 'node:test';
import assert from 'node:assert/strict';
import { createCache, DAY } from '../cache.js';
import { fetchListings, useCache } from '../listing-source.js';

function memoryStorage(limit = Infinity) {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem(key, value) {
      if (value.length > limit) throw new Error('QuotaExceededError');
      data.set(key, value);
    },
    removeItem: key => data.delete(key)
  };
}

test('keeps entries between visits, expires them after 30 days and drops the oldest when full', () => {
  let time = 0;
  const storage = memoryStorage(120);
  const cache = createCache(storage, { now: () => time });
  cache.set('first', 'x'.repeat(40));
  time = 1;
  cache.set('second', 'y'.repeat(40));
  time = 2;
  cache.set('third', 'z'.repeat(40));
  assert.equal(cache.get('first'), null);
  assert.equal(createCache(storage, { now: () => time }).get('third').value, 'z'.repeat(40));
  assert.equal(cache.fresh('third', DAY).value, 'z'.repeat(40));
  time = 31 * DAY;
  assert.equal(cache.fresh('third', DAY), null);
  assert.equal(createCache(storage, { now: () => time }).get('third'), null);
});

test('reuses saved listings without calling the service, and falls back to them when it refuses', async () => {
  const originalFetch = globalThis.fetch;
  const criteria = { location: '2100', types: ['house'] };
  let time = 1000, calls = 0;
  useCache(createCache(memoryStorage(), { now: () => time }));
  try {
    globalThis.fetch = async () => {
      calls++;
      return new Response(JSON.stringify({ antal: 1, boliger: [{ id: 1, adr: 'Testvej 1', boligtype: 'Villa', pris: 3000000, extra: 'unused' }] }));
    };
    assert.equal((await fetchListings(criteria)).savedAt, null);
    const again = await fetchListings(criteria);
    assert.deepEqual([calls, again.savedAt, again.listings[0].address], [1, 1000, 'Testvej 1']);
    time += DAY;
    globalThis.fetch = async () => new Response('{}', { status: 429 });
    const refused = await fetchListings(criteria);
    assert.deepEqual([refused.savedAt, refused.listings.length], [1000, 1]);
    await assert.rejects(fetchListings({ ...criteria, location: '2200' }), /rate limit/);
  } finally {
    globalThis.fetch = originalFetch;
    useCache(null);
  }
});
