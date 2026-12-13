import crypto from 'node:crypto';

export const { HORIZON_SESSION, INGEST_URL, INGEST_TOKEN, USER_ID } = process.env;
export const BASE = 'https://horizon.ucp.edu.pk';
export const T0 = Date.now();
export const MAX_FILE = 45 * 1024 * 1024, MAX_UPLOADS = 30, FILE_BUDGET = 20 * 60 * 1000;
export const records = [], seen = new Map(), okKinds = new Set(), notes = [], once = new Set();
export const stat = { dumps: 0, uploads: 0, pending: 0 };

export class StopError extends Error { constructor(s, m) { super(m || s); this.status = s; } }
export const hash = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const keyFor = (kind, subject, label) => { const base = `${kind}|${subject || ''}|${label || ''}`; return [base, (seen.get(base) || 0) + 1]; };
export function add(kind, subject, label, value, seq, basis) {
  const [base, n] = keyFor(kind, subject, label);
  seen.set(base, n);
  const r = { kind, subject: subject || null, label: label || null, occurrence: n, record_key: `${base}|${n}`, value, basis: basis ?? value, seq_on_page: seq ?? null, _base: base };
  records.push(r);
  return r;
}
export async function api(path, body) {
  const r = await fetch(INGEST_URL + path, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${INGEST_TOKEN}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`api ${path} ${r.status} ${(await r.text()).slice(0, 120)}`);
  return r.json();
}
export const num = (s) => { const m = String(s ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
export const bodyText = (page) => page.locator('body').innerText();
export const linesOf = async (page) => (await bodyText(page)).split('\n').map((s) => s.trim()).filter(Boolean);
export const settle = async (page, ms = 1000) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(ms); };
export const vis = (page, text) => page.locator(`text="${text}" >> visible=true`).first();
export const firstTime = (k) => (once.has(k) ? false : (once.add(k), true));

const MS_HINT = process.env.MS_ACCOUNT_HINT || 'L1F26BSSC0038@ucp.edu.pk';
const COOKIE_DOMAINS = /(?:^|\.)(?:horizon\.ucp\.edu\.pk|login\.microsoftonline\.com|login\.live\.com|microsoft\.com|microsoftonline\.com)$/;

function normalizeCookieList(raw) {
  if (!raw) return [];
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    if (Array.isArray(raw.cookies)) return normalizeCookieList(raw.cookies);
    return [];
  }
  const s = String(raw).trim();
  if (!s) return [];
  if (s.startsWith('{')) {
    const obj = JSON.parse(s);
    if (Array.isArray(obj.cookies)) return normalizeCookieList(obj.cookies);
    return [];
  }
  if (s.startsWith('[')) {
    return JSON.parse(s)
      .filter((c) => c && c.name && c.value !== undefined && (!c.domain || COOKIE_DOMAINS.test(String(c.domain).replace(/^\./, ''))))
      .map((c) => ({
        name: String(c.name),
        value: String(c.value),
        domain: c.domain || 'horizon.ucp.edu.pk',
        path: c.path || '/',
        secure: c.secure !== false,
        httpOnly: !!c.httpOnly,
        ...(c.expires ? { expires: Number(c.expires) } : {}),
        ...(c.sameSite ? { sameSite: c.sameSite } : {}),
      }));
  }
  return [{
    name: 'session_id',
    value: s.replace(/^session_id=/, ''),
    domain: 'horizon.ucp.edu.pk',
    path: '/',
    secure: true,
    httpOnly: true,
  }];
}

async function loadSavedCookies() {
  let list = [];
  if (INGEST_URL && INGEST_TOKEN) {
    try {
      const data = await api('/api/scraper/session');
      list = normalizeCookieList(data?.session);
    } catch {}
  }
  if (!list.length && HORIZON_SESSION) {
    list = normalizeCookieList(HORIZON_SESSION);
  }
  return list;
}

async function saveSessionCookies(ctx, page, saved, eh) {
  if (!INGEST_URL || !INGEST_TOKEN) return;
  try {
    const now = (await ctx.cookies([BASE, 'https://login.microsoftonline.com', 'https://login.live.com']))
      .filter((c) => COOKIE_DOMAINS.test(String(c.domain || '').replace(/^\./, '')));
    if (now.length) {
      await api('/api/scraper/session', { cookies: now, envHash: eh, manual: !!saved?.manual, url: page.url(), updated_at: new Date().toISOString() });
    }
  } catch {}
}

