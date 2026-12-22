/* ===== themes ===== */
const THEMES = {
  midnight: { n: 'Midnight', bg: '#0a0f1c', s1: '#111a2e', s2: '#16213a', line: '#233152', tx: '#eaf0fb', mut: '#8fa1c2', ac: '#5b9dff', hd: 'linear-gradient(135deg,#1b2f5e,#0e1730)' },
  amoled: { n: 'AMOLED', bg: '#000', s1: '#0b0b0f', s2: '#14141a', line: '#24242c', tx: '#f2f2f7', mut: '#8e8e9a', ac: '#7c5cff', hd: 'linear-gradient(135deg,#1a1033,#000)' },
  ocean: { n: 'Ocean', bg: '#06141c', s1: '#0c2230', s2: '#10303f', line: '#1c4558', tx: '#e6f6fb', mut: '#86b3c4', ac: '#22d3ee', hd: 'linear-gradient(135deg,#0e5a73,#06222f)' },
  forest: { n: 'Forest', bg: '#08140e', s1: '#0f2217', s2: '#153020', line: '#24472f', tx: '#e8f6ec', mut: '#8fb59a', ac: '#34d399', hd: 'linear-gradient(135deg,#14532d,#082015)' },
  sunset: { n: 'Sunset', bg: '#150b12', s1: '#24121c', s2: '#331926', line: '#4b2638', tx: '#fdeef3', mut: '#c79aab', ac: '#fb7185', hd: 'linear-gradient(135deg,#7c2d4a,#2a0f1d)' },
  light: { n: 'Light', bg: '#f3f6fb', s1: '#fff', s2: '#eef2f9', line: '#d5dded', tx: '#14203a', mut: '#5d6e8c', ac: '#2563eb', hd: 'linear-gradient(135deg,#dbe7ff,#eef3ff)' },
};
const curTheme = () => { try { return JSON.parse(localStorage.getItem('ucp_theme') || '{}'); } catch { return {}; } };
function applyTheme() {
  const t = curTheme(), th = { ...(THEMES[t.name] || THEMES.midnight) }; if (t.ac) th.ac = t.ac;
  const bt = t.name === 'light' ? '#fff' : '#04122b';
  const css = `:root{--bg:${th.bg};--s1:${th.s1};--s2:${th.s2};--line:${th.line};--tx:${th.tx};--mut:${th.mut};--ac:${th.ac}}.top{background:${th.hd}!important}.top p{color:var(--mut)!important}.hero{background:${th.s2}!important}nav{background:${th.s1}!important}svg circle:first-child{stroke:var(--line)}svg text{fill:var(--tx)}.btn,.seg button.on,.m.u{color:${bt}}.seg button.on,.m.u{background:var(--ac)}`;
  let el = document.getElementById('theme-css'); if (!el) { el = document.createElement('style'); el.id = 'theme-css'; document.head.appendChild(el); }
  el.textContent = css; const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = th.bg;
}
function setTheme(n) { localStorage.setItem('ucp_theme', JSON.stringify({ name: n })); applyTheme(); render(); }
function setAccent(c) { localStorage.setItem('ucp_theme', JSON.stringify({ ...curTheme(), ac: c })); applyTheme(); }
applyTheme();
const themeCard = () => { const t = curTheme(); return `<h2>Look & theme</h2><div class="card"><div class="acts">${Object.entries(THEMES).map(([k, v]) => `<button class="btn ${(t.name || 'midnight') === k ? '' : 'g'} s" onclick="setTheme('${k}')">${v.n}</button>`).join('')}</div><div class="row" style="margin-top:12px"><span class="sm mut">Accent colour</span><input type="color" value="${t.ac || (THEMES[t.name] || THEMES.midnight).ac}" style="width:56px;padding:2px" onchange="setAccent(this.value)"></div></div>`; };

