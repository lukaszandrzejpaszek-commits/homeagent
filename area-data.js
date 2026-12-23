// School district, noise and sea-flood lookups from open Danish services for one coordinate.
const SCHOOL_SQL = 'https://geofa.geodanmark.dk/api/v2/sql/fkg';
const MAP_URL = 'https://tilecache2-miljoegis.mim.dk/gwc/service/wms';
const HALF_WINDOW = 15; // metres around the address point
const PIXELS = 15;

// Colours of the Danish Environmental Protection Agency's 2022 noise maps, quietest first. Each band is 5 dB wide.
const NOISE_COLOURS = [[254, 254, 0], [254, 151, 0], [254, 48, 0], [151, 48, 202], [0, 101, 254]];
// Lowest dB (Lden) of the first band in the maps' legends.
export const ROAD_BASE = 53;
export const RAIL_BASE = 54;
const ROAD_LAYERS = ['theme-dk_noise2022_vej_1_5m', 'theme-dk_noise2022_stoerre_veje_1_5m'];
const RAIL_LAYERS = ['theme-dk_noise2022_jernbane_1_5m'];
const HIGHEST_SEA_LEVEL = 290;

// Latitude/longitude to ETRS89 / UTM zone 32N (EPSG:25832).
export function toUtm32(latitude, longitude) {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const phi = latitude * Math.PI / 180;
  const n = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const t = Math.tan(phi) ** 2, c = ep2 * Math.cos(phi) ** 2;
  const A = Math.cos(phi) * (longitude - 9) * Math.PI / 180;
  const m = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi
    - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * phi)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * phi)
    - (35 * e2 ** 3 / 3072) * Math.sin(6 * phi));
  return {
    x: 500000 + k0 * n * (A + (1 - t + c) * A ** 3 / 6 + (5 - 18 * t + t ** 2 + 72 * c - 58 * ep2) * A ** 5 / 120),
    y: k0 * (m + n * Math.tan(phi) * (A ** 2 / 2 + (5 - t + 9 * c + 4 * c ** 2) * A ** 4 / 24
      + (61 - 58 * t + t ** 2 + 600 * c - 330 * ep2) * A ** 6 / 720))
  };
}

// A colour or water must cover at least 5% of the window so a single edge pixel does not count.
const covers = (count, pixels) => count >= pixels.length / 4 * 0.05;

export function noiseBand(pixels, base) {
  const counts = new Map();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] <= 40) continue;
    const band = NOISE_COLOURS.findIndex(rgb => rgb.every((value, channel) => Math.abs(value - pixels[i + channel]) <= 24));
    if (band >= 0) counts.set(band, (counts.get(band) || 0) + 1);
  }
  const bands = [...counts].filter(([, count]) => covers(count, pixels)).map(([band]) => band);
  return bands.length ? base + 5 * Math.max(...bands) : null;
}

export function isFlooded(pixels) {
  let wet = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 40) wet++;
  return covers(wet, pixels);
}

export async function readMap(layer, { x, y }, signal) {
  const url = new URL(MAP_URL);
  for (const [name, value] of Object.entries({
    servicename: 'noise', service: 'WMS', version: '1.1.1', request: 'GetMap', layers: layer, styles: '', srs: 'EPSG:25832',
    bbox: [x - HALF_WINDOW, y - HALF_WINDOW, x + HALF_WINDOW, y + HALF_WINDOW].join(','), width: PIXELS, height: PIXELS, format: 'image/png'
  })) url.searchParams.set(name, value);
  const response = await fetch(url, { signal });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/png')) throw new Error('The government map service did not return a map.');
  const bitmap = await createImageBitmap(await response.blob());
  const canvas = Object.assign(document.createElement('canvas'), { width: PIXELS, height: PIXELS });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0);
  return context.getImageData(0, 0, PIXELS, PIXELS).data;
}

async function loudest(layers, base, point, signal, read) {
  const bands = await Promise.all(layers.map(async layer => noiseBand(await read(layer, point, signal), base)));
  const found = bands.filter(band => band !== null);
  return found.length ? Math.max(...found) : null;
}

export async function lookupNoise(point, signal, read = readMap) {
  const [road, rail] = await Promise.all([loudest(ROAD_LAYERS, ROAD_BASE, point, signal, read), loudest(RAIL_LAYERS, RAIL_BASE, point, signal, read)]);
  return { road, rail };
}

// Lowest sea level in cm (steps of 10) that puts water at the point, or null if dry at the highest level.
export async function lookupSeaLevel(point, signal, read = readMap) {
  const wet = async level => isFlooded(await read(`theme-klimatilp-raster-hav${String(level).padStart(3, '0')}cm`, point, signal));
  if (!await wet(HIGHEST_SEA_LEVEL)) return null;
  let low = 0, high = HIGHEST_SEA_LEVEL / 10;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (await wet(middle * 10)) high = middle;
    else low = middle + 1;
  }
  return low * 10;
}

export async function lookupSchoolDistrict({ x, y }, signal) {
  const url = new URL(SCHOOL_SQL);
  url.searchParams.set('format', 'geojson');
  url.searchParams.set('q', `SELECT udd_distrikt_navn, udd_distrikt_type, starttrin, slutttrin, kommunekode FROM fkg.t_5710_born_skole_dis WHERE statuskode = 3 AND ST_Intersects(geometri, ST_SetSRID(ST_MakePoint(${Number(x.toFixed(1))}, ${Number(y.toFixed(1))}), 25832))`);
  const response = await fetch(url, { signal });
  const data = response.ok ? await response.json() : null;
  if (!Array.isArray(data?.features)) throw new Error('The school district service returned an invalid response.');
  return basicSchoolDistrict(data.features.map(feature => feature.properties));
}

// Preschool and 10th-class districts overlap the ordinary ones; prefer the district whose school ends at 9th class.
export function basicSchoolDistrict(rows) {
  const district = rows
    .filter(item => item?.udd_distrikt_navn && item.udd_distrikt_type === 'Skole' && !/^(10\.|Førskole)/.test(item.starttrin || ''))
    .sort((a, b) => Number(b.slutttrin === '9. klasse') - Number(a.slutttrin === '9. klasse'))[0];
  return district ? { name: district.udd_distrikt_navn.trim(), municipality: district.kommunekode } : null;
}

export const schoolKey = name => name.toLocaleLowerCase('da-DK')
  .replace(/,.*$/, '').replace(/\s*(skole)?distrikt$/, '')
  .replace(/æ/g, 'ae').replace(/ø/g, 'oe').replace(/å/g, 'aa').replace(/[^a-z0-9]+/g, ' ').trim();

export function findSchoolScore(district, snapshot) {
  const schools = snapshot?.municipalities?.[district.municipality] || [];
  const target = schoolKey(district.name);
  const exact = schools.find(school => schoolKey(school.name) === target);
  if (exact) return exact;
  const partial = schools.filter(school => schoolKey(school.name).startsWith(`${target} `) || target.startsWith(`${schoolKey(school.name)} `));
  return partial.length === 1 ? partial[0] : null;
}

export const floodRisk = level => level === null ? 'low' : level <= 200 ? 'high' : 'medium';
