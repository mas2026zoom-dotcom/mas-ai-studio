import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const SB_URL = 'https://sbbnsgfnkejkzferjkxh.supabase.co';
const SB_KEY = 'sb_publishable_PWjlGEYQ818z_LN-b9vXJg_rym1AglX';
const sb = createClient(SB_URL, SB_KEY);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { user: null, prof: null, role: null, genres: ['مغامرة'], style: 'سينمائي', aspect: '9:16', minutes: 2, secs: 5, ideas: [], proj: null, apTab: 'stats', busy: false };
const GENRES = ['مغامرة', 'فانتازيا', 'غموض', 'دراما', 'رعب', 'خيال علمي', 'كوميدي', 'رومانسي', 'أكشن', 'تاريخي'];
const STYLES = ['سينمائي', 'أنيمي', 'واقعي', 'ثلاثي الأبعاد', 'ألوان مائية', 'كرتون'];
const MSG = {
  'Invalid login credentials': 'الإيميل أو كلمة السر غير صحيحة',
  'User already registered': 'الإيميل ده مسجّل بالفعل، سجّل دخول',
  'payments are disabled': 'الدفع غير متاح حالياً',
  'invalid transaction number': 'رقم العملية غير صحيح (6 إلى 40 حرف)',
  'too many pending orders': 'عندك 3 طلبات قيد المراجعة، استنى مراجعتهم',
  'account suspended': 'حسابك موقوف',
  'account_suspended': 'حسابك موقوف',
  'story_limit': 'وصلت للحد الأقصى: 10 قصص. امسح قصة من مشاريعك الأول عشان تعمل قصة جديدة (مفيش نقاط اتخصمت).',
  'insufficient_points': 'رصيدك لا يكفي (المطلوب 5 نقاط)',
  'rate_limited': 'استنى دقيقة وحاول تاني',
  'ai_failed': 'فشل التوليد ولم يتم خصم أي نقاط. حاول تاني.',
  'idea_too_short': 'الفكرة قصيرة، اكتب جملة كاملة',
  'unauthorized': 'سجّل دخول من جديد',
  'owner account cannot be deleted here': 'حساب المالك لا يُحذف من هنا',
  'duplicate key value violates unique constraint "uniq_txn"': 'رقم العملية ده مستخدم قبل كده',
};
const NOTE = 'تنبيه: التطبيق للأعمار 18 سنة فأكثر. الأفكار والنصوص اللي بتكتبها بتتعالج بخدمة Gemini من Google (النسخة المجانية)، وممكن Google تستخدم المدخلات والمخرجات لتحسين منتجاتها. متكتبش معلومات شخصية أو سرية أو بيانات حساسة.';
const tr = (m) => { m = String(m || ''); for (const k in MSG) if (m.includes(k)) return MSG[k]; return 'حصل خطأ: ' + m.slice(0, 120); };
// ---------- in-app dialogs (window.prompt/confirm do nothing inside the Android WebView) ----------
function dlg({ title, msg, input, def = '', ok = 'تأكيد', danger }) {
  return new Promise((res) => {
    const o = document.createElement('div'); o.className = 'mdl';
    o.innerHTML = `<div class="mbox"><h3>${esc(title || '')}</h3>${msg ? `<p class="s">${esc(msg)}</p>` : ''}${input ? `<input class="mi" type="${input === 'number' ? 'text' : 'text'}" ${input === 'number' ? 'inputmode="numeric"' : ''} value="${esc(def)}" autocomplete="off">` : ''}<div class="macts"><button class="btn g sm" data-x="0">إلغاء</button><button class="btn sm ${danger ? 'red' : ''}" data-x="1">${esc(ok)}</button></div></div>`;
    document.body.appendChild(o);
    const i = o.querySelector('.mi'); if (i) setTimeout(() => i.focus(), 60);
    const done = (v) => { o.remove(); res(v); };
    o.querySelector('[data-x="0"]').onclick = () => done(null);
    o.querySelector('[data-x="1"]').onclick = () => done(i ? i.value : true);
    o.addEventListener('click', (e) => { if (e.target === o) done(null); });
    if (i) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(i.value); });
  });
}
const sure = async (msg, danger = true) => (await dlg({ title: 'تأكيد', msg, danger })) === true;
const ask = (title, def = '', kind = 'text') => dlg({ title, input: kind, def });
function toast(t) { const e = document.createElement('div'); e.className = 'toast'; e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 3200); }
function loading(on, t, sub) { const l = $('#load'); $('#loadt').textContent = t || ''; $('#loads').textContent = sub || ''; l.classList.toggle('on', !!on); }
const fmt = (d) => d ? new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '';
const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast('تم النسخ'); } catch (_) { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); toast('تم النسخ'); } };
const rpc = async (n, a) => { const { data, error } = await sb.rpc(n, a); if (error) throw new Error(error.message); return data; };
const q = async (p) => { const { data, error } = await p; if (error) throw new Error(error.message); return data; };

// ---------- navigation ----------
function go(n) {
  $$('.page').forEach((p) => p.classList.toggle('on', p.id === 'p-' + n));
  const t = n === 'admin' || n === 'project' ? (n === 'admin' ? 'account' : 'projects') : n;
  $$('.tab').forEach((x) => x.classList.toggle('on', x.dataset.t === t));
  ({ home: rHome, studio: rStudio, projects: rProjects, wallet: rWallet, account: rAccount, admin: rAdmin, project: rProject }[n] || (() => {}))();
  const pg = $('#p-' + n); if (pg) pg.scrollTop = 0;
}
$$('.tab').forEach((t) => t.addEventListener('click', () => go(t.dataset.t)));

