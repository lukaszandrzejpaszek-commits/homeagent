import { nextMonday, searchListingGroups, searchListings, validateListings, distanceKm } from './search.js';
import { fetchListings, findCoordinates, findDistrictHeating, findHeatingAreas, findSchoolLocation, useCache } from './listing-source.js';
import { floodRisk, findSchoolScore, lookupNoise, lookupSchoolDistrict, lookupSeaLevel, toUtm32, ROAD_BASE, RAIL_BASE } from './area-data.js';
import { sourceLinks } from './source-links.js';
import { schoolSummary } from './school-info.js';
import { createCache, DAY } from './cache.js';
import { dingeoUrl } from './dingeo-link.js';
import { boligsidenLinks } from './boligsiden-link.js';
import { fetchTransitRoute } from './google-routes.js';

const form = document.querySelector('#search-form');
const configuration = document.querySelector('#configuration');
const price = document.querySelector('#max-price');
const limitEnabled = document.querySelector('#limit-enabled');
const limitValue = document.querySelector('#limit-value');
const heatingEnabled = document.querySelector('#heating-enabled');
const file = document.querySelector('#file');
const status = document.querySelector('#status');
const results = document.querySelector('#results-list');
const count = document.querySelector('#result-count');
const SETTINGS_KEY = 'homeagent.settings.v1';
const LISTINGS_KEY = 'homeagent.listings.v1';
const GOOGLE_KEY = 'homeagent.googleKey';
const googleKey = document.querySelector('#google-key');
const WEIGHTS = { price: 5, area: 3, rooms: 2, energy: 3, noise: 3, school: 2, grade: 3, flood: 4, travel: 4, transfers: 2, walking: 2, distance: 3 };
let listings = [];
let hasSearched = false;
let searchController;
const schoolDetails = new WeakMap();
let hoverCards = 0;
const ADDRESS_AGE = 30 * DAY;
// Saved results per address and saved Grundviden answers. Google routes are not saved: Google's terms do not allow it.
let browserStorage = null;
try { browserStorage = localStorage; } catch { /* storage blocked: nothing is saved */ }
const cache = createCache(browserStorage || { getItem: () => null, setItem() {}, removeItem() {} });
useCache(cache);

async function remember(key, lookup) {
  const saved = cache.fresh(key, ADDRESS_AGE);
  if (saved) return saved.value;
  const value = await lookup();
  cache.set(key, value);
  return value;
}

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
  return Object.fromEntries([...data].filter(([name]) => !['types', 'sources', 'areas', 'limitEnabled', 'limitValue', 'heatingEnabled'].includes(name))
    .concat([['types', data.getAll('types')], ['sources', data.getAll('sources')], ['areas', data.getAll('areas')],
      ['limitEnabled', limitEnabled.checked], ['limitValue', limitValue.value], ['heatingEnabled', heatingEnabled.checked]]));
}
function parsePrice(value) {
  const text = value.trim().replace(/\s*DKK$/i, '').trim();
  if (!text) return null;
  if (!/^\d[\d\s]*$/.test(text)) return NaN;
  const amount = Number(text.replace(/\s/g, ''));
  return Number.isSafeInteger(amount) ? amount : NaN;
}
function formatPrice(value) {
  return value == null ? '' : `${new Intl.NumberFormat('en-US').format(value).replace(/,/g, ' ')} DKK`;
}
function validatePrice() {
  const amount = parsePrice(price.value);
  price.setCustomValidity(Number.isNaN(amount) ? 'Enter a whole amount in DKK.' : '');
  return amount;
}
function readCriteria() {
  const data = settings();
  const num = name => data[name] === '' ? null : Number(data[name]);
  return {
    location: [data.location, ...data.areas].filter(Boolean).join(', '), destination: data.destinationName.trim(), types: data.types, sources: data.sources,
    destinationLatitude: num('destinationLatitude'), destinationLongitude: num('destinationLongitude'),
    departureTime: '07:10', departureDate: nextMonday(), maxPrice: validatePrice(), minArea: num('minArea'),
    minRooms: num('minRooms'), minEnergy: data.minEnergy, resultLimit: data.limitEnabled ? Number(data.limitValue) : null,
    maxTravelMinutes: null, maxTransfers: null, maxWalkingMeters: null, weights: WEIGHTS
  };
}
function restoreSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return;
    if (!Array.isArray(saved.sources) && saved.sourceMode) saved.sources = [saved.sourceMode];
    for (const control of form.elements) {
      if (!control.name || !(control.name in saved)) continue;
      if (control.name === 'types' || control.name === 'sources' || control.name === 'areas') control.checked = Array.isArray(saved[control.name]) && saved[control.name].includes(control.value);
      else if (control.name === 'limitEnabled' || control.name === 'heatingEnabled') control.checked = saved[control.name] === true;
      else control.value = saved[control.name];
    }
    const amount = validatePrice();
    if (!Number.isNaN(amount)) price.value = formatPrice(amount);
  } catch { message('Saved settings could not be read. Default settings are shown.', true); }
}
function syncLimit() {
  limitValue.disabled = !limitEnabled.checked;
}
function importedGroups(criteria) {
  const locations = criteria.location.split(',').map(value => value.trim()).filter(Boolean);
  return (locations.length ? [...new Set(locations)] : ['']).map(location => ({ location, listings }));
}
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
const shown = (value, suffix = '') => value == null ? 'Unknown' : `${value}${suffix}`;
function safeUrl(value) {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch { return null; }
}
function externalLink(text, href) {
  const link = element('a', text);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}
