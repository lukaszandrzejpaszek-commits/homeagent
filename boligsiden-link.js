// Builds links to Boligsiden's own search pages. No listing data is fetched.
const TYPE_SLUGS = { house: 'villa', townhouse: 'raekkehus', apartment: 'ejerlejlighed' };
const KNOWN_AREAS = {
  roskilde: 'kommune/roskilde',
  valby: 'postnummer/2500',
  greve: 'kommune/greve',
  gentoft: 'kommune/gentofte',
  gentofte: 'kommune/gentofte',
  soborg: 'postnummer/2860'
};

const slug = value => value.toLocaleLowerCase('da-DK')
  .replace(/æ/g, 'ae').replace(/ø/g, 'oe').replace(/å/g, 'aa')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function areaPath(location) {
  if (/^\d{4}$/.test(location)) return `postnummer/${location}`;
  const name = slug(location);
  const key = name.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/aa/g, 'a');
  return KNOWN_AREAS[key] || (name && `by/${name}`);
}

export function boligsidenLinks(criteria) {
  if (!criteria.types.length) return [];
  const areas = new Map();
  for (const location of criteria.location.split(',').map(value => value.trim()).filter(Boolean)) {
    const path = areaPath(location);
    if (path && !areas.has(path)) areas.set(path, location);
  }
  if (!areas.size) areas.set('', 'All Denmark');
  return [...areas].map(([path, label]) => {
    const types = criteria.types.map(type => TYPE_SLUGS[type]).join(',');
    const url = new URL(`https://www.boligsiden.dk/${path ? `${path}/` : ''}tilsalg/${types}`);
    if (criteria.maxPrice != null) url.searchParams.set('priceMax', String(criteria.maxPrice));
    if (criteria.minArea != null) url.searchParams.set('areaMin', String(criteria.minArea));
    if (criteria.minRooms != null) url.searchParams.set('numberOfRoomsMin', String(Math.ceil(criteria.minRooms)));
    return { label, url: url.href };
  });
}
