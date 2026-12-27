import { chromium } from 'playwright';
import { USER_ID, records, okKinds, notes, StopError, hash, api, openWithSession } from './lib.mjs';
import { scrapeAttendance, scrapeTimetable, scrapeNotifications, scrapeGeneric } from './basic.mjs';
import { scrapeCourses } from './course.mjs';

const FULL = process.env.MODE !== 'light';
const SEC = new Set((process.env.SECTIONS || 'attendance,timetable,marks,announcements').split(',').map((x) => x.trim()).filter(Boolean));
const FOCUS = (process.env.FOCUS || '').toLowerCase().split(/\s+/).filter((w) => w.length > 3);

async function send(status, details, state) {
  const known = status === 'ok';
  let delta = [];
  if (known) {
    for (const r of records) r.content_hash = hash(r.basis);
    for (const r of records) { delete r.value._vh; r.value._vh = hash(r.value); }
    delta = records.filter((r) => state.sig?.[r.record_key] !== `${r.content_hash}:${r.value._vh}`);
  }
  const SIZE = 150, parts = Math.max(1, Math.ceil(delta.length / SIZE));
  let run_id = null;
  for (let i = 0; i < parts; i++) {
    const batch = delta.slice(i * SIZE, (i + 1) * SIZE).map(({ basis, _base, ...r }) => r);
    const res = await api('/api/scraper/ingest', { user_id: USER_ID, run_id, status, details: run_id ? undefined : details, complete_kinds: [...okKinds], known_kinds: state.kinds || [], records: batch, seen_keys: known && i === parts - 1 ? records.map((r) => r.record_key) : undefined });
    run_id = res.run_id || run_id;
  }
}

const cfg = await api('/api/scraper/config?force=1');
if (cfg.paused) { console.log('Monitoring paused'); process.exit(0); }
const state = await api(`/api/scraper/state?user_id=${USER_ID}`).catch(() => ({ sig: {}, kinds: [] }));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36' });
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
page.setDefaultNavigationTimeout(60000);

let status = 'ok', details = '';
try {
  await openWithSession(ctx, page);
  const steps = [
    ['attendance', () => scrapeAttendance(page), 'attendance'],
    ['timetable', () => scrapeTimetable(page), 'timetable'],
    ['notification', () => scrapeNotifications(page), null],
    ['datesheet', () => scrapeGeneric(page, '/student/exam/datesheet', 'datesheet'), 'exams'],
    ['invoice', () => scrapeGeneric(page, '/student/invoices', 'invoice'), 'fees'],
    ['enrollment', () => scrapeGeneric(page, '/student/enrolled/courses', 'enrollment'), null],
  ].filter(([, , sec]) => FULL || (sec && SEC.has(sec)));
  for (const [kind, fn] of steps) {
    try { await fn(); okKinds.add(kind); }
    catch (e) { if (e instanceof StopError) throw e; notes.push(`${kind}: ${String(e.message).slice(0, 160)}`); }
  }
  const only = FULL ? null : new Set([...(SEC.has('marks') ? ['marks'] : []), ...(SEC.has('announcements') ? ['announcement'] : [])]);
  if (FULL || only.size) {
    await scrapeCourses(page, ctx, FOCUS.length ? FOCUS : cfg.subjects || [], only).catch((e) => { if (e instanceof StopError) throw e; notes.push(`courses: ${String(e.message).slice(0, 160)}`); });
  }
  if (!okKinds.size) status = 'layout_changed';
} catch (e) {
  status = e.status || 'error';
  details = String(e.message).slice(0, 600);
} finally {
  await browser.close();
}
notes.push(`${FULL ? 'full' : 'light:' + [...SEC].join('+')} records ${records.length}`);
details = [details, ...notes].filter(Boolean).join(' | ').slice(0, 3500);
await send(status, details, state);
console.log(status, records.length, 'records');
process.exit(status === 'ok' ? 0 : 1);
