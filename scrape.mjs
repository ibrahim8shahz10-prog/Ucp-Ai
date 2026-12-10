import { chromium } from 'playwright';
import crypto from 'node:crypto';

const { HORIZON_EMAIL, HORIZON_PASSWORD, INGEST_URL, INGEST_TOKEN, USER_ID } = process.env;
const BASE = 'https://horizon.ucp.edu.pk';
const records = [];
const seen = new Map();
const okKinds = new Set();
const notes = [];
let dumps = 0;

class StopError extends Error {
  constructor(status, msg) { super(msg || status); this.status = status; }
}

const hash = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');

function add(kind, subject, label, value, seq) {
  const base = `${kind}|${subject || ''}|${label || ''}`;
  const n = (seen.get(base) || 0) + 1;
  seen.set(base, n);
  records.push({
    kind, subject: subject || null, label: label || null, occurrence: n,
    record_key: `${base}|${n}`, value, content_hash: hash(value),
    seq_on_page: seq ?? null, ordering_uncertain: false, _base: base,
  });
}

async function api(path, body) {
  const r = await fetch(INGEST_URL + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${INGEST_TOKEN}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`api ${path} ${r.status}`);
  return r.json();
}

const bodyText = (page) => page.locator('body').innerText();
const settle = async (page, ms = 1200) => {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
};
const vis = (page, text) => page.locator(`text="${text}" >> visible=true`).first();

async function guard(page) {
  const t = (await bodyText(page).catch(() => '')).toLowerCase();
  if (/captcha|verify you are human|not a robot/.test(t)) throw new StopError('captcha');
  if (/enter code|approve sign in|verify your identity|check your phone|authenticator app/.test(t))
    throw new StopError('mfa_challenge');
  if (/password is incorrect|account or password is incorrect|account has been locked|doesn't exist/.test(t))
    throw new StopError('auth_failed', 'Microsoft rejected the credentials');
}

async function login(page) {
  await page.goto(BASE + '/web/login', { waitUntil: 'domcontentloaded' });
  await page.getByText(/microsoft/i).first().click();
  await page.waitForURL(/login\.microsoftonline\.com|login\.live\.com/, { timeout: 30000 });
  await page.locator('input[name="loginfmt"]').fill(HORIZON_EMAIL);
  await page.locator('#idSIButton9').click();
  await page.waitForTimeout(2500);
  await guard(page);
  const pw = page.locator('input[name="passwd"]');
  await pw.waitFor({ state: 'visible', timeout: 20000 });
  await pw.fill(HORIZON_PASSWORD);
  await page.locator('#idSIButton9').click();
  await page.waitForTimeout(3000);
  await guard(page);
  if (await page.locator('#idBtn_Back').isVisible().catch(() => false)) {
    await page.locator('#idBtn_Back').click(); // "Stay signed in?" -> No
  }
  await page.waitForURL(/horizon\.ucp\.edu\.pk/, { timeout: 45000 });
  await settle(page, 2000);
  if (/\/web\/login/.test(page.url())) throw new StopError('auth_failed', 'still on login page');
}

// Debug helper: records the page URL, first text and links (max 4 times per run)
async function dump(page, label) {
  if (dumps >= 4) return;
  dumps++;
  try {
    const info = await page.evaluate(() => ({
      links: [...document.querySelectorAll('a[href],button')]
        .map((e) => `${(e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30)}>${(e.getAttribute('href') || '').slice(0, 60)}`)
        .filter((s) => s.length > 3).slice(0, 40),
      text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 300),
    }));
    notes.push(`DUMP "${label}" at ${page.url()} :: TEXT ${info.text} :: LINKS ${info.links.join(' ; ')}`);
  } catch {}
}

async function goPage(page, path) {
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
  await settle(page, 1800);
  if (/\/web\/login|login\.microsoftonline\.com/.test(page.url()))
    throw new StopError('auth_failed', 'session lost while opening ' + path);
}

async function tab(page, label) {
  try {
    await page.getByRole('button', { name: label })
      .or(page.getByRole('link', { name: label }))
      .or(vis(page, label)).first().click({ timeout: 8000 });
  } catch (e) {
    await dump(page, `tab ${label}`);
    throw e;
  }
  await settle(page);
}

