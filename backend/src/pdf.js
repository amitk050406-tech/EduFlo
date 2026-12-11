import PDFDocument from 'pdfkit';

const INK = '#1e2761', MUTED = '#5b6487';

function open(res, filename) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/[^\w.-]/g, '_')}"`);
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  doc.pipe(res);
  return doc;
}

export function marksheetPdf(res, student, result) {
  const doc = open(res, `marksheet_${student.login_id}_sem${result.semester}.pdf`);
  doc.fillColor(INK).fontSize(22).text('EduFlo University');
  doc.fontSize(13).fillColor(MUTED).text(`Statement of marks, semester ${result.semester}`).moveDown();
  doc.fillColor(INK).fontSize(11)
    .text(`Name: ${student.name}`).text(`Registration number: ${student.login_id}`)
    .text(`Department: ${student.department}`).moveDown();
  const cols = [48, 118, 300, 336, 372, 410, 458, 505];
  const row = (cells, y) => cells.forEach((c, i) => doc.text(String(c ?? '-'), cols[i], y, { width: (cols[i + 1] ?? 548) - cols[i] - 4 }));
  let y = doc.y;
  doc.fontSize(9).fillColor(MUTED); row(['Code', 'Subject', 'I1', 'I2', 'I3', 'Sem', 'Total', 'Grade'], y);
  y += 18; doc.moveTo(48, y - 5).lineTo(548, y - 5).strokeColor(INK).stroke();
  doc.fillColor(INK);
  for (const s of result.subjects) {
    if (y > 700) { doc.addPage(); y = 48; }
    row([s.code, s.name, s.I1, s.I2, s.I3, s.SEM, s.total, s.grade], y);
    y += 28;
  }
  if (y > 680) { doc.addPage(); y = 48; }
  doc.moveTo(48, y - 6).lineTo(548, y - 6).stroke();
  doc.fontSize(13).text(`SGPA: ${result.sgpa ?? 'Awaiting full results'}`, 48, y + 8);
  doc.fontSize(8).fillColor(MUTED).text('Internals are out of 30, semester exam out of 70. Total = average of best two internals + semester exam. This is a computer-generated copy, not an official certificate.', 48, y + 36, { width: 500 });
  doc.end();
}

export function resumePdf(res, student, activities, sgpas) {
  const doc = open(res, `resume_${student.login_id}.pdf`);
  doc.fillColor(INK).fontSize(24).text(student.name);
  doc.fontSize(10).fillColor(MUTED).text([student.email, student.phone].filter(Boolean).join(', ') || ' ').moveDown();
  const head = t => doc.moveDown(0.6).fillColor(INK).fontSize(14).text(t).moveDown(0.3).fontSize(10);
  head('Education');
  doc.text(`${student.department}, year ${student.year}, EduFlo University`);
  if (sgpas.length) doc.text(sgpas.map(s => `Semester ${s.semester} SGPA ${s.sgpa}`).join('; '));
  for (const type of [...new Set(activities.map(a => a.type))]) {
    head(type);
    for (const a of activities.filter(x => x.type === type)) {
      doc.fillColor(INK).text(`${a.title} (${a.date})`);
      if (a.details) doc.fillColor(MUTED).text(a.details);
      if (a.link) doc.fillColor(MUTED).text(a.link, { link: a.link });
      doc.moveDown(0.3);
    }
  }
  doc.moveDown().fontSize(8).fillColor(MUTED).text('Only activities verified by faculty are listed.');
  doc.end();
}
