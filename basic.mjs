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

const h2t = (h) => String(h).replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/&ndash;|&mdash;|&#8211;|&#8212;|&#x2013;|&#x2014;/gi, '-').replace(/<\/?(div|p|br|li|tr|td|th|h\d|section|article|table|ul|ol|span|a|b|i|small|strong|em|label)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#?\w+;/g, ' ').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
const flat = (t) => {
  const s = String(t).trim();
  if (!/^[\[{]/.test(s)) return h2t(s);
  try { const out = []; const w = (x) => { if (x == null) return; if (typeof x === 'string') out.push(h2t(x)); else if (typeof x === 'number') out.push(String(x)); else if (Array.isArray(x)) x.forEach(w); else Object.values(x).forEach(w); }; w(JSON.parse(s)); return out.join('\n'); } catch { return h2t(s); }
};
const nTimes = (t) => (String(t).match(/\d{1,2}:\d{2}/g) || []).length;
const win = (t) => { const s = String(t), re = /\d{1,2}:\d{2}/g; let m; const o = []; while ((m = re.exec(s)) && o.length < 2) { if (/\d{4}-\d{2}-\d{2} $/.test(s.slice(Math.max(0, m.index - 11), m.index))) continue; o.push(s.slice(Math.max(0, m.index - 90), m.index + 200).replace(/\n/g, '¦')); } return o.length ? o.join(' ## ') : 'none'; };
const DN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYRE = /^\W{0,4}(mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/i;
const full = (w) => DN.find((d) => d.toLowerCase().startsWith(w.slice(0, 3).toLowerCase()));
const RNG = /(\d{1,2}:\d{2})\s*(?:[AaPp][Mm])?\s*(?:-|–|—|to)\s*(\d{1,2}:\d{2})/;
function parseTT(raw) {
  let t = String(raw).replace(/\u00a0/g, ' ').replace(/(\d{1,2}:\d{2}):\d{2}/g, '$1').replace(/\bHrs\.?/gi, ' ');
  t = t.replace(/(\d{1,2}):(\d{2})[ \t]*\n+[ \t]*(?:(?:-|–|—|to)[ \t]*\n*[ \t]*)?(\d{1,2}):(\d{2})/g, (m, a, b, c, d) => { const s = +a * 60 + +b, e = +c * 60 + +d; return e > s && e - s <= 180 ? `${a}:${b} - ${c}:${d}` : m; });
  const lines = t.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const hasNames = lines.some((l) => l.length <= 40 && DAYRE.test(l));
  let day = null, cur = null; const out = [], seen = new Set();
  const flush = () => {
    if (!cur) return;
    const ls = cur.lines.filter((l) => !/^(-|–|—|to)$/i.test(l)).slice(0, 6), k = cur.day + cur.start + ls.join('~');
    if (!seen.has(k)) { seen.add(k); const ci = ls.findIndex((l) => /^[A-Z]{2,4}\d{2,3}-/.test(l)); out.push({ day: cur.day, start: cur.start, end: cur.end, lines: ls, subject: ci > 0 ? ls[ci - 1] : ls.find((l) => !/^(room|makeup)/i.test(l)) || 'Class', makeup: ls.some((l) => /makeup/i.test(l)) }); }
    cur = null;
  };
  for (const l of lines) {
    const dn = l.length <= 40 && l.match(DAYRE);
    if (dn && !RNG.test(l)) { flush(); day = full(dn[1]); continue; }
    if (!hasNames) { const dm = l.length <= 40 && l.match(/(\d{4})-(\d{2})-(\d{2})/); if (dm && !RNG.test(l)) { flush(); day = DN[new Date(Date.UTC(+dm[1], +dm[2] - 1, +dm[3])).getUTCDay()]; continue; } }
    const m = l.match(RNG);
    if (m && day) { flush(); const rest = l.replace(m[0], '').replace(/^[\s|·:,-]+|[\s|·:,-]+$/g, ''); cur = { day, start: m[1].padStart(5, '0'), end: m[2].padStart(5, '0'), lines: rest ? [rest] : [] }; continue; }
    if (cur) cur.lines.push(l);
  }
  flush();
  return out;
}
export async function scrapeTimetable(page) {
  const RNG = /(\d{1,2}:\d{2})\s*(?:[AaPp][Mm])?\s*(?:-|–|—|~|to)\s*(\d{1,2}:\d{2})/i;
  const DN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const pull = async (p) => {
    const out = [];
    for (const f of p.frames()) {
      try {
        out.push(...(await f.evaluate(() => {
          const CODE = /^[A-Z]{2,4}\d{2,3}-/, DAY = /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i;
          const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
          const vis = (e) => e.getClientRects().length > 0;
          const isSeed = (e) => CODE.test(own(e)) || /^makeup class/i.test(own(e));
          const all = [...document.querySelectorAll('body *')];
          const days = all.filter((e) => DAY.test(own(e)));
          const seeds = all.filter((e) => vis(e) && isSeed(e));
          const cards = [];
          for (const s of seeds) {
            let c = s;
            while (c.parentElement && c.parentElement !== document.body) {
              const par = c.parentElement;
              if ([...par.querySelectorAll('*')].filter((e) => vis(e) && isSeed(e)).length > 1) break;
              c = par;
            }
            if (!cards.includes(c)) cards.push(c);
          }
          return cards.map((c) => {
            let day = null;
            for (const d of days) if (d.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) day = own(d);
            const hid = [];
            for (const e of [c, ...c.querySelectorAll('*')]) {
              for (const a of e.attributes) hid.push(a.value);
              for (const ps of ['::before', '::after']) { const v = getComputedStyle(e, ps).content; if (v && v !== 'none' && v !== 'normal') hid.push(v.replace(/^["']|["']$/g, '')); }
            }
            return { day, lines: (c.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean), hid: hid.join(' | ').slice(0, 3000), html: c.outerHTML.slice(0, 900) };
          });
        })));
      } catch {}
    }
    return out;
  };
  let cards = [];
  await goPage(page, '/student/class/schedule');
  for (let i = 0; i < 5 && !cards.length; i++) { cards = await pull(page); if (!cards.length) await page.waitForTimeout(2500); }
  if (!cards.length) {
    const p2 = await page.context().newPage();
    try {
      await p2.setViewportSize({ width: 1366, height: 900 });
      await goPage(p2, '/student/class/schedule');
      for (let i = 0; i < 4 && !cards.length; i++) { cards = await pull(p2); if (!cards.length) await p2.waitForTimeout(2500); }
    } finally { await p2.close().catch(() => {}); }
  }
  const idx = {}, cnt = {}; let seq = 0, withTime = 0;
  for (const c of cards) {
    const day = DN.find((d) => d.toLowerCase() === String(c.day || '').toLowerCase());
    if (!day) continue;
    let start = '', end = '';
    const m = (c.lines.join(' | ') + ' | ' + c.hid).match(RNG);
    if (m) { start = m[1]; end = m[2]; }
    else { const ts = [...new Set(c.hid.match(/\b\d{1,2}:\d{2}\b/g) || [])]; if (ts.length >= 2) { start = ts[0]; end = ts[1]; } else if (ts.length === 1) start = ts[0]; }
    if (start) { start = start.padStart(5, '0'); end = end ? end.padStart(5, '0') : ''; withTime++; }
    const lines = c.lines.filter((l) => !DN.some((d) => d.toLowerCase() === l.toLowerCase()) && !RNG.test(l)).slice(0, 8);
    const i = (idx[day] = idx[day] === undefined ? 0 : idx[day] + 1);
    const ci = lines.findIndex((l) => /^[A-Z]{2,4}\d{2,3}-/.test(l));
    const subject = ci > 0 ? lines[ci - 1] : lines.find((l) => !/^(room|makeup)/i.test(l)) || 'Class';
    add('timetable', subject, `${day} ${start || '#' + i}`, { day, start, end, lines, makeup: lines.some((l) => /makeup/i.test(l)), ord: i }, seq++);
    cnt[day.slice(0, 3)] = (cnt[day.slice(0, 3)] || 0) + 1;
  }
  if (!seq) { notes.unshift(`TT-DEBUG cards=${cards.length} first=${JSON.stringify(cards[0] || {}).slice(0, 900)}`); throw new Error('no timetable blocks'); }
  if (!withTime) notes.unshift(`TT-CARD ${JSON.stringify(cards[0].lines).slice(0, 200)} HID=${cards[0].hid.slice(0, 250)} HTML=${cards[0].html}`);
  notes.unshift(`TT-OK ${withTime}/${seq} with time ${JSON.stringify(cnt)}`);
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
