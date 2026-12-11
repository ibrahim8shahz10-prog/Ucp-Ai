import fs from 'node:fs/promises';
import JSZip from 'jszip';
import { INGEST_URL, INGEST_TOKEN, USER_ID, MAX_FILE, MAX_UPLOADS, FILE_BUDGET, T0, okKinds, notes, stat, StopError, add, keyFor, api, num, linesOf, settle, vis, firstTime, lost, goPage, dump, readTables, tabLinks, openTab, contentLines, hdrNote } from './lib.mjs';

const DATE = '(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[-/]\\d{1,2}[-/]\\d{4})';
const HEAD = new RegExp(`^(\\d+)\\s+(.+?)\\s+${DATE}$`);

async function scrapeAnnouncements(page, links, subject) {
  await openTab(page, links, 'Announcement/News');
  const lines = await contentLines(page, 'Attendance');
  const items = []; let cur = null;
  for (const l of lines) { const m = l.match(HEAD); if (m) { cur = { title: m[2].trim(), date: m[3], body: [] }; items.push(cur); } else if (cur) cur.body.push(l); }
  if (firstTime('ann')) notes.push(`ANN-SAMPLE ${subject}: ${JSON.stringify(lines.slice(0, 8)).slice(0, 400)}`);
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
  if (stat.uploads >= MAX_UPLOADS || Date.now() - T0 > FILE_BUDGET) { stat.pending++; return; }
  try {
    const { buf, ct } = await downloadFile(ctx, page, rec.value.href, idx);
    const url = await uploadFile(rec.value.name, buf, ct);
    rec.value.file_url = url; stat.uploads++;
    const text = await extractText(rec.value.name, buf);
    if (text) await api('/api/scraper/filetext', { user_id: USER_ID, record_key: rec.record_key, subject: rec.subject, name: rec.value.name, url, text }).catch(() => {});
  } catch (e) { stat.pending++; if (notes.length < 40) notes.push(`file ${rec.value.name}: ${String(e.message).slice(0, 80)}`); }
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

export async function scrapeCourses(page, ctx, wanted, stored) {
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
      await step('announcement', () => scrapeAnnouncements(page, links, subject));
      await step('outline', () => scrapeRows(page, links, subject, 'Course Outline', 'outline', true));
      await step('material', () => scrapeMaterial(page, ctx, subject, links, stored));
      const a = await step('assessment', () => scrapeRows(page, links, subject, 'Assessments', 'assessment'));
      const s = await step('assessment', () => scrapeRows(page, links, subject, 'Submission', 'submission'));
      await step('marks', () => scrapeGradebook(page, links, subject, [...(a || []), ...(s || [])]));
    } catch (e) {
      if (e instanceof StopError) throw e;
      Object.keys(ok).forEach((k) => (ok[k] = false));
      await dump(page, `course ${c.code}`);
      notes.push(`course ${c.code}: ${String(e.message).slice(0, 100)}`);
    }
  }
  Object.entries(ok).forEach(([k, v]) => v && okKinds.add(k));
  if (ok.assessment) okKinds.add('submission');
}
