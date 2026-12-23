export const ENERGY = ['A2020', 'A2015', 'A2010', 'A', 'B', 'C', 'D', 'E', 'F', 'G'];
const TYPES = ['house', 'townhouse', 'apartment'];
const FLOOD = ['low', 'medium', 'high'];
const NUMERIC_FIELDS = ['price', 'area', 'rooms', 'noiseDb', 'schoolDistanceKm', 'schoolGrade'];
const ROUTE_FIELDS = ['travelMinutes', 'transfers', 'walkingMeters', 'walkingMinutes'];

export function validateListings(value) {
  const listings = Array.isArray(value) ? value : value?.listings;
  if (!Array.isArray(listings)) throw new Error('The JSON must be an array or an object containing a listings array.');
  return listings.map((item, index) => {
    const prefix = `Listing ${index + 1}`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`${prefix} must be an object.`);
    if (typeof item.address !== 'string' || !item.address.trim()) throw new Error(`${prefix} requires an address.`);
    if (!TYPES.includes(item.type)) throw new Error(`${prefix} has an invalid type.`);
    for (const field of NUMERIC_FIELDS) {
      if (item[field] != null && (typeof item[field] !== 'number' || !Number.isFinite(item[field]) || item[field] < 0)) throw new Error(`${prefix}: ${field} must be a non-negative number.`);
    }
    if (item.energy != null && !ENERGY.includes(item.energy)) throw new Error(`${prefix} has an invalid energy rating.`);
    if (item.floodRisk != null && !FLOOD.includes(item.floodRisk)) throw new Error(`${prefix} has an invalid flood risk.`);
    if (item.districtHeating != null && typeof item.districtHeating !== 'boolean') throw new Error(`${prefix}: districtHeating must be true or false.`);
    for (const field of ['location', 'url', 'imageUrl', 'source', 'areaDataSource', 'schoolName']) {
      if (item[field] != null && typeof item[field] !== 'string') throw new Error(`${prefix}: ${field} must be text.`);
    }
    if (item.latitude != null && (typeof item.latitude !== 'number' || !Number.isFinite(item.latitude) || item.latitude < -90 || item.latitude > 90)) throw new Error(`${prefix}: latitude must be between -90 and 90.`);
    if (item.longitude != null && (typeof item.longitude !== 'number' || !Number.isFinite(item.longitude) || item.longitude < -180 || item.longitude > 180)) throw new Error(`${prefix}: longitude must be between -180 and 180.`);
    if ((item.latitude == null) !== (item.longitude == null)) throw new Error(`${prefix}: both latitude and longitude are required together.`);
    if (item.routes != null && !Array.isArray(item.routes)) throw new Error(`${prefix}: routes must be an array.`);
    for (const route of item.routes || []) {
      if (!route || typeof route !== 'object' || typeof route.destination !== 'string' || !route.destination.trim()) throw new Error(`${prefix}: every route needs a destination.`);
      if (route.departure != null && typeof route.departure !== 'string') throw new Error(`${prefix}: route departure must be text.`);
      for (const field of ROUTE_FIELDS) {
        if (route[field] != null && (typeof route[field] !== 'number' || !Number.isFinite(route[field]) || route[field] < 0)) throw new Error(`${prefix}: ${field} must be a non-negative number.`);
      }
    }
    return item;
  });
}

const normalize = text => text.trim().toLocaleLowerCase('da-DK');
const normalizeLocation = text => normalize(text).replace(/æ|ae/g, 'a').replace(/ø|oe/g, 'o').replace(/å|aa/g, 'a').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const clamp = value => Math.max(0, Math.min(1, value));
const has = value => value !== null && value !== undefined;
const lower = (value, threshold) => clamp(1 - value / threshold);
const compareResults = (a, b) => (b.score ?? -1) - (a.score ?? -1) || b.coverage - a.coverage;

