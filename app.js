import { searchListings, validateListings } from './search.js';

const form = document.querySelector('#search-form');
const file = document.querySelector('#file');
const status = document.querySelector('#status');
const results = document.querySelector('#results-list');
const count = document.querySelector('#result-count');
const SETTINGS_KEY = 'homeagent.settings.v1';
const LISTINGS_KEY = 'homeagent.listings.v1';
const weightNames = ['price', 'area', 'rooms', 'energy', 'noise', 'school', 'flood', 'travel', 'transfers', 'walking'];
let listings = [];
let hasSearched = false;

function message(text, error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { message('Could not save data in browser storage. Check browser privacy settings or storage space.', true); return false; }
}
function settings() {
  const data = new FormData(form);
  return Object.fromEntries([...data].filter(([name]) => name !== 'types').concat([['types', data.getAll('types')]]));
}
function readCriteria() {
  const data = settings();
  const num = name => data[name] === '' ? null : Number(data[name]);
  return {
    location: data.location, destination: data.destination, types: data.types,
    maxPrice: num('maxPrice'), minArea: num('minArea'), minRooms: num('minRooms'), minEnergy: data.minEnergy,
    maxTravelMinutes: num('maxTravelMinutes'), maxTransfers: num('maxTransfers'), maxWalkingMeters: num('maxWalkingMeters'),
    weights: Object.fromEntries(weightNames.map(name => [name, Number(data[`weight${name[0].toUpperCase()}${name.slice(1)}`])]))
  };
}
function restoreSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return;
    for (const element of form.elements) {
      if (!element.name || !(element.name in saved)) continue;
      if (element.name === 'types') element.checked = Array.isArray(saved.types) && saved.types.includes(element.value);
      else element.value = saved[element.name];
    }
  } catch { message('Saved settings could not be read. Default settings are shown.', true); }
}
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
const shown = (value, suffix = '') => value == null ? 'Unknown' : `${value}${suffix}`;
function addLink(parent, url, label) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
    const link = element('a', label);
    link.href = parsed.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    parent.append(link);
  } catch { /* Invalid listing links are not rendered. */ }
}
function renderCard(result) {
  const { listing: item, route, score, coverage, missing } = result;
  const card = element('article', undefined, 'card');
  const top = element('div', undefined, 'card-top');
  const title = element('div');
  title.append(element('h3', item.address), element('p', `${item.type[0].toUpperCase()}${item.type.slice(1)}${item.location ? ` · ${item.location}` : ''}`, 'address'));
  top.append(title, element('span', score === null ? 'No score' : `${score}/100`, 'score'));
  card.append(top, element('p', item.price == null ? 'Price unknown' : `${new Intl.NumberFormat('da-DK').format(item.price)} DKK`, 'price'));
  const facts = element('div', undefined, 'facts');
  for (const fact of [`${shown(item.area, ' m²')}`, `${shown(item.rooms)} rooms`, `Energy ${shown(item.energy)}`]) facts.append(element('span', fact));
  card.append(facts);
  card.append(element('p', `Noise: ${shown(item.noiseDb, ' dB')} · School distance: ${shown(item.schoolDistanceKm, ' km')} · Flood risk: ${shown(item.floodRisk)}`, 'detail'));
  if (route) card.append(element('p', `Public transport to ${route.destination}: ${shown(route.travelMinutes, ' min')} · ${shown(route.transfers)} changes · ${shown(route.walkingMeters, ' m')} walking${route.departure ? ` · Departure: ${route.departure}` : ' · Departure time not supplied'}`, 'detail'));
  else card.append(element('p', 'Public transport: no matching route data provided.', 'detail'));
  card.append(element('p', `Score data coverage: ${coverage}%${missing.length ? ` · Missing: ${missing.join(', ')}` : ''}. ${item.areaDataSource ? `Area data source: ${item.areaDataSource}.` : 'Area data source not supplied.'}`, 'breakdown'));
  if (item.url) addLink(card, item.url, `View listing${item.source ? ` on ${item.source}` : ''} →`);
  return card;
}
function runSearch() {
  if (!form.reportValidity()) return;
  try {
    const matches = searchListings(listings, readCriteria());
    results.replaceChildren();
    count.textContent = `${matches.length} ${matches.length === 1 ? 'home' : 'homes'} found`;
    if (!matches.length) {
      const empty = element('div', undefined, 'empty');
      empty.append(element('h3', listings.length ? 'No matching homes' : 'No listings imported'), element('p', listings.length ? 'Adjust your filters. Listings missing a required field cannot match that filter.' : 'Import a JSON dataset to search.'));
      results.append(empty);
    } else matches.forEach(result => results.append(renderCard(result)));
    hasSearched = true;
    message(`Searched ${listings.length} imported ${listings.length === 1 ? 'listing' : 'listings'}. Results are not live.`);
  } catch (error) { message(error.message, true); }
}

restoreSettings();
try {
  const saved = localStorage.getItem(LISTINGS_KEY);
  if (saved) {
    listings = validateListings(JSON.parse(saved));
    message(`${listings.length} imported listings available. Select Search & rank to analyze them.`);
  }
} catch { message('Saved listings could not be read. Import the dataset again.', true); }
form.addEventListener('input', () => { if (save(SETTINGS_KEY, settings()) && hasSearched) message('Settings saved. Select Search & rank to update the results.'); });
form.addEventListener('change', () => save(SETTINGS_KEY, settings()));
form.addEventListener('submit', event => { event.preventDefault(); runSearch(); });
document.querySelector('#reset').addEventListener('click', () => {
  form.reset();
  if (save(SETTINGS_KEY, settings())) message('Default settings restored. Select Search & rank to update results.');
});
file.addEventListener('change', async () => {
  const selected = file.files[0];
  if (!selected) return;
  try {
    const imported = validateListings(JSON.parse(await selected.text()));
    if (!save(LISTINGS_KEY, imported)) return;
    listings = imported;
    results.replaceChildren();
    count.textContent = 'Not searched yet';
    hasSearched = false;
    message(`${listings.length} listings imported. Select Search & rank to analyze them.`);
  } catch (error) { message(`Import failed: ${error.message}`, true); }
  finally { file.value = ''; }
});
document.querySelector('#clear-data').addEventListener('click', () => {
  try {
    localStorage.removeItem(LISTINGS_KEY);
    listings = [];
    results.replaceChildren();
    count.textContent = 'Not searched yet';
    hasSearched = false;
    message('Imported listings removed from this browser.');
  } catch { message('Could not remove listings from browser storage.', true); }
});
