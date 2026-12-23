import test from 'node:test';
import assert from 'node:assert/strict';
import { dingeoUrl } from '../dingeo-link.js';

const path = address => decodeURIComponent(new URL(dingeoUrl(address)).pathname);

test('links to the DinGeo page of the exact address', () => {
  assert.equal(path('Olsbæk Strandvej 20, 2670 Greve'), '/adresse/2670-greve/olsbæk-strandvej-20/');
  assert.equal(path('Novembervej 9, 2. th, 2860 Søborg'), '/adresse/2860-søborg/novembervej-9/2-th/');
  assert.equal(path('Gammel Køge Landevej 34, 4. tv, 2500 Valby'), '/adresse/2500-valby/gammel-køge-landevej-34/4-tv/');
  assert.equal(path('Århusgade 84B, st. tv, 2100 København Ø'), '/adresse/2100-københavn-ø/århusgade-84b/st-tv/');
  assert.equal(path('Testvej 1, Hundige, 2670 Greve'), '/adresse/2670-greve/testvej-1/');
  assert.equal(dingeoUrl('Unknown address'), null);
});
