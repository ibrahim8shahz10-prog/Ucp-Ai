import { add, goPage, bodyText, linesOf, dump, contentLines, readTables, notes } from './lib.mjs';

const A = /^(.*?)\s*Attendance:\s*([\d.]+)\s*%/i;
const parseAtt = (lines) => lines.map((l, i) => { const m = l.match(A); return m ? { i, subject: (m[1] || lines[i - 1] || '').trim(), pct: parseFloat(m[2]) } : null; }).filter(Boolean);

export async function scrapeAttendance(page) {
  await goPage(page, '/student/attendance');
  const first = parseAtt(await linesOf(page));
  if (!first.length) { await dump(page, 'attendance'); throw new Error('no attendance rows'); }
  first.forEach((a, k) => add('attendance', a.subject, 'percentage', { percent: a.pct }, k));
  try {
    const heads = page.getByText(/Attendance:\s*[\d.]+\s*%/);
    const n = await heads.count();
    for (let i = 0; i < n; i++) await heads.nth(i).click({ timeout: 2500 }).catch(() => {});
    await page.waitForTimeout(800);
    const lines = await linesOf(page), idx = parseAtt(lines);
    idx.forEach((a, k) => {
      const end = k + 1 < idx.length ? idx[k + 1].i - 1 : lines.length;
      const block = lines.slice(a.i + 1, end).filter((l) => l.length < 120).slice(0, 80);
      if (block.length) add('attendance_log', a.subject, 'log', { lines: block }, k);
    });
  } catch {}
}

export async function scrapeTimetable(page) {
  await goPage(page, '/student/class/schedule');
  const TIMES = /\d{1,2}:\d{2}\s*(?:Hrs\.?)?\s*(?:-|–|—|to)\s*\d{1,2}:\d{2}/i;
  let text = '';
  for (let i = 0; i < 8; i++) {
    let html = '';
    for (const f of page.frames()) { try { html += '\n' + (await f.evaluate(() => document.documentElement.outerHTML)); } catch {} }
    text = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?(div|p|br|li|tr|td|th|h\d|section|article|table|ul|ol)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#?\w+;/g, ' ').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
    if (TIMES.test(text)) break;
    await page.waitForTimeout(2500);
  }
  const re = /(?:^|\n)(?:\S{0,12} )?(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?: \S{0,12})?(?=\n|$)|(\d{1,2}:\d{2})(?:\s|-|–|—|to|Hrs\.?)*(\d{1,2}:\d{2})/gi;
  const ev = []; let m;
  while ((m = re.exec(text))) ev.push(m[1] ? { d: m[1], at: m.index, end: m.index + m[0].length } : { s: m[2], e: m[3], at: m.index, end: m.index + m[0].length });
  let day = null, seq = 0; const seen = new Set();
  ev.forEach((x, i) => {
    if (x.d) { day = x.d[0].toUpperCase() + x.d.slice(1).toLowerCase(); return; }
    if (!day) return;
    const stop = ev[i + 1] ? ev[i + 1].at : text.length;
    const lines = text.slice(x.end, stop).split('\n').map((l) => l.trim()).filter((l) => l && !/^(-|–|—|Hrs\.?)$/i.test(l)).slice(0, 6);
    const start = x.s.padStart(5, '0'), end = x.e.padStart(5, '0'), k = day + start + lines.join('~');
    if (seen.has(k)) return; seen.add(k);
    const ci = lines.findIndex((l) => /^[A-Z]{2,4}\d{2,3}-/.test(l));
    const subject = ci > 0 ? lines[ci - 1] : lines.find((l) => !/^(room|makeup)/i.test(l)) || 'Class';
    add('timetable', subject, `${day} ${start}`, { day, start, end, lines, makeup: lines.some((l) => /makeup/i.test(l)) }, seq++);
  });
  if (!seq) { notes.push(`TT-DEBUG url=${page.url()} len=${text.length} events=${ev.length} text=${text.slice(0, 500).replace(/\n/g, ' | ')}`); throw new Error('no timetable blocks'); }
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
// END basic
