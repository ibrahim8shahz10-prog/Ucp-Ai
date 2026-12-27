const nt0 = () => S.set?.notify_types || {};
async function setNT(k, v) {
  const { error } = await sb.from('settings').update({ notify_types: { ...nt0(), [k]: v } }).eq('user_id', S.user.id);
  if (error) return alert('Error: ' + error.message); await load(); render();
}
function noiseCard() {
  const n = nt0();
  return `<h2>Noise filter</h2><div class="card"><label class="t"><span>Alert when marks or classes are removed / cancelled</span><input type="checkbox" ${n.removed === true ? 'checked' : ''} onchange="setNT('removed', this.checked)"></label><label class="t"><span>Skip items whose date has passed</span><input type="checkbox" ${n.skip_past !== false ? 'checked' : ''} onchange="setNT('skip_past', this.checked)"></label><div class="sm mut">Removed or expired datesheets, announcements, files and tasks are never sent. They are only saved quietly.</div></div>`;
}
function watchCard() {
  const w = S.usage?.watch, l = S.usage?.last, on = w && w.until > Date.now();
  const hm = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tzone() });
  const st = on ? `<div class="sm ok" style="margin:8px 0">● RUNNING: "${esc(w.kw)}" until ${hm(w.until)}<br>Checks started: ${w.checks || 0}${w.lastCheck ? ' · last at ' + hm(w.lastCheck) : ''}${l ? '<br>Latest portal check: ' + ago(l.started_at) + ' (' + esc(l.status) + ')' : ''}</div>`
    : w && w.kw ? `<div class="sm mut" style="margin:8px 0">○ Not running. Last: "${esc(w.kw)}", ${w.hit ? '✅ match found ' + ago(w.hit) : 'ended'}${w.checks ? ', ' + w.checks + ' checks' : ''}</div>` : '<div class="sm mut" style="margin:8px 0">○ Not running.</div>';
  return `<h2>Focus watch</h2><div class="card"><div class="sm mut">Boosts checking for one keyword (Final, Midterm, Quiz 3…). Alerts only when a NEW matching item appears or one changes. WhatsApp: <b>!watch Final</b> · <b>!unwatch</b> · <b>!status</b></div>${st}<div class="row" style="margin-top:8px"><input id="wk_kw" placeholder="Keyword"><select id="wk_ev" style="width:120px"><option value="5">every 5 min</option><option value="3">every 3 min</option></select></div><div class="row" style="margin-top:8px"><input id="wk_h" type="number" value="3" min="1" max="12" style="width:80px"><span class="sm mut">hours</span></div><div class="acts"><button class="btn s" onclick="startWatch()">Start</button><button class="btn g s" onclick="stopWatch()">Stop</button><button class="btn g s" onclick="S._uq=0;render()">Refresh status</button></div></div>`;
}
async function startWatch() { const k = ($('#wk_kw').value || '').trim(); if (!k) return alert('Type a keyword'); try { alert((await api('/api/cmd', { text: `!watch ${k} ${$('#wk_h').value || 3}h ${$('#wk_ev').value}m` })).reply); } catch (e) { alert('Error: ' + e.message); } S._uq = 0; render(); }
async function stopWatch() { try { alert((await api('/api/cmd', { text: '!unwatch' })).reply); } catch (e) { alert('Error: ' + e.message); } S._uq = 0; render(); }
{ const vs2 = vSettings; vSettings = function () { return noiseCard() + vs2(); }; }
saveSettings = async function () {
  const nt = { ...nt0() }; NT_KEYS.forEach((k) => { const el = $('#nt_' + k); if (el) nt[k] = el.checked; });
  const subs = [...new Set(by('attendance').map((r) => r.subject))].sort();
  const upd = { monitoring_paused: $('#s_pause').checked, timezone: $('#s_tz').value.trim() || 'Asia/Karachi', whatsapp_enabled: $('#s_wa').checked, quiet_start: $('#s_qon').checked ? $('#s_qs').value : null, quiet_end: $('#s_qon').checked ? $('#s_qe').value : null, notify_types: nt, alert_subjects: subs.filter((_, i) => $('#as_' + i)?.checked), alert_change_types: ['new', 'changed', 'removed'].filter((k) => $('#ct_' + k)?.checked), updated_at: new Date().toISOString() };
  const { error } = await sb.from('settings').update(upd).eq('user_id', S.user.id);
  alert(error ? 'Error: ' + error.message : 'Saved'); await load(); render();
};
preset = async function (k) {
  const nt = { ...nt0() }; NT_KEYS.forEach((x) => (nt[x] = PRESETS[k].includes(x)));
  const { error } = await sb.from('settings').update({ notify_types: nt, whatsapp_enabled: true, alert_subjects: [], alert_change_types: ['new', 'changed', 'removed'] }).eq('user_id', S.user.id);
  alert(error ? 'Error: ' + error.message : 'Applied'); await load(); render();
};
// END js8
