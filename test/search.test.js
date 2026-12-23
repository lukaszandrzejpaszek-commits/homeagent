import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceKm, nextMonday, searchListingGroups, searchListings, validateListings } from '../search.js';

const weights = Object.fromEntries(['price', 'area', 'rooms', 'energy', 'noise', 'school', 'flood', 'travel', 'transfers', 'walking'].map(name => [name, 1]));
const criteria = { location: '', destination: '', types: ['house', 'townhouse', 'apartment'], maxPrice: 5000000, minArea: 80, minRooms: 3, minEnergy: '', maxTravelMinutes: null, maxTransfers: null, maxWalkingMeters: null, weights };
const house = { address: 'Example 1', location: 'Aarhus', type: 'house', price: 3000000, area: 100, rooms: 4, energy: 'B' };

test('filters by location, property type and minimum energy rating', () => {
  const listings = [house, { ...house, address: 'Example 2', energy: 'D' }, { ...house, address: 'Example 3', type: 'apartment' }];
  const results = searchListings(listings, { ...criteria, location: 'aarhus', types: ['house'], minEnergy: 'C' });
  assert.deepEqual(results.map(result => result.listing.address), ['Example 1']);
});

test('matches any comma-separated imported location, including Danish spellings', () => {
  const data = [
    { ...house, address: 'Example 1', location: 'Søborg' },
    { ...house, address: 'Example 2', location: 'Valby' },
    { ...house, address: 'Example 3', location: 'Aarhus' }
  ];
  assert.deepEqual(searchListings(data, { ...criteria, location: 'soborg, Valby' }).map(result => result.listing.address), ['Example 1', 'Example 2']);
});

test('limits ranked matches separately for each location and allows the limit to be disabled', () => {
  const listings = ['Valby', 'Greve'].flatMap(location => Array.from({ length: 15 }, (_, index) => ({
    ...house, address: `${location} ${index}`, location, price: 1000000 + index * 10000
  })));
  const groups = ['Valby', 'Greve'].map(location => ({ location, listings }));
  const selected = searchListingGroups(groups, criteria, 10);
  assert.equal(selected.length, 20);
  assert.equal(selected.filter(item => item.location === 'Valby').length, 10);
  assert.equal(selected.filter(item => item.location === 'Greve').length, 10);
  assert.ok(!selected.some(item => item.address === 'Valby 14'));
  assert.equal(searchListingGroups(groups, criteria, 3).length, 6);
  assert.equal(searchListingGroups(groups, criteria, null).length, 30);
  assert.throws(() => searchListingGroups(groups, criteria, 0), /positive whole number/);
});

test('counts overlapping listings against each location without showing them twice', () => {
  const shared = { ...house, address: 'Shared', price: 1000000 };
  const first = { ...house, address: 'First', price: 2000000 };
  const second = { ...house, address: 'Second', price: 2000000 };
  const groups = [{ location: '', listings: [shared, first] }, { location: '', listings: [shared, second] }];
  assert.deepEqual(searchListingGroups(groups, criteria, 1).map(item => item.address), ['Shared']);
  assert.equal(searchListingGroups(groups, criteria, null).length, 3);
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

test('calculates straight-line distance from listing coordinates to the destination', () => {
  assert.ok(distanceKm(55.6555803, 12.5907872, 55.6555803, 12.5907872) < 0.00001);
  const result = searchListings([{ ...house, latitude: 55.6655803, longitude: 12.5907872 }], {
    ...criteria, destinationLatitude: 55.6555803, destinationLongitude: 12.5907872
  })[0];
  assert.ok(result.distance > 1.1 && result.distance < 1.12);
  assert.equal(searchListings([house], criteria)[0].distance, null);
});

test('selects only the requested destination and a 07:10 departure', () => {
  const item = { ...house, routes: [
    { destination: 'Nordea', departure: '2026-01-05 08:00 Europe/Copenhagen', travelMinutes: 20 },
    { destination: 'Elsewhere', departure: '2026-01-05 07:10', travelMinutes: 25 },
    { destination: 'Nordea', departure: '2026-01-05 07:10 Europe/Copenhagen', travelMinutes: 35, walkingMinutes: 8 }
  ] };
  const query = { ...criteria, destination: 'nordea', departureTime: '07:10' };
  assert.equal(searchListings([item], query)[0].route.travelMinutes, 35);
  assert.equal(searchListings([{ ...item, routes: item.routes.slice(0, 2) }], query)[0].route, undefined);
  assert.equal(searchListings([{ ...item, routes: [{ destination: 'Nordea', travelMinutes: 15 }] }], query)[0].route, undefined);
  assert.equal(searchListings([item], { ...query, departureDate: '2026-01-05' })[0].route.travelMinutes, 35);
  assert.equal(searchListings([item], { ...query, departureDate: '2026-01-12' })[0].route, undefined);
  assert.equal(searchListings([{ ...item, routes: [{ destination: 'Nordea', departure: '07:10', travelMinutes: 15 }] }], { ...query, departureDate: '2026-01-05' })[0].route, undefined);
});

test('finds the next Monday using the Copenhagen calendar, including on Mondays', () => {
  assert.equal(nextMonday(new Date('2026-12-22T23:00:00Z')), '2026-12-28');
  assert.equal(nextMonday(new Date('2026-12-27T23:30:00Z')), '2027-01-04');
  assert.equal(nextMonday(new Date('2026-03-29T23:30:00Z')), '2026-04-06');
});

test('validates coordinates, image and walking time on import', () => {
  assert.throws(() => validateListings([{ ...house, latitude: 91, longitude: 12 }]), /latitude/);
  assert.throws(() => validateListings([{ ...house, latitude: 55 }]), /both latitude and longitude/);
  assert.throws(() => validateListings([{ ...house, imageUrl: 123 }]), /imageUrl/);
  assert.throws(() => validateListings([{ ...house, districtHeating: 'yes' }]), /districtHeating/);
  assert.equal(validateListings([{ ...house, districtHeating: false }])[0].districtHeating, false);
  assert.throws(() => validateListings([{ ...house, routes: [{ destination: 'Nordea', walkingMinutes: -1 }] }]), /walkingMinutes/);
});
