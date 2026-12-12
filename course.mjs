import { okKinds, notes, StopError, add, num, linesOf, settle, vis, firstTime, lost, goPage, dump, readTables, tabLinks, openTab, contentLines, hdrNote } from './lib.mjs';

const DATE = '(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[-/]\\d{1,2}[-/]\\d{4}|\\d{1,2}\\s+[A-Za-z]{3,9}\\s+\\d{4})';
const TM = '(?:\\s+\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\s?[AaPp][Mm])?)?';
const HEAD = new RegExp(`^(\\d+)\\s+(.+?)\\s+${DATE}${TM}$`);
const ISDATE = new RegExp(`^${DATE}${TM}$`);
const nr = (x) => { const n = num(x); return n == null ? '' : String(Math.round(n * 100) / 100); };

async function scrapeAnnouncements(page, links, subject) {
  await openTab(page, links, 'Announcement/News');
  const items = [];
  for (const t of await readTables(page)) {
    const bi = t.headers.findIndex((h) => /desc|detail|message|body|content|text/i.test(h));
    for (const r of t.rows) {
      const c = r.cells, di = c.findIndex((x) => ISDATE.test(x));
      if (di < 0) continue;
      const title = c.filter((x, i) => i !== di && i !== bi && x && !/^\d+$/.test(x)).sort((a, b) => b.length - a.length)[0];
      if (title) items.push({ title, date: c[di], body: bi >= 0 ? c[bi] || '' : '' });
    }
  }
  const lines = await contentLines(page, 'Attendance');
  if (!items.length) {
    let cur = null;
    for (const l of lines) { const m = l.match(HEAD); if (m) { cur = { title: m[2].trim(), date: m[3], body: [] }; items.push(cur); } else if (cur) cur.body.push(l); }
    items.forEach((it) => { it.body = it.body.join('\n'); });
  }
  items.forEach((it, i) => {
    const body = String(it.body || '').slice(0, 3000), bl = body.split('\n');
    const bi2 = bl.findIndex((l) => /^(kind |best |warm |with )?regards|^sincerely|^thanks|^wassalam|^jazak/i.test(l)), nx = bi2 >= 0 ? bl[bi2 + 1] : null;
    const sender = nx && nx.split(' ').length <= 5 ? nx : null;
    add('announcement', subject, `${it.title} (${it.date})`, { title: it.title, date: it.date, body, sender, url: links['Announcement/News'] || null }, i, { title: it.title, date: it.date, body });
  });
  if (!items.length && lines.length) {
    if (firstTime('annfb') || firstTime('annfb2')) notes.push(`ANN-FALLBACK ${subject}: ${JSON.stringify(lines.slice(0, 12)).slice(0, 450)}`);
    const body = lines.join('\n').slice(0, 3000);
    add('announcement', subject, 'All announcements', { title: 'Announcements (not split)', date: null, body, sender: null, url: links['Announcement/News'] || null }, 0, { body });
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

async function scrapeMaterial(page, subject, links) {
  await openTab(page, links, 'Course Material');
  const tables = await readTables(page);
  const t = tables.find((x) => x.headers.some((h) => /file|material/i.test(h))) || tables[0];
  if (!t) return;
  hdrNote('material', t);
  let i = 0;
  for (const row of t.rows) {
    const c = row.cells;
    if (c.length < 2 || /^sr\.?\s*no/i.test(c[0]) || !c[1]) continue;
    const href = (row.links.find((l) => l.href && !l.href.endsWith('#')) || {}).href || null;
    add('material', subject, c[1], { sr: c[0], name: c[1].slice(0, 1500), description: c[2] || '', href }, i++, { name: c[1], description: c[2] || '' });
  }
}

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
    const weight = w ? w[1] : null, obtained = cells[cells.length - 1];
    let percent = num(obtained), got = null, total = null, derived = false;
    if (weight) parent = label;
    else {
      const m = findMarks(label, enrich);
      if (m) { got = m.got; total = m.total; }
      if (total != null && got == null && percent != null) { got = Math.round(percent * total) / 100; derived = true; }
      if (got != null && total && percent == null) percent = Math.round((got / total) * 10000) / 100;
    }
    add('marks', subject, label, { obtained, weight, cells, percent, parent: weight ? null : parent, got, total, derived }, seq++, { p: nr(obtained), w: weight });
  }
}

export async function scrapeCourses(page, ctx, wanted) {
  await goPage(page, '/student/results');
  const lines = await linesOf(page), courses = [];
  let start = lines.findIndex((l) => /^OBE RESULT/i.test(l)) + 1;
  lines.forEach((l, i) => {
    if (/^[A-Z]{2,4}\d{2,3}$/.test(l)) { courses.push({ code: l, name: lines.slice(start, i).join(' ') }); start = i + 1; }
    if (/^(Fall|Spring|Summer)\s+\d{4}$/.test(l)) start = i + 1;
  });
  if (!courses.length) { await dump(page, 'results'); throw new Error('no course cards'); }
  const hrefs = await page.evaluate(() => { const m = {}; document.querySelectorAll('a[href]').forEach((a) => { const mm = (a.innerText || '').match(/\b[A-Z]{2,4}\d{2,3}\b/); if (mm && !m[mm[0]]) m[mm[0]] = a.href; }); return m; });
  const ok = { announcement: true, outline: true, material: true, assessment: true, marks: true };
  const queue = courses.filter((c) => !wanted.length || wanted.some((w) => `${c.name} ${c.code}`.toLowerCase().includes(w.toLowerCase())));
  const runOne = async (p, c) => {
    const subject = `${c.name} (${c.code})`;
    try {
      if (hrefs[c.code]) await p.goto(hrefs[c.code], { waitUntil: 'domcontentloaded' });
      else { await goPage(p, '/student/results'); await vis(p, c.code).click({ timeout: 8000 }); }
      await settle(p, 800);
      if (lost(p)) throw new StopError('auth_failed', 'session lost opening ' + c.code);
      const links = await tabLinks(p);
      const step = async (k, fn) => { try { return await fn(); } catch (e) { if (e instanceof StopError) throw e; ok[k] = false; notes.push(`${k} ${c.code}: ${String(e.message).slice(0, 100)}`); return null; } };
      await step('announcement', () => scrapeAnnouncements(p, links, subject));
      await step('outline', () => scrapeRows(p, links, subject, 'Course Outline', 'outline', true));
      await step('material', () => scrapeMaterial(p, subject, links));
      const a = await step('assessment', () => scrapeRows(p, links, subject, 'Assessments', 'assessment'));
      const s = await step('assessment', () => scrapeRows(p, links, subject, 'Submission', 'submission'));
      await step('marks', () => scrapeGradebook(p, links, subject, [...(a || []), ...(s || [])]));
    } catch (e) {
      if (e instanceof StopError) throw e;
      Object.keys(ok).forEach((k) => (ok[k] = false));
      await dump(p, `course ${c.code}`);
      notes.push(`course ${c.code}: ${String(e.message).slice(0, 100)}`);
    }
  };
  const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
    const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    try { while (queue.length) await runOne(p, queue.shift()); } finally { await p.close().catch(() => {}); }
  });
  await Promise.all(workers);
  Object.entries(ok).forEach(([k, v]) => v && okKinds.add(k));
  if (ok.assessment) okKinds.add('submission');
}
// END course
