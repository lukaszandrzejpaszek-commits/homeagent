import test from 'node:test';
import assert from 'node:assert/strict';
import { basicSchoolDistrict, findSchoolScore, floodRisk, lookupSeaLevel, noiseBand, toUtm32 } from '../area-data.js';

const pixels = (...groups) => Uint8ClampedArray.from(groups.flatMap(([rgba, count]) => Array(count).fill(rgba).flat()));
const clear = [0, 0, 0, 0];

test('converts coordinates to UTM zone 32 as PostGIS does', () => {
  const { x, y } = toUtm32(55.645, 12.47);
  assert.ok(Math.abs(x - 718347.43) < 0.1 && Math.abs(y - 6172031.42) < 0.1);
});

test('reads the loudest noise band that covers enough of the map window', () => {
  assert.equal(noiseBand(pixels([clear, 100]), 53), null);
  assert.equal(noiseBand(pixels([[254, 254, 0, 179], 60], [[254, 48, 0, 179], 20], [clear, 20]), 53), 63);
  assert.equal(noiseBand(pixels([[254, 151, 0, 179], 99], [[0, 101, 254, 179], 1]), 54), 59);
});

test('finds the lowest sea level that reaches the point', async () => {
  const water = pixels([[208, 255, 228, 215], 100]);
  const reading = from => async layer => Number(layer.match(/hav(\d+)cm/)[1]) >= from ? water : pixels([clear, 100]);
  assert.equal(await lookupSeaLevel({}, undefined, reading(180)), 180);
  assert.equal(await lookupSeaLevel({}, undefined, reading(0)), 0);
  assert.equal(await lookupSeaLevel({}, undefined, reading(500)), null);
  assert.deepEqual([floodRisk(180), floodRisk(250), floodRisk(null)], ['high', 'medium', 'low']);
});

test('picks the ordinary school district over preschool and 10th-class districts', () => {
  const row = (udd_distrikt_navn, udd_distrikt_type, starttrin, slutttrin) => ({ udd_distrikt_navn, udd_distrikt_type, starttrin, slutttrin, kommunekode: 167 });
  const rows = [row('Nord', 'Børne', 'Førskole', 'Førskole'), row('10 klasse', 'Skole', '10. klasse', '10. klasse'), row('Gungehusskolen', 'Skole', '0. klasse', '9. klasse')];
  assert.deepEqual(basicSchoolDistrict(rows), { name: 'Gungehusskolen', municipality: 167 });
  assert.equal(basicSchoolDistrict(rows.slice(0, 2)), null);
});

test('matches a school district to its score without guessing between schools', () => {
  const snapshot = { municipalities: { 253: [{ name: 'Damagerskolen, grundskole afd.', grade: 6.8 }, { name: 'Strand Nord', grade: 7 }, { name: 'Strand Syd', grade: 8 }] } };
  assert.equal(findSchoolScore({ name: 'Damagerskolen', municipality: 253 }, snapshot).grade, 6.8);
  assert.equal(findSchoolScore({ name: 'Strand', municipality: 253 }, snapshot), null);
  assert.equal(findSchoolScore({ name: 'Damagerskolen', municipality: 101 }, snapshot), null);
});