// ---------- auth ----------
let authMode = 'login';
function showAuth(on) { $('#auth').classList.toggle('on', on); $('.app').style.display = on ? 'none' : ''; $('.tabs').style.display = on ? 'none' : ''; }
function rAuth() {
  $('#auth .box').innerHTML = `
  <div class="brand" style="font-size:20px"><div class="mark"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 5.6L20 11l-5.8 2.4L12 19l-2.2-5.6L4 11l5.8-2.4z"/></svg></div><span>MAS <span class="grad">Studio</span></span></div>
  <h1 style="margin-top:34px">${authMode === 'login' ? 'أهلاً بعودتك' : 'ابدأ <span class="grad">مجاناً</span>'}</h1>
  <p class="s">${authMode === 'login' ? 'سجّل دخولك وكمّل مشاريعك.' : 'سجّل وخد 50 نقطة هدية، تكفي 10 قصص.'}</p>
  <div class="card sec">
    <input type="email" id="em" placeholder="الإيميل" autocomplete="email" dir="ltr">
    <input type="password" id="pw" placeholder="كلمة السر (6 أحرف على الأقل)" autocomplete="${authMode === 'login' ? 'current-password' : 'new-password'}" dir="ltr">
    ${authMode === 'signup' ? '<label class="sw"><input type="checkbox" id="age"> أؤكد أن عمري 18 سنة أو أكثر وأوافق على التنبيه أدناه</label>' : ''}<p class="m" style="margin-top:10px;line-height:1.7">${NOTE}</p><div class="err" id="aerr"></div>
    <button class="btn w" id="abtn" style="margin-top:8px">${authMode === 'login' ? 'دخول' : 'إنشاء حساب'}</button>
    <p class="s" style="text-align:center;margin-top:16px"><a id="aswap" style="color:var(--cy);font-weight:700;cursor:pointer">${authMode === 'login' ? 'معندكش حساب؟ سجّل' : 'عندك حساب؟ سجّل دخول'}</a></p>
  </div>`;
  $('#aswap').onclick = () => { authMode = authMode === 'login' ? 'signup' : 'login'; rAuth(); };
  $('#abtn').onclick = async () => {
    const email = $('#em').value.trim(), password = $('#pw').value;
    const er = $('#aerr'); er.textContent = '';
    if (!/^\S+@\S+\.\S+$/.test(email)) return (er.textContent = 'اكتب إيميل صحيح');
    if (password.length < 6) return (er.textContent = 'كلمة السر 6 أحرف على الأقل');
    if (authMode === 'signup' && !$('#age').checked) return (er.textContent = 'لازم تأكد إن عمرك 18 سنة أو أكثر');
    const b = $('#abtn'); b.disabled = true;
    const { data, error } = authMode === 'login' ? await sb.auth.signInWithPassword({ email, password }) : await sb.auth.signUp({ email, password });
    b.disabled = false;
    if (error) return (er.textContent = tr(error.message));
    if (!data.session) return (er.innerHTML = '<span class="okm">تم التسجيل. لو طُلب تأكيد الإيميل افتح الرسالة ثم سجّل دخول.</span>');
  };
}
async function boot(session) {
  if (!session) { S.user = S.prof = S.role = null; rAuth(); showAuth(true); return; }
  S.user = session.user;
  await loadProf();
  if (S.prof && S.prof.status !== 'active') { await sb.auth.signOut(); toast('حسابك موقوف'); return; }
  showAuth(false); go('home');
}
async function loadProf() {
  try {
    S.prof = await q(sb.from('profiles').select('*').eq('id', S.user.id).single());
    const r = await sb.from('admin_roles').select('role').eq('user_id', S.user.id).maybeSingle();
    S.role = r.data ? r.data.role : null;
  } catch (e) { /* profile may lag a moment after signup */ await new Promise((r) => setTimeout(r, 800)); try { S.prof = await q(sb.from('profiles').select('*').eq('id', S.user.id).single()); } catch (_) {} }
  setPts();
}
function setPts() { const p = S.prof ? S.prof.points : 0; $('#pts').textContent = p; const e = $('#pts2'); if (e) e.textContent = p; const b = $('#pbar'); if (b) b.style.width = Math.min(100, p / 10) + '%'; }

// ---------- home ----------
let cdTimer;
async function rHome() {
  const p = S.prof; if (!p) return;
  const nm = esc(p.display_name || '');
  let projs = []; try { projs = await q(sb.from('projects').select('id,title,created_at,stories(minutes,aspect,genres,status,scene_seconds)').order('updated_at', { ascending: false }).limit(6)); } catch (_) {}
  $('#p-home').innerHTML = `
  <div class="sec"><p class="s">أهلاً بيك ${nm} 👋</p><h1>حوّل فكرتك لـ <span class="grad">فيلم سينمائي</span></h1></div>
  <div class="card hero sec"><div class="s" style="color:#cfe0ff">رصيدك الحالي</div><div class="big"><span id="pts2">${p.points}</span> <span style="font-size:16px;font-weight:700">نقطة</span></div>
  <div class="bar"><b id="pbar" style="width:${Math.min(100, p.points / 10)}%"></b></div><div class="m" style="margin-top:8px">الحد الأقصى 1000 نقطة · القصة الكاملة بـ 5 نقاط</div>
  <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap"><button class="btn" id="hnew">قصة جديدة</button><button class="btn g" id="claim">استلم 30 نقطة يومية</button></div><div class="m" id="cd" style="margin-top:10px"></div></div>
  <div class="row2 sec"><div class="card tile" id="hideas"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></div><h3>اقتراح 10 أفكار</h3><span class="s">مجاني بالكامل</span></div>
  <div class="card tile" id="hwal"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/></svg></div><h3>اشحن نقاط</h3><span class="s">فودافون كاش</span></div></div>
  <div class="sech"><h2>آخر مشاريعك</h2><a id="hall">عرض الكل</a></div>
  ${projs.length ? '<div class="scroller">' + projs.map((x, i) => { const s = (x.stories || [])[0] || {}; return `<div class="card proj" data-p="${x.id}"><div class="cover ${'abc'[i % 3]}"><span>${Math.ceil((s.minutes || 0) * 60 / (s.scene_seconds || 5))} مشهد</span></div><div class="pb"><h3>${esc(x.title)}</h3><div class="m">${esc((s.genres || []).join(' · '))} ${s.aspect ? '· ' + s.aspect : ''}</div></div></div>`; }).join('') + '</div>' : '<div class="card"><p class="s">لسه معندكش مشاريع. ابدأ بقصتك الأولى.</p></div>'}
  <div class="sech"><h2>قريباً</h2><span class="m">غير مفعّل حالياً</span></div>
  <div class="fut lock"><div>توليد الصور <span>🔒</span></div><div>توليد الفيديو <span>🔒</span></div><div>تحويل النص لصوت <span>🔒</span></div><div>مونتاج وتصدير <span>🔒</span></div></div>`;
  $('#hnew').onclick = () => go('studio'); $('#hideas').onclick = () => go('studio'); $('#hwal').onclick = () => go('wallet'); $('#hall').onclick = () => go('projects');
  $$('#p-home .proj').forEach((e) => (e.onclick = () => { S.proj = e.dataset.p; go('project'); }));
  $('#claim').onclick = claim; cdUpdate();
}
function cdUpdate() {
  clearInterval(cdTimer); const p = S.prof; const b = $('#claim'); if (!b || !p) return;
  const tick = () => {
    const nx = p.last_daily_claim ? new Date(p.last_daily_claim).getTime() + 864e5 : 0; const left = nx - Date.now();
    const cd = $('#cd'); if (!cd || !$('#claim')) return clearInterval(cdTimer);
    if (left > 0) { const h = Math.floor(left / 36e5), m = Math.floor((left % 36e5) / 6e4), s = Math.floor((left % 6e4) / 1e3); cd.textContent = `المكافأة القادمة بعد ${h} س ${m} د ${s} ث`; b.disabled = true; } else { cd.textContent = 'مكافأتك اليومية جاهزة'; b.disabled = false; }
  };
  tick(); cdTimer = setInterval(tick, 1000);
}
async function claim() {
  try { const r = await rpc('claim_daily_me'); await loadProf(); toast(r.ok ? 'تمت إضافة 30 نقطة' : 'لسه مفيش مكافأة متاحة'); rHome(); } catch (e) { toast(tr(e.message)); }
}

