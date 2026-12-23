import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSchoolPage } from '../scripts/parse-school.mjs';

const page = `# Mosedeskolen

**Karaktergennemsnit 7,8 (2024, bundne prøver i 9. klasse) - 0,5 over landsgennemsnittet (7,3). 742 elever.**

Elevtal: faldende (13 % færre elever end i 2019/2020).

## Trivsel (2025)

- Faglig trivsel: 3,7 / 3,6 / 3,6
- Generel trivsel: 3,7 / 3,5 / 3,6

## Løfter skolen eleverne? (2025)

- Alle bundne prøvefag: skolen 6,8, forventet 7,2, løft -0,4*
`;

test('reads grade, pupil, well-being and lift figures from a school page', () => {
  assert.deepEqual(parseSchoolPage(page), {
    gradeYear: 2024, nationalGrade: 7.3, students: 742,
    studentTrend: { direction: 'falling', percent: 13, since: '2019/2020' },
    wellbeing: { school: 3.7, country: 3.6, year: 2025 },
    lift: { actual: 6.8, expected: 7.2, value: -0.4, certain: true, year: 2025 }
  });
  assert.deepEqual(parseSchoolPage('# Empty school\n\n**67 elever.**\n'), { students: 67 });
});
