import { ENERGY, distanceKm, validateListings } from './search.js';
import { DAY } from './cache.js';

const BASE = 'https://grundviden.dk';
const typeParameters = { house: 'hus', townhouse: 'raekkehus', apartment: 'lejlighed' };
const LISTING_FIELDS = ['id', 'adr', 'boligtype', 'pris', 'areal', 'vaer', 'energi', 'url', 'slug'];
const LISTING_AGE = DAY / 2;
const LOOKUP_AGE = 30 * DAY;
let nextRequest = 0;
let cache = null;

export function useCache(store) {
  cache = store;
}

function waitForRequest(signal) {
  if (signal?.aborted) return Promise.reject(new DOMException('Search cancelled', 'AbortError'));
  const delay = Math.max(0, nextRequest - Date.now());
  nextRequest = Date.now() + delay + 1300;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { signal?.removeEventListener('abort', cancel); resolve(); }, delay);
    function cancel() { clearTimeout(timer); reject(new DOMException('Search cancelled', 'AbortError')); }
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

// Only well-formed answers are saved, and listings are trimmed to the fields the app reads.
function savable(url, data) {
  if (url.pathname !== '/api/boliger') return Array.isArray(data) ? data : null;
  if (!Array.isArray(data?.boliger) || !Number.isInteger(data.antal) || data.ukendte?.length) return null;
  return { antal: data.antal, boliger: data.boliger.map(row => Object.fromEntries(LISTING_FIELDS.map(field => [field, row[field]]))) };
}

// A saved answer is reused while fresh, and also when the service refuses or cannot be reached.
async function getJson(url, signal, savedTimes) {
  const key = `api:${url.pathname}${url.search}`;
  const saved = cache?.get(key);
  const reuse = () => { savedTimes?.push(saved.at); return saved.value; };
  if (saved && cache.fresh(key, url.pathname === '/api/boliger' ? LISTING_AGE : LOOKUP_AGE)) return reuse();
  let data;
  try { data = await requestJson(url, signal); }
  catch (error) {
    if (error.name === 'AbortError' || !saved) throw error;
    return reuse();
  }
  const value = savable(url, data);
  if (value) cache?.set(key, value);
  return data;
}

async function requestJson(url, signal) {
  await waitForRequest(signal);
  let response;
  try {
    response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Could not connect to Grundviden. Check your connection or try again later.');
  }
  if (!response.ok) {
    if (response.status === 429) throw new Error('Grundviden rate limit reached. Try again later.');
    throw new Error(`Grundviden returned HTTP ${response.status}.`);
  }
  try { return await response.json(); }
  catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Grundviden returned invalid JSON.');
  }
}

const comparable = value => value.toLocaleLowerCase('da-DK')
  .replace(/æ/g, 'ae').replace(/ø/g, 'oe').replace(/å/g, 'aa')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const areaComparable = value => comparable(value).replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/aa/g, 'a');

export function resolveArea(input, matches) {
  const value = input.trim();
  if (!value) return null;
  if (/^\d{4}$/.test(value)) return `postnr:${value}`;
  const target = areaComparable(value);
  const searchable = matches.filter(item => ['by', 'bydel', 'kommune', 'postnr'].includes(item.type) && typeof item.tekst === 'string');
  const areaName = item => areaComparable(item.type === 'kommune' ? item.tekst.replace(/\s+kommune$/i, '') : item.tekst);
  let candidates = searchable.filter(item => areaComparable(item.tekst) === target || (item.type === 'kommune' && areaName(item) === target));
  if (!candidates.length && target.length >= 5) {
    const suggestions = searchable.filter(item => areaName(item).length === target.length + 1 && areaName(item).startsWith(target));
    if (new Set(suggestions.map(areaName)).size === 1) candidates = suggestions;
  }
  const match = candidates.find(item => item.type === 'by') || candidates.find(item => item.type === 'bydel') || candidates[0];
  if (!match) throw new Error(`Location "${value}" was not recognized. Try a postcode or exact Danish city or municipality name.`);
  if (match.type === 'postnr') {
    const postcode = `${match.tekst} ${match.note || ''}`.match(/\b\d{4}\b/);
    if (!postcode) throw new Error(`No postcode was returned for "${value}". Enter a four-digit postcode instead.`);
    return `postnr:${postcode[0]}`;
  }
  const slug = typeof match.url === 'string' ? match.url.match(/^\/(?:by|bydel|kommune)\/([a-z0-9-]+)$/i)?.[1] : null;
  if (!slug) throw new Error(`No searchable area was returned for "${value}". Try a postcode instead.`);
  return `${match.type}:${slug}`;
}

