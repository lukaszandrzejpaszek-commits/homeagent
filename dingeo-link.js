// Builds the address page link on DinGeo, e.g. /adresse/2860-søborg/novembervej-9/2-th/. No data is fetched.
const slug = value => value.toLocaleLowerCase('da-DK').replace(/\./g, ' ').trim().replace(/[\s/]+/g, '-');

export function dingeoUrl(address) {
  const match = address.match(/^([^,]+?\s\d+\s?[A-Za-z]?)\s*(?:,\s*(.+?))?,\s*(\d{4})\s+([^,]+)$/);
  if (!match) return null;
  const [, street, middle = '', postcode, city] = match;
  // A part before the postcode is either floor and door, or a village name that the link leaves out.
  const unit = middle.match(/(?:^|,\s*)((?:st|kl|\d{1,2})\.?(?:\s+(?:th|tv|mf|\d{1,4})\.?)?)(?=,|$)/i)?.[1];
  const path = [`${postcode}-${slug(city)}`, slug(street.replace(/(\d)\s+([A-Za-z])$/, '$1$2')), unit && slug(unit)].filter(Boolean);
  return new URL(`https://www.dingeo.dk/adresse/${path.map(encodeURIComponent).join('/')}/`).href;
}
