const ENDPOINT = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const FIELDS = [
  'routes.duration',
  'routes.distanceMeters',
  'routes.legs.steps.travelMode',
  'routes.legs.steps.staticDuration',
  'routes.legs.steps.distanceMeters',
  'routes.legs.steps.transitDetails.transitLine.name',
  'routes.legs.steps.transitDetails.transitLine.nameShort',
  'routes.legs.steps.transitDetails.transitLine.vehicle.type',
  'routes.legs.steps.transitDetails.transitLine.agencies'
].join(',');

const VEHICLES = {
  BUS: '🚌 Bus', INTERCITY_BUS: '🚌 Bus', TROLLEYBUS: '🚌 Bus',
  SUBWAY: '🚇 Metro', METRO_RAIL: '🚇 Metro',
  RAIL: '🚆 Train', HEAVY_RAIL: '🚆 Train', COMMUTER_TRAIN: '🚆 Train', HIGH_SPEED_TRAIN: '🚆 Train', LONG_DISTANCE_TRAIN: '🚆 Train',
  LIGHT_RAIL: '🚊 Light rail', TRAM: '🚊 Tram', FERRY: '⛴ Ferry'
};

function lineLabel(line) {
  return [VEHICLES[line?.vehicle?.type], line?.nameShort || line?.name].filter(Boolean).join(' ');
}

// Converts a Copenhagen wall-clock time to the UTC timestamp the API expects.
export function copenhagenTimestamp(date, time) {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(wall).map(part => [part.type, part.value]));
  const shown = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`);
  return new Date(wall - (shown - wall)).toISOString();
}

const seconds = value => Number.parseFloat(value) || 0;
const sum = (items, pick) => items.reduce((total, item) => total + pick(item), 0);

export function parseRoute(data) {
  const route = data?.routes?.[0];
  if (!route?.duration) return null;
  const steps = (route.legs || []).flatMap(leg => leg.steps || []);
  const walks = steps.filter(step => step.travelMode === 'WALK');
  const rides = steps.filter(step => step.transitDetails);
  const agencies = new Map();
  for (const ride of rides) {
    for (const agency of ride.transitDetails.transitLine?.agencies || []) {
      if (agency.name) agencies.set(agency.name, { name: agency.name, uri: agency.uri || null });
    }
  }
  return {
    travelMinutes: Math.round(seconds(route.duration) / 60),
    distanceMeters: route.distanceMeters ?? null,
    transfers: Math.max(0, rides.length - 1),
    walkingMinutes: Math.round(sum(walks, step => seconds(step.staticDuration)) / 60),
    walkingMeters: sum(walks, step => step.distanceMeters || 0),
    lines: rides.map(ride => lineLabel(ride.transitDetails.transitLine)).filter(Boolean),
    agencies: [...agencies.values()]
  };
}

export async function fetchTransitRoute(address, criteria, key, signal) {
  let response;
  try {
    response = await fetch(ENDPOINT, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELDS },
      body: JSON.stringify({
        origin: { address: `${address}, Denmark` },
        destination: { location: { latLng: { latitude: criteria.destinationLatitude, longitude: criteria.destinationLongitude } } },
        travelMode: 'TRANSIT',
        departureTime: copenhagenTimestamp(criteria.departureDate, criteria.departureTime)
      })
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Could not connect to Google Maps. Check the API key restrictions and your connection.');
  }
  const data = await response.json().catch(error => {
    if (error.name === 'AbortError') throw error;
    return null;
  });
  if (!response.ok) throw new Error(`Google Maps: ${data?.error?.message || `HTTP ${response.status}`}`);
  if (!data) throw new Error('Google Maps returned an invalid response.');
  const route = parseRoute(data);
  return route && {
    ...route,
    destination: criteria.destination,
    departure: `${criteria.departureDate} ${criteria.departureTime} Europe/Copenhagen`,
    provider: 'Google Maps'
  };
}