export function buildListingUrl(criteria, area) {
  const url = new URL('/api/boliger', BASE);
  url.searchParams.set('m', 'salg');
  url.searchParams.set('type', criteria.types.map(type => typeParameters[type]).join(','));
  if (area) url.searchParams.set('omr', area);
  if (criteria.maxPrice != null) url.searchParams.set('prismax', String(criteria.maxPrice));
  if (criteria.minArea != null) url.searchParams.set('arealmin', String(criteria.minArea));
  if (criteria.minRooms != null && Number.isInteger(criteria.minRooms)) url.searchParams.set('vaermin', String(criteria.minRooms));
  if (criteria.minEnergy) url.searchParams.set('energitil', criteria.minEnergy.startsWith('A') ? 'A' : criteria.minEnergy);
  return url;
}

function listingType(value) {
  const type = (value || '').toLocaleLowerCase('da-DK');
  if (type.includes('rækkehus') || type.includes('dobbelthus')) return 'townhouse';
  if (type.includes('ejerlejlighed')) return 'apartment';
  if (['villa', 'stuehus', 'to-familieshus', 'bolig og erhverv'].includes(type)) return 'house';
  return null;
}

export function adaptListing(row) {
  const type = listingType(row.boligtype);
  if (!type || typeof row.adr !== 'string' || !row.adr.trim()) return null;
  const energy = typeof row.energi === 'string' ? row.energi.toUpperCase() : null;
  return {
    address: row.adr,
    type,
    price: row.pris,
    area: row.areal,
    rooms: row.vaer,
    energy: ENERGY.includes(energy) ? energy : null,
    url: typeof row.url === 'string' ? row.url : null,
    sourceId: row.id != null ? String(row.id) : null,
    slug: typeof row.slug === 'string' ? row.slug : null,
    source: 'Grundviden'
  };
}

export async function fetchListings(criteria, signal) {
  if (!criteria.types.length) return { listings: [], groups: [], total: 0, returned: 0, skipped: 0, areas: [] };
  const locations = [...new Set(criteria.location.split(',').map(value => value.trim()).filter(Boolean))];
  const areas = [];
  for (const location of locations) {
    let area;
    if (/^\d{4}$/.test(location)) area = `postnr:${location}`;
    else {
      const lookup = new URL('/api/soeg', BASE);
      lookup.searchParams.set('q', location);
      const matches = await getJson(lookup, signal);
      if (!Array.isArray(matches)) throw new Error('Grundviden returned an invalid location response.');
      area = resolveArea(location, matches);
    }
    if (!areas.some(item => item.area === area)) areas.push({ input: location, area });
  }
  const unique = new Map();
  const groups = [];
  const savedTimes = [];
  let total = 0, returned = 0, skipped = 0;
  for (const [index, entry] of (areas.length ? areas : [{ area: null }]).entries()) {
    const data = await getJson(buildListingUrl(criteria, entry.area), signal, savedTimes);
    if (!Array.isArray(data?.boliger) || !Number.isInteger(data.antal)) throw new Error('Grundviden returned an invalid listings response.');
    if (Array.isArray(data.ukendte) && data.ukendte.length) throw new Error(`Grundviden did not recognize these filters: ${data.ukendte.join(', ')}.`);
    total += data.antal;
    returned += data.boliger.length;
    const group = { location: '', area: entry.area, listings: [] };
    data.boliger.forEach((row, rowIndex) => {
      const listing = adaptListing(row);
      if (!listing) { skipped++; return; }
      const key = row.id != null ? `id:${row.id}` : row.url ? `url:${row.url}` : `${index}:${rowIndex}`;
      if (!unique.has(key)) unique.set(key, listing);
      group.listings.push(unique.get(key));
    });
    groups.push(group);
  }
  return { listings: validateListings([...unique.values()]), groups, total, returned, skipped, areas, savedAt: savedTimes.length ? Math.min(...savedTimes) : null };
}

