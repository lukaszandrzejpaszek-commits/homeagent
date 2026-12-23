import test from 'node:test';
import assert from 'node:assert/strict';
import { grundvidenSlug, sourceLinks } from '../source-links.js';

const home = { address: 'Gammel Køge Landevej 34, 4. tv, 2500 Valby', latitude: 55.645, longitude: 12.47 };

test('derives the address page slug when the listing has none', () => {
  assert.equal(grundvidenSlug(home), 'gammel-koege-landevej-34-2500');
  assert.equal(grundvidenSlug({ ...home, slug: 'from-the-listing' }), 'from-the-listing');
  assert.equal(grundvidenSlug({ address: 'Unknown address' }), null);
});

test('points each value at its source for the home', () => {
  const links = sourceLinks({ ...home, floodLevelCm: 180, schoolSlug: 'damagerskolen' });
  assert.ok(links.energy.endsWith('/adresse/gammel-koege-landevej-34-2500#energi'));
  assert.ok(links.school.endsWith('/skole/damagerskolen'));
  assert.ok(links.noise.includes('profile=noise&mapext=718197+6171881+718497+6172181&'));
  assert.ok(links.flood.endsWith('layers=theme-gst-havvandpaaland_1_8'));
  assert.ok(sourceLinks({ ...home, floodLevelCm: null }).flood.endsWith('havvandpaaland_2_9'));
  assert.ok(sourceLinks({ ...home, floodLevelCm: 0 }).flood.endsWith('havvandpaaland_0'));
  const unlocated = sourceLinks({ address: home.address });
  assert.deepEqual([unlocated.noise, unlocated.flood], [null, null]);
  assert.ok(unlocated.school.endsWith('#skoler'));
});
