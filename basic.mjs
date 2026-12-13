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
  const TM = /^(\d{1,2}:\d{2})\s*(?:-|–|—|to)\s*(\d{1,2}:\d{2})\s*(.*)$/, DAY = /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;
  const grab = async () => {
    const out = [];
    for (const f of page.frames()) {
      try { out.push(...(await f.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), a = []; let n; while ((n = w.nextNode())) { const p = n.parentElement; if (p && /^(SCRIPT|STYLE|NOSCRIPT)$/.test(p.tagName)) continue; const t = n.textContent.replace(/\s+/g, ' ').trim(); if (t) a.push(t); } return a; }))); } catch {}
    }
    return out;
  };
  let nodes = [];
  for (let i = 0; i < 8; i++) { nodes = await grab(); if (nodes.some((t) => TM.test(t))) break; await page.waitForTimeout(2500); }
  let day = null, cur = null, seq = 0;
  const flush = () => {
    if (!cur) return;
    const ci = cur.lines.findIndex((l) => /^[A-Z]{2,4}\d{2,3}-/.test(l));
    const subject = ci > 0 ? cur.lines[ci - 1] : cur.lines.find((l) => !/^(room|makeup)/i.test(l)) || 'Class';
    add('timetable', subject, `${cur.day} ${cur.start}`, { day: cur.day, start: cur.start, end: cur.end, lines: cur.lines, makeup: cur.lines.some((l) => /makeup/i.test(l)) }, seq++);
    cur = null;
  };
  for (const t of nodes) {
    const d = t.length < 24 && t.match(DAY);
    if (d) { flush(); day = d[1][0].toUpperCase() + d[1].slice(1).toLowerCase(); continue; }
    const m = t.match(TM);
    if (m && day) { flush(); cur = { day, start: m[1].padStart(5, '0'), end: m[2].padStart(5, '0'), lines: m[3] ? [m[3]] : [] }; continue; }
    if (cur) cur.lines.push(t);
  }
  flush();
  if (!seq) { notes.push(`TT-DEBUG frames=${page.frames().length} nodes=${nodes.length} sample=${JSON.stringify(nodes.slice(0, 25)).slice(0, 500)}`); throw new Error('no timetable blocks'); }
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