export async function findDistrictHeating(criteria, groups, selected, signal, onProgress) {  const wanted = new Set(selected);
  const observations = new Map();
  for (const group of groups) {
    const homes = group.listings.filter(item => wanted.has(item) && item.sourceId != null);
    if (!homes.length) continue;
    const responses = [];
    for (const heating of ['fjernvarme', 'varmepumpe,naturgas,elvarme,fastbraendsel,oliefyr']) {
      const url = buildListingUrl(criteria, group.area);
      url.searchParams.set('varme', heating);
      const data = await getJson(url, signal);
      if (!Array.isArray(data?.boliger) || !Number.isInteger(data.antal)) throw new Error('Grundviden returned an invalid district-heating response.');
      if (Array.isArray(data.ukendte) && data.ukendte.length) throw new Error(`Grundviden did not recognize these filters: ${data.ukendte.join(', ')}.`);
      responses.push(new Set(data.boliger.filter(row => row.id != null).map(row => String(row.id))));
    }
    for (const item of homes) {
      if (!observations.has(item)) observations.set(item, new Set());
      const values = observations.get(item);
      if (responses[0].has(item.sourceId)) values.add(true);
      if (responses[1].has(item.sourceId)) values.add(false);
      item.districtHeating = values.size === 1 ? [...values][0] : null;
    }
    if (onProgress) onProgress();
  }
  return [...observations.values()].filter(values => values.size > 1).length;
}

// Marks homes that the BBR lookup did not confirm as heated by district heating but that lie in a supply area.
export async function findHeatingAreas(criteria, groups, selected, signal) {
  const wanted = new Set(selected.filter(item => item.districtHeating !== true));
  for (const group of groups) {
    const homes = group.listings.filter(item => wanted.has(item) && item.sourceId != null);
    for (const [filter, label] of [['eksisterende', 'existing'], ['planlagt', 'planned']]) {
      const pending = homes.filter(item => !item.heatingArea);
      if (!pending.length) break;
      const url = buildListingUrl(criteria, group.area);
      url.searchParams.set('fjernvarme', filter);
      const data = await getJson(url, signal);
      if (!Array.isArray(data?.boliger) || data.ukendte?.length) throw new Error('Grundviden returned an invalid heating-area response.');
      const ids = new Set(data.boliger.filter(row => row.id != null).map(row => String(row.id)));
      for (const item of pending) if (ids.has(item.sourceId)) item.heatingArea = label;
    }
  }
}

// The school with a matching name closest to the home, used for the straight-line school distance.
export async function findSchoolLocation(name, home, signal) {
  const url = new URL('/api/soeg', BASE);
  url.searchParams.set('q', name);
  const matches = await getJson(url, signal);
  if (!Array.isArray(matches)) throw new Error('Grundviden returned an invalid school response.');
  const target = comparable(name.replace(/,.*$/, ''));
  const schools = matches.filter(item => item.type === 'skole' && typeof item.lat === 'number' && typeof item.lon === 'number' && comparable(item.tekst || '').startsWith(target))
    .map(item => ({ latitude: item.lat, longitude: item.lon, distance: distanceKm(home.latitude, home.longitude, item.lat, item.lon) }))
    .filter(item => item.distance <= 15)
    .sort((a, b) => a.distance - b.distance);
  return schools[0] || null;
}

export async function findCoordinates(address, signal) {
  const url = new URL('/api/soeg', BASE);
  url.searchParams.set('q', address);
  const matches = await getJson(url, signal);
  if (!Array.isArray(matches)) throw new Error('Grundviden returned an invalid address response.');
  const match = matches.find(item => item.type === 'adresse' && typeof item.tekst === 'string' && comparable(item.tekst) === comparable(address));
  if (!match || typeof match.lat !== 'number' || typeof match.lon !== 'number' || !Number.isFinite(match.lat) || !Number.isFinite(match.lon) || Math.abs(match.lat) > 90 || Math.abs(match.lon) > 180) return null;
  return { latitude: match.lat, longitude: match.lon };
}
