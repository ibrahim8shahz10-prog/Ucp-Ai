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

const h2t = (h) => String(h)
  .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<\/?(div|p|br|li|tr|td|th|h\d|section|article|table|ul|ol|span|a|b|small|strong)\b[^>]*>/gi, '\n')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/&#?\w+;/g, ' ')
  .split('\n')
  .map((l) => l.replace(/\s+/g, ' ').trim())
  .filter(Boolean)
  .join('\n');

const flat = (t) => {
  const s = String(t).trim();
  if (!/^[\[{]/.test(s)) return h2t(s);
  try {
    const out = [];
    const w = (x) => {
      if (x == null) return;
      if (typeof x === 'string') out.push(h2t(x));
      else if (typeof x === 'number') out.push(String(x));
      else if (Array.isArray(x)) x.forEach(w);
      else Object.values(x).forEach(w);
    };
    w(JSON.parse(s));
    return out.join('\n');
  } catch {
    return h2t(s);
  }
};

const nTimes = (t) => (String(t).match(/\d{1,2}:\d{2}/g) || []).length;

const DAY_MAP = {
  mon: 'Monday', monday: 'Monday',
  tue: 'Tuesday', tues: 'Tuesday', tuesday: 'Tuesday',
  wed: 'Wednesday', wednesday: 'Wednesday',
  thu: 'Thursday', thur: 'Thursday', thurs: 'Thursday', thursday: 'Thursday',
  fri: 'Friday', friday: 'Friday',
  sat: 'Saturday', saturday: 'Saturday',
  sun: 'Sunday', sunday: 'Sunday',
};

function parseTT(text) {
  const re = /(?:^|\n)[^\n]{0,25}?\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun)\b[^\n]{0,25}(?=\n|$)|(\d{1,2}:\d{2})\s*(?:-|–|—|to|Hrs\.?|\s)+\s*(\d{1,2}:\d{2})/gi;
  const ev = [];
  let m;
  while ((m = re.exec(text))) {
    if (m[1]) {
      ev.push({ d: DAY_MAP[m[1].toLowerCase()] || m[1], at: m.index, end: m.index + m[0].length });
    } else if (m[2] && m[3]) {
      ev.push({ s: m[2], e: m[3], at: m.index, end: m.index + m[0].length });
    }
  }

  const out = [], seen = new Set();
  let day = null;
  ev.forEach((x, i) => {
    if (x.d) {
      day = x.d;
      return;
    }
    const activeDay = day || 'Schedule';
    const stop = ev[i + 1] ? ev[i + 1].at : text.length;
    const lines = text.slice(x.end, stop)
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !/^(-|–|—|Hrs\.?|to)$/i.test(l))
      .slice(0, 6);
    const start = x.s.padStart(5, '0');
    const end = x.e.padStart(5, '0');
    const k = `${activeDay}|${start}|${end}|${lines.join('~')}`;
    if (seen.has(k)) return;
    seen.add(k);
    const ci = lines.findIndex((l) => /^[A-Z]{2,4}\d{2,3}-/.test(l));
    out.push({
      day: activeDay,
      start,
      end,
      lines,
      subject: ci > 0 ? lines[ci - 1] : lines.find((l) => !/^(room|makeup)/i.test(l)) || 'Class',
      makeup: lines.some((l) => /makeup/i.test(l)),
    });
  });
  return out;
}

export async function scrapeTimetable(page) {
  const bodies = [];
  const onResp = async (r) => {
    try {
      const u = r.url(), ct = r.headers()['content-type'] || '';
      if (!/json|html|text|xml/.test(ct) || /\.(css|js|svg|png|jpg|woff2?)(\?|$)/.test(u)) return;
      const t = await r.text();
      if (/\d{1,2}:\d{2}\s*(?:Hrs\.?)?\s*(?:-|–|—|to)\s*\d{1,2}:\d{2}/i.test(t)) bodies.push(t);
    } catch {}
  };
  const infos = [];
  const tryPage = async (p, tag) => {
    p.on('response', onResp);
    let info = '';
    try {
      await goPage(p, '/student/class/schedule');
      for (let i = 0; i < 6; i++) {
        const inner = [], html = [];
        for (const f of p.frames()) {
          try { inner.push(await f.evaluate(() => (document.body ? document.body.innerText : ''))); } catch {}
          try { html.push(await f.evaluate(() => document.documentElement.outerHTML)); } catch {}
        }
        const cs = [
          ['inner', inner.join('\n').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')],
          ['html', h2t(html.join('\n'))],
          ['net', bodies.map(flat).join('\n')],
        ];
        for (const [, text] of cs) {
          const out = parseTT(text);
          if (out.length) return out;
        }
        info = `${tag} url=${p.url().slice(-40)} frames=${p.frames().length} inner(len=${cs[0][1].length},t=${nTimes(cs[0][1])}) html(len=${cs[1][1].length},t=${nTimes(cs[1][1])}) net(n=${bodies.length},t=${nTimes(cs[2][1])}) head=${cs[0][1].slice(0, 200).replace(/\n/g, '|')}`;
        await p.waitForTimeout(2500);
      }
    } finally {
      p.off('response', onResp);
    }
    infos.push(info);
    return [];
  };
  let out = await tryPage(page, 'mobile');
  if (!out.length) {
    const p2 = await page.context().newPage();
    try {
      await p2.setViewportSize({ width: 1366, height: 900 });
      out = await tryPage(p2, 'desktop');
    } finally {
      await p2.close().catch(() => {});
    }
  }
  let seq = 0;
  for (const b of out) add('timetable', b.subject, `${b.day} ${b.start}`, { day: b.day, start: b.start, end: b.end, lines: b.lines, makeup: b.makeup }, seq++);
  if (!seq) {
    notes.unshift('TT-DEBUG ' + infos.join(' || '));
    throw new Error('no timetable blocks');
  }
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