function renderTransport(item, route, distance, criteria) {
  const block = element('div', undefined, 'route');
  const metrics = element('div', undefined, 'metrics');
  const values = [['Direct distance', distance == null ? 'Unknown' : `${distance.toFixed(1)} km`]];
  if (route) {
    const walking = `${shown(route.walkingMinutes, ' min')}${route.walkingMeters == null ? '' : ` · ${(route.walkingMeters / 1000).toFixed(1)} km`}`;
    values.push(['Journey', shown(route.travelMinutes, ' min')], ['Changes', shown(route.transfers)], ['Walking', walking],
      ['Route', route.distanceMeters == null ? 'Unknown' : `${(route.distanceMeters / 1000).toFixed(1)} km`]);
    if (route.lines?.length) values.push(['Lines', route.lines.join(' → ')]);
  } else values.push(['Public transport', 'Unknown']);
  for (const [label, value] of values) {
    const metric = element('div', undefined, 'metric');
    metric.append(element('span', label), element('strong', value));
    metrics.append(metric);
  }

  const info = element('div', undefined, 'route-info');
  if (route?.provider) {
    const attribution = element('p');
    const brand = element('span', route.provider);
    brand.translate = false;
    attribution.append(brand);
    for (const agency of route.agencies || []) {
      const url = safeUrl(agency.uri);
      attribution.append(' · ', url ? externalLink(agency.name, url) : agency.name);
    }
    info.append(attribution);
  }
  const directions = new URL('https://www.google.com/maps/dir/');
  directions.searchParams.set('api', '1');
  directions.searchParams.set('origin', `${item.address}, Denmark`);
  directions.searchParams.set('destination', `${criteria.destinationLatitude},${criteria.destinationLongitude}`);
  directions.searchParams.set('travelmode', 'transit');
  const link = externalLink('Open route ↗', directions.href);
  link.title = 'Public transport to destination';
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${criteria.departureDate}T00:00:00Z`));
  const departure = element('span', `set ${day}, 07:10`);
  departure.title = 'Choose this departure time in Google Maps';
  const action = element('p');
  action.append(link, ' · ', departure);
  info.append(action);
  metrics.append(info);
  block.append(metrics);
  return block;
}
function heatingText(item) {
  const heated = item.districtHeating == null ? 'Unknown' : item.districtHeating ? 'Yes' : 'No';
  const area = { existing: 'area served', planned: 'area planned' }[item.heatingArea];
  return area ? `${heated} · ${area}` : heated;
}
const bandText = (band, top) => band >= top ? `over ${band} dB` : `${band}–${band + 5} dB`;
function noiseText(item) {
  if (!item.noiseChecked) return shown(item.noiseDb, ' dB');
  const sources = [['Road', item.noiseRoad, ROAD_BASE], ['Rail', item.noiseRail, RAIL_BASE]].filter(([, band]) => band !== null);
  return sources.length ? sources.map(([name, band, base]) => `${name} ${bandText(band, base + 20)}`).join(' · ') : 'Under 53 dB';
}
function noiseStyle(item) {
  if (item.noiseDb == null) return item.noiseChecked ? 'noise-quiet' : null;
  return item.noiseDb >= 63 ? 'noise-loud' : item.noiseDb >= 53 ? 'noise-medium' : 'noise-quiet';
}
function schoolText(item) {
  const parts = [item.schoolName, item.schoolGrade != null && `grade ${item.schoolGrade.toFixed(1)}`,
    item.schoolDistanceKm != null && `${item.schoolDistanceKm} km`].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Unknown';
}
function floodText(item) {
  if (!item.floodChecked) return shown(item.floodRisk);
  return item.floodLevelCm === null ? 'Low · dry at +290 cm' : `${item.floodRisk === 'high' ? 'High' : 'Medium'} · from +${item.floodLevelCm} cm`;
}
function withSchoolCard(tile, item) {
  const details = schoolDetails.get(item);
  const rows = details ? schoolSummary(details) : [];
  if (!rows.length) return tile;
  const wrap = element('div', undefined, 'school-wrap');
  const info = element('div', undefined, 'school-info');
  info.id = `school-info-${++hoverCards}`;
  info.setAttribute('role', 'tooltip');
  const card = element('div', undefined, 'school-card');
  card.append(element('strong', `How ${item.schoolName} is doing`));
  const list = element('ul');
  for (const { label, value, note } of rows) {
    const row = element('li', `${label} `);
    row.append(element('b', value), note ? ` – ${note}` : '');
    list.append(row);
  }
  card.append(list, element('p', 'Raw grades don’t tell the whole story: pupil background matters a lot.'));
  info.append(card);
  tile.removeAttribute('title');
  tile.setAttribute('aria-describedby', info.id);
  wrap.append(tile, info);
  return wrap;
}
function renderCard(result, criteria) {
  const { listing: item, route, distance, score, coverage, missing } = result;
  const card = element('article', undefined, 'card');
  const imageArea = element('div', undefined, 'image-area');
  const fallback = element('span', 'No photo available', 'image-fallback');
  imageArea.append(fallback);
  const imageUrl = safeUrl(item.imageUrl);
  if (imageUrl) {
    const image = element('img');
    image.alt = `Property at ${item.address}`;
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('load', () => { fallback.hidden = true; });
    image.addEventListener('error', () => { image.hidden = true; fallback.textContent = 'Photo could not be loaded'; });
    image.src = imageUrl;
    imageArea.prepend(image);
  }
  const content = element('div', undefined, 'card-content');
  const top = element('div', undefined, 'card-top');
  const title = element('div');
  const heading = element('h3', undefined, 'listing-title');
  const typeIcon = document.querySelector(`.type-option input[value="${item.type}"] + .type-icon svg`).cloneNode(true);
  const typeLabel = `${item.type[0].toUpperCase()}${item.type.slice(1)}`;
  typeIcon.setAttribute('role', 'img');
  typeIcon.setAttribute('aria-label', typeLabel);
  typeIcon.setAttribute('class', 'listing-icon');
  const iconTitle = document.createElementNS('http://www.w3.org/2000/svg', 'title');
  iconTitle.textContent = typeLabel;
  typeIcon.prepend(iconTitle);
  heading.append(typeIcon, element('span', item.address));
  title.append(heading);
  if (item.location) title.append(element('p', item.location, 'address'));
  top.append(title, element('span', score === null ? 'No score' : `${score}/100`, 'score'));
  content.append(top);
  const amount = item.price == null ? 'Price unknown' : formatPrice(item.price);
  const metrics = element('div', undefined, 'metrics');
  const sources = sourceLinks(item);
  for (const [label, value, style, source] of [
    ['Price', amount], ['Size', shown(item.area, ' m²')], ['Rooms', shown(item.rooms)],
    ['Energy', shown(item.energy), item.energy && `energy-${item.energy.toLowerCase()}`, sources.energy],
    ['District heating', heatingText(item), null, sources.heating], ['Noise', noiseText(item), noiseStyle(item), sources.noise],
    ['School', schoolText(item), null, sources.school], ['Sea flood risk', floodText(item), item.floodRisk && `flood-${item.floodRisk}`, sources.flood]
  ]) {
    const metric = element(source ? 'a' : 'div', undefined, `metric${style ? ` ${style}` : ''}`);
    if (source) {
      metric.href = source;
      metric.target = '_blank';
      metric.rel = 'noopener noreferrer';
      metric.title = `Open the source for ${label.toLowerCase()}`;
    }
    metric.append(element('span', source ? `${label} ↗` : label), element('strong', value));
    metrics.append(label === 'School' ? withSchoolCard(metric, item) : metric);
  }
  content.append(metrics, renderTransport(item, route, distance, criteria));
  const url = safeUrl(item.url);
  if (url) {
    const host = new URL(url).hostname.replace(/^www\./i, '');
    const link = element('a', `View offer on ${host} →`);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    content.append(link);
  } else content.append(element('p', 'Offer link unavailable', 'breakdown'));
  const dingeoPage = dingeoUrl(item.address);
  const dingeo = element('a', dingeoPage ? 'View this address on DinGeo ↗' : 'Search this address on DinGeo ↗', 'secondary-link');
  dingeo.href = dingeoPage || 'https://www.dingeo.dk/';
  dingeo.target = '_blank';
  dingeo.rel = 'noopener noreferrer';
  content.append(dingeo);
  content.append(element('p', `Score data coverage: ${coverage}%${missing.length ? ` · Missing: ${missing.join(', ')}` : ''}.`, 'breakdown'));
  card.append(imageArea, content);
  return card;
}
function renderResults(data, criteria, hasData = data.length > 0) {
  const matches = searchListings(data, criteria);
  results.replaceChildren();
  count.textContent = `${matches.length} ${matches.length === 1 ? 'home' : 'homes'} found`;
  if (!matches.length) {
    const empty = element('div', undefined, 'empty');
    empty.append(element('h3', hasData ? 'No matching homes' : 'No listings found'), element('p', hasData ? 'Adjust your filters. Listings missing a required field cannot match that filter.' : 'Try different criteria or check the data source.'));
    results.append(empty);
  } else matches.forEach(result => results.append(renderCard(result, criteria)));
}
function renderExternalLinks(criteria) {
  const container = document.querySelector('#external-links');
  const links = criteria.sources.includes('boligsiden') ? boligsidenLinks(criteria) : [];
  container.replaceChildren();
  container.hidden = !links.length;
  if (!links.length) return;
  container.append(element('span', 'Search on Boligsiden:'));
  for (const { label, url } of links) {
    const link = element('a', `${label} ↗`);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    container.append(link);
  }
}
async function addRoutes(homes, criteria, signal, render) {
  const key = googleKey.value.trim();
  if (!key) return { note: ' Add a Google Maps API key in settings to get travel times.', error: false };
  let missing = 0;
  for (const home of homes) {
    try {
      const route = await fetchTransitRoute(home.address, criteria, key, signal);
      if (route) home.routes = [route, ...(home.routes || [])];
      else missing++;
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      return { note: ` Travel-time lookup stopped: ${error.message}`, error: true };
    }
    render();
  }
  return { note: missing ? ` No public-transport route found for ${missing} listings.` : '', error: false };
}
async function addAreaData(homes, signal, render) {
  const targets = homes.filter(home => home.latitude != null && home.longitude != null);
  if (!targets.length) return { note: '', error: false };
  const failed = new Set();
  const attempt = async (service, lookup) => {
    if (failed.has(service)) return false;
    try { await lookup(); return true; }
    catch (error) {
      if (error.name === 'AbortError') throw error;
      failed.add(service);
      return false;
    }
  };
  let schools = null;
  await attempt('school scores', async () => {
    const response = await fetch('schools.json', { signal });
    if (!response.ok) throw new Error('School scores are unavailable.');
    schools = await response.json();
  });
  for (const home of targets) {
    const point = toUtm32(home.latitude, home.longitude);
    await Promise.all([
      home.noiseDb == null && attempt('noise maps', async () => {
        const { road, rail } = await remember(`noise:${home.address}`, () => lookupNoise(point, signal));
        const loudest = Math.max(road ?? 0, rail ?? 0);
        Object.assign(home, { noiseChecked: true, noiseRoad: road, noiseRail: rail, noiseDb: loudest || null });
      }),
      home.floodRisk == null && attempt('flood maps', async () => {
        const level = await remember(`flood:${home.address}`, () => lookupSeaLevel(point, signal));
        Object.assign(home, { floodChecked: true, floodLevelCm: level, floodRisk: floodRisk(level) });
      }),
      !home.schoolName && attempt('school districts', async () => {
        const key = `school:${home.address}`;
        const saved = cache.fresh(key, ADDRESS_AGE)?.value;
        const district = saved ? saved.district : await lookupSchoolDistrict(point, signal);
        if (!district) return;
        const score = findSchoolScore(district, schools);
        home.schoolName = score?.name.replace(/,.*$/, '') || district.name;
        if (score?.grade != null) home.schoolGrade = score.grade;
        if (score?.slug) home.schoolSlug = score.slug;
        if (score) schoolDetails.set(home, score);
        if (home.schoolDistanceKm != null) return;
        if (saved) {
          if (saved.distance != null) home.schoolDistanceKm = saved.distance;
          return;
        }
        await attempt('school distances', async () => {
          const school = await findSchoolLocation(home.schoolName, home, signal);
          if (school) home.schoolDistanceKm = Number(school.distance.toFixed(1));
          cache.set(key, { district, distance: home.schoolDistanceKm ?? null });
        });
      })
    ]);
    render();
  }
  return failed.size ? { note: ` Could not load: ${[...failed].join(', ')}.`, error: true } : { note: '', error: false };
}
async function runSearch() {
  validatePrice();
  if (!form.checkValidity()) {
    configuration.open = true;
    form.reportValidity();
    return;
  }
  if (!form.elements.destinationName.value.trim()) {
    configuration.open = true;
    message('Enter a destination name.', true);
    form.elements.destinationName.focus();
    return;
  }
  searchController?.abort();
  searchController = new AbortController();
  const signal = searchController.signal;
  const criteria = readCriteria();
  try {
    renderExternalLinks(criteria);
    if (!criteria.sources.length) {
      configuration.open = true;
      message('Select at least one listing source.', true);
      return;
    }
    if (!criteria.sources.includes('live') && !criteria.sources.includes('imported')) {
      results.replaceChildren();
      count.textContent = 'Opens on Boligsiden';
      hasSearched = true;
      message('Use the Boligsiden links to view results. Select Grundviden to list and rank homes here.');
      return;
    }
    if (!criteria.sources.includes('live')) {
      const selected = searchListingGroups(importedGroups(criteria), criteria, criteria.resultLimit).map(item => ({ ...item }));
      const showImported = () => renderResults(selected, { ...criteria, location: '' }, listings.length > 0);
      const note = `Searched ${listings.length} imported ${listings.length === 1 ? 'listing' : 'listings'}. Results are not live.`;
      showImported();
      hasSearched = true;
      message(note);
      const travel = await addRoutes(selected, criteria, signal, showImported);
      message(`${note}${travel.note} Checking noise, schools and flood risk…`, travel.error);
      const area = await addAreaData(selected, signal, showImported);
      message(`${note}${travel.note}${area.note}`, travel.error || area.error);
      return;
    }
    message('Searching Grundviden…');
    results.replaceChildren();
    count.textContent = 'Searching…';
    const data = await fetchListings(criteria, signal);
    const liveCriteria = { ...criteria, location: '' };
    const imported = criteria.sources.includes('imported') ? searchListingGroups(importedGroups(criteria), criteria, criteria.resultLimit).map(item => ({ ...item })) : [];
    const toGeocode = searchListingGroups(data.groups, liveCriteria, criteria.resultLimit);
    const combined = [...toGeocode, ...imported];
    const hasData = data.listings.length > 0 || (criteria.sources.includes('imported') && listings.length > 0);
    const areaNote = data.areas.length ? ` Areas: ${data.areas.map(item => `${item.input} → ${item.area}`).join(', ')}.` : '';
    let note = `Grundviden: received ${data.returned} of ${data.total} listings before local filtering (first page per area; totals may overlap)${data.skipped ? `; ${data.skipped} unsupported types omitted` : ''}.${areaNote}${criteria.sources.includes('imported') ? ` Also searched ${listings.length} imported listings.` : ''} DinGeo is not connected.`;
    if (data.savedAt) note += ` Using listings saved ${new Date(data.savedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.`;
    renderResults(combined, liveCriteria, hasData);
    hasSearched = true;
    if (googleKey.value.trim()) message(`${note} Looking up travel times…`);
    const travel = await addRoutes(combined, criteria, signal, () => renderResults(combined, liveCriteria, hasData));
    note += travel.note;
    let heatingNote = '';
    const unsavedHeating = toGeocode.filter(home => {
      const saved = cache.fresh(`heating:${home.address}`, ADDRESS_AGE);
      if (saved) Object.assign(home, saved.value);
      return !saved;
    });
    if (heatingEnabled.checked && unsavedHeating.some(item => item.sourceId != null)) {
      message(`${note} Looking up district heating…`);
      try {
        const conflicts = await findDistrictHeating(criteria, data.groups, unsavedHeating, signal, () => renderResults(combined, liveCriteria, hasData));
        if (conflicts) heatingNote = ` Conflicting heating data for ${conflicts} listings; shown as unknown.`;
        await findHeatingAreas(criteria, data.groups, unsavedHeating, signal);
        for (const { address, districtHeating = null, heatingArea = null } of unsavedHeating) {
          if (districtHeating !== null || heatingArea) cache.set(`heating:${address}`, { districtHeating, heatingArea });
        }
        renderResults(combined, liveCriteria, hasData);
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        heatingNote = ` District-heating lookup stopped: ${error.message}`;
        renderResults(combined, liveCriteria, hasData);
      }
    }
    message(toGeocode.length ? `${note}${heatingNote} Looking up coordinates…` : `${note}${heatingNote}`, travel.error || Boolean(heatingNote));
    let failed = 0;
    for (let index = 0; index < toGeocode.length; index++) {
      try {
        const coordinates = await findCoordinates(toGeocode[index].address, signal);
        if (coordinates) Object.assign(toGeocode[index], coordinates);
        else failed++;
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        failed += toGeocode.length - index;
        heatingNote += ` Coordinate lookup stopped: ${error.message}`;
        break;
      }
      renderResults(combined, liveCriteria, hasData);
    }
    message(`${note}${heatingNote} Checking noise, schools and flood risk…`, travel.error || Boolean(heatingNote));
    const area = await addAreaData(combined, signal, () => renderResults(combined, liveCriteria, hasData));
    renderResults(combined, liveCriteria, hasData);
    message(`${note}${heatingNote}${failed ? ` Coordinates unavailable for ${failed} listings.` : ''}${area.note}`, travel.error || area.error || Boolean(heatingNote));
  } catch (error) {
    if (error.name === 'AbortError') return;
    count.textContent = 'Search failed';
    message(error.message, true);
  }
}

restoreSettings();
syncLimit();
try { googleKey.value = localStorage.getItem(GOOGLE_KEY) || ''; }
catch { message('The saved Google Maps key could not be read.', true); }
googleKey.addEventListener('input', () => {
  try {
    const key = googleKey.value.trim();
    if (key) localStorage.setItem(GOOGLE_KEY, key);
    else localStorage.removeItem(GOOGLE_KEY);
  } catch { message('Could not save the Google Maps key in this browser.', true); }
});
try {
  const saved = localStorage.getItem(LISTINGS_KEY);
  if (saved) {
    listings = validateListings(JSON.parse(saved));
    message(`${listings.length} imported listings available. Select Search to analyze them.`);
  }
} catch { message('Saved listings could not be read. Import the dataset again.', true); }
form.addEventListener('input', () => {
  validatePrice();
  if (save(SETTINGS_KEY, settings()) && hasSearched) message('Settings saved. Select Search to update the results.');
});
form.addEventListener('change', () => save(SETTINGS_KEY, settings()));
limitEnabled.addEventListener('change', syncLimit);
for (const source of document.querySelectorAll('input[name=sources]')) {
  source.addEventListener('change', () => {
    if (save(SETTINGS_KEY, settings()) && hasSearched) message('Settings saved. Select Search to update the results.');
  });
}
form.addEventListener('invalid', () => { configuration.open = true; }, true);
form.addEventListener('submit', event => { event.preventDefault(); runSearch(); });
price.addEventListener('blur', () => {
  const amount = validatePrice();
  if (!Number.isNaN(amount)) {
    price.value = formatPrice(amount);
    save(SETTINGS_KEY, settings());
  }
});
for (const [id, delta] of [['price-down', -100000], ['price-up', 100000]]) {
  document.querySelector(`#${id}`).addEventListener('click', () => {
    const amount = validatePrice();
    if (Number.isNaN(amount)) { price.reportValidity(); return; }
    const next = Math.max(0, (amount ?? 0) + delta);
    if (!Number.isSafeInteger(next)) { message('Maximum price is too large.', true); return; }
    price.value = formatPrice(next);
    if (save(SETTINGS_KEY, settings()) && hasSearched) message('Settings saved. Select Search to update the results.');
  });
}
document.querySelector('#reset').addEventListener('click', () => {
  form.reset();
  syncLimit();
  price.setCustomValidity('');
  if (save(SETTINGS_KEY, settings())) message('Default settings restored. Select Search to update results.');
});
file.addEventListener('change', async () => {
  const selected = file.files[0];
  if (!selected) return;
  try {
    const imported = validateListings(JSON.parse(await selected.text()));
    if (!save(LISTINGS_KEY, imported)) return;
    searchController?.abort();
    listings = imported;
    document.querySelector('input[name=sources][value=imported]').checked = true;
    if (!save(SETTINGS_KEY, settings())) return;
    results.replaceChildren();
    count.textContent = 'Not searched yet';
    hasSearched = false;
    message(`${listings.length} ${listings.length === 1 ? 'listing' : 'listings'} imported. Select Search to analyze them.`);
  } catch (error) { message(`Import failed: ${error.message}`, true); }
  finally { file.value = ''; }
});
document.querySelector('#clear-cache').addEventListener('click', () => {
  cache.clear();
  message('Saved lookups removed. The next search fetches everything again.');
});
document.querySelector('#clear-data').addEventListener('click', () => {
  try {
    searchController?.abort();
    localStorage.removeItem(LISTINGS_KEY);
    listings = [];
    results.replaceChildren();
    count.textContent = 'Not searched yet';
    hasSearched = false;
    message('Imported listings removed from this browser.');
  } catch { message('Could not remove listings from browser storage.', true); }
});
