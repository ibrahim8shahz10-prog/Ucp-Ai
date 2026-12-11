function go(t) { S.tab = t; render(); window.scrollTo(0, 0); }
function setStudy(k) { S.study = k; S.course = null; render(); }
function setMore(k) { S.more = k; render(); }
function setDay(d) { S.day = d; render(); }
function setFs(i) { S.fs = i === '' ? '' : S._fsubs[i]; render(); }
function openCourse(i) { S.course = i; render(); window.scrollTo(0, 0); }
function renderKeep(id) { render(); const el = document.getElementById(id); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
async function saveSettings() {
  const nt = {};
  ['marks', 'announcement', 'material', 'timetable', 'attendance', 'assignment', 'fees', 'exams', 'courses', 'portal'].forEach((k) => (nt[k] = $('#nt_' + k).checked));
  const subs = [...new Set(by('attendance').map((r) => r.subject))].sort();
  const upd = {
    monitoring_paused: $('#s_pause').checked, interval_minutes: Math.max(15, +$('#s_int').value), timezone: $('#s_tz').value.trim() || 'Asia/Karachi',
    whatsapp_enabled: $('#s_wa').checked, quiet_start: $('#s_qon').checked ? $('#s_qs').value : null, quiet_end: $('#s_qon').checked ? $('#s_qe').value : null,
    notify_types: nt, alert_subjects: subs.filter((_, i) => $('#as_' + i)?.checked), alert_change_types: ['new', 'changed', 'removed'].filter((k) => $('#ct_' + k).checked), updated_at: new Date().toISOString(),
  };
  const { error } = await sb.from('settings').update(upd).eq('user_id', S.user.id);
  alert(error ? 'Error: ' + error.message : 'Saved');
  await load(); render();
}
async function testAlert() {
  const { data } = await sb.auth.getSession();
  try {
    const r = await fetch(API + '/api/test-alert', { method: 'POST', headers: { authorization: 'Bearer ' + data.session.access_token } });
    const j = await r.json(); alert(j.error ? 'Error: ' + j.error : `WhatsApp: ${j.whatsapp}\nTelegram: ${j.telegram}`);
  } catch (e) { alert('Network error: ' + e.message); }
}
function submitChat(e) { e.preventDefault(); const i = $('#cq'); const t = i.value; i.value = ''; sendChat(t); return false; }
async function sendChat(text) {
  text = (text || '').trim(); if (!text || S.busy) return;
  const { data } = await sb.auth.getSession();
  S.chat.push({ role: 'user', content: text }); S.busy = true; S.chat.push({ role: 'assistant', content: '…' }); render();
  try {
    const r = await fetch(API + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + data.session.access_token }, body: JSON.stringify({ messages: S.chat.slice(0, -1).slice(-12) }) });
    const j = await r.json();
    S.chat[S.chat.length - 1] = { role: 'assistant', content: r.ok ? j.reply : 'Error: ' + (j.error || r.status) };
    if (r.ok && /Settings updated/.test(j.reply)) await load();
  } catch (e) { S.chat[S.chat.length - 1] = { role: 'assistant', content: 'Network error: ' + e.message }; }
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
  const titles = { home: ['UCP AI', 'Everything from Horizon, in one place'], study: ['Study', 'Courses, marks, files and notices'], tt: ['Timetable', 'Updates automatically'], chat: ['Assistant', 'Search anything in your courses'], more: ['More', 'Activity, exams, fees and settings'] };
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
// END js5
