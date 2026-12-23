// Rebuilds schools.json from Grundviden's school rankings: node scripts/update-schools.mjs
import { writeFile } from 'node:fs/promises';
import { parseSchoolPage } from './parse-school.mjs';

const MUNICIPALITIES = {
  101: 'koebenhavn', 147: 'frederiksberg', 151: 'ballerup', 153: 'broendby', 157: 'gentofte', 159: 'gladsaxe',
  161: 'glostrup', 163: 'herlev', 165: 'albertslund', 167: 'hvidovre', 169: 'hoeje-taastrup', 173: 'lyngby-taarbaek',
  175: 'roedovre', 183: 'ishoej', 185: 'taarnby', 187: 'vallensbaek', 230: 'rudersdal', 253: 'greve', 259: 'koege',
  265: 'roskilde', 269: 'solroed'
};

const text = html => html.replace(/<[^>]+>/g, '')
  .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&shy;/g, '').replace(/&amp;/g, '&').trim();
const number = value => /^\d+(,\d+)?$/.test(value) ? Number(value.replace(',', '.')) : null;

const municipalities = {};
for (const [code, slug] of Object.entries(MUNICIPALITIES)) {
  const response = await fetch(`https://grundviden.dk/skoler/${slug}`);
  if (!response.ok) throw new Error(`${slug}: HTTP ${response.status}`);
  const html = await response.text();
  const schools = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].flatMap(([, row]) => {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, cell]) => cell);
    const page = cells[1]?.match(/href="\/skole\/([^"?#]+)"/)?.[1];
    return cells.length === 6 ? [{ name: text(cells[1]), grade: number(text(cells[2])), slug: page ? decodeURIComponent(page) : null }] : [];
  });
  if (!schools.length) throw new Error(`${slug}: no schools found; the page layout may have changed.`);
  for (const school of schools.filter(item => item.slug)) {
    await new Promise(resolve => setTimeout(resolve, 800));
    const page = await fetch(`https://grundviden.dk/skole/${encodeURIComponent(school.slug)}.md`);
    if (page.status === 429) throw new Error('Grundviden rate limit reached. Try again later.');
    if (page.ok) Object.assign(school, parseSchoolPage(await page.text()));
    else console.warn(`${school.slug}: HTTP ${page.status}, no details`);
  }
  municipalities[code] = schools;
  console.log(`${slug}: ${schools.length} schools`);
  await new Promise(resolve => setTimeout(resolve, 1500));
}

await writeFile(new URL('../schools.json', import.meta.url), `${JSON.stringify({
  retrieved: new Date().toISOString().slice(0, 10),
  source: 'Børne- og Undervisningsministeriet (uddannelsesstatistik.dk) via grundviden.dk',
  municipalities
})}\n`);
