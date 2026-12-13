function go(t) { S.tab = t; render(); window.scrollTo(0, 0); }
function setStudy(k) { S.study = k; S.course = null; render(); }
function setMore(k) { S.more = k; render(); }
function setDay(d) { S.day = d; render(); }
function setFs(i) { S.fs = i === '' ? '' : S._fsubs[i]; render(); }
function openCourse(i) { S.course = i; render(); window.scrollTo(0, 0); }
function renderKeep(id) { render(); const el = document.getElementById(id); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
async function call(path, body, fmt) { try { const j = await api(path, body); alert(fmt(j)); } catch (e) { alert('Error: ' + e.message); } }
const sendOne = (el) => call('/api/send-files', { key: el.dataset.k }, (j) => j.result);
const sendSubject = (i) => call('/api/send-files', { subject: S.cl[i] }, (j) => j.result);
const sendFiltered = () => call('/api/send-files', { subject: S.fs, match: S.q }, (j) => j.result);
const checkNow = () => call('/api/check-now', {}, (j) => j.result);
const testAlert = () => call('/api/test-alert', {}, (j) => `Link: ${j.state}\nSend: ${j.send}\nDelivery: ${j.delivery}\n\nauthorized = good. yellowCard / notAuthorized / sleepMode = fix the GREEN-API link first.`);
const waStatus = () => call('/api/wa-status', {}, (j) => `WhatsApp link state: ${j.state}`);
async function setTotal(el) {
  const t = parseFloat(el.value), row = { user_id: S.user.id, subject: el.dataset.s, label: el.dataset.l.toLowerCase() };
  const { error } = t > 0 ? await sb.from('mark_totals').upsert({ ...row, total: t }) : await sb.from('mark_totals').delete().match(row);
  if (error) return alert('Error: ' + error.message);
  await load(); render();
}
const NT_KEYS = ['marks', 'announcement', 'material', 'timetable', 'attendance', 'assignment', 'deadline', 'fees', 'exams', 'courses', 'portal'];
const PRESETS = { ann: ['announcement'], marks: ['marks'], ma: ['marks', 'announcement'], all: ['marks', 'announcement', 'material', 'timetable', 'attendance', 'assignment', 'deadline', 'fees', 'exams', 'courses'] };
async function preset(k) {
  const nt = {}; NT_KEYS.forEach((x) => (nt[x] = PRESETS[k].includes(x)));
  const { error } = await sb.from('settings').update({ notify_types: nt, whatsapp_enabled: true, alert_subjects: [], alert_change_types: ['new', 'changed', 'removed'] }).eq('user_id', S.user.id);
  alert(error ? 'Error: ' + error.message : 'Applied');
  await load(); render();
}
async function saveSettings() {
  const nt = {}; NT_KEYS.forEach((k) => (nt[k] = $('#nt_' + k).checked));
  const subs = [...new Set(by('attendance').map((r) => r.subject))].sort();
  const upd = {
    monitoring_paused: $('#s_pause').checked, interval_minutes: Math.max(10, +$('#s_int').value), timezone: $('#s_tz').value.trim() || 'Asia/Karachi',
    whatsapp_enabled: $('#s_wa').checked, quiet_start: $('#s_qon').checked ? $('#s_qs').value : null, quiet_end: $('#s_qon').checked ? $('#s_qe').value : null,
    notify_types: nt, alert_subjects: subs.filter((_, i) => $('#as_' + i)?.checked), alert_change_types: ['new', 'changed', 'removed'].filter((k) => $('#ct_' + k).checked), updated_at: new Date().toISOString(),
  };
  const { error } = await sb.from('settings').update(upd).eq('user_id', S.user.id);
  alert(error ? 'Error: ' + error.message : 'Saved');
  await load(); render();
}
function submitChat(e) { e.preventDefault(); const i = $('#cq'); const t = i.value; i.value = ''; sendChat(t); return false; }
async function sendChat(text) {
  text = (text || '').trim(); if (!text || S.busy) return;
  S.chat.push({ role: 'user', content: text }); S.busy = true; S.chat.push({ role: 'assistant', content: '…' }); render();
  try {
    const j = await api('/api/chat', { messages: S.chat.slice(0, -1).slice(-6) });
    S.chat[S.chat.length - 1] = { role: 'assistant', content: j.reply, draft: j.draft };
    if (/Updated:|is now out of/.test(j.reply)) await load();
  } catch (e) { S.chat[S.chat.length - 1] = { role: 'assistant', content: 'Error: ' + e.message }; }
  S.busy = false; render(); window.scrollTo(0, document.body.scrollHeight);
}
async function signOut() { await sb.auth.signOut(); S.user = null; render(); }
async function login() {
  $('#err').textContent = '';
  const { error } = await sb.auth.signInWithPassword({ email: $('#em').value.trim(), password: $('#pw').value });
  if (error) $('#err').textContent = error.message; else start();
}
function render() {
  const app = $('#app');
  if (!S.user) { app.innerHTML = `<div class="top"><h1>UCP AI</h1><p>Your private university assistant</p></div><div class="card"><div class="f"><input id="em" type="email" placeholder="Email" autocomplete="username"></div><div class="f"><input id="pw" type="password" placeholder="Password" autocomplete="current-password"></div><button class="btn" onclick="login()">Sign in</button><div id="err" class="bad sm" style="margin-top:8px"></div></div>`; return; }
  const titles = { home: ['UCP AI', 'Everything from Horizon, in one place'], study: ['Study', 'Courses, marks, files and notices'], tt: ['Timetable', 'Updates automatically'], chat: ['Assistant', 'Ask, search, send files'], more: ['More', 'Activity, exams, fees and settings'] };
  const body = { home: vHome, study: vStudy, tt: vTT, chat: vChat, more: vMore }[S.tab]();
  const nav = [['home', '🏠', 'Home'], ['study', '📚', 'Study'], ['tt', '🗓️', 'Timetable'], ['chat', '💬', 'Chat'], ['more', '⚙️', 'More']];
  app.innerHTML = `<div class="top"><h1>${titles[S.tab][0]}</h1><p>${titles[S.tab][1]}</p></div><div class="wrap">${body}</div><nav>${nav.map(([k, i, l]) => `<button class="${S.tab === k ? 'on' : ''}" onclick="go('${k}')"><i>${i}</i>${l}</button>`).join('')}</nav>`;
}
async function start() {
  const { data } = await sb.auth.getSession();
  S.user = data.session?.user || null;
  if (S.user) { try { await load(); } catch (e) { alert('Could not load data: ' + e.message); } }
  render();
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.user && S.tab !== 'chat') load().then(render).catch(() => {}); });
start();
async function askTotal(el) {
  const v = prompt(`${el.dataset.l}: out of how many marks?`); if (v === null) return;
  const t = parseFloat(v), row = { user_id: S.user.id, subject: el.dataset.s, label: el.dataset.l.toLowerCase() };
  const { error } = t > 0 ? await sb.from('mark_totals').upsert({ ...row, total: t }) : await sb.from('mark_totals').delete().match(row);
  if (error) return alert('Error: ' + error.message);
  await load(); render();
}
async function msLogin() { try { const j = await api('/api/email/login', {}); if (j.error) return alert(j.error); prompt(`1) Open ${j.url}\n2) Enter this code, sign in with your UCP account and approve.\n3) Come back and tap "I finished signing in".`, j.code); } catch (e) { alert('Error: ' + e.message); } }
async function msPoll() { try { const j = await api('/api/email/poll', {}); alert(j.ok ? 'Outlook connected ✓' : 'Not finished yet: ' + (j.msg || '')); } catch (e) { alert('Error: ' + e.message); } }
async function confirmMail(id) { try { const j = await api('/api/email/confirm', { id }); if (j.sent) alert('Email sent ✓'); else if (j.link) { alert('Outlook is not connected, so I am opening a ready draft in Outlook.\n' + (j.msg || '')); window.open(j.link, '_blank'); } else alert(j.error || 'Could not send'); } catch (e) { alert('Error: ' + e.message); } }
async function cancelMail(id) { await api('/api/email/cancel', { id }).catch(() => {}); S.chat.forEach((m) => { if (m.draft === id) delete m.draft; }); render(); }
async function saveSession() {
  const v = ($('#s_ck') || {}).value;
  if (!v || v.length < 20) return alert('Paste the cookies first');
  try { const j = await api('/api/session-set', { cookies: v }); alert(`Saved ${j.count} cookies. A check was started.`); } catch (e) { alert('Error: ' + e.message); }
}
// END js5
