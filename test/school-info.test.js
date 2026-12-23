import test from 'node:test';
import assert from 'node:assert/strict';
import { schoolSummary } from '../school-info.js';

test('summarises a school against the national figures', () => {
  const rows = schoolSummary({
    grade: 7.8, nationalGrade: 7.3, gradeYear: 2024, students: 742,
    lift: { actual: 6.8, expected: 7.2, value: -0.4, certain: false, year: 2025 },
    wellbeing: { school: 3.7, country: 3.6, year: 2025 },
    studentTrend: { direction: 'falling', percent: 13, since: '2019/2020' }
  });
  assert.deepEqual(rows.map(row => [row.label, row.value]), [['Grade average', '7.8'], ['Lift', '−0.4'], ['Well-being', '3.7 / 5'], ['Pupils', '742']]);
  assert.match(rows[0].note, /^0\.5 above the national average of 7\.3/);
  assert.match(rows[1].note, /6\.8; 7\.2 was expected/);
  assert.match(rows[2].note, /^0\.1 above/);
  assert.equal(rows[3].note, '13% fewer than in 2019/2020');
});

test('leaves out figures the school does not publish', () => {
  assert.deepEqual(schoolSummary({ grade: null, students: 67 }), [{ label: 'Pupils', value: '67', note: '' }]);
  assert.deepEqual(schoolSummary({}), []);
});
