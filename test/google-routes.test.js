import test from 'node:test';
import assert from 'node:assert/strict';
import { copenhagenTimestamp, fetchTransitRoute } from '../google-routes.js';
import { searchListings } from '../search.js';

const criteria = { destination: 'Nordea', destinationLatitude: 55.65, destinationLongitude: 12.59, departureDate: '2026-12-28', departureTime: '07:10' };
const walk = (staticDuration, distanceMeters) => ({ travelMode: 'WALK', staticDuration, distanceMeters });
const ride = (nameShort, type) => ({ travelMode: 'TRANSIT', transitDetails: { transitLine: { nameShort, vehicle: { type }, agencies: [{ name: 'DSB', uri: 'https://dsb.dk' }] } } });

test('sends the Copenhagen departure time as UTC in winter and summer', () => {
  assert.equal(copenhagenTimestamp('2026-12-28', '07:10'), '2026-12-28T06:10:00.000Z');
  assert.equal(copenhagenTimestamp('2026-07-06', '07:10'), '2026-07-06T05:10:00.000Z');
});

test('turns a Google transit response into a route that the search can match', async () => {
  const originalFetch = globalThis.fetch;
  try {
    let request;
    globalThis.fetch = async (url, options) => {
      request = options;
      return new Response(JSON.stringify({ routes: [{ duration: '2520s', distanceMeters: 12300, legs: [{ steps: [walk('180s', 200), ride('A', 'COMMUTER_TRAIN'), walk('120s', 150), ride('M1', 'SUBWAY'), ride('120', 'BUS'), walk('240s', 300)] }] }] }));
    };
    const route = await fetchTransitRoute('Testvej 1', criteria, 'key');
    assert.equal(JSON.parse(request.body).departureTime, '2026-12-28T06:10:00.000Z');
    assert.equal(request.headers['X-Goog-Api-Key'], 'key');
    assert.deepEqual([route.travelMinutes, route.transfers, route.walkingMinutes, route.walkingMeters, route.distanceMeters], [42, 2, 9, 650, 12300]);
    assert.deepEqual(route.lines, ['🚆 Train A', '🚇 Metro M1', '🚌 Bus 120']);
    assert.equal(route.agencies.length, 1);
    const home = { address: 'Testvej 1', type: 'house', routes: [route] };
    const [result] = searchListings([home], { ...criteria, location: '', types: ['house'], weights: {} });
    assert.strictEqual(result.route, route);
  } finally { globalThis.fetch = originalFetch; }
});

test('reports API errors and leaves journeys without a route unknown', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('{}');
    assert.equal(await fetchTransitRoute('Testvej 1', criteria, 'key'), null);
    globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'API key not valid.' } }), { status: 400 });
    await assert.rejects(fetchTransitRoute('Testvej 1', criteria, 'bad'), /API key not valid/);
  } finally { globalThis.fetch = originalFetch; }
});
