// Reads the hover-card figures from a school's Markdown page on Grundviden.
const number = value => value == null ? null : Number(value.replace('−', '-').replace(',', '.'));
const NUMBER = '([+\\-−]?\\d+(?:,\\d+)?)';
const match = (text, pattern) => text.match(new RegExp(pattern, 'm'));

export function parseSchoolPage(markdown) {
  const details = {};
  const grades = match(markdown, `Karaktergennemsnit ${NUMBER} \\((\\d{4}),`);
  const national = match(markdown, `landsgennemsnittet \\(${NUMBER}\\)`);
  if (grades) details.gradeYear = Number(grades[2]);
  if (national) details.nationalGrade = number(national[1]);

  const pupils = match(markdown, '(\\d[\\d.]*) elever\\.\\*\\*');
  if (pupils) details.students = Number(pupils[1].replace(/\./g, ''));
  const trend = match(markdown, '^Elevtal: (stabilt|faldende|stigende)[^\\n]*?(\\d{4}/\\d{4})');
  if (trend) {
    const percent = match(markdown, '^Elevtal: [^\\n]*?\\((\\d+) %');
    details.studentTrend = {
      direction: { stabilt: 'stable', faldende: 'falling', stigende: 'rising' }[trend[1]],
      percent: percent ? Number(percent[1]) : null,
      since: trend[2]
    };
  }

  const wellbeingYear = match(markdown, '^## Trivsel \\((\\d{4})\\)');
  const wellbeing = match(markdown, `^- Generel trivsel: ${NUMBER} \\/ ${NUMBER} \\/ ${NUMBER}`);
  if (wellbeing) details.wellbeing = { school: number(wellbeing[1]), country: number(wellbeing[3]), year: wellbeingYear ? Number(wellbeingYear[1]) : null };

  const liftYear = match(markdown, '^## Løfter skolen eleverne\\? \\((\\d{4})\\)');
  const lift = match(markdown, `^- Alle bundne prøvefag: skolen ${NUMBER}, forventet ${NUMBER}, løft ${NUMBER}(\\*)?`);
  if (lift) details.lift = { actual: number(lift[1]), expected: number(lift[2]), value: number(lift[3]), certain: Boolean(lift[4]), year: liftYear ? Number(liftYear[1]) : null };
  return details;
}
