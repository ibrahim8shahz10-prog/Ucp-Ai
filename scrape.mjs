import { chromium } from 'playwright';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import JSZip from 'jszip';

const { HORIZON_SESSION, INGEST_URL, INGEST_TOKEN, USER_ID } = process.env;
const BASE = 'https://horizon.ucp.edu.pk';
const T0 = Date.now();
const MAX_FILE = 45 * 1024 * 1024, MAX_UPLOADS = 30, FILE_BUDGET = 20 * 60 * 1000;
const records = [], seen = new Map(), okKinds = new Set(), notes = [], once = new Set();
let dumps = 0, uploads = 0, pending = 0;

class StopError extends Error { constructor(s, m) { super(m || s); this.status = s; } }
const hash = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const keyFor = (kind, subject, label) => { const base = `${kind}|${subject || ''}|${label || ''}`; return [base, (seen.get(base) || 0) + 1]; };
function add(kind, subject, label, value, seq, basis) {
  const [base, n] = keyFor(kind, subject, label);
  seen.set(base, n);
  const r = { kind, subject: subject || null, label: label || null, occurrence: n, record_key: `${base}|${n}`, value, basis: basis ?? value, seq_on_page: seq ?? null, _base: base };
  records.push(r);
  return r;
}
async function api(path, body) {
  const r = await fetch(INGEST_URL + path, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${INGEST_TOKEN}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`api ${path} ${r.status} ${(await r.text()).slice(0, 120)}`);
  return r.json();
}
const num = (s) => { const m = String(s ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
const bodyText = (page) => page.locator('body').innerText();
const linesOf = async (page) => (await bodyText(page)).split('\n').map((s) => s.trim()).filter(Boolean);
const settle = async (page, ms = 1000) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(ms); };
const vis = (page, text) => page.locator(`text="${text}" >> visible=true`).first();
const first = (k) => (once.has(k) ? false : (once.add(k), true));

// ---------- session ----------
function parseCookies(raw) {
  const s = (raw || '').trim();
  if (!s) throw new StopError('auth_failed', 'HORIZON_SESSION secret is empty');
  let list;
  if (s.startsWith('[')) {
    list = JSON.parse(s).filter((c) => !c.domain || /horizon\.ucp\.edu\.pk$/.test(c.domain.replace(/^\./, '')))
      .map((c) => ({ name: c.name, value: c.value, domain: c.domain || 'horizon.ucp.edu.pk', path: c.path || '/', secure: c.secure !== false, httpOnly: !!c.httpOnly }));
  } else list = [{ name: 'session_id', value: s.replace(/^session_id=/, ''), domain: 'horizon.ucp.edu.pk', path: '/', secure: true, httpOnly: true }];
  if (!list.length) throw new StopError('auth_failed', 'no Horizon cookies found in HORIZON_SESSION');
  return list;
}
const lost = (page) => /\/web\/login|login\.microsoftonline\.com|login\.live\.com/.test(page.url());
async function openWithSession(ctx, page) {
  await ctx.addCookies(parseCookies(HORIZON_SESSION));
  await page.goto(BASE + '/student/dashboard', { waitUntil: 'domcontentloaded' });
  await settle(page, 1500);
  if (lost(page)) throw new StopError('auth_failed', 'Horizon session expired: export a fresh HORIZON_SESSION cookie');
}
async function goPage(page, path) {
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
  await settle(page, 1200);
  if (lost(page)) throw new StopError('auth_failed', 'session lost while opening ' + path);
}
async function dump(page, label) {
  if (dumps >= 4) return;
  dumps++;
  try {
    const i = await page.evaluate(() => ({
      t: document.body.innerText.replace(/\s+/g, ' ').slice(0, 500),
      l: [...document.querySelectorAll('a[href],button')].map((e) => `${(e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 25)}>${(e.getAttribute('href') || '').slice(0, 50)}`).filter((s) => s.length > 3).slice(0, 25),
    }));
    notes.push(`DUMP "${label}" ${page.url()} :: ${i.t} :: ${i.l.join(' ; ')}`);
  } catch {}
}

// ---------- page helpers ----------
const readTables = (page) => page.evaluate(() => [...document.querySelectorAll('table')].map((t) => {
  let headers = [...t.querySelectorAll('thead th, thead td')].map((c) => c.innerText.trim());
  const trs = [...t.querySelectorAll('tr')].filter((tr) => !tr.closest('thead'));
  if (!headers.length && trs.length && trs[0].querySelector('th')) headers = [...trs.shift().children].map((c) => c.innerText.trim());
  return {
    headers,
    rows: trs.map((tr) => ({
      cells: [...tr.children].map((c) => c.innerText.trim().replace(/\s+/g, ' ')),
      links: [...tr.querySelectorAll('a[href]')].map((a) => ({ text: a.innerText.trim(), href: a.href })),
    })).filter((r) => r.cells.some(Boolean)),
  };
}));
const tabLinks = (page) => page.evaluate(() => {
  const m = {};
  document.querySelectorAll('a[href]').forEach((a) => { const t = a.innerText.trim(); const h = a.getAttribute('href') || ''; if (t && !m[t] && h && !h.startsWith('#') && !h.startsWith('javascript')) m[t] = a.href; });
  return m;
});
async function openTab(page, links, label) {
  if (links[label]) {
    await page.goto(links[label], { waitUntil: 'domcontentloaded' });
  } else {
    try { await page.getByRole('button', { name: label }).or(page.getByRole('link', { name: label })).or(vis(page, label)).first().click({ timeout: 8000 }); }
    catch (e) { await dump(page, 'tab ' + label); throw e; }
  }
  await settle(page, 900);
  if (lost(page)) throw new StopError('auth_failed', 'session lost on tab ' + label);
}
async function contentLines(page, afterLabel) {
  const lines = await linesOf(page);
  const idx = afterLabel ? lines.lastIndexOf(afterLabel) : -1;
  return lines.slice(idx + 1, idx + 301);
}
const hdrNote = (kind, t) => { if (first('hdr' + kind)) notes.push(`HDR ${kind}: ${JSON.stringify(t.headers)} ROW1: ${JSON.stringify(t.rows[0]?.cells || []).slice(0, 200)}`); };

// ---------- attendance / timetable / notifications / generic ----------
async function scrapeAttendance(page) {
  await goPage(page, '/student/attendance');
  const t = await bodyText(page);
  const re = /(?:^|\n)([^\n:]+?)[\s\n]+Attendance:\s*([\d.]+)\s*%/g;
  let m, i = 0;
  while ((m = re.exec(t))) add('attendance', m[1].trim(), 'percentage', { percent: parseFloat(m[2]) }, i++);
  if (!i) { await dump(page, 'attendance'); throw new Error('no attendance rows'); }
}

async function scrapeTimetable(page) {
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

async function scrapeNotifications(page) {
  await goPage(page, '/student/notifications');
  const lines = (await contentLines(page, 'Notifications')).filter((l) => l.length > 2).slice(0, 80);
  add('notification', 'Horizon', 'Portal notifications', { lines }, 0);
}

const NAV = new Set(['Dashboard', 'Profile', 'Attendance', 'Results & Exams', 'Exam Datesheet', 'Notifications', 'Enrollments', 'Feedback', 'Requests', 'Time Table', 'Invoices', 'Societies', 'Complaints']);
async function scrapeGeneric(page, path, kind) {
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

// ---------- course tabs ----------
const DATE = '(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[-/]\\d{1,2}[-/]\\d{4})';
const HEAD = new RegExp(`^(\\d+)\\s+(.+?)\\s+${DATE}$`);
async function scrapeAnnouncements(page, links, subject) {
  await openTab(page, links, 'Announcement/News');
  const lines = await contentLines(page, 'Attendance');
  const items = []; let cur = null;
  for (const l of lines) { const m = l.match(HEAD); if (m) { cur = { title: m[2].trim(), date: m[3], body: [] }; items.push(cur); } else if (cur) cur.body.push(l); }
  if (first('ann')) notes.push(`ANN-SAMPLE ${subject}: ${JSON.stringify(lines.slice(0, 8)).slice(0, 400)}`);
  items.forEach((it, i) => {
    const bi = it.body.findIndex((l) => /^(kind |best |warm |with )?regards|^sincerely|^thanks|^wassalam|^jazak/i.test(l));
    const nx = bi >= 0 ? it.body[bi + 1] : null;
    const sender = nx && nx.split(' ').length <= 5 ? nx : null;
    const body = it.body.join('\n').slice(0, 3000);
    add('announcement', subject, `${it.title} (${it.date})`, { title: it.title, date: it.date, body, sender, url: links['Announcement/News'] || null }, i, { title: it.title, date: it.date, body });
  });
  if (!items.length && lines.length) {
    const body = lines.join('\n').slice(0, 3000);
    add('announcement', subject, 'All announcements', { title: 'Announcements', date: null, body, sender: null, url: links['Announcement/News'] || null }, 0, { body });
  }
}

async function scrapeRows(page, links, subject, tab, kind, snapshot = false) {
  await openTab(page, links, tab);
  const tables = await readTables(page);
  let n = 0;
  for (const t of tables) {
    if (!t.rows.length) continue;
    hdrNote(kind, t);
    for (const r of t.rows) {
      if (r.cells.length < 2 || /^sr\.?\s*no/i.test(r.cells[0])) continue;
      const row = {}; r.cells.forEach((c, i) => (row[t.headers[i] || `Col ${i + 1}`] = c));
      const label = (r.cells.find((c) => c && !/^\d+$/.test(c)) || r.cells[0]).slice(0, 90);
      add(kind, subject, label, { row, links: r.links.map((l) => l.href).filter(Boolean).slice(0, 2) }, n++, { cells: r.cells });
    }
  }
  if (!n && snapshot) { const lines = (await contentLines(page, 'Attendance')).slice(0, 60); if (lines.length) add(kind, subject, 'snapshot', { lines }, 0); }
  return tables;
}

// ---------- files ----------
const MIME = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', zip: 'application/zip', txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
const extOf = (n) => (String(n).split('.').pop() || '').toLowerCase();

async function downloadFile(ctx, page, href, idx) {
  let buf, ct = '';
  if (href) {
    const r = await ctx.request.get(href, { timeout: 90000 });
    if (!r.ok()) throw new Error('download ' + r.status());
    ct = (r.headers()['content-type'] || '').split(';')[0];
    if (/html/.test(ct)) throw new Error('got a web page, not a file');
    buf = await r.body();
  } else {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator('table tbody tr').nth(idx).locator('td').last().click()]);
    buf = await fs.readFile(await dl.path());
  }
  if (buf.length > MAX_FILE) throw new Error('file over 45 MB');
  return { buf, ct };
}
async function uploadFile(name, buf, ct) {
  const type = MIME[extOf(name)] || ct || 'application/octet-stream';
  const r = await fetch(`${INGEST_URL}/api/scraper/upload?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { authorization: `Bearer ${INGEST_TOKEN}`, 'content-type': type }, body: buf });
  if (!r.ok) throw new Error('upload ' + r.status + ' ' + (await r.text()).slice(0, 80));
  return (await r.json()).url;
}
async function extractText(name, buf) {
  const ext = extOf(name);
  try {
    if (ext === 'docx' || ext === 'pptx') {
      const zip = await JSZip.loadAsync(buf);
      const names = Object.keys(zip.files).filter((f) => (ext === 'docx' ? f === 'word/document.xml' : /^ppt\/slides\/slide\d+\.xml$/.test(f)))
        .sort((a, b) => parseInt(a.match(/\d+/g)?.pop() || 0) - parseInt(b.match(/\d+/g)?.pop() || 0));
      let out = '';
      for (const f of names) out += (await zip.files[f].async('string')).replace(/<\/(a:p|w:p)>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'") + '\n';
      return out.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 40000);
    }
    if (ext === 'pdf') {
      const { default: pdf } = await import('pdf-parse/lib/pdf-parse.js');
      return ((await pdf(buf)).text || '').replace(/\s+\n/g, '\n').trim().slice(0, 40000);
    }
  } catch {}
  return '';
}
async function grabFile(page, ctx, rec, idx) {
  if (uploads >= MAX_UPLOADS || Date.now() - T0 > FILE_BUDGET) { pending++; return; }
  try {
    const { buf, ct } = await downloadFile(ctx, page, rec.value.href, idx);
    const url = await uploadFile(rec.value.name, buf, ct);
    rec.value.file_url = url; uploads++;
    const text = await extractText(rec.value.name, buf);
    if (text) await api('/api/scraper/filetext', { user_id: USER_ID, record_key: rec.record_key, subject: rec.subject, name: rec.value.name, url, text }).catch(() => {});
  } catch (e) { pending++; if (notes.length < 40) notes.push(`file ${rec.value.name}: ${String(e.message).slice(0, 80)}`); }
}
async function scrapeMaterial(page, ctx, subject, links, stored) {
  await openTab(page, links, 'Course Material');
  const tables = await readTables(page);
  const t = tables.find((x) => x.headers.some((h) => /file|material/i.test(h))) || tables[0];
  if (!t) return;
  hdrNote('material', t);
  let i = 0;
  for (const row of t.rows) {
    const c = row.cells;
    if (c.length < 2 || /^sr\.?\s*no/i.test(c[0]) || !c[1]) continue;
    const name = c[1];
    const href = (row.links.find((l) => l.href && !l.href.endsWith('#')) || {}).href || null;
    const [base, n] = keyFor('material', subject, name);
    const rec = add('material', subject, name, { sr: c[0], name, description: c[2] || '', href, file_url: stored[`${base}|${n}`] || null }, i, { name, description: c[2] || '' });
    if (!rec.value.file_url) await grabFile(page, ctx, rec, i);
    i++;
  }
}

// ---------- grade book + marks totals ----------
const norm = (s) => String(s || '').toLowerCase().replace(/assignments?/g, 'assignment').replace(/quizzes/g, 'quiz').replace(/[^a-z0-9]/g, '');
function findMarks(label, tables) {
  const key = norm(label);
  if (!key) return null;
  for (const exact of [true, false]) for (const t of tables) for (const r of t.rows) {
    if (!r.cells.some((c) => { const n = norm(c); return exact ? n === key : n.length > key.length && n.startsWith(key) && !/\d/.test(n[key.length]); })) continue;
    let got = null, total = null;
    t.headers.forEach((h, i) => {
      const v = num(r.cells[i]);
      if (v == null || /percent|%|weight/i.test(h)) return;
      if (/total|max|out of/i.test(h)) total = v;
      else if (/obtain|score|got|achiev/i.test(h)) got = v;
      else if (/^marks?$/i.test(h.trim()) && got == null) got = v;
    });
    for (const c of r.cells) { const m = c.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/); if (m) { got = parseFloat(m[1]); total = parseFloat(m[2]); } }
    if (total != null || got != null) return { got, total };
  }
  return null;
}
async function scrapeGradebook(page, links, subject, enrich) {
  await openTab(page, links, 'Grade Book');
  const rows = page.locator('table tbody tr');
  const firstCol = await rows.evaluateAll((trs) => trs.map((tr) => tr.querySelector('td')?.innerText.trim() || ''));
  for (const f of firstCol.filter((x) => /\d+(\.\d+)?\s*%/.test(x))) {
    await rows.filter({ hasText: f.split('\n')[0] }).first().locator('td').first().click({ timeout: 3000 }).catch(() => {});
  }
  await page.waitForTimeout(700);
  const data = await rows.evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td,th')].map((td) => td.innerText.trim())));
  let parent = null, seq = 0;
  for (const cells of data) {
    if (cells.length < 2 || /^Assessment Type/i.test(cells[0])) continue;
    if (/^Assessment$/i.test(cells[0]) && /percentage/i.test(cells[cells.length - 1])) continue;
    const w = cells[0].match(/(\d+(\.\d+)?)\s*%\s*$/);
    const label = cells[0].replace(/\s*\d+(\.\d+)?\s*%\s*$/, '').replace(/\s+/g, ' ').trim();
    const weight = w ? w[1] : null;
    const obtained = cells[cells.length - 1];
    const basis = { obtained, weight, cells };
    let percent = num(obtained), got = null, total = null, derived = false;
    if (weight) parent = label;
    else {
      const m = findMarks(label, enrich);
      if (m) { got = m.got; total = m.total; }
      if (total != null && got == null && percent != null) { got = Math.round(((percent * total) / 100) * 100) / 100; derived = true; }
      if (got != null && total && percent == null) percent = Math.round((got / total) * 10000) / 100;
    }
    add('marks', subject, label, { obtained, weight, cells, percent, parent: weight ? null : parent, got, total, derived }, seq++, basis);
  }
}

async function scrapeCourses(page, ctx, wanted, stored) {
  await goPage(page, '/student/results');
  const lines = await linesOf(page);
  const courses = [];
  let start = lines.findIndex((l) => /^OBE RESULT/i.test(l)) + 1;
  lines.forEach((l, i) => {
    if (/^[A-Z]{2,4}\d{2,3}$/.test(l)) { courses.push({ code: l, name: lines.slice(start, i).join(' ') }); start = i + 1; }
    if (/^(Fall|Spring|Summer)\s+\d{4}$/.test(l)) start = i + 1;
  });
  if (!courses.length) { await dump(page, 'results'); throw new Error('no course cards'); }
  const hrefs = await page.evaluate(() => { const m = {}; document.querySelectorAll('a[href]').forEach((a) => { const mm = (a.innerText || '').match(/\b[A-Z]{2,4}\d{2,3}\b/); if (mm && !m[mm[0]]) m[mm[0]] = a.href; }); return m; });
  const ok = { announcement: true, outline: true, material: true, assessment: true, marks: true };
  for (const c of courses) {
    if (wanted.length && !wanted.some((w) => `${c.name} ${c.code}`.toLowerCase().includes(w.toLowerCase()))) continue;
    const subject = `${c.name} (${c.code})`;
    try {
      if (hrefs[c.code]) await page.goto(hrefs[c.code], { waitUntil: 'domcontentloaded' });
      else { await goPage(page, '/student/results'); await vis(page, c.code).click({ timeout: 8000 }); }
      await settle(page, 900);
      if (lost(page)) throw new StopError('auth_failed', 'session lost opening ' + c.code);
      const links = await tabLinks(page);
      const step = async (k, fn) => {
        try { return await fn(); }
        catch (e) { if (e instanceof StopError) throw e; ok[k] = false; notes.push(`${k} ${c.code}: ${String(e.message).slice(0, 100)}`); return null; }
      };
      await step('announcem
