import { add, goPage, bodyText, linesOf, dump, contentLines, readTables } from './lib.mjs';

export async function scrapeAttendance(page) {
  await goPage(page, '/student/attendance');
  const t = await bodyText(page);
  const re = /(?:^|\n)([^\n:]+?)[\s\n]+Attendance:\s*([\d.]+)\s*%/g;
  let m, i = 0;
  while ((m = re.exec(t))) add('attendance', m[1].trim(), 'percentage', { percent: parseFloat(m[2]) }, i++);
  if (!i) { await dump(page, 'attendance'); throw new Error('no attendance rows'); }
}

export async function scrapeTimetable(page) {
  await goPage(page, '/student/class/schedule');
  await page.waitForFunction(() => /\d{1,2}:\d{2}\s*[-–—]\s*\d{1,2}:\d{2}/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  const lines = await linesOf(page);
  const DAY = /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;
  const TIME = /^(\d{1,2}:\d{2})\s*(?:-|–|—|to)\s*(\d{1,2}:\d{2})/i;
  let day = null, cur = null, seq = 0;
  const flush = () => {
    if (!cur) return;
    const ci = cur.lines.findIndex((l) => /^[A-Z]{2,4}\d{2,3}-/.test(l));
    const subject = ci > 0 ? cur.lines[ci - 1] : cur.lines.find((l) => !/^(room|makeup)/i.test(l)) || 'Class';
    add('timetable', subject, `${cur.day} ${cur.start}`, { day: cur.day, start: cur.start, end: cur.end, lines: cur.lines, makeup: cur.lines.some((l) => /makeup/i.test(l)) }, seq++);
    cur = null;
  };
  for (const l of lines) {
    const d = l.length < 24 && l.match(DAY);
    if (d) { flush(); day = d[1][0].toUpperCase() + d[1].slice(1).toLowerCase(); continue; }
    const tm = l.match(TIME);
    if (tm && day) { flush(); cur = { day, start: tm[1].padStart(5, '0'), end: tm[2].padStart(5, '0'), lines: [] }; continue; }
    if (cur) cur.lines.push(l);
  }
  flush();
  if (!seq) { await dump(page, 'timetable'); throw new Error('no timetable blocks'); }
}

export async function scrapeNotifications(page) {
  await goPage(page, '/student/notifications');
  const lines = (await contentLines(page, 'Notifications')).filter((l) => l.length > 2).slice(0, 80);
  add('notification', 'Horizon', 'Portal notifications', { lines }, 0);
}

const NAV = new Set(['Dashboard', 'Profile', 'Attendance', 'Results & Exams', 'Exam Datesheet', 'Notifications', 'Enrollments', 'Feedback', 'Requests', 'Time Table', 'Invoices', 'Societies', 'Complaints']);
export async function scrapeGeneric(page, path, kind) {
  await goPage(page, path);
  let n = 0;
  for (const t of await readTables(page)) for (const r of t.rows) {
    if (r.cells.length < 2) continue;
    const row = {}; r.cells.forEach((c, i) => (row[t.headers[i] || `Col ${i + 1}`] = c));
    const label = (r.cells.find((c) => c && !/^\d+$/.test(c)) || r.cells[0]).slice(0, 90);
    add(kind, 'Horizon', label, { row, links: r.links.map((l) => l.href).slice(0, 2) }, n++, { cells: r.cells });
  }
  if (!n) add(kind, 'Horizon', 'snapshot', { lines: (await linesOf(page)).filter((l) => !NAV.has(l) && !/^\d+$/.test(l)).slice(0, 80) }, 0);
}
