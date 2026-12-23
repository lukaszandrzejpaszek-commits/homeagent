// Links from a result card to the pages where each value can be checked.
import { toUtm32 } from './area-data.js';

const GRUNDVIDEN = 'https://grundviden.dk';
const NOISE_MAP_LAYERS = ['theme-dk_noise2022_vej_1_5m', 'theme-dk_noise2022_stoerre_veje_1_5m', 'theme-dk_noise2022_jernbane_1_5m'];

export function grundvidenSlug(item) {
  if (item.slug) return item.slug;
  const match = item.address.match(/^([^,]+?\s\d+\s?[A-Za-z]?)\s*(?:,.*)?,\s*(\d{4})\s/);
  if (!match) return null;
  const street = match[1].replace(/(\d)\s+([A-Za-z])$/, '$1$2').toLocaleLowerCase('da-DK')
    .replace(/æ/g, 'ae').replace(/ø/g, 'oe').replace(/å/g, 'aa').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${street}-${match[2]}`;
}

function miljoegis(profile, item, halfWidth, layers) {
  const { x, y } = toUtm32(item.latitude, item.longitude);
  const extent = [x - halfWidth, y - halfWidth, x + halfWidth, y + halfWidth].map(Math.round).join('+');
  return `https://miljoegis.mim.dk/spatialmap?profile=${profile}&mapext=${extent}&layers=${layers.join('+')}`;
}

export function sourceLinks(item) {
  const slug = grundvidenSlug(item);
  const page = slug && `${GRUNDVIDEN}/adresse/${encodeURIComponent(slug)}`;
  const located = item.latitude != null && item.longitude != null;
  // The sea-level layer at the level that reaches the home, or the highest checked level if it stays dry.
  const level = String((item.floodLevelCm ?? 290) / 100).replace('.', '_');
  return {
    energy: page && `${page}#energi`,
    heating: page && (located ? `${GRUNDVIDEN}/kort?adr=${encodeURIComponent(slug)}&lfjernvarme=1#15/${item.latitude}/${item.longitude}` : `${page}#energi`),
    noise: located ? miljoegis('noise', item, 150, NOISE_MAP_LAYERS) : null,
    school: item.schoolSlug ? `${GRUNDVIDEN}/skole/${encodeURIComponent(item.schoolSlug)}` : page && `${page}#skoler`,
    flood: located ? miljoegis('miljoegis-klimatilpasningsplaner', item, 300, [`theme-gst-havvandpaaland_${level}`]) : null
  };
}
