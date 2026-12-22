export const ENERGY = ['A2020', 'A2015', 'A2010', 'A', 'B', 'C', 'D', 'E', 'F', 'G'];
const TYPES = ['house', 'townhouse', 'apartment'];
const FLOOD = ['low', 'medium', 'high'];
const NUMERIC_FIELDS = ['price', 'area', 'rooms', 'noiseDb', 'schoolDistanceKm'];
const ROUTE_FIELDS = ['travelMinutes', 'transfers', 'walkingMeters'];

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
    for (const field of ['location', 'url', 'source', 'areaDataSource']) {
      if (item[field] != null && typeof item[field] !== 'string') throw new Error(`${prefix}: ${field} must be text.`);
    }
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
const clamp = value => Math.max(0, Math.min(1, value));
const has = value => value !== null && value !== undefined;
const lower = (value, threshold) => clamp(1 - value / threshold);

export function searchListings(listings, criteria) {
  const location = normalize(criteria.location);
  const destination = normalize(criteria.destination);
  const routeLimit = [criteria.maxTravelMinutes, criteria.maxTransfers, criteria.maxWalkingMeters].some(has);
  if (routeLimit && !destination) throw new Error('Enter a destination when setting transport limits.');
  return listings.flatMap(item => {
    if (!criteria.types.includes(item.type)) return [];
    if (location && !normalize(`${item.address} ${item.location || ''}`).includes(location)) return [];
    if (has(criteria.maxPrice) && (!has(item.price) || item.price > criteria.maxPrice)) return [];
    if (has(criteria.minArea) && (!has(item.area) || item.area < criteria.minArea)) return [];
    if (has(criteria.minRooms) && (!has(item.rooms) || item.rooms < criteria.minRooms)) return [];
    if (criteria.minEnergy && (!item.energy || ENERGY.indexOf(item.energy) > ENERGY.indexOf(criteria.minEnergy))) return [];
    const route = destination ? (item.routes || []).find(entry => normalize(entry.destination) === destination) : undefined;
    if (has(criteria.maxTravelMinutes) && (!has(route?.travelMinutes) || route.travelMinutes > criteria.maxTravelMinutes)) return [];
    if (has(criteria.maxTransfers) && (!has(route?.transfers) || route.transfers > criteria.maxTransfers)) return [];
    if (has(criteria.maxWalkingMeters) && (!has(route?.walkingMeters) || route.walkingMeters > criteria.maxWalkingMeters)) return [];

    const measures = [
      ['price', item.price, value => lower(value, criteria.maxPrice || 10000000)],
      ['area', item.area, value => clamp(value / Math.max((criteria.minArea || 80) * 2, 1))],
      ['rooms', item.rooms, value => clamp(value / Math.max((criteria.minRooms || 3) * 2, 1))],
      ['energy', item.energy, value => 1 - ENERGY.indexOf(value) / (ENERGY.length - 1)],
      ['noise', item.noiseDb, value => clamp((80 - value) / 40)],
      ['school', item.schoolDistanceKm, value => lower(value, 5)],
      ['flood', item.floodRisk, value => ({ low: 1, medium: 0.5, high: 0 })[value]],
      ['travel', route?.travelMinutes, value => lower(value, criteria.maxTravelMinutes || 120)],
      ['transfers', route?.transfers, value => lower(value, 4)],
      ['walking', route?.walkingMeters, value => lower(value, criteria.maxWalkingMeters || 3000)]
    ];
    let score = 0, available = 0, total = 0;
    const missing = [];
    for (const [name, value, calculate] of measures) {
      const weight = criteria.weights[name];
      total += weight;
      if (weight && has(value)) {
        available += weight;
        score += weight * calculate(value);
      } else if (weight) missing.push(name);
    }
    return [{ listing: item, route, score: available ? Math.round(score / available * 100) : null, coverage: total ? Math.round(available / total * 100) : 0, missing }];
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.coverage - a.coverage);
}