// ---------- studio ----------
const chip = (t, on, d) => `<span class="chip ${on ? 'on' : ''}" data-${d}="${esc(t)}">${esc(t)}</span>`;
function rStudio() {
  const sc = Math.ceil(S.minutes * 60 / S.secs);
  const keep = $('#idea') ? $('#idea').value : ''; const keep2 = $('#det') ? $('#det').value : '';
  $('#p-studio').innerHTML = `
  <div class="sec"><h1>قصة <span class="grad">جديدة</span></h1><p class="s">اكتب فكرتك وأنا أحوّلها لسيناريو مشاهد كامل بأوامر جاهزة للصور والحركة.</p></div>
  <div class="card sec"><h3>الفكرة</h3><textarea rows="4" id="idea" maxlength="2000" placeholder="مثال: فارس شاب يكتشف بوابة سحرية تحت قلعة مهجورة">${esc(keep)}</textarea>
  <button class="btn g w" id="bideas" style="margin-top:10px">✨ اقترح 10 أفكار (مجاناً)</button>
  <div id="ideas">${S.ideas.map((x, i) => `<div class="sc" data-i="${i}" style="cursor:pointer"><h3>${esc(x.title)}</h3><div class="s">${esc(x.idea)}</div></div>`).join('')}</div></div>
  <div class="card"><div class="lab" style="margin-top:0"><span>النوع (حتى 3)</span><span class="m">${S.genres.length} / 3</span></div><div class="chips">${GENRES.map((g) => chip(g, S.genres.includes(g), 'g')).join('')}</div></div>
  <div class="card"><div class="lab" style="margin-top:0"><span>المدة</span><span class="grad">${S.minutes === 1 ? 'دقيقة' : S.minutes === 2 ? 'دقيقتان' : S.minutes + ' دقائق'}</span></div><input type="range" id="rng" min="1" max="5" value="${S.minutes}">
  <div class="lab"><span>مدة كل مشهد</span><span class="grad">${S.secs} ثواني</span></div><div class="seg" id="secseg">${[5, 6, 8, 10].map((x) => `<span data-sec="${x}" class="${S.secs === x ? 'on' : ''}">${x} ث</span>`).join('')}</div><div class="m" style="margin-top:6px">${sc} مشهد · كل مشهد ${S.secs} ثواني</div>
  <div class="lab"><span>النسبة</span></div><div class="seg"><span data-a="9:16" class="${S.aspect === '9:16' ? 'on' : ''}">9:16 عمودي</span><span data-a="16:9" class="${S.aspect === '16:9' ? 'on' : ''}">16:9 أفقي</span></div>
  <div class="lab"><span>الستايل البصري</span></div><div class="chips">${STYLES.map((g) => chip(g, S.style === g, 's')).join('')}</div></div>
  <div class="card"><h3>الشخصيات والأحداث</h3><textarea rows="3" id="det" maxlength="3000" placeholder="اوصف الشخصيات الرئيسية وأهم الأحداث (اختياري)">${esc(keep2)}</textarea></div>
  <div class="card"><div class="sum"><span>عدد المشاهد</span><b>${sc}</b></div><div class="sum"><span>التكلفة</span><b>5 نقاط</b></div><div class="sum"><span>رصيدك بعد القصة</span><b>${Math.max(0, (S.prof?.points || 0) - 5)}</b></div>
  <p class="m" style="margin-top:8px;color:#fbbf24">${NOTE}</p><p class="m" style="margin-top:8px">لو فشل التوليد لأي سبب، مش بتتخصم أي نقاط. التوليد بياخد من 30 ثانية لعدة دقائق حسب الطول.</p>
  <button class="btn w" id="bgen" style="margin-top:12px">ابدأ التوليد · 5 نقاط</button></div>`;
  $('#rng').oninput = (e) => { S.minutes = +e.target.value; const i = $('#idea').value, d = $('#det').value; rStudio(); $('#idea').value = i; $('#det').value = d; };
  $$('#p-studio [data-g]').forEach((e) => (e.onclick = () => { const g = e.dataset.g; const i = S.genres.indexOf(g); if (i >= 0) S.genres.splice(i, 1); else if (S.genres.length < 3) S.genres.push(g); else return toast('الحد الأقصى 3 أنواع'); const a = $('#idea').value, d = $('#det').value; rStudio(); $('#idea').value = a; $('#det').value = d; }));
  $$('#p-studio [data-s]').forEach((e) => (e.onclick = () => { S.style = e.dataset.s; const a = $('#idea').value, d = $('#det').value; rStudio(); $('#idea').value = a; $('#det').value = d; }));
  $$('#p-studio [data-sec]').forEach((e) => (e.onclick = () => { S.secs = +e.dataset.sec; const a = $('#idea').value, d = $('#det').value; rStudio(); $('#idea').value = a; $('#det').value = d; }));
  $$('#p-studio [data-a]').forEach((e) => (e.onclick = () => { S.aspect = e.dataset.a; const a = $('#idea').value, d = $('#det').value; rStudio(); $('#idea').value = a; $('#det').value = d; }));
  $$('#ideas .sc').forEach((e) => (e.onclick = () => { $('#idea').value = S.ideas[+e.dataset.i].idea; window.scrollTo(0, 0); toast('تم اختيار الفكرة'); }));
  $('#bideas').onclick = getIdeas; $('#bgen').onclick = genStory;
}
async function ai(body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(SB_URL + '/functions/v1/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token, apikey: SB_KEY }, body: JSON.stringify(body) });
  let j = {}; try { j = await r.json(); } catch (_) {}
  if (!r.ok) { const e = new Error(j.error || 'http ' + r.status); e.detail = j; throw e; }
  return j;
}
async function getIdeas() {
  const b = $('#bideas'); b.disabled = true; b.textContent = 'بفكّر...';
  try { const r = await ai({ action: 'ideas', genres: S.genres }); S.ideas = r.ideas; const i = $('#idea').value, d = $('#det').value; rStudio(); $('#idea').value = i; $('#det').value = d; } catch (e) { toast(tr(e.message)); b.disabled = false; b.textContent = '✨ اقترح 10 أفكار (مجاناً)'; }
}
async function genStory() {
  if (S.busy) return;
  const idea = $('#idea').value.trim(); if (idea.length < 10) return toast('اكتب فكرة القصة الأول');
  if ((S.prof?.points || 0) < 5) { toast('رصيدك لا يكفي. اشحن أو استلم مكافأتك اليومية'); return go('wallet'); }
  S.busy = true; loading(true, 'بكتب السيناريو وأرتّب المشاهد...', 'ممكن ياخد لحد دقيقتين. متقفلش الصفحة.');
  try {
    const r = await ai({ action: 'story', idea, genres: S.genres, minutes: S.minutes, aspect: S.aspect, scene_seconds: S.secs, style: S.style, details: $('#det').value });
    await loadProf(); loading(false); S.busy = false; S.proj = r.project_id; toast('القصة جاهزة'); go('project');
  } catch (e) { loading(false); S.busy = false; await loadProf(); toast(tr(e.message)); }
}

// ---------- projects ----------
async function rProjects() {
  const el = $('#p-projects'); el.innerHTML = '<div class="sec"><h1>مشاريعي</h1></div><div class="card sec"><p class="s">جاري التحميل...</p></div>';
  try {
    const ps = await q(sb.from('projects').select('id,title,created_at,updated_at,stories(minutes,aspect,genres,status,scene_seconds)').order('updated_at', { ascending: false }));
    el.innerHTML = '<div class="sec"><h1>مشاريعي</h1></div>' + (ps.length ? ps.map((x) => { const s = (x.stories || [])[0] || {}; return `<div class="card sec" data-p="${x.id}" style="cursor:pointer"><div class="item" style="padding:0;border:0"><div class="av">${esc((x.title || '؟')[0])}</div><div class="grow"><h3>${esc(x.title)}</h3><div class="m">${esc((s.genres || []).join(' · '))} · ${Math.ceil((s.minutes || 0) * 60 / (s.scene_seconds || 5))} مشهد · ${s.aspect || ''}</div><div class="m">${fmt(x.updated_at)}</div></div><span class="tag ${s.status === 'ready' ? 'ok' : s.status === 'failed' ? 'rej' : 'pend'}">${s.status === 'ready' ? 'جاهز' : s.status === 'failed' ? 'فشل' : 'جاري'}</span></div></div>`; }).join('') : '<div class="card sec"><p class="s">مفيش مشاريع لسه. اعمل قصتك الأولى من تبويب الاستوديو.</p><button class="btn w" id="pn" style="margin-top:12px">قصة جديدة</button></div>');
    $$('#p-projects [data-p]').forEach((e) => (e.onclick = () => { S.proj = e.dataset.p; go('project'); }));
    const pn = $('#pn'); if (pn) pn.onclick = () => go('studio');
  } catch (e) { el.innerHTML = '<div class="card sec"><p class="s">' + esc(tr(e.message)) + '</p></div>'; }
}
const SF = [['description', 'الوصف'], ['image_prompt', 'أمر الصورة (Image prompt)'], ['animation_prompt', 'أمر الحركة (Animation prompt)'], ['dialogue', 'الحوار'], ['voice_over', 'التعليق الصوتي'], ['sfx', 'المؤثرات الصوتية'], ['camera_angle', 'زاوية الكاميرا'], ['lighting', 'الإضاءة'], ['camera_movement', 'حركة الكاميرا']];
async function rProject() {
  const el = $('#p-project'); el.innerHTML = '<div class="card sec"><p class="s">جاري التحميل...</p></div>';
  try {
    const pr = await q(sb.from('projects').select('*').eq('id', S.proj).single());
    const st = await q(sb.from('stories').select('*').eq('project_id', S.proj).order('created_at', { ascending: false }).limit(1).single());
    const ch = await q(sb.from('characters').select('*').eq('story_id', st.id).order('position'));
    const sc = await q(sb.from('scenes').select('*').eq('story_id', st.id).order('idx'));
    S.cur = { pr, st, ch, sc };
    el.innerHTML = `<div class="sec"><a class="back" id="bk">‹ رجوع للمشاريع</a><h1 id="ttl">${esc(pr.title)}</h1><div class="m">${esc((st.genres || []).join(' · '))} · ${sc.length} مشهد · ${st.scene_seconds || 5} ث · ${st.aspect} · ${esc(st.visual_style || '')}</div></div>
    <div class="acts"><button class="btn sm" id="xall">نسخ كل الأوامر</button><button class="btn sm g" id="xtxt">تصدير ملف نصي</button><button class="btn sm g" id="xjson">تصدير JSON</button><button class="btn sm red" id="xdel">حذف</button></div>
    <div class="card sec"><h2 class="tg"><i class="arw"></i>الملخص</h2><div class="bd"><textarea class="ta" id="sum" rows="4">${esc(st.summary)}</textarea></div></div>
    <div class="sech"><h2>سجل الشخصيات (ثابت في كل المشاهد)</h2></div>
    ${ch.map((c) => `<div class="card sec shut" data-c="${c.id}"><h3 class="tg"><i class="arw"></i>${esc(c.name)} <span class="m">${esc(c.age)}</span></h3><div class="bd">${[['look', 'الشكل'], ['hair_color', 'الشعر'], ['eye_color', 'العينين'], ['clothes', 'الملابس'], ['personality', 'الشخصية'], ['voice', 'الصوت'], ['fixed_traits', 'سمات ثابتة'], ['base_prompt', 'أمر الشخصية الأساسي (English)']].map(([k, l]) => `<div class="kv" style="display:block"><span class="m">${l}</span><textarea class="ta" data-ck="${k}" rows="2">${esc(c[k])}</textarea></div>`).join('')}</div></div>`).join('')}
    <div class="sech"><h2>المشاهد (${sc.length})</h2><span class="m">التعديل يُحفظ تلقائياً</span></div>
    ${sc.map((s, i) => `<div class="sc${i ? ' shut' : ''}" data-s="${s.id}"><div class="hd tg"><h3><i class="arw"></i>مشهد ${s.idx} <span class="m">· ${s.duration_s} ث</span></h3></div><div class="bd">${SF.map(([k, l]) => `<div class="fld"><label class="lb"><span class="ftg"><i class="arw"></i>${l}</span><span class="cpy" data-cf="${s.id}|${k}">نسخ</span></label><textarea data-k="${k}" rows="2">${esc(s[k])}</textarea></div>`).join('')}<div class="acts"><button class="btn sm g" data-rg="${s.id}">إعادة توليد المشهد</button></div></div></div>`).join('')}`;
    $('#bk').onclick = () => go('projects');
    $('#sum').onblur = (e) => saveRow('stories', st.id, { summary: e.target.value });
    $$('#p-project [data-c] textarea').forEach((t) => (t.onblur = () => saveRow('characters', t.closest('[data-c]').dataset.c, { [t.dataset.ck]: t.value })));
    $$('#p-project [data-s] textarea').forEach((t) => (t.onblur = () => saveRow('scenes', t.closest('[data-s]').dataset.s, { [t.dataset.k]: t.value, updated_at: new Date().toISOString() })));
    $$('#p-project [data-cf]').forEach((e) => (e.onclick = () => { const [id, k] = e.dataset.cf.split('|'); const v = readScene(id)[k] || ''; if (!v.trim()) return toast('الحقل فاضي'); copy(v); }));
    const growAll = (root) => $$('textarea', root).forEach((t) => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px'; });
    $$('#p-project .tg').forEach((h) => (h.onclick = (ev) => { if (ev.target.closest('button,a')) return; const c = h.parentElement; c.classList.toggle('shut'); if (!c.classList.contains('shut')) growAll(c); }));
    $$('#p-project .ftg').forEach((h) => (h.onclick = () => { const f = h.closest('.fld'); f.classList.toggle('fshut'); if (!f.classList.contains('fshut')) growAll(f); }));
    const grow = (t) => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px'; };
    $$('#p-project textarea').forEach((t) => { grow(t); t.addEventListener('input', () => grow(t)); });
    setTimeout(() => $$('#p-project textarea').forEach(grow), 300);
    $$('#p-project [data-rg]').forEach((e) => (e.onclick = () => regen(e.dataset.rg)));
    $('#xall').onclick = () => copy(buildText()); $('#xtxt').onclick = () => dl(buildText(), (pr.title || 'story') + '.txt', 'text/plain'); $('#xjson').onclick = () => dl(JSON.stringify(buildObj(), null, 2), (pr.title || 'story') + '.json', 'application/json');
    $('#xdel').onclick = async () => { if (!(await sure('حذف المشروع نهائياً؟ لا يمكن التراجع.'))) return; try { await q(sb.from('projects').delete().eq('id', pr.id)); toast('تم الحذف'); go('projects'); } catch (e) { toast(tr(e.message)); } };
  } catch (e) { el.innerHTML = '<div class="sec"><a class="back" id="bk">‹ رجوع</a></div><div class="card"><p class="s">' + esc(tr(e.message)) + '</p></div>'; $('#bk').onclick = () => go('projects'); }
}
function readScene(id) { const r = {}; $$(`#p-project [data-s="${id}"] textarea`).forEach((t) => (r[t.dataset.k] = t.value)); return r; }
async function saveRow(t, id, patch) { const { error } = await sb.from(t).update(patch).eq('id', id); if (error) toast(tr(error.message)); }
async function regen(id) {
  const ins = await ask('تعليمات اختيارية لإعادة التوليد (اتركها فاضية لبديل جديد):', ''); if (ins === null) return;
  const b = $(`[data-rg="${id}"]`); b.disabled = true; b.textContent = 'جاري...';
  try { await ai({ action: 'scene', scene_id: id, instruction: ins }); toast('تم تحديث المشهد'); rProject(); } catch (e) { toast(tr(e.message)); b.disabled = false; b.textContent = 'إعادة توليد المشهد'; }
}
function buildObj() { const { pr, st, ch } = S.cur; const sc = $$('#p-project [data-s]').map((e, i) => ({ idx: S.cur.sc[i].idx, ...readScene(e.dataset.s) })); return { title: pr.title, summary: $('#sum').value, aspect: st.aspect, style: st.visual_style, characters: ch, scenes: sc }; }
function buildText() { const o = buildObj(); let t = `${o.title}\n${o.summary}\n\n== الشخصيات ==\n`; o.characters.forEach((c) => (t += `${c.name} (${c.age}): ${c.look}. ${c.clothes}\nPrompt: ${c.base_prompt}\n\n`)); t += '== المشاهد ==\n'; o.scenes.forEach((s) => (t += `\n--- مشهد ${s.idx} ---\n${s.description}\nImage prompt: ${s.image_prompt}\nAnimation prompt: ${s.animation_prompt}\nالحوار: ${s.dialogue}\nالتعليق: ${s.voice_over}\nالمؤثرات: ${s.sfx}\nCamera: ${s.camera_angle} | ${s.lighting} | ${s.camera_movement}\n`)); return t; }
function dl(t, n, m) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: m + ';charset=utf-8' })); a.download = n.replace(/[\\/:*?"<>|]/g, '_'); document.body.appendChild(a); a.click(); a.remove(); }

// ---------- wallet ----------
async function rWallet() {
  const el = $('#p-wallet'); el.innerHTML = '<div class="sec"><h1>المحفظة</h1></div><div class="card sec"><p class="s">جاري التحميل...</p></div>';
  try {
    const [pk, pl, ps, ord, tx, sub] = await Promise.all([
      q(sb.from('point_packages').select('*').eq('active', true).order('sort')), q(sb.from('subscription_plans').select('*').eq('status', 'active').order('sort')),
      q(sb.from('payment_settings').select('*').eq('id', 1).single()), q(sb.from('payment_orders').select('*').eq('user_id', S.user.id).order('created_at', { ascending: false }).limit(20)),
      q(sb.from('points_transactions').select('*').eq('user_id', S.user.id).order('created_at', { ascending: false }).limit(15)),
      q(sb.from('user_subscriptions').select('*').eq('user_id', S.user.id).eq('status', 'active').maybeSingle()),
    ]);
    S.pay = { pk, pl, ps, sel: null };
    const price = (x) => Math.round(x.price_egp * (1 - x.discount_pct / 100) * 100) / 100;
    const RS = { signup: 'هدية التسجيل', daily: 'مكافأة يومية', story: 'قصة', payment: 'شراء نقاط', subscription: 'اشتراك', admin: 'تعديل الإدارة', refund: 'استرجاع' };
    el.innerHTML = `<div class="sec"><h1>المحفظة</h1><p class="s">رصيدك <b class="grad">${S.prof.points}</b> نقطة</p></div>
    ${sub && new Date(sub.ends_at) > new Date() ? `<div class="card sec"><h3>اشتراكك الحالي: ${esc(sub.plan_name)}</h3><div class="m">ينتهي ${fmt(sub.ends_at)}</div></div>` : ''}
    <div class="sech"><h2>باقات النقاط</h2></div>
    ${pk.map((x) => `<div class="card pkg" data-k="points" data-id="${x.id}"><div><b>${x.points}</b> نقطة<div class="m">${Math.floor(x.points / 5)} قصة</div></div><div style="text-align:left"><div class="price">${price(x)} ج</div>${x.discount_pct > 0 ? `<div class="m"><s>${x.price_egp} ج</s> خصم ${x.discount_pct}%</div>` : ''}</div></div>`).join('') || '<div class="card"><p class="s">لا توجد باقات متاحة.</p></div>'}
    <div class="sech"><h2>خطط الاشتراك</h2></div>
    ${pl.map((x) => `<div class="card pkg" data-k="plan" data-id="${x.id}"><div><b style="font-size:17px">${esc(x.name)}</b><div class="m">${x.duration_days} يوم · ${x.included_points} نقطة${x.description ? ' · ' + esc(x.description) : ''}</div></div><div style="text-align:left"><div class="price">${price(x)} ج</div>${x.discount_pct > 0 ? `<div class="m"><s>${x.price_egp} ج</s></div>` : ''}</div></div>`).join('') || '<div class="card"><p class="s">لا توجد خطط اشتراك حالياً.</p></div>'}
    <div class="card sec" id="payform" style="display:none"></div>
    <div class="sech"><h2>طلباتي</h2></div>
    <div class="card">${ord.length ? ord.map((o) => `<div class="item"><div class="grow"><h3>${o.kind === 'points' ? o.points + ' نقطة' : 'اشتراك'} · ${o.amount_egp} ج</h3><div class="m">${fmt(o.created_at)} · رقم العملية <span class="mono">${esc(o.txn_number)}</span></div>${o.status === 'rejected' ? `<div class="m" style="color:#fb7185">${esc(ps.reject_prefix_ar)} ${esc(o.reject_reason)}</div>` : ''}${o.status === 'approved' ? `<div class="m" style="color:#34d399">${esc(ps.success_text_ar)}</div>` : ''}</div><span class="tag ${o.status === 'approved' ? 'ok' : o.status === 'rejected' ? 'rej' : 'pend'}">${o.status === 'approved' ? 'مقبول' : o.status === 'rejected' ? 'مرفوض' : 'قيد المراجعة'}</span></div>`).join('') : '<p class="s">لا توجد طلبات.</p>'}</div>
    <div class="sech"><h2>سجل النقاط</h2></div>
    <div class="card">${tx.length ? tx.map((t) => `<div class="item"><div class="grow"><h3>${RS[t.reason] || t.reason}</h3><div class="m">${fmt(t.created_at)}</div></div><b style="color:${t.delta >= 0 ? '#34d399' : '#fb7185'}" dir="ltr">${t.delta > 0 ? '+' : ''}${t.delta}</b></div>`).join('') : '<p class="s">لا توجد حركات.</p>'}</div>`;
    $$('#p-wallet .pkg').forEach((e) => (e.onclick = () => selPay(e)));
  } catch (e) { el.innerHTML = '<div class="card sec"><p class="s">' + esc(tr(e.message)) + '</p></div>'; }
}
function selPay(e) {
  $$('#p-wallet .pkg').forEach((x) => x.classList.toggle('on', x === e));
  const { ps, pk, pl } = S.pay; const f = $('#payform'); f.style.display = 'block';
  const kind = e.dataset.k, id = +e.dataset.id; const it = (kind === 'points' ? pk : pl).find((x) => x.id === id); const amt = Math.round(it.price_egp * (1 - it.discount_pct / 100) * 100) / 100;
  if (!ps.enabled || !ps.wallet_number) { f.innerHTML = '<h3>الدفع غير متاح حالياً</h3><p class="s">الدفع عبر فودافون كاش مغلق مؤقتاً. حاول لاحقاً.</p>'; return; }
  f.innerHTML = `<h3>الدفع بفودافون كاش</h3><p class="s">${esc(ps.instructions_ar)}</p>
  <div class="kv"><span>المبلغ</span><b>${amt} جنيه</b></div><div class="kv"><span>رقم المحفظة</span><b class="mono" dir="ltr">${esc(ps.wallet_number)}</b></div>${ps.wallet_owner ? `<div class="kv"><span>اسم المستلم</span><b>${esc(ps.wallet_owner)}</b></div>` : ''}
  <div class="acts"><span class="cpy" id="cpn">نسخ الرقم</span></div>
  <input type="text" id="txn" placeholder="رقم العملية من رسالة التأكيد" dir="ltr" maxlength="40"><div class="err" id="perr"></div>
  <button class="btn w" id="psub" style="margin-top:8px">إرسال الطلب</button><p class="m" style="margin-top:8px">${esc(ps.review_message_ar).replace('{hours}', ps.review_hours)}</p>`;
  $('#cpn').onclick = () => copy(ps.wallet_number);
  $('#psub').onclick = async () => {
    const b = $('#psub'); b.disabled = true;
    try { await rpc('submit_order', { p_kind: kind, p_ref: id, p_txn: $('#txn').value }); toast('تم إرسال الطلب وجاري المراجعة'); rWallet(); } catch (er) { $('#perr').textContent = tr(er.message); b.disabled = false; }
  };
  f.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ---------- account ----------
function rAccount() {
  const p = S.prof; if (!p) return;
  $('#p-account').innerHTML = `<div class="sec"><h1>حسابي</h1></div>
  <div class="card sec"><div class="item" style="border:0;padding:0"><div class="av">${esc((p.display_name || '?')[0].toUpperCase())}</div><div class="grow"><h3>${esc(p.display_name)}</h3><div class="m" dir="ltr" style="text-align:right">${esc(p.email)}</div></div></div></div>
  <div class="card sec"><div class="kv"><span>رقم الحساب (ID)</span><b class="mono" dir="ltr">${esc(p.public_id)}</b></div><div class="kv"><span>النقاط</span><b>${p.points}</b></div><div class="kv"><span>تاريخ التسجيل</span><b>${fmt(p.created_at)}</b></div>${S.role ? `<div class="kv"><span>الصلاحية</span><b>${esc(S.role)}</b></div>` : ''}<div class="acts"><span class="cpy" id="cid">نسخ رقم الحساب</span></div></div>
  <div class="card sec"><h3>الاسم الظاهر</h3><input type="text" id="dn" maxlength="40" value="${esc(p.display_name)}"><button class="btn g w" id="sdn" style="margin-top:10px">حفظ الاسم</button></div>
  ${S.role ? '<button class="btn w sec" id="adm">لوحة الإدارة</button>' : ''}
  <button class="btn g w sec" id="lo">تسجيل الخروج</button>
  <div class="card sec"><h3 style="color:#fb7185">حذف الحساب</h3><p class="s">يحذف حسابك ومشاريعك نهائياً. لا يمكن التراجع.</p><button class="btn red w" id="del" style="margin-top:10px">حذف حسابي</button></div>
  <div class="card sec"><h3>عن التطبيق</h3><p class="s">MAS AI Prompt Studio بيحوّل فكرتك لسيناريو مشاهد كامل: شخصيات ثابتة، وأمر صورة وأمر حركة وحوار وتعليق صوتي لكل مشهد، جاهزين تنسخهم لأي أداة صور أو فيديو. كل حساب ليه مشاريعه الخاصة.</p><div class="m" style="margin-top:8px">الإصدار 1.0.4</div></div><p class="m" style="text-align:center;margin-top:18px">MAS AI Prompt Studio</p>`;
  $('#cid').onclick = () => copy(p.public_id);
  $('#sdn').onclick = async () => { const v = $('#dn').value.trim(); if (!v) return; try { await q(sb.from('profiles').update({ display_name: v }).eq('id', p.id)); S.prof.display_name = v; toast('تم الحفظ'); rAccount(); } catch (e) { toast(tr(e.message)); } };
  if (S.role) $('#adm').onclick = () => go('admin');
  $('#lo').onclick = () => sb.auth.signOut();
  $('#del').onclick = async () => { if (!(await sure('هل أنت متأكد من حذف حسابك نهائياً؟'))) return; if ((await ask('اكتب "حذف" للتأكيد', '')) !== 'حذف') return; try { await rpc('delete_my_account'); await sb.auth.signOut(); toast('تم حذف الحساب'); } catch (e) { toast(tr(e.message)); } };
}

// ---------- admin ----------
const IC = {
  stats: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M17 11.5a3 3 0 1 0 0-6M18.5 14.8c2 .6 3.1 2.3 3.5 5.2"/>',
  orders: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>', pkgs: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5zM3 7.5 12 12l9-4.5M12 12v9"/>',
  plans: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', pay: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 11h18M7 15.5h3"/>',
  logs: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/>',
  money: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5c0-1 1-1.7 2.5-1.7s2.5.7 2.5 1.7-1 1.5-2.5 1.8-2.5.8-2.5 1.8 1 1.7 2.5 1.7 2.5-.7 2.5-1.7"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', film: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M3 15h18M8 4v16M16 4v16"/>',
};
const ico = (k, c = '') => `<svg class="ico ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC[k]}</svg>`;
const ATABS = [['stats', 'الإحصائيات'], ['users', 'المستخدمون'], ['orders', 'الطلبات'], ['pkgs', 'الباقات'], ['plans', 'الاشتراكات'], ['pay', 'الدفع'], ['logs', 'السجل']];
async function rAdmin() {
  if (!S.role) return go('home');
  $('#p-admin').innerHTML = `<div class="sec"><a class="back" id="abk">‹ رجوع</a></div>
  <div class="ad-hero"><div><div class="ad-k">MAS Studio</div><h1>لوحة <span class="grad">الإدارة</span></h1></div><span class="ad-role">${esc(S.role)}</span></div>
  <div class="ad-tabs">${ATABS.map(([k, l]) => `<button class="ad-tab ${(S.apTab||'stats') === k ? 'on' : ''}" data-at="${k}">${ico(k)}<span>${l}</span></button>`).join('')}</div><div id="abody" class="ad-body"></div>`;
  $('#abk').onclick = () => go('account');
  $$('#p-admin [data-at]').forEach((e) => (e.onclick = () => { S.apTab = e.dataset.at; rAdmin(); }));
  const b = $('#abody'); b.innerHTML = '<div class="ad-card"><p class="s">جاري التحميل...</p></div>';
  try { await ({ stats: aStats, users: aUsers, orders: aOrders, pkgs: aPkgs, plans: aPlans, pay: aPay, logs: aLogs }[(S.apTab||'stats')])(b); } catch (e) { b.innerHTML = '<div class="ad-card"><p class="s">' + esc(tr(e.message)) + '</p></div>'; }
}
async function aStats(b) {
  const s = await rpc('admin_stats');
  const T = [['users', 'المستخدمون', s.users, 'c'], ['film', 'القصص', s.stories, 'b'], ['clock', 'طلبات معلّقة', s.pending_orders, 'y'], ['plans', 'اشتراكات نشطة', s.active_subs, 'p']];
  b.innerHTML = `<div class="ad-grid">${T.map(([i, l, v, c]) => `<div class="ad-tile ${c}"><div class="ad-ti">${ico(i)}</div><div class="ad-num">${v}</div><div class="ad-lb">${l}</div></div>`).join('')}</div>
  <div class="ad-wide"><div class="ad-ti">${ico('money')}</div><div><div class="ad-lb">إجمالي المدفوعات المقبولة</div><div class="ad-num">${s.approved_egp} <small>جنيه</small></div></div></div>`;
}
async function aUsers(b) {
  b.innerHTML = `<div class="ad-search">${ico('search')}<input type="text" id="us" placeholder="ابحث برقم الحساب أو الإيميل" dir="ltr"><button class="btn sm" id="usb">بحث</button></div><div id="ures"></div><div class="ad-sh">أحدث المستخدمين</div><div id="ulist"></div>`;
  const draw = (rows, t) => { t.innerHTML = rows.map((u) => `<div class="ad-user" data-u="${u.id}"><div class="ad-uh"><div class="ad-av">${esc((u.display_name || '?')[0].toUpperCase())}</div><div class="ad-un"><b>${esc(u.display_name)}</b><span class="m" dir="ltr">${esc(u.email)}</span></div><span class="ad-st ${u.status === 'active' ? 'ok' : 'rej'}">${u.status === 'active' ? 'نشط' : 'موقوف'}</span></div>
    <div class="ad-meta"><span><i>ID</i><b class="mono">${esc(u.public_id)}</b></span><span><i>النقاط</i><b>${u.points}</b></span><span><i>انضم</i><b>${fmt(u.created_at)}</b></span></div>
    <div class="ad-acts"><button class="btn sm g" data-pt="${u.id}">± تعديل النقاط</button>${u.status === 'active' ? `<button class="btn sm red" data-su="${u.id}">إيقاف</button>` : `<button class="btn sm" data-ac="${u.id}">تفعيل</button>`}</div></div>`).join('') || '<div class="ad-card"><p class="s">لا توجد نتائج.</p></div>';
    $$('[data-pt]', t).forEach((e) => (e.onclick = async () => { const d = parseInt(await ask('عدد النقاط (+ للإضافة، - للخصم)', '10', 'number')); if (!d) return; const n = await ask('سبب التعديل', ''); if (n === null) return; try { await rpc('admin_adjust_points', { p_user: e.dataset.pt, p_delta: d, p_note: n }); toast('تم تعديل النقاط'); aUsers(b); } catch (er) { toast(tr(er.message)); } }));
    $$('[data-su]', t).forEach((e) => (e.onclick = async () => { const r = await ask('سبب الإيقاف', ''); if (r === null) return; try { await rpc('admin_set_status', { p_user: e.dataset.su, p_status: 'suspended', p_reason: r }); toast('تم الإيقاف'); aUsers(b); } catch (er) { toast(tr(er.message)); } }));
    $$('[data-ac]', t).forEach((e) => (e.onclick = async () => { try { await rpc('admin_set_status', { p_user: e.dataset.ac, p_status: 'active', p_reason: '' }); toast('تم التفعيل'); aUsers(b); } catch (er) { toast(tr(er.message)); } }));
  };
  $('#usb').onclick = async () => { const v = $('#us').value.trim(); if (!v) return; try { draw(await rpc('admin_find_user', { p_public_id: v }), $('#ures')); } catch (e) { toast(tr(e.message)); } };
  draw(await q(sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(20)), $('#ulist'));
}
const fld = (l, inner) => `<label class="ad-f"><span>${l}</span>${inner}</label>`;
const num = (k, l, v) => fld(l, `<input type="number" data-f="${k}" value="${v ?? ''}" inputmode="numeric">`);
const sw = (k, l, on) => `<label class="ad-sw"><span>${l}</span><input type="checkbox" data-f="${k}" ${on ? 'checked' : ''}><i></i></label>`;
const empty = (t) => `<div class="ad-empty">${ico('logs')}<p>${t}</p></div>`;
async function aOrders(b) {
  const os = await q(sb.from('payment_orders').select('*,profiles(email,public_id)').order('created_at', { ascending: false }).limit(60));
  const st = (x) => (x === 'approved' ? ['ok', 'مقبول'] : x === 'rejected' ? ['rej', 'مرفوض'] : ['pend', 'معلّق']);
  const pend = os.filter((o) => o.status === 'pending').length;
  b.innerHTML = `<div class="ad-sum"><span>${ico('clock')}<b>${pend}</b> معلّق</span><span>${ico('orders')}<b>${os.length}</b> إجمالي</span></div>` + (os.map((o) => { const [c, t] = st(o.status); return `<div class="ad-item"><div class="ad-ih"><div class="ad-big">${o.kind === 'points' ? o.points + '<small> نقطة</small>' : 'اشتراك'}</div><div class="ad-price">${o.amount_egp} ج</div><span class="ad-st ${c}">${t}</span></div>
    <div class="ad-kv"><span><i>الحساب</i><b dir="ltr">${esc(o.profiles?.email)}</b></span><span><i>رقم العملية</i><b class="mono">${esc(o.txn_number)}</b></span><span><i>التاريخ</i><b>${fmt(o.created_at)}</b></span></div>
    ${o.reject_reason ? `<div class="ad-note">السبب: ${esc(o.reject_reason)}</div>` : ''}
    ${o.status === 'pending' ? `<div class="ad-acts"><button class="btn sm" data-ap="${o.id}">قبول</button><button class="btn sm red" data-rj="${o.id}">رفض</button></div>` : ''}</div>`; }).join('') || empty('لا توجد طلبات.'));
  $$('[data-ap]', b).forEach((e) => (e.onclick = async () => { if (!(await sure('قبول الطلب وإضافة الرصيد؟'))) return; try { await rpc('admin_review_order', { p_order: +e.dataset.ap, p_approve: true, p_reason: '' }); toast('تم القبول'); aOrders(b); } catch (er) { toast(tr(er.message)); } }));
  $$('[data-rj]', b).forEach((e) => (e.onclick = async () => { const r = await ask('سبب الرفض (إجباري):', ''); if (!r) return; try { await rpc('admin_review_order', { p_order: +e.dataset.rj, p_approve: false, p_reason: r }); toast('تم الرفض'); aOrders(b); } catch (er) { toast(tr(er.message)); } }));
}
async function aPkgs(b) {
  const ps = await q(sb.from('point_packages').select('*').order('sort'));
  b.innerHTML = ps.map((x) => `<div class="ad-item" data-id="${x.id}"><div class="ad-ih"><div class="ad-big">${x.points}<small> نقطة</small></div><div class="ad-price">${x.price_egp} ج</div><span class="ad-st ${x.active ? 'ok' : 'rej'}">${x.active ? 'مفعّلة' : 'متوقفة'}</span></div>
    <div class="ad-grid2">${num('points', 'النقاط', x.points)}${num('price_egp', 'السعر (ج)', x.price_egp)}${num('discount_pct', 'خصم %', x.discount_pct)}${num('sort', 'الترتيب', x.sort)}</div>${sw('active', 'مفعّلة', x.active)}
    <div class="ad-acts"><button class="btn sm" data-sv="${x.id}">حفظ</button><button class="btn sm red" data-dl="${x.id}">حذف</button></div></div>`).join('') + '<button class="btn g w ad-add" id="addp">+ باقة جديدة</button>';
  $$('[data-sv]', b).forEach((e) => (e.onclick = async () => { const c = e.closest('[data-id]'); const v = {}; $$('[data-f]', c).forEach((i) => (v[i.dataset.f] = i.type === 'checkbox' ? i.checked : +i.value)); try { await q(sb.from('point_packages').update(v).eq('id', e.dataset.sv)); toast('تم الحفظ'); aPkgs(b); } catch (er) { toast(tr(er.message)); } }));
  $$('[data-dl]', b).forEach((e) => (e.onclick = async () => { if (!(await sure('حذف الباقة؟ الأفضل إلغاء تفعيلها.'))) return; try { await q(sb.from('point_packages').delete().eq('id', e.dataset.dl)); aPkgs(b); } catch (er) { toast('لا يمكن الحذف لأن عليها طلبات. ألغِ تفعيلها بدلاً من ذلك.'); } }));
  $('#addp').onclick = async () => { try { await q(sb.from('point_packages').insert({ points: 100, price_egp: 50, sort: ps.length + 1, active: false })); aPkgs(b); } catch (er) { toast(tr(er.message)); } };
}
async function aPlans(b) {
  const ps = await q(sb.from('subscription_plans').select('*').order('sort'));
  const stt = { active: ['ok', 'مفعّلة'], hidden: ['pend', 'مخفية'], disabled: ['rej', 'معطّلة'] };
  b.innerHTML = ps.map((x) => { const [c, t] = stt[x.status] || ['pend', x.status]; return `<div class="ad-item" data-id="${x.id}"><div class="ad-ih"><div class="ad-big" style="font-size:18px">${esc(x.name)}</div><div class="ad-price">${x.price_egp} ج</div><span class="ad-st ${c}">${t}</span></div>
    ${fld('الاسم', `<input type="text" data-f="name" value="${esc(x.name)}">`)}${fld('الوصف', `<input type="text" data-f="description" value="${esc(x.description)}">`)}
    <div class="ad-grid2">${num('price_egp', 'السعر (ج)', x.price_egp)}${num('discount_pct', 'خصم %', x.discount_pct)}${num('duration_days', 'المدة (يوم)', x.duration_days)}${num('included_points', 'نقاط مضمنة', x.included_points)}</div>
    ${fld('الحالة', `<select data-f="status"><option value="active" ${x.status === 'active' ? 'selected' : ''}>مفعّلة</option><option value="hidden" ${x.status === 'hidden' ? 'selected' : ''}>مخفية</option><option value="disabled" ${x.status === 'disabled' ? 'selected' : ''}>معطّلة</option></select>`)}
    <div class="ad-acts"><button class="btn sm" data-sv="${x.id}">حفظ</button><button class="btn sm red" data-dl="${x.id}">حذف</button></div></div>`; }).join('') + '<button class="btn g w ad-add" id="addp">+ خطة جديدة</button><p class="m ad-foot">الاشتراك الجديد يستبدل القديم، والسجل القديم يُحفظ.</p>';
  $$('[data-sv]', b).forEach((e) => (e.onclick = async () => { const c = e.closest('[data-id]'); const v = {}; $$('[data-f]', c).forEach((i) => (v[i.dataset.f] = i.type === 'number' ? +i.value : i.value)); try { await q(sb.from('subscription_plans').update(v).eq('id', e.dataset.sv)); toast('تم الحفظ'); aPlans(b); } catch (er) { toast(tr(er.message)); } }));
  $$('[data-dl]', b).forEach((e) => (e.onclick = async () => { if (!(await sure('حذف الخطة؟'))) return; try { await q(sb.from('subscription_plans').delete().eq('id', e.dataset.dl)); aPlans(b); } catch (er) { toast('لا يمكن الحذف. اجعلها معطّلة بدلاً من ذلك.'); } }));
  $('#addp').onclick = async () => { try { await q(sb.from('subscription_plans').insert({ name: 'خطة جديدة', price_egp: 100, duration_days: 30, included_points: 100, status: 'hidden', sort: ps.length + 1 })); aPlans(b); } catch (er) { toast(tr(er.message)); } };
}
async function aPay(b) {
  const p = await q(sb.from('payment_settings').select('*').eq('id', 1).single());
  const T = (k, l, rows = 2) => fld(l, `<textarea data-f="${k}" rows="${rows}" class="ta">${esc(p[k])}</textarea>`);
  b.innerHTML = `<div class="ad-item"><div class="ad-ih"><div class="ad-big" style="font-size:18px">فودافون كاش</div><span class="ad-st ${p.enabled ? 'ok' : 'rej'}" id="pst">${p.enabled ? 'مفعّل' : 'متوقف'}</span></div>${sw('enabled', 'تفعيل الدفع بفودافون كاش', p.enabled)}
  <div class="ad-grid2">${fld('رقم المحفظة', `<input type="text" data-f="wallet_number" value="${esc(p.wallet_number)}" dir="ltr">`)}${fld('اسم المستلم', `<input type="text" data-f="wallet_owner" value="${esc(p.wallet_owner)}">`)}</div>
  ${num('review_hours', 'ساعات المراجعة', p.review_hours)}</div>
  <div class="ad-item"><div class="ad-sh" style="margin-top:0">الرسائل</div>${T('instructions_ar', 'تعليمات الدفع', 3)}${T('review_message_ar', 'رسالة المراجعة ({hours} = الساعات)')}${T('success_text_ar', 'رسالة النجاح')}${T('reject_prefix_ar', 'بداية رسالة الرفض', 1)}
  <button class="btn w" id="psv" style="margin-top:14px">حفظ</button></div>
  <div class="ad-item ad-prev"><div class="ad-sh" style="margin-top:0">معاينة ما يراه المستخدم</div><div class="s" id="pv"></div></div>`;
  const pv = () => { const g = (k) => $(`[data-f="${k}"]`, b); $('#pv').innerHTML = g('enabled').checked ? `${esc(g('instructions_ar').value)}<br><b dir="ltr">${esc(g('wallet_number').value)}</b> ${esc(g('wallet_owner').value)}<br><span class="m">${esc(g('review_message_ar').value).replace('{hours}', g('review_hours').value)}</span>` : 'الدفع غير متاح حالياً'; };
  $$('[data-f]', b).forEach((i) => i.addEventListener('input', pv)); pv();
  $('#psv').onclick = async () => { const v = {}; $$('[data-f]', b).forEach((i) => (v[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? +i.value : i.value)); v.updated_at = new Date().toISOString(); try { await q(sb.from('payment_settings').update(v).eq('id', 1)); toast('تم الحفظ'); aPay(b); } catch (er) { toast(tr(er.message)); } };
}
async function aLogs(b) {
  const ls = await q(sb.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(100));
  const col = (a) => (/reject|suspend|delete|fail/.test(a) ? 'r' : /approve|activ|points|claim/.test(a) ? 'g' : 'b');
  b.innerHTML = '<div class="ad-tl">' + (ls.map((l) => `<div class="ad-ev ${col(l.action)}"><i></i><div><b class="mono">${esc(l.action)}</b><span class="m">${fmt(l.created_at)}</span><div class="ad-det" dir="ltr">${esc(JSON.stringify(l.detail || {})).slice(0, 160)}</div></div></div>`).join('') || empty('لا توجد سجلات.')) + '</div><p class="m ad-foot">سجلات التشغيل تُحفظ 90 يوماً، والسجل المالي يُحفظ دائماً.</p>';
}

// ---------- start ----------
sb.auth.onAuthStateChange((ev, session) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'INITIAL_SESSION') { if (ev === 'SIGNED_IN' && S.user && session && session.user.id === S.user.id) return; boot(session); } });
