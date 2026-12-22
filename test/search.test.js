import test from 'node:test';
import assert from 'node:assert/strict';
import { searchListings, validateListings } from '../search.js';

const weights = Object.fromEntries(['price', 'area', 'rooms', 'energy', 'noise', 'school', 'flood', 'travel', 'transfers', 'walking'].map(name => [name, 1]));
const criteria = { location: '', destination: '', types: ['house', 'townhouse', 'apartment'], maxPrice: 5000000, minArea: 80, minRooms: 3, minEnergy: '', maxTravelMinutes: null, maxTransfers: null, maxWalkingMeters: null, weights };
const house = { address: 'Example 1', location: 'Aarhus', type: 'house', price: 3000000, area: 100, rooms: 4, energy: 'B' };

test('filters by location, property type and minimum energy rating', () => {
  const listings = [house, { ...house, address: 'Example 2', energy: 'D' }, { ...house, address: 'Example 3', type: 'apartment' }];
  const results = searchListings(listings, { ...criteria, location: 'aarhus', types: ['house'], minEnergy: 'C' });
  assert.deepEqual(results.map(result => result.listing.address), ['Example 1']);
});

test('requires known values for active filters and requires a destination for route limits', () => {
  assert.equal(searchListings([{ ...house, area: null }], criteria).length, 0);
  assert.throws(() => searchListings([house], { ...criteria, maxTransfers: 0 }), /destination/);
});

test('uses only matching transit routes and applies all route filters', () => {
  const item = { ...house, routes: [{ destination: 'Station A', travelMinutes: 30, transfers: 1, walkingMeters: 400 }] };
  const query = { ...criteria, destination: ' station a ', maxTravelMinutes: 40, maxTransfers: 1, maxWalkingMeters: 500 };
  assert.equal(searchListings([item], query).length, 1);
  assert.equal(searchListings([item], { ...query, destination: 'Station B' }).length, 0);
  assert.equal(searchListings([item], { ...query, maxTransfers: 0 }).length, 0);
  assert.equal(searchListings([item], { ...query, maxWalkingMeters: 399 }).length, 0);
});

test('ranks known metrics and reports missing weighted data', () => {
  const specificWeights = Object.fromEntries(Object.keys(weights).map(name => [name, name === 'noise' || name === 'flood' ? 1 : 0]));
  const data = [{ ...house, address: 'Noisy', noiseDb: 75, floodRisk: 'high' }, { ...house, address: 'Quiet', noiseDb: 45, floodRisk: 'low' }, { ...house, address: 'Missing', noiseDb: null, floodRisk: null }];
  const results = searchListings(data, { ...criteria, weights: specificWeights });
  assert.deepEqual(results.map(result => result.listing.address), ['Quiet', 'Noisy', 'Missing']);
  assert.equal(results[2].score, null);
  assert.equal(results[2].coverage, 0);
});

test('rejects malformed or unreliable imported data', () => {
  assert.throws(() => validateListings({}), /listings array/);
  assert.throws(() => validateListings([{ ...house, price: '300' }]), /price/);
  assert.throws(() => validateListings([{ ...house, floodRisk: 'extreme' }]), /flood risk/);
  assert.throws(() => validateListings([{ ...house, routes: [{ destination: 'A', travelMinutes: -1 }] }]), /travelMinutes/);
  assert.equal(validateListings({ listings: [house] }).length, 1);
});
