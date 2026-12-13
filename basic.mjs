import { add, goPage, bodyText, linesOf, dump, contentLines, readTables } from './lib.mjs';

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
  await page.waitForFunction(() => /\d{1,2}:\d{2}\s*[-–—]\s*\d{1,2}:\d{2}/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  const blocks = await page.evaluate(() => {
    const T = /^\d{1,2}:\d{2}\s*[-–—]\s*\d{1,2}:\d{2}/, D = /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i, TT = /\d{1,2}:\d{2}\s*[-–—]\s*\d{1,2}:\d{2}/g;
    const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    const all = [...document.body.querySelectorAll('*')];
    const days = all.filter((e) => { const o = own(e); return o.length < 24 && D.test(o); }).map((e) => ({ e, d: own(e).match(D)[1] }));
    const out = [];
    for (const el of all) {
      if (!T.test(own(el))) continue;
      let card = el;
      while (card.parentElement && card.parentElement !== document.body) { const p = card.parentElement; if (((p.innerText || '').match(TT) || []).length > 1) break; card = p; }
      let day = null; for (const x of days) if (x.e.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) day = x.d;
      out.push({ day, lines: (card.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean) });
    }
    return out;
  });
  let seq = 0; const seen = new Set();
  for (const b of blocks) {
    const ti = b.lines.findIndex((l) => /^\d{1,2}:\d{2}\s*[-–—]/.test(l)); if (ti < 0 || !b.day) continue;
    const tm = b.lines[ti].match(/^(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})/), lines = b.lines.slice(ti + 1);
    const day = b.day[0].toUpperCase() + b.day.slice(1).toLowerCase(), start = tm[1].padStart(5, '0'), end = tm[2].padStart(5, '0'), k = day + start + lines.join('~');
    if (seen.has(k)) continue; seen.add(k);
    const ci = lines.findIndex((l) => /^[A-Z]{2,4}\d{2,3}-/.test(l));
    const subject = ci > 0 ? lines[ci - 1] : lines.find((l) => !/^(room|makeup)/i.test(l)) || 'Class';
    add('timetable', subject, `${day} ${start}`, { day, start, end, lines, makeup: lines.some((l) => /makeup/i.test(l)) }, seq++);
  }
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
// END basic
