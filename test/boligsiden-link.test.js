import test from 'node:test';
import assert from 'node:assert/strict';
import { boligsidenLinks } from '../boligsiden-link.js';

const criteria = { location: '', types: ['house', 'townhouse', 'apartment'], maxPrice: 6000000, minArea: 80, minRooms: 2.5 };

test('builds one filtered Boligsiden link per distinct location', () => {
  const links = boligsidenLinks({ ...criteria, location: 'gentoft, Gentofte, Søborg, 2100' });
  assert.deepEqual(links.map(link => new URL(link.url).pathname), [
    '/kommune/gentofte/tilsalg/villa,raekkehus,ejerlejlighed',
    '/postnummer/2860/tilsalg/villa,raekkehus,ejerlejlighed',
    '/postnummer/2100/tilsalg/villa,raekkehus,ejerlejlighed'
  ]);
  const query = new URL(links[0].url).searchParams;
  assert.deepEqual([query.get('priceMax'), query.get('areaMin'), query.get('numberOfRoomsMin')], ['6000000', '80', '3']);
});

test('covers all of Denmark without a location and omits unset filters', () => {
  const [link] = boligsidenLinks({ ...criteria, types: ['apartment'], maxPrice: null, minArea: null, minRooms: null });
  assert.equal(link.url, 'https://www.boligsiden.dk/tilsalg/ejerlejlighed');
  assert.deepEqual(boligsidenLinks({ ...criteria, types: [] }), []);
});