/* ===== schedule + watch ===== */
function schedCard() {
  const s = S.set || {}, fs = s.fast_sections?.length ? s.fast_sections : ['attendance', 'timetable', 'marks', 'announcements'], im = s.interval_minutes || 60, fh = s.full_hours || 3;
  const secs = [['attendance', 'Attendance & absences'], ['timetable', 'Timetable'], ['marks', 'Marks'], ['announcements', 'Announcements'], ['fees', 'Fees'], ['exams', 'Exam datesheet']];
  const est = Math.round((43200 / im) * (1 + (fs.includes('marks') || fs.includes('announcements') ? 2 : 0)) + (720 / fh) * 5), used = Math.round(S.usage?.mins || 0);
  return `<h2>Check schedule</h2><div class="card"><div class="f"><span>Fast check every (minutes, 5 or more)</span><input id="sch_int" type="number" min="5" max="1440" value="${im}"><div class="acts">${[5, 10, 15, 30, 60].map((v) => `<button class="btn g s" onclick="$('#sch_int').value=${v}">${v}</button>`).join('')}</div></div>
  <div class="sm mut">Fast checks only look at:</div>${secs.map(([k, l]) => `<label class="t"><span>${l}</span><input type="checkbox" id="sc_${k}" ${fs.includes(k) ? 'checked' : ''}></label>`).join('')}
  <div class="f"><span>Full check (everything) every</span><select id="sch_full">${[1, 2, 3, 6, 12, 24].map((v) => `<option value="${v}" ${v === fh ? 'selected' : ''}>${v} h</option>`).join('')}</select></div>
  <label class="t"><span>My GitHub repo is public (unlimited minutes)</span><input type="checkbox" id="sch_pub" ${s.repo_public ? 'checked' : ''}></label>
  <div class="sm ${est > 1700 && !s.repo_public ? 'warn' : 'mut'}" style="margin:8px 0">Estimated GitHub use ≈ ${est} min/month${s.repo_public ? '' : ' (free private limit 2000; I slow down automatically near 1700)'}. Used so far this month: ~${used}.</div>
  <button class="btn" onclick="saveSchedule()">Save schedule</button></div>`;
}
async function saveSchedule() {
  const secs = ['attendance', 'timetable', 'marks', 'announcements', 'fees', 'exams'].filter((k) => $('#sc_' + k)?.checked);
  const { error } = await sb.from('settings').update({ interval_minutes: Math.max(5, Math.min(1440, parseInt($('#sch_int').value) || 60)), full_hours: +$('#sch_full').value || 3, fast_sections: secs.length ? secs : ['attendance', 'timetable'], repo_public: $('#sch_pub').checked, updated_at: new Date().toISOString() }).eq('user_id', S.user.id);
  alert(error ? 'Error: ' + error.message : 'Schedule saved'); await load(); render();
}
function watchCard() {
  const w = S.usage?.watch;
  return `<h2>Focus watch</h2><div class="card"><div class="sm mut">Checks every 5 min for one keyword (Final, Midterm, Quiz 3…) and messages you the moment it appears. On WhatsApp: <b>!watch Final</b></div>${w ? `<div class="sm ok" style="margin:8px 0">Watching "${esc(w.kw)}" until ${new Date(w.until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>` : ''}<div class="row" style="margin-top:8px"><input id="wk_kw" placeholder="Keyword"><input id="wk_h" type="number" value="3" min="1" max="12" style="width:70px"></div><div class="acts"><button class="btn s" onclick="startWatch()">Start (hours)</button><button class="btn g s" onclick="stopWatch()">Stop</button></div></div>`;
}
async function startWatch() { const k = ($('#wk_kw').value || '').trim(); if (!k) return alert('Type a keyword'); try { alert((await api('/api/cmd', { text: `!watch ${k} ${$('#wk_h').value || 3}h` })).reply); } catch (e) { alert('Error: ' + e.message); } S._uq = 0; render(); }
async function stopWatch() { try { await api('/api/cmd', { text: '!unwatch' }); } catch {} S._uq = 0; render(); }
{ const vs0 = vSettings; vSettings = function () {
  if (!S._uq) { S._uq = 1; api('/api/usage', {}).then((j) => { S.usage = j; render(); }).catch(() => {}); }
  return themeCard() + schedCard() + watchCard() + vs0().replace(/<div class="f"><span>Check frequency<\/span><select id="s_int">[\s\S]*?<\/select><\/div>/, '');
}; }
saveSettings = async function () {
  const nt = {}; NT_KEYS.forEach((k) => (nt[k] = $('#nt_' + k)?.checked ?? true));
  const subs = [...new Set(by('attendance').map((r) => r.subject))].sort();
  const upd = { monitoring_paused: $('#s_pause').checked, timezone: $('#s_tz').value.trim() || 'Asia/Karachi', whatsapp_enabled: $('#s_wa').checked, quiet_start: $('#s_qon').checked ? $('#s_qs').value : null, quiet_end: $('#s_qon').checked ? $('#s_qe').value : null, notify_types: nt, alert_subjects: subs.filter((_, i) => $('#as_' + i)?.checked), alert_change_types: ['new', 'changed', 'removed'].filter((k) => $('#ct_' + k)?.checked), updated_at: new Date().toISOString() };
  const { error } = await sb.from('settings').update(upd).eq('user_id', S.user.id);
  alert(error ? 'Error: ' + error.message : 'Saved'); await load(); render();
};

/* ===== class average flex ===== */
function flexView() {
  const n2 = (s) => parseFloat(String(s).replace(/[^\d]/g, '')) || 0, subs = {};
  courses().forEach((subj) => {
    const arr = by('marks').filter((r) => r.subject === subj && r.value.weight == null).map((r) => { const m = markInfo(subj, r.label, r.value, r.value.parent); if (m.p == null || m.avg == null || !m.total) return null; const ap = (m.avg / m.total) * 100; return { label: r.label, par: r.value.parent || '', p: m.p, ap, d: m.p - ap }; }).filter(Boolean);
    if (arr.length) subs[subj] = arr.sort((a, b) => a.par.localeCompare(b.par) || n2(a.label) - n2(b.label));
  });
  const names = Object.keys(subs);
  if (!names.length) return empty('Class averages appear after the next full check (the portal publishes them in the Grade Book).');
  const sg = (v) => (v >= 0 ? '+' : '') + f2(v) + '%'; let best = null, drag = null; const all = [];
  names.forEach((s) => { const a = subs[s], mean = a.reduce((n, x) => n + x.d, 0) / a.length; all.push(...a); a.mean = mean; a.forEach((x, i) => { const pv = a[i - 1]; if (pv && pv.par === x.par && (!best || x.d - pv.d > best.v)) best = { v: x.d - pv.d, s, x, pv }; }); if (!drag || mean < drag.mean) drag = { s, mean }; });
  const overall = all.reduce((n, x) => n + x.d, 0) / all.length;
  return `<div class="card hero"><div class="mut sm">Margin vs class average</div><div class="big ${overall >= 0 ? 'ok' : 'bad'}">${sg(overall)}</div>${best ? `<div class="sm" style="margin-top:8px">🚀 Biggest comeback: <b>${esc(best.x.label)}</b> in ${esc(strip(best.s))} (${sg(best.pv.d)} → ${sg(best.x.d)})</div>` : ''}<div class="sm" style="margin-top:6px">${drag.mean < 0 ? `⚠️ Dragging your curve: <b>${esc(strip(drag.s))}</b> (${sg(drag.mean)} on average)` : '✅ Above the class average in every subject.'}</div></div>` + names.map((s) => `<div class="card"><div class="row"><b>${esc(strip(s))}</b><span class="chip ${subs[s].mean >= 0 ? 'ok' : 'bad'}">${sg(subs[s].mean)}</span></div>${subs[s].map((x) => `<div class="kid"><span>${esc(x.label)}<div class="sm mut">you ${f2(x.p)}% · class ${f2(x.ap)}%</div></span><b class="${x.d >= 0 ? 'ok' : 'bad'}">${sg(x.d)}</b></div>`).join('')}</div>`).join('');
}
{ const vs1 = vStudy, T1 = [['courses', 'Courses'], ['marks', 'Marks'], ['flex', 'Flex'], ['att', 'Attendance'], ['notices', 'Notices']]; vStudy = function () { return S.study === 'flex' ? seg(T1, 'flex', 'setStudy') + flexView() : vs1().replace(/<div class="seg">[\s\S]*?<\/div>/, seg(T1, S.study, 'setStudy')); }; }

/* ===== teacher speed ===== */
{ const l0 = load; load = async function () { await l0(); const { data } = await sb.from('changes').select('subject,detected_at').eq('kind', 'attendance').order('detected_at', { ascending: false }).limit(400); S.attCh = data || []; }; }
function speedView() {
  const base = Math.min(...S.R.map((r) => Date.parse(r.first_seen)).filter(Boolean), Date.now()) + 2 * 3600e3, real = (r) => Date.parse(r.first_seen) > base;
  const teach = {}; by('timetable').forEach((r) => { const L = r.value.lines || [], i = L.findIndex((l) => /^[A-Z]{2,4}\d{2,3}-/.test(l)); if (i >= 2) teach[r.subject.toLowerCase()] = L[i - 2]; });
  const nm = (s) => String(s || '').toLowerCase().replace(/assignments?/g, 'assignment').replace(/[^a-z0-9]/g, ''), med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], part = (d) => { const h = new Date(d).getHours(); return h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night'; };
  const top = (a) => { const c = {}; a.forEach((x) => (c[x] = (c[x] || 0) + 1)); return Object.entries(c).sort((x, y) => y[1] - x[1])[0]; };
  const cards = courses().map((subj) => {
    const asr = by('assessment').filter((r) => r.subject === subj);
    const dl = by('marks').filter((r) => r.subject === subj && r.value.weight == null && real(r)).map((r) => { const a = asr.find((x) => nm(x.label) === nm(r.label) || nm((x.value.row || {}).Name) === nm(r.label)), d = a && Date.parse(String((a.value.row || {}).Date || '').replace(' ', 'T')); return d ? (Date.parse(r.first_seen) - d) / 864e5 : null; }).filter((x) => x != null && x >= 0 && x < 60);
    const ac = (S.attCh || []).filter((c) => strip(c.subject).toLowerCase() === strip(subj).toLowerCase()).map((c) => c.detected_at);
    const an = by('announcement').filter((r) => r.subject === subj && real(r) && r.value.date).map((r) => WD[new Date(r.value.date).getDay()]);
    const line = (ok, t) => `<div class="sm ${ok ? '' : 'mut'}">${ok ? t : t}</div>`;
    return `<div class="card"><b>${esc(strip(subj))}</b><div class="sm mut">${esc(teach[strip(subj).toLowerCase()] || 'Teacher unknown')}</div>
      ${dl.length >= 2 ? line(1, `📊 Usually uploads marks ~${f2(med(dl))} days after the assessment (${dl.length} items)`) : line(0, '📊 Marks: collecting data…')}
      ${ac.length >= 3 ? line(1, `✅ Attendance usually updates on ${WD[+top(ac.map((d) => new Date(d).getDay()))[0]]} ${top(ac.map(part))[0]} (${ac.length} updates)`) : line(0, '✅ Attendance: collecting data…')}
      ${an.length >= 2 ? line(1, `📢 Usually posts announcements on ${top(an)[0]} (${an.length})`) : line(0, '📢 Announcements: collecting data…')}</div>`;
  });
  return `<div class="card sm mut">Learned silently from when things actually appear, so you can stop refreshing. It gets accurate after a few weeks.</div>` + (cards.join('') || empty('Nothing yet.'));
}

/* ===== study bets ===== */
async function loadChats() { try { S.chats = (await api('/api/wa-chats', {})).chats || []; if (!S.chats.length) alert('No chats found. Type the number instead (e.g. 923001234567).'); } catch (e) { alert('Error: ' + e.message); } render(); }
async function addBet() {
  const b = S.bf; if (!b.label || !b.chat || !(+b.target > 0) || !b.message) return alert('Fill the item, target, friend and message.');
  const { error } = await sb.from('bets').insert({ user_id: S.user.id, subject: b.subject || null, label: b.label.trim(), target: +b.target, message: b.message, chat_id: b.chat.trim() });
  if (error) return alert('Error: ' + error.message); S.bf = null; S.bets = undefined; render();
}
async function delBet(id) { await sb.from('bets').delete().eq('id', id); S.bets = undefined; render(); }
function betsView() {
  const bf = (S.bf ||= { subject: '', label: '', target: 85, message: '😅 I lost my study bet! Target was {target}% on {label} and I got {got}%. I owe you chai ☕', chat: '' });
  if (S.bets === undefined) { S.bets = null; sb.from('bets').select('*').order('created_at', { ascending: false }).limit(30).then(({ data }) => { S.bets = data || []; render(); }); }
  const st = { open: ['Waiting for marks', ''], pending_send: ['Penalty in <10 min', 'warn'], won: ['Won 🏆', 'ok'], sent: ['Penalty sent', 'bad'], cancelled: ['Cancelled', ''] };
  return `<div class="card"><b>New study bet</b><div class="sm mut">Set a target. If the marks come back lower, a pre-written message goes to your friend after a 10 minute cancel window (reply <b>!cancelbet</b> on WhatsApp to stop it).</div>
  <div class="f"><span>Subject</span><select onchange="S.bf.subject=this.value"><option value="">Any subject</option>${courses().map((s) => `<option value="${esc(s)}" ${bf.subject === s ? 'selected' : ''}>${esc(strip(s))}</option>`).join('')}</select></div>
  <div class="f"><span>Item (e.g. Mid Term, Quiz 3)</span><input value="${esc(bf.label)}" oninput="S.bf.label=this.value"></div>
  <div class="f"><span>I will score at least (%)</span><input type="number" value="${esc(bf.target)}" oninput="S.bf.target=this.value"></div>
  <div class="f"><span>Friend / group number or chat id</span><input value="${esc(bf.chat)}" oninput="S.bf.chat=this.value" placeholder="923001234567">${S.chats?.length ? `<select onchange="S.bf.chat=this.value;render()"><option value="">Pick from my WhatsApp chats</option>${S.chats.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>` : '<div class="acts"><button class="btn g s" onclick="loadChats()">Pick from my WhatsApp chats</button></div>'}</div>
  <div class="f"><span>Penalty message ({target} {label} {got} are filled in)</span><textarea rows="3" oninput="S.bf.message=this.value">${esc(bf.message)}</textarea></div>
  <button class="btn" onclick="addBet()">Place bet</button></div>
  <h2>My bets</h2>${(S.bets || []).map((b) => `<div class="card"><div class="row"><b>${esc(b.label)} ≥ ${esc(b.target)}%</b><span class="chip ${(st[b.status] || ['', ''])[1]}">${(st[b.status] || [b.status])[0]}</span></div><div class="sm mut">${esc(strip(b.subject || 'Any subject'))}${b.result != null ? ' · got ' + f2(b.result) + '%' : ''}</div>${b.status === 'open' ? `<div class="acts"><button class="btn g s" onclick="delBet('${b.id}')">Delete</button></div>` : ''}</div>`).join('') || empty('No bets yet.')}`;
}
{ const vm = vMore, T2 = [['activity', 'Activity'], ['exams', 'Exams'], ['fees', 'Fees'], ['enroll', 'Enrolled'], ['speed', 'Teachers'], ['bets', 'Bets'], ['settings', 'Settings']];
  vMore = function () { if (S.more === 'speed') return seg(T2, 'speed', 'setMore') + speedView(); if (S.more === 'bets') return seg(T2, 'bets', 'setMore') + betsView(); return vm().replace(/<div class="seg">[\s\S]*?<\/div>/, seg(T2, S.more, 'setMore')); }; }
// END js7
