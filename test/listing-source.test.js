import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptListing, buildListingUrl, fetchListings, findCoordinates, findDistrictHeating, resolveArea } from '../listing-source.js';

const criteria = { location: '2100', types: ['house', 'townhouse', 'apartment'], maxPrice: 6000000, minArea: 80, minRooms: 3, minEnergy: 'C' };

test('builds documented live listing filters', () => {
  const url = buildListingUrl(criteria, 'postnr:2100');
  assert.equal(url.searchParams.get('type'), 'hus,raekkehus,lejlighed');
  assert.equal(url.searchParams.get('arealmin'), '80');
  assert.equal(url.searchParams.get('prismax'), '6000000');
  assert.equal(url.searchParams.get('vaermin'), '3');
  assert.equal(url.searchParams.get('energitil'), 'C');
  assert.equal(url.searchParams.get('omr'), 'postnr:2100');
  assert.equal(buildListingUrl({ ...criteria, minRooms: 3.5 }, null).searchParams.has('vaermin'), false);
});

test('resolves Danish areas and only unambiguous one-character suffix omissions', () => {
  const matches = [
    { type: 'kommune', tekst: 'København Kommune', url: '/kommune/koebenhavn' },
    { type: 'by', tekst: 'København', url: '/by/koebenhavn' },
    { type: 'postnr', tekst: 'København Ø', note: '2100 · København Kommune' }
  ];
  assert.equal(resolveArea('Koebenhavn', matches), 'by:koebenhavn');
  assert.equal(resolveArea('København kommune', matches), 'kommune:koebenhavn');
  assert.equal(resolveArea('København Ø', matches), 'postnr:2100');
  assert.throws(() => resolveArea('Unknown', matches), /not recognized/);
  assert.equal(resolveArea('soborg', [{ type: 'bydel', tekst: 'Søborg', url: '/bydel/soeborg' }]), 'bydel:soeborg');
  assert.equal(resolveArea('gentoft', [
    { type: 'kommune', tekst: 'Gentofte Kommune', url: '/kommune/gentofte' },
    { type: 'by', tekst: 'Gentofte', url: '/by/gentofte' }
  ]), 'by:gentofte');
  assert.throws(() => resolveArea('gentoft', [
    { type: 'by', tekst: 'Gentofte', url: '/by/gentofte' },
    { type: 'by', tekst: 'Gentofta', url: '/by/gentofta' }
  ]), /not recognized/);
});

test('searches multiple areas, combines and deduplicates results without merging different homes', async () => {
  const originalFetch = globalThis.fetch;
  const areas = [];
  try {
    globalThis.fetch = async input => {
      const url = new URL(input);
      if (url.pathname === '/api/soeg') return new Response(JSON.stringify([{ type: 'bydel', tekst: 'Valby', url: '/bydel/valby' }]));
      areas.push(url.searchParams.get('omr'));
      const row = { adr: 'Testvej 1', boligtype: 'Villa', pris: 3000000, areal: 100, vaer: 4 };
      return new Response(JSON.stringify({ antal: 30, boliger: areas.length === 1 ? [{ ...row, id: 1 }] : [{ ...row, id: 1 }, { ...row, id: 2 }] }));
    };
    const result = await fetchListings({ ...criteria, location: '2100, Valby, 2100' });
    assert.deepEqual(areas, ['postnr:2100', 'bydel:valby']);
    assert.equal(result.returned, 3);
    assert.equal(result.total, 60);
    assert.equal(result.listings.length, 2);
    assert.equal(result.areas.length, 2);
    assert.equal(result.groups.length, 2);
    assert.strictEqual(result.groups[0].listings[0], result.groups[1].listings[0]);
  } finally { globalThis.fetch = originalFetch; }
});

test('adapts supported types without manufacturing unavailable metrics', () => {
  const item = adaptListing({ adr: 'Testvej 1', boligtype: 'Rækkehus', pris: 2500000, areal: 90, vaer: 3, energi: 'B', url: 'https://example.com' });
  assert.equal(item.type, 'townhouse');
  assert.equal(item.source, 'Grundviden');
  assert.equal(item.imageUrl, undefined);
  assert.equal(item.noiseDb, undefined);
  assert.equal(adaptListing({ adr: 'Testvej 2', boligtype: 'Sommerhus' }), null);
});

test('fetches the first page and reports the total, while enforcing API failures', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ antal: 42, boliger: [{ adr: 'Testvej 1', boligtype: 'Villa', pris: 3000000, areal: 100, vaer: 4 }], ukendte: [] }), { status: 200 });
    const result = await fetchListings(criteria);
    assert.equal(result.total, 42);
    assert.equal(result.returned, 1);
    assert.equal(result.listings[0].type, 'house');
    globalThis.fetch = async () => new Response('{}', { status: 429 });
    await assert.rejects(fetchListings(criteria), /rate limit/);
  } finally { globalThis.fetch = originalFetch; }
});

test('coordinates require an exact address match', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify([{ type: 'adresse', tekst: 'Testvej 1, 2100 København Ø', lat: 55.7, lon: 12.6 }]), { status: 200 });
    assert.deepEqual(await findCoordinates('Testvej 1, 2100 København Ø'), { latitude: 55.7, longitude: 12.6 });
    assert.equal(await findCoordinates('Testvej 2, 2100 København Ø'), null);
  } finally { globalThis.fetch = originalFetch; }
});

test('marks only confirmed heating types and leaves absent or conflicting data unknown', async () => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  const homes = [1, 2, 3, 4].map(id => adaptListing({ id, adr: `Testvej ${id}`, boligtype: 'Villa' }));
  try {
    globalThis.fetch = async input => {
      const url = new URL(input);
      requested.push([url.searchParams.get('omr'), url.searchParams.get('varme')]);
      const ids = requested.length === 1 ? [1, 4] : [2, 4];
      return new Response(JSON.stringify({ antal: 30, boliger: ids.map(id => ({ id })) }));
    };
    const conflicts = await findDistrictHeating(criteria, [{ area: 'postnr:2100', listings: homes }], homes);
    assert.deepEqual(requested, [
      ['postnr:2100', 'fjernvarme'],
      ['postnr:2100', 'varmepumpe,naturgas,elvarme,fastbraendsel,oliefyr']
    ]);
    assert.deepEqual(homes.map(item => item.districtHeating), [true, false, null, null]);
    assert.equal(conflicts, 1);
  } finally { globalThis.fetch = originalFetch; }
});