export const lost = (page) => /\/web\/login|login\.microsoftonline\.com|login\.live\.com/.test(page.url());

async function tryMicrosoftLogin(page) {
  if (/\/web\/login/.test(page.url())) {
    const msBtn = page.getByRole('link', { name: /microsoft/i })
      .or(page.getByRole('button', { name: /microsoft/i }))
      .or(page.locator('a[href*="microsoft"], button:has-text("Microsoft"), a:has-text("Microsoft")'))
      .first();
    if (await msBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
      await msBtn.click().catch(() => {});
      await settle(page, 1500);
    }
  }
  if (/login\.microsoftonline\.com|login\.live\.com/.test(page.url())) {
    const tile = page.locator(`[data-test-id*="${MS_HINT}" i], div:has-text("${MS_HINT}"), button:has-text("${MS_HINT}"), text="${MS_HINT}"`).first();
    if (await tile.isVisible({ timeout: 3500 }).catch(() => false)) {
      await tile.click().catch(() => {});
      await page.waitForURL(/horizon\.ucp\.edu\.pk/, { timeout: 15000 }).catch(() => {});
      await settle(page, 1500);
    }
  }
  return !lost(page);
}

export async function openWithSession(ctx, page) {
  const eh = HORIZON_SESSION ? hash(HORIZON_SESSION) : null;
  let saved = null;
  if (INGEST_URL && INGEST_TOKEN) {
    try {
      const data = await api('/api/scraper/session');
      saved = data?.session || null;
    } catch {}
  }
  const cookies = saved && (saved.manual || saved.envHash === eh) && Array.isArray(saved.cookies) && saved.cookies.length
    ? normalizeCookieList(saved.cookies)
    : await loadSavedCookies();
  if (!cookies.length) {
    throw new StopError('auth_failed', 'No saved Horizon or Microsoft session cookies found');
  }
  await ctx.addCookies(cookies);
  await page.goto(BASE + '/student/dashboard', { waitUntil: 'domcontentloaded' });
  await settle(page, 1500);
  if (lost(page)) {
    await tryMicrosoftLogin(page);
  }
  if (lost(page)) {
    throw new StopError('auth_failed', 'Horizon session expired: re-authenticate Microsoft SSO session');
  }
  await saveSessionCookies(ctx, page, saved, eh);
}
export async function goPage(page, path) {
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
  await settle(page, 1200);
  if (lost(page)) await (await import('./login.mjs')).reauth2(page);
}
export async function dump(page, label) {
  if (stat.dumps >= 4) return;
  stat.dumps++;
  try {
    const i = await page.evaluate(() => ({
      t: document.body.innerText.replace(/\s+/g, ' ').slice(0, 500),
      l: [...document.querySelectorAll('a[href],button')].map((e) => `${(e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 25)}>${(e.getAttribute('href') || '').slice(0, 50)}`).filter((s) => s.length > 3).slice(0, 25),
    }));
    notes.push(`DUMP "${label}" ${page.url()} :: ${i.t} :: ${i.l.join(' ; ')}`);
  } catch {}
}
export const readTables = (page) => page.evaluate(() => [...document.querySelectorAll('table')].map((t) => {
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
export const tabLinks = (page) => page.evaluate(() => {
  const m = {};
  document.querySelectorAll('a[href]').forEach((a) => { const t = a.innerText.trim(); const h = a.getAttribute('href') || ''; if (t && !m[t] && h && !h.startsWith('#') && !h.startsWith('javascript')) m[t] = a.href; });
  return m;
});
export async function openTab(page, links, label) {
  if (links[label]) {
    await page.goto(links[label], { waitUntil: 'domcontentloaded' });
  } else {
    try { await page.getByRole('button', { name: label }).or(page.getByRole('link', { name: label })).or(vis(page, label)).first().click({ timeout: 8000 }); }
    catch (e) { await dump(page, 'tab ' + label); throw e; }
  }
  await settle(page, 900);
  if (lost(page)) throw new StopError('auth_failed', 'session lost on tab ' + label);
}
export async function contentLines(page, afterLabel) {
  const lines = await linesOf(page);
  const idx = afterLabel ? lines.lastIndexOf(afterLabel) : -1;
  return lines.slice(idx + 1, idx + 301);
}
export const hdrNote = (kind, t) => { if (firstTime('hdr' + kind)) notes.push(`HDR ${kind}: ${JSON.stringify(t.headers)} ROW1: ${JSON.stringify(t.rows[0]?.cells || []).slice(0, 200)}`); };