async function contentLines(page, afterLabel) {
  const lines = (await bodyText(page)).split('\n').map((s) => s.trim()).filter(Boolean);
  const idx = afterLabel ? lines.lastIndexOf(afterLabel) : -1;
  return lines.slice(idx + 1, idx + 201);
}

// ---------- Attendance ----------
async function scrapeAttendance(page) {
  await goPage(page, '/student/attendance');
  const t = await bodyText(page);
  const re = /(?:^|\n)([^\n:]+?)[\s\n]+Attendance:\s*([\d.]+)\s*%/g;
  let m, i = 0;
  while ((m = re.exec(t))) add('attendance', m[1].trim(), 'percentage', { percent: parseFloat(m[2]) }, i++);
  if (!i) {
    await dump(page, 'attendance');
    throw new Error('no attendance rows');
  }
}

// ---------- Timetable ----------
async function scrapeTimetable(page) {
  await goPage(page, '/student/class/schedule');
  const lines = (await bodyText(page)).split('\n').map((s) => s.trim()).filter(Boolean);
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  let day = null, cur = null, seq = 0;
  const flush = () => {
    if (!cur) return;
    const codeIdx = cur.lines.findIndex((l) => /^[A-Z]{2,4}\d{2,3}-/.test(l));
    const subject = codeIdx > 0 ? cur.lines[codeIdx - 1] : cur.lines[0];
    add('timetable', subject, `${cur.day} ${cur.start}`, {
      day: cur.day, start: cur.start, end: cur.end, lines: cur.lines,
      makeup: cur.lines.some((l) => /makeup/i.test(l)),
    }, seq++);
    cur = null;
  };
  for (const l of lines) {
    if (days.includes(l)) { flush(); day = l; continue; }
    const tm = l.match(/^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})/);
    if (tm && day) { flush(); cur = { day, start: tm[1], end: tm[2], lines: [] }; continue; }
    if (cur) cur.lines.push(l);
  }
  flush();
  if (!seq) {
    await dump(page, 'timetable');
    throw new Error('no timetable blocks');
  }
}

// ---------- Notifications ----------
async function scrapeNotifications(page) {
  await goPage(page, '/student/notifications');
  const lines = await contentLines(page, 'Notifications');
  lines.forEach((l, i) => { if (l.length > 3) add('notification', 'Horizon', l, { text: l }, i); });
}

// ---------- Open one course from the Results page ----------
async function openCourse(page, code) {
  await goPage(page, '/student/results');
  const href = await page.evaluate((c) => {
    const els = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent.trim() === c);
    for (const e of els) {
      const a = e.closest('a[href]');
      if (a) return a.getAttribute('href');
    }
    return null;
  }, code);
  if (href && !href.startsWith('#') && !href.startsWith('javascript')) {
    await page.goto(new URL(href, BASE).href, { waitUntil: 'domcontentloaded' });
  } else {
    await vis(page, code).click({ timeout: 8000 });
  }
  await settle(page, 1800);
}