export function nextMonday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const value = type => Number(parts.find(part => part.type === type).value);
  const date = new Date(Date.UTC(value('year'), value('month') - 1, value('day')));
  const days = (1 - date.getUTCDay() + 7) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function distanceKm(lat1, lon1, lat2, lon2) {
  const radians = degrees => degrees * Math.PI / 180;
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

function matchesDeparture(departure, time) {
  if (!departure) return false;
  const match = departure.match(/(?:^|[T\s])(\d{2}:\d{2})(?::\d{2})?(?=$|[\sZ+-])/);
  return match?.[1] === time;
}

export function searchListings(listings, criteria) {
  const locations = criteria.location.split(',').map(normalizeLocation).filter(Boolean);
  const destination = normalize(criteria.destination);
  const routeLimit = [criteria.maxTravelMinutes, criteria.maxTransfers, criteria.maxWalkingMeters].some(has);
  if (routeLimit && !destination) throw new Error('Enter a destination when setting transport limits.');
  return listings.flatMap(item => {
    if (!criteria.types.includes(item.type)) return [];
    if (locations.length && !locations.some(location => normalizeLocation(`${item.address} ${item.location || ''}`).includes(location))) return [];
    if (has(criteria.maxPrice) && (!has(item.price) || item.price > criteria.maxPrice)) return [];
    if (has(criteria.minArea) && (!has(item.area) || item.area < criteria.minArea)) return [];
    if (has(criteria.minRooms) && (!has(item.rooms) || item.rooms < criteria.minRooms)) return [];
    if (criteria.minEnergy && (!item.energy || ENERGY.indexOf(item.energy) > ENERGY.indexOf(criteria.minEnergy))) return [];
    const route = destination ? (item.routes || []).find(entry => normalize(entry.destination) === destination
      && (!criteria.departureTime || matchesDeparture(entry.departure, criteria.departureTime))
      && (!criteria.departureDate || entry.departure?.startsWith(`${criteria.departureDate} `) || entry.departure?.startsWith(`${criteria.departureDate}T`))) : undefined;
    if (has(criteria.maxTravelMinutes) && (!has(route?.travelMinutes) || route.travelMinutes > criteria.maxTravelMinutes)) return [];
    if (has(criteria.maxTransfers) && (!has(route?.transfers) || route.transfers > criteria.maxTransfers)) return [];
    if (has(criteria.maxWalkingMeters) && (!has(route?.walkingMeters) || route.walkingMeters > criteria.maxWalkingMeters)) return [];

    const distance = has(item.latitude) && has(item.longitude) && has(criteria.destinationLatitude) && has(criteria.destinationLongitude)
      ? distanceKm(item.latitude, item.longitude, criteria.destinationLatitude, criteria.destinationLongitude) : null;
    const measures = [
      ['price', item.price, value => lower(value, criteria.maxPrice || 10000000)],
      ['area', item.area, value => clamp(value / Math.max((criteria.minArea || 80) * 2, 1))],
      ['rooms', item.rooms, value => clamp(value / Math.max((criteria.minRooms || 3) * 2, 1))],
      ['energy', item.energy, value => 1 - ENERGY.indexOf(value) / (ENERGY.length - 1)],
      // The noise maps start at 53 dB, so a checked home without a mapped band counts as just below it.
      ['noise', item.noiseDb ?? (item.noiseChecked ? 52 : null), value => clamp((80 - value) / 40)],
      ['school', item.schoolDistanceKm, value => lower(value, 5)],
      ['grade', item.schoolGrade, value => clamp((value - 5) / 4)],
      ['flood', item.floodRisk, value => ({ low: 1, medium: 0.5, high: 0 })[value]],
      ['travel', route?.travelMinutes, value => lower(value, criteria.maxTravelMinutes || 120)],
      ['transfers', route?.transfers, value => lower(value, 4)],
      ['walking', route?.walkingMinutes, value => lower(value, 45)],
      ['distance', distance, value => lower(value, 50)]
    ];
    let score = 0, available = 0, total = 0;
    const missing = [];
    for (const [name, value, calculate] of measures) {
      const weight = criteria.weights[name] ?? 0;
      total += weight;
      if (weight && has(value)) {
        available += weight;
        score += weight * calculate(value);
      } else if (weight) missing.push(name);
    }
    return [{ listing: item, route, distance, score: available ? Math.round(score / available * 100) : null, coverage: total ? Math.round(available / total * 100) : 0, missing }];
  }).sort(compareResults);
}

export function searchListingGroups(groups, criteria, limit) {
  if (limit != null && (!Number.isSafeInteger(limit) || limit < 1)) throw new Error('The per-location limit must be a positive whole number.');
  const entries = new Map();
  groups.forEach((group, index) => {
    for (const result of searchListings(group.listings, { ...criteria, location: group.location })) {
      if (!entries.has(result.listing)) entries.set(result.listing, { result, groups: [] });
      const membership = entries.get(result.listing).groups;
      if (!membership.includes(index)) membership.push(index);
    }
  });
  const counts = groups.map(() => 0);
  return [...entries.values()].sort((a, b) => compareResults(a.result, b.result)).flatMap(entry => {
    if (limit != null && entry.groups.some(index => counts[index] >= limit)) return [];
    for (const index of entry.groups) counts[index]++;
    return [entry.result.listing];
  });
}
