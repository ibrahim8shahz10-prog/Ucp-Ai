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
  const bodies = [], infos = [];
  let best = [];
  const dc = (o) => new Set(o.map((x) => x.day)).size;
  const keep = (o, tag) => { if (o.length && (dc(o) > dc(best) || (dc(o) === dc(best) && o.length > best.length))) { best = o; best.tag = tag; } };
  const onResp = async (r) => {
    try {
      const u = r.url(), ct = r.headers()['content-type'] || '';
      if (!/json|html|text|xml/.test(ct) || /\.(css|js|svg|png|jpg|woff2?)(\?|$)/.test(u)) return;
      const t = await r.text();
      if (/\d{1,2}:\d{2}\s*(?:Hrs\.?)?\s*(?:-|–|—|to)\s*\d{1,2}:\d{2}/i.test(t)) bodies.push(t);
    } catch {}
  };
  const tryPage = async (p, tag) => {
    p.on('response', onResp);
    let info = '';
    try {
      await goPage(p, '/student/class/schedule');
      for (let i = 0; i < 4; i++) {
        const inner = [], html = [], dom = [];
        for (const f of p.frames()) {
          try { inner.push(await f.evaluate(() => (document.body ? document.body.innerText : ''))); } catch {}
          try { html.push(await f.evaluate(() => document.documentElement.outerHTML)); } catch {}
          try { dom.push((await f.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), a = []; let n; while ((n = w.nextNode())) { const e = n.parentElement; if (e && /^(SCRIPT|STYLE|NOSCRIPT)$/.test(e.tagName)) continue; const t = n.textContent.replace(/\s+/g, ' ').trim(); if (t) a.push(t); } return a; })).join('\n')); } catch {}
        }
        const src = { dom: dom.join('\n'), html: h2t(html.join('\n')), inner: inner.join('\n'), net: bodies.map(flat).join('\n') };
        for (const k of ['dom', 'html', 'inner', 'net']) keep(parseTT(src[k]), `${tag}/${k}`);
        if (dc(best) >= 3) return;
        info = `${tag} t(dom=${nTimes(src.dom)},html=${nTimes(src.html)},inner=${nTimes(src.inner)}) dayWords=${(src.dom.match(/\b(monday|tuesday|wednesday|thursday|friday)\b/gi) || []).length} WIN-DOM=${win(src.dom)} WIN-HTML=${win(src.html)}`;
        await p.waitForTimeout(2500);
      }
    } finally { p.off('response', onResp); }
    infos.push(info);
  };
  await tryPage(page, 'mobile');
  if (dc(best) < 3) {
    const p2 = await page.context().newPage();
    try { await p2.setViewportSize({ width: 1366, height: 900 }); await tryPage(p2, 'desktop'); } finally { await p2.close().catch(() => {}); }
  }
  let seq = 0; const cnt = {};
  for (const b of best) { add('timetable', b.subject, `${b.day} ${b.start}`, { day: b.day, start: b.start, end: b.end, lines: b.lines, makeup: b.makeup }, seq++); cnt[b.day.slice(0, 3)] = (cnt[b.day.slice(0, 3)] || 0) + 1; }
  if (!seq) { notes.unshift('TT-DEBUG ' + infos.join(' || ').slice(0, 1300)); throw new Error('no timetable blocks'); }
  notes.unshift(`TT-OK ${best.tag} ${JSON.stringify(cnt)}`);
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
