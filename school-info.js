// Turns a school's snapshot figures into the rows shown when hovering the School box.
const one = value => value.toFixed(1);

function compare(value, reference) {
  const difference = Math.round((value - reference) * 10) / 10;
  if (difference === 0) return 'level with';
  return `${one(Math.abs(difference))} ${difference > 0 ? 'above' : 'below'}`;
}

function pupilNote(trend) {
  if (!trend) return '';
  if (trend.direction === 'stable') return `stable since ${trend.since}`;
  if (trend.percent == null) return `${trend.direction} since ${trend.since}`;
  return `${trend.percent}% ${trend.direction === 'rising' ? 'more' : 'fewer'} than in ${trend.since}`;
}

export function schoolSummary(school) {
  const rows = [];
  const { grade, nationalGrade, gradeYear, lift, wellbeing, students, studentTrend } = school;
  if (grade != null) rows.push({
    label: 'Grade average', value: one(grade),
    note: nationalGrade == null ? '' : `${compare(grade, nationalGrade)} the national average of ${one(nationalGrade)}${gradeYear ? ` (${gradeYear})` : ''}`
  });
  if (lift) rows.push({
    label: 'Lift', value: `${lift.value > 0 ? '+' : lift.value < 0 ? '−' : ''}${one(Math.abs(lift.value))}`,
    note: `pupils scored ${one(lift.actual)}; ${one(lift.expected)} was expected from their background (${[lift.year, lift.certain && 'statistically certain'].filter(Boolean).join(', ') || 'latest year'})`
  });
  if (wellbeing) rows.push({
    label: 'Well-being', value: `${one(wellbeing.school)} / 5`,
    note: `${compare(wellbeing.school, wellbeing.country)} the national average of ${one(wellbeing.country)}${wellbeing.year ? ` (${wellbeing.year})` : ''}`
  });
  if (students != null) rows.push({ label: 'Pupils', value: String(students), note: pupilNote(studentTrend) });
  return rows;
}