// ---------- Results / Grade books / course tabs ----------
async function scrapeCourses(page, wanted) {
  await goPage(page, '/student/results');
  const lines = (await bodyText(page)).split('\n').map((s) => s.trim()).filter(Boolean);
  const courses = [];
  let start = lines.findIndex((l) => /^OBE RESULT/i.test(l)) + 1;
  lines.forEach((l, i) => {
    if (/^[A-Z]{2,4}\d{2,3}$/.test(l)) {
      courses.push({ code: l, name: lines.slice(start, i).join(' ') });
      start = i + 1;
    }
    if (/^(Fall|Spring|Summer)\s+\d{4}$/.test(l)) start = i + 1;
  });
  if (!courses.length) {
    await dump(page, 'results');
    throw new Error('no course cards');
  }

  let marksOk = true, annOk = true, asgOk = true;
  for (const c of courses) {
    if (wanted.length && !wanted.some((w) => `${c.name} ${c.code}`.toLowerCase().includes(w.toLowerCase()))) continue;
    const subject = `${c.name} (${c.code})`;
    try {
      await openCourse(page, c.code);

      try {
        await tab(page, 'Grade Book');
        const rows = page.locator('table tbody tr');
        const first = await rows.evaluateAll((trs) =>
          trs.map((tr) => tr.querySelector('td')?.innerText.trim() || ''));
        for (const f of first.filter((x) => /\d+(\.\d+)?\s*%/.test(x))) {
          await rows.filter({ hasText: f.split('\n')[0] }).first().locator('td').first()
            .click({ timeout: 3000 }).catch(() => {});
        }
        await page.waitForTimeout(800);
        const data = await rows.evaluateAll((trs) =>
          trs.map((tr) => [...tr.querySelectorAll('td,th')].map((td) => td.innerText.trim())));
        data.forEach((cells, i) => {
          if (cells.length < 2 || /^Assessment Type/i.test(cells[0])) return;
          const w = cells[0].match(/(\d+(\.\d+)?)\s*%\s*$/);
          const label = cells[0].replace(/\s*\d+(\.\d+)?\s*%\s*$/, '').replace(/\s+/g, ' ').trim();
          add('marks', subject, label, { obtained: cells[cells.length - 1], weight: w ? w[1] : null, cells }, i);
        });
      } catch (e) { marksOk = false; notes.push(`marks ${c.code}: ${String(e.message).slice(0, 150)}`); }

      try {
        await tab(page, 'Announcement/News');
        (await contentLines(page, 'Attendance')).forEach((l, i) => {
          if (l.length > 3) add('announcement', subject, l, { text: l }, i);
        });
      } catch (e) { annOk = false; notes.push(`ann ${c.code}: ${String(e.message).slice(0, 150)}`); }

      try {
        for (const t of ['Assessments', 'Submission']) {
          await tab(page, t);
          (await contentLines(page, 'Attendance')).forEach((l, i) => {
            if (l.length > 3) add('assignment', subject, `${t}: ${l}`, { tab: t, text: l }, i);
          });
        }
      } catch (e) { asgOk = false; notes.push(`asg ${c.code}: ${String(e.message).slice(0, 150)}`); }
    } catch (e) {
      if (e instanceof StopError) throw e;
      marksOk = annOk = asgOk = false;
      await dump(page, `course ${c.code}`);
      notes.push(`course ${c.code}: ${String(e.message).slice(0, 150)}`);
    }
  }
  if (marksOk) okKinds.add('marks');
  if (annOk) okKinds.add('announcement');
  if (asgOk) okKinds.add('assignment');
}

// ---------- main ----------
const cfg = await api('/api/scraper/config?force=1');
if (cfg.paused) { console.log('Monitoring paused'); process.exit(0); }

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 412, height: 915 },
  userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
});
const page = await ctx.newPage();
page.setDefaultTimeout(15000);

let status = 'ok', details = '';
try {
  await login(page);
  const steps = [
    ['attendance', () => scrapeAttendance(page)],
    ['timetable', () => scrapeTimetable(page)],
    ['notification', () => scrapeNotifications(page)],
  ];
  for (const [kind, fn] of steps) {
    try { await fn(); okKinds.add(kind); }
    catch (e) {
      if (e instanceof StopError) throw e;
      notes.push(`${kind}: ${String(e.message).slice(0, 200)}`);
    }
  }
  await scrapeCourses(page, cfg.subjects || []).catch((e) => {
    if (e instanceof StopError) throw e;
    notes.push(`courses: ${String(e.message).slice(0, 200)}`);
  });
  if (!okKinds.size) status = 'layout_changed';
} catch (e) {
  status = e.status || 'error';
  details = String(e.message).slice(0, 600);
} finally {
  await browser.close();
}

const counts = new Map();
records.forEach((r) => counts.set(r._base, (counts.get(r._base) || 0) + 1));
records.forEach((r) => { r.ordering_uncertain = counts.get(r._base) > 1; delete r._base; });

details = [details, ...notes].filter(Boolean).join(' | ').slice(0, 3500);
const send = status === 'ok' || status === 'layout_changed';
await api('/api/scraper/ingest', {
  user_id: USER_ID, status, details,
  complete_kinds: [...okKinds],
  records: send ? records : [],
});
console.log(status, records.length, 'records', details);
process.exit(status === 'ok' ? 0 : 1);
