{
/* ---------- dates and constants ---------- */
const START = new Date(2026, 11, 8), DAYS = 90, WEEKS = 13;
const pad = n => String(n).padStart(2, '0');
const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = k => { const p = k.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const nextKey = k => key(addD(parse(k), 1));
const idxOf = k => Math.round((parse(k) - START) / 864e5);
const clampW = w => Math.max(1, Math.min(WEEKS, w));
// Weeks run Monday to Sunday. START is a Tuesday, so week 1 has 6 days and the 90 days end on Sunday 07/03 (week 13).
const OFF = (START.getDay() + 6) % 7;
const weekOf = k => clampW(Math.floor((idxOf(k) + OFF) / 7) + 1);
const inPlan = k => idxOf(k) >= 0 && idxOf(k) < DAYS;
const calWeek = k => { const d = parse(k), m = addD(d, -((d.getDay() + 6) % 7)); return Array.from({ length: 7 }, (_, i) => key(addD(m, i))); };
const roadWeek = w => Math.min(12, w); // week 13 belongs to roadmap week 12
const phaseOf = w => w <= 4 ? 'Nền móng' : w <= 8 ? 'Tăng tốc' : 'Tết, Sài Gòn';
const vn = d => pad(d.getDate()) + '/' + pad(d.getMonth() + 1);
const num = v => String(v).replace('.', ',');
const dur = h => h < 1 ? Math.round(h * 60) + ' phút' : num(h) + ' giờ';
const hm = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const money = v => { v = Math.round(+v || 0); return v >= 1e6 ? num(Math.round(v / 1e5) / 10) + ' triệu' : v >= 1000 ? num(Math.round(v / 1000)) + ' nghìn' : v + ' đ'; };
const vnd = v => Math.round(+v || 0).toLocaleString('vi-VN') + ' đ';
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const WDF = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
const WORDER = [1, 2, 3, 4, 5, 6, 0];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);
const clone = v => JSON.parse(JSON.stringify(v));
const todayKey = () => key(new Date());
const isDayKey = k => /^\d{4}-\d\d-\d\d$/.test(k);

const TRACKS = { web: 'Web', devops: 'DevOps', data: 'Data', ai: 'AI/ML' };
const STS = { sent: 'Đã gửi', reply: 'Có phản hồi', interview: 'Phỏng vấn', offer: 'Offer', reject: 'Rớt' };
const GOOD = ['reply', 'interview', 'offer'];
const CVT = [0, 0, 5, 5, 5, 5, 5, 5, 0, 10, 10, 10, 10];
const DEF = { wake: false, deep: 0, commit: 0, content: 0, stream: false, vlong: 0, vshort: 0, photo: false, lang: false, gym: false, money: 0, sleep: false, r1: '', r2: '', r3: '' };
// grab: which weekdays (getDay, CN = 0) are full Grab days, each list valid from its date on, so a later change keeps past days as they were
const PREF_DEF = { grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }], start: 0, targets: { sg: 0, pc: 0, moto: 0 } };
const FUNDS = [['sg', 'Quỹ xuống Sài Gòn', 'cọc phòng và 2 tháng tiền sống'], ['pc', 'PC mới', 'cho IT và stream'], ['moto', 'Xe côn', 'sau khi có PC']];
const ROAD = [
  { n: 'Giai đoạn 1: Nền móng', w: [
    [['IT', 'Dọn repo đồ án, viết README có ảnh kết quả'], ['Nền', 'Dậy và ngủ đúng giờ ít nhất 5/7 ngày'], ['IT', 'Liệt kê 20 công ty ở Sài Gòn muốn ứng tuyển, gắn nhãn hướng'], ['Content', 'Chốt lịch stream T2, T5, T6 và ghi lịch lên kênh'], ['Content', 'Mở TikTok và trang FB, đăng chéo short đầu tiên']],
    [['IT', 'CV một trang, bản tiếng Việt và tiếng Anh'], ['IT', 'Hoàn thiện LinkedIn và GitHub profile'], ['Tiếng', 'Thuộc bảng Hiragana'], ['Tiền', 'Nhập mục tiêu cho 3 quỹ ở tab Mục tiêu']],
    [['IT', 'Đóng gói model thành API FastAPI /predict'], ['IT', 'Gửi 5 CV đầu tiên'], ['Content', 'Làm mẫu thumbnail dùng chung cho mọi video']],
    [['IT', 'Dockerfile và docker compose chạy được'], ['Tiếng', 'Ghi âm phần tự giới thiệu bằng tiếng Anh, 1 phút'], ['Review', 'Review tháng: thêm 1 thì bớt 1']]] },
  { n: 'Giai đoạn 2: Tăng tốc', w: [
    [['IT', 'Giao diện upload ảnh, hiện kết quả chẩn đoán'], ['Tiếng', 'Thuộc bảng Katakana']],
    [['IT', 'GitHub Actions chạy test, deploy công khai'], ['Content', 'Thử một game mới ngoài Genshin trên stream']],
    [['IT', 'Dashboard so sánh Centralized và FedAvg'], ['Content', 'Video kể về dự án, vừa là content vừa là portfolio'], ['Phong cách', 'Một bộ đồ đi phỏng vấn, cắt tóc mới']],
    [['IT', 'Mock interview, kể dự án bằng tiếng Anh trong 2 phút'], ['SG', 'Chốt khu ở, ngân sách và ngày xuống Sài Gòn'], ['Review', 'Review tháng, chọn hướng IT chính theo tab CV']]] },
  { n: 'Giai đoạn 3: Tết và Sài Gòn', w: [
    [['Tết', 'Chỉ cần giữ chuỗi, nghỉ với gia đình'], ['Content', 'Đăng một short Tết nếu thấy vui']],
    [['SG', 'Chuyển xuống Sài Gòn, ổn định chỗ ở'], ['IT', 'Gửi 10 CV, mùa tuyển dụng sau Tết'], ['Content', 'Vlog xuống Sài Gòn, quay bằng điện thoại']],
    [['IT', 'Gửi 10 CV, nhận lịch phỏng vấn'], ['Nền', 'Chọn lại ngày chạy Grab ở tab Khác cho lịch mới']],
    [['IT', 'Gửi 10 CV'], ['Review', 'Tổng kết 90 ngày, đặt mục tiêu 90 ngày tiếp theo']]] }];
const WEEK_TASKS = ROAD.flatMap(p => p.w); // index 0 = week 1

/* ---------- state ---------- */
const S = { days: {}, road: { done: {} }, apps: { list: [] }, prefs: clone(PREF_DEF) };
let cur = todayKey(), wkSel = weekOf(cur);
const day = k => Object.assign({}, DEF, S.days[k] || {});
const appsOn = k => S.apps.list.filter(a => a.date === k).length;
const grabSet = k => { let s = S.prefs.grab[0].days; for (const g of S.prefs.grab) if (g.from <= k) s = g.days; return s; };
const defGrab = k => grabSet(k).includes(parse(k).getDay());
const isGrab = k => { const t = (S.days[k] || {}).type; return t ? t === 'grab' : defGrab(k); };
// Language turn follows the sessions actually done (2 Anh, then 1 Nhật), so a skipped day never skips Japanese.
function langOf(k) { let n = 0; for (const x in S.days) if (x < k && S.days[x].lang) n++; return n % 3 === 2 ? 'Nhật' : 'Anh'; }
const posted = d => d.vshort + d.vlong; // videos published that day, short or long
const lateNight = k => !isGrab(nextKey(k)); // tomorrow is a free day: stream and bed run an hour later
const bedOf = k => lateNight(k) ? '23:30' : '22:30';
// Content hours of a free day: hours entered by hand (editing, filming) plus the fixed stream slot when "Đã stream" is ticked.
const streamLen = k => lateNight(k) ? 3 : 2.5;
const ctHours = (k, d) => d.content + (d.stream ? streamLen(k) : 0);
// Free day: "full" = 3 h IT + 2 h content; "min" (keeps the streak) = 30 min IT + 1 commit or 1 CV, or 3 h IT alone.
// Grab day: "full" = language + (1 CV or 1 video posted); "min" = any one of the three.
function status(k) {
  const d = day(k), cv = appsOn(k);
  if (isGrab(k)) {
    const small = cv >= 1 || posted(d) >= 1;
    if (d.lang && small) return 'full';
    return d.lang || small ? 'min' : 'none';
  }
  if (d.deep >= 3 && ctHours(k, d) >= 2) return 'full';
  if (d.deep >= 3 || (d.deep >= 0.5 && (d.commit >= 1 || cv >= 1))) return 'min';
  return 'none';
}
function cellState(k) { const st = status(k); return st !== 'none' ? st : (k < todayKey() ? 'miss' : 'fut'); }
function streak() {
  let d = new Date(), n = 0;
  if (status(key(d)) === 'none') d = addD(d, -1);
  while (n < 400 && status(key(d)) !== 'none') { n++; d = addD(d, -1); }
  return n;
}
// the 7 Monday-to-Sunday slots of plan week w; null for a slot outside the 90 days
const weekSlots = w => Array.from({ length: 7 }, (_, i) => { const j = (w - 1) * 7 + i - OFF; return j >= 0 && j < DAYS ? key(addD(START, j)) : null; });
const weekDays = w => weekSlots(w).filter(Boolean);
// the days the Today KPIs and the "(tuần này)" week are about: the plan week, or the calendar week outside the 90 days
const thisWeek = () => { const tk = todayKey(); return inPlan(tk) ? weekDays(weekOf(tk)) : calWeek(tk); };
// Week goals, grouped by pillar. One source for the Week tab and the Today KPIs.
// cvT: the CV target of that plan week (0 outside the plan).
function weekGoals(ks, cvT) {
  const ds = ks.map(day), n = ks.length, free = ks.filter(k => !isGrab(k)).length;
  const sum = f => ds.reduce((s, d) => s + (+d[f] || 0), 0), cnt = f => ds.filter(d => d[f]).length;
  const lang = l => ks.filter(k => day(k).lang && langOf(k) === l).length;
  return [
    ['IT', [{ l: 'Giờ IT', v: sum('deep'), t: 3 * free, u: ' giờ' }, { l: 'CV đã gửi', v: S.apps.list.filter(a => ks.includes(a.date)).length, t: cvT, u: '' }, { l: 'Commit', v: sum('commit'), t: free, u: '' }]],
    ['Content', [{ l: 'Stream', v: cnt('stream'), t: Math.min(3, free), u: ' buổi' }, { l: 'Video dài', v: sum('vlong'), t: 2, u: '' }, { l: 'Short', v: sum('vshort'), t: 3, u: '' }]],
    ['Ngôn ngữ', [{ l: 'Ngày có học', s: 'Anh ' + lang('Anh') + ' · Nhật ' + lang('Nhật'), v: cnt('lang'), t: Math.max(1, n - 1), u: ' ngày' }]],
    ['Sức khỏe', [{ l: 'Gym', v: cnt('gym'), t: Math.min(3, free), u: ' buổi' }, { l: 'Dậy đúng giờ', v: cnt('wake'), t: n, u: ' ngày' }, { l: 'Lên giường đúng giờ', v: cnt('sleep'), t: n, u: ' ngày' }]]];
}

/* ---------- money: daily savings fill the funds in order ---------- */
const moneyTotal = () => (S.prefs.start || 0) + Object.values(S.days).reduce((s, d) => s + (+d.money || 0), 0);
function fundsState() {
  const total = moneyTotal();
  let left = total, stop = false;
  const F = FUNDS.map(([id, name, note]) => {
    const tg = S.prefs.targets[id] || 0;
    let got = 0;
    if (!stop) {
      if (!tg) stop = true;
      else { got = Math.min(left, tg); left -= got; if (got < tg) stop = true; }
    }
    return { id, name, note, tg, got };
  });
  return { F, cur: F.find(f => !f.tg || f.got < f.tg) || null, left, total };
}

/* ---------- storage: localStorage always, Supabase when signed in ---------- */
const LS = 'lt90:', DIRTY = LS + '_dirty', TABLE = 'tracker_docs';
let sb = null, user = null;
const timers = {}, q = {};
function lsGet(k, fb) { try { const v = localStorage.getItem(k); return v == null ? fb : JSON.parse(v); } catch (e) { return fb; } }
function lsPut(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { setSync('Trình duyệt chặn lưu cục bộ: ' + e.message, true); } }
const dirty = new Set(lsGet(DIRTY, []));
const keepDirty = () => lsPut(DIRTY, [...dirty]);
const docData = id => id === 'road' ? S.road : id === 'apps' ? S.apps : id === 'prefs' ? S.prefs : S.days[id.slice(2)];
const allIds = () => Object.keys(S.days).map(k => 'd-' + k).concat(['road', 'apps', 'prefs']);
function normPrefs(v) {
  const t = (v && v.targets) || {}, pos = x => Math.max(0, Math.round(+x || 0));
  const grab = (Array.isArray(v && v.grab) ? v.grab : [])
    .filter(g => g && isDayKey(String(g.from)) && Array.isArray(g.days))
    .map(g => ({ from: g.from, days: g.days.filter(n => Number.isInteger(n) && n >= 0 && n <= 6) }))
    .sort((a, b) => a.from.localeCompare(b.from));
  return { grab: grab.length ? grab : clone(PREF_DEF.grab), start: pos(v && v.start), targets: { sg: pos(t.sg), pc: pos(t.pc), moto: pos(t.moto) } };
}
function applyDoc(id, v) {
  if (!v || typeof v !== 'object') return;
  if (id === 'road') S.road = { done: Object.assign({}, v.done || {}) };
  else if (id === 'apps') S.apps = { list: Array.isArray(v.list) ? v.list.slice() : [] };
  else if (id === 'prefs') S.prefs = normPrefs(v);
  else if (id.startsWith('d-') && isDayKey(id.slice(2))) S.days[id.slice(2)] = Object.assign({}, v);
}
function hasContent(id) {
  const v = docData(id); if (!v) return false;
  if (id === 'road') return Object.keys(v.done || {}).length > 0;
  if (id === 'apps') return (v.list || []).length > 0;
  if (id === 'prefs') return JSON.stringify(v) !== JSON.stringify(PREF_DEF);
  return Object.keys(v).some(k => v[k]);
}
function loadLocal() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS) && k !== DIRTY) applyDoc(k.slice(LS.length), JSON.parse(localStorage.getItem(k)));
    }
  } catch (e) { setSync('Không đọc được dữ liệu trên trình duyệt: ' + e.message, true); }
}
function save(id, delay) {
  lsPut(LS + id, docData(id));
  dirty.add(id); keepDirty();
  if (!user) return;
  clearTimeout(timers[id]);
  timers[id] = setTimeout(() => { delete timers[id]; flush(id); }, delay || 400);
}
async function flush(id) {
  if (!user) return;
  const s = q[id] || (q[id] = { busy: false, again: false });
  if (s.busy) { s.again = true; return; }
  s.busy = true;
  const { error } = await sb.from(TABLE).upsert({ user_id: user.id, id, data: clone(docData(id)), updated_at: new Date().toISOString() });
  if (error) setSync('Chưa lưu được lên Supabase (' + error.message + '). Dữ liệu vẫn giữ trên máy này, sẽ thử lại khi mở lại trang.', true);
  else {
    if (!timers[id] && !s.again) { dirty.delete(id); keepDirty(); }
    setSync('Đã đồng bộ lúc ' + hm());
  }
  s.busy = false;
  if (s.again) { s.again = false; flush(id); }
}
let pulling = false;
async function pull() {
  if (!user || pulling) return;
  pulling = true; setSync('Đang tải dữ liệu từ Supabase…');
  const { data, error } = await sb.from(TABLE).select('id,data');
  pulling = false;
  if (error) { setSync('Không tải được từ Supabase (' + error.message + '). Đang dùng dữ liệu trên máy.', true); return; }
  const have = new Set();
  for (const r of data) {
    have.add(r.id);
    if (dirty.has(r.id) || timers[r.id]) continue;
    applyDoc(r.id, r.data); lsPut(LS + r.id, r.data);
  }
  // Push local edits (even ones that cleared a day) and local docs the server has never seen.
  const push = allIds().filter(id => dirty.has(id) || (!have.has(id) && hasContent(id)));
  renderAll();
  if (!push.length) { setSync('Đã đồng bộ lúc ' + hm()); return; }
  for (const id of push) { dirty.add(id); flush(id); }
  keepDirty();
}
function setSync(t, bad) {
  $('#sync-msg').textContent = t;
  const c = $('#sync-chip');
  c.textContent = bad ? 'Lỗi đồng bộ' : user ? 'Đã đồng bộ' : sb ? 'Chưa đăng nhập' : 'Lưu trên máy';
  c.classList.toggle('bad', !!bad);
  $('#login-banner').hidden = !(sb && !user);
}
function showAuth(state) {
  $('#auth-off').hidden = state !== 'off';
  $('#auth-in').hidden = state !== 'in';
  $('#auth-on').hidden = state !== 'on';
}
function setUser(u) {
  const same = (u && u.id) === (user && user.id);
  user = u || null;
  if (!user) { showAuth('in'); setSync('Chưa đăng nhập: dữ liệu chỉ nằm trên máy này. Lần đầu dùng thì bấm "Tạo tài khoản lần đầu", các máy sau bấm "Đăng nhập".'); return; }
  $('#u-who').textContent = user.email || user.id;
  showAuth('on');
  if (!same) pull();
}
async function initSync() {
  const cfg = window.TRACKER_CONFIG || {};
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) { showAuth('off'); setSync('Đang lưu trên trình duyệt của máy này.'); return; }
  if (!window.supabase || !window.supabase.createClient) { showAuth('off'); setSync('Không tải được thư viện Supabase (mất mạng?). Đang lưu trên máy này.', true); return; }
  try {
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    const { data, error } = await sb.auth.getSession();
    if (error) throw error;
    setUser(data.session ? data.session.user : null);
    sb.auth.onAuthStateChange((_e, session) => { setTimeout(() => setUser(session ? session.user : null), 0); });
  } catch (e) { sb = null; showAuth('off'); setSync('Không kết nối được Supabase (' + e.message + '). Đang lưu trên máy này.', true); }
}

/* ---------- the day plan ---------- */
function planOf(k) {
  const late = lateNight(k), bed = bedOf(k), dow = parse(k).getDay(), L = 'Ngôn ngữ 20 phút: tiếng ' + langOf(k);
  if (isGrab(k)) return [
    { t: '05:45', e: '06:00', l: 'Dậy, giãn cơ 10 phút', hard: 1 },
    { t: '06:00', e: '06:30', l: L, s: 'Làm trước khi đi, hoặc lúc chờ khách đầu tiên' },
    { t: '06:30', e: '21:00', l: 'Chạy Grab', s: 'Lúc dừng chờ khách: gửi 1 CV, đăng short dựng sẵn, chụp 1 tấm ảnh' },
    { t: '21:00', e: '22:00', l: 'Về, tắm, ăn, cất tiền để dành' },
    late ? { t: '22:00', e: bed, l: 'Ghi lại ngày, rồi phim, game thoải mái', s: 'Mai là ngày tự do' } : { t: '22:00', e: bed, l: 'Ghi lại ngày trong 2 phút, thư giãn nhẹ' },
    { t: bed, e: '', l: 'Lên giường', hard: 1, s: late ? '' : 'Mai chạy Grab từ sáng sớm' }];
  const ss = late ? '20:00' : '19:30', se = late ? '23:00' : '22:00';
  return [
    { t: '07:30', e: '08:30', l: 'Dậy, vận động 10 phút, ăn sáng', hard: 1, s: dow === 1 ? 'Thứ hai: thêm 15 phút mở tab Tuần, chọn việc chính' : '' },
    { t: '08:30', e: '11:30', l: 'IT', hard: 1, s: 'Làm 1 việc chính của tuần. Điện thoại để xa' },
    { t: '11:30', e: '13:00', l: 'Ăn trưa, nghỉ' },
    { t: '13:00', e: '13:30', l: L },
    dow === 5 ? { t: '13:30', e: '16:30', l: 'Content hoặc ô mở', s: 'Dựng video, thử thứ mới, hoặc nghỉ hẳn' } : { t: '13:30', e: '16:30', l: 'Content', s: 'Dựng video, thumbnail, cắt short' },
    { t: '16:30', e: '18:00', l: 'Gym, tắm' },
    { t: '18:00', e: ss, l: 'Ăn tối, chuẩn bị stream' },
    { t: ss, e: se, l: 'Stream', hard: 1, s: 'Giờ cố định để người xem biết lúc nào vào' },
    { t: se, e: bed, l: 'Ghi lại ngày, review 3 dòng' },
    { t: bed, e: '', l: 'Lên giường', hard: 1, s: late ? 'Mai là ngày tự do' : 'Mai chạy Grab từ sáng sớm' }];
}
function renderNow() {
  const P = planOf(cur), isT = cur === todayKey(), now = hm();
  const on = isT ? P.findIndex(b => b.t <= now && (!b.e || now < b.e)) : -2;
  // today: blocks already over are faded so the eye lands on what is left
  $('#plan').innerHTML = P.map((b, i) => '<li' + (i === on ? ' class="on"' : isT && b.e && b.e <= now ? ' class="past"' : '') + '><time>' + b.t + (b.e ? '–' + b.e : '') + '</time><div><b>' + esc(b.l) + (b.hard ? '<span class="hard">cứng</span>' : '') + '</b>' + (b.s ? '<small>' + esc(b.s) + '</small>' : '') + '</div></li>').join('');
  const nl = $('#now-line');
  nl.hidden = !isT;
  if (!isT) return;
  if (on >= 0) { const b = P[on], nx = P[on + 1]; nl.innerHTML = 'Bây giờ: <b>' + esc(b.l) + '</b>' + (b.e ? ' đến ' + b.e : '') + '.' + (nx ? ' Tiếp theo: ' + esc(nx.l) + '.' : ''); }
  else nl.innerHTML = 'Đang là giờ ngủ. Dậy lúc ' + P[0].t + '.';
}

/* ---------- render: Hôm nay ---------- */
function taskList(w) {
  return WEEK_TASKS[w - 1].map(([tag, t], i) => {
    const id = 'w' + w + '-' + i, dn = !!S.road.done[id];
    return '<label class="task' + (dn ? ' done' : '') + '"><input type="checkbox" data-t="' + id + '"' + (dn ? ' checked' : '') + '><span><span class="tag">' + esc(tag) + '</span><span class="tl">' + esc(t) + '</span></span></label>';
  }).join('');
}
function meterRow(l, v, t, tick) {
  return '<div class="mt"><span>' + l + '</span><div class="meter"><i style="width:' + Math.min(100, v / t * 100).toFixed(1) + '%"></i>' +
    (tick ? '<span class="tick" style="left:' + (0.5 / t * 100).toFixed(2) + '%" title="30 phút: giữ chuỗi"></span>' : '') + '</div><span>' + num(v) + ' / ' + t + ' giờ</span></div>';
}
function renderToday() {
  const d = day(cur), dt = parse(cur), i = idxOf(cur) + 1, tk = todayKey(), w = weekOf(cur), g = isGrab(cur), cv = appsOn(cur), lg = langOf(cur);
  $('#d-title').textContent = cur === tk ? 'Hôm nay' : WDF[dt.getDay()] + ' ' + vn(dt);
  $('#d-label').textContent = (cur === tk ? WDF[dt.getDay()] + ' ' + vn(dt) + ' · ' : '') +
    (i >= 1 && i <= DAYS ? 'Ngày ' + i + '/90 · Tuần ' + w : 'Ngoài lộ trình 90 ngày');
  $('#d-today').hidden = cur === tk;
  for (const b of document.querySelectorAll('[data-type]')) b.setAttribute('aria-pressed', String((b.dataset.type === 'grab') === g));
  for (const el of document.querySelectorAll('[data-only]')) el.hidden = el.dataset.only !== (g ? 'grab' : 'free');

  // status: what counts today, and what is still missing
  const st = status(cur), big = $('#st-big'), past = cur < tk, future = cur > tk;
  big.className = 'stat-k ' + (st === 'none' ? '' : st);
  let bt, tt;
  // the sentence names only the next step up (streak, then full day); the chips and meters show the rest
  const chip = (on, t) => '<span class="chip' + (on ? ' on' : '') + '">' + (on ? '✓ ' : '') + t + '</span>';
  const missed = past ? 'Quên ghi thì tick bù ở dưới.' : '';
  if (g) {
    const pv = posted(d);
    if (st === 'full') { bt = 'Ngày Grab trọn vẹn'; tt = 'Có ngôn ngữ và một việc cho mục tiêu.'; }
    else if (st === 'min') { bt = 'Đã giữ chuỗi'; tt = 'Thêm ' + (d.lang ? '1 CV hoặc đăng 1 video' : '20 phút tiếng ' + lg) + ' để trọn ngày.'; }
    else if (future) { bt = 'Chưa tới'; tt = 'Ngày chạy Grab: chỉ cần 1 việc nhỏ dưới đây.'; }
    else { bt = past ? 'Bỏ lỡ' : 'Chưa tính'; tt = missed || 'Chỉ cần 1 việc nhỏ, làm lúc chờ khách.'; }
    $('#st-meter').innerHTML = '<div class="chips">' + chip(d.lang, '20 phút tiếng ' + lg) + chip(cv, cv > 1 ? cv + ' CV' : '1 CV') + chip(pv, pv > 1 ? pv + ' video' : '1 video') + '</div>';
  } else {
    const ch = ctHours(cur, d), nIT = Math.max(0, 3 - d.deep), nCT = Math.max(0, 2 - ch);
    const toFull = [nIT ? dur(nIT) + ' IT' : '', nCT ? dur(nCT) + ' content' : ''].filter(Boolean).join(' và ');
    if (st === 'full') { bt = 'Ngày đủ'; tt = 'Đủ 3 giờ IT và 2 giờ content.'; }
    else if (st === 'min') { bt = 'Đã giữ chuỗi'; tt = 'Thêm ' + toFull + ' để thành ngày đủ.'; }
    else if (future) { bt = 'Chưa tới'; tt = 'Ngày tự do: 3 giờ IT và 2 giờ content là ngày đủ.'; }
    else {
      const need = [];
      if (d.deep < 0.5) need.push(dur(0.5 - d.deep) + ' IT');
      if (d.commit < 1 && cv < 1) need.push('1 commit hoặc 1 CV');
      bt = past ? 'Bỏ lỡ' : 'Chưa tính';
      tt = missed || 'Để giữ chuỗi: thêm ' + need.join(' và ') + '.';
    }
    $('#st-meter').innerHTML = (st === 'none' ? '<div class="need"><span>Giữ chuỗi</span>' + chip(d.deep >= 0.5, '30 phút IT') + chip(d.commit >= 1 || cv >= 1, '1 commit hoặc 1 CV') + '</div>' : '') +
      meterRow('IT', d.deep, 3, true) + meterRow('Content', ch, 2);
  }
  big.textContent = bt; $('#st-text').textContent = tt;

  // KPIs are always about the real current week, with the same goals as the Week tab
  const tw = thisWeek(), [gIT, gCT] = weekGoals(tw, inPlan(tk) ? CVT[weekOf(tk) - 1] : 0), it = gIT[1][0], ct = gCT[1];
  $('#k-streak').textContent = streak();
  $('#k-it').textContent = num(it.v);
  $('#k-it-t').textContent = '/' + it.t;
  // each content goal counts up to its own target, so 6 shorts cannot stand in for the missing long videos
  $('#k-ct').textContent = ct.reduce((s, m) => s + Math.min(m.v, m.t), 0);
  $('#k-ct-t').textContent = '/' + ct.reduce((s, m) => s + m.t, 0);

  // this week's main tasks (week 13 shares the tasks of week 12)
  const rw = roadWeek(w);
  $('#cw-hint').textContent = 'Tuần ' + (rw === 12 ? '12–13' : rw) + ' · ' + phaseOf(rw) + '. ' + (g ? 'Ngày Grab chỉ cần việc nhỏ, việc lớn để dành cho ngày tự do.' : 'Sáng nay chọn 1 việc IT trong đây để làm trong giờ IT.');
  $('#cw-tasks').innerHTML = taskList(rw);

  // ticks
  const bed = bedOf(cur), late = lateNight(cur);
  $('#l-wake').textContent = g ? 'Dậy lúc 5:45' : 'Dậy lúc 7:30';
  $('#l-wake-s').textContent = g ? 'Giãn cơ 10 phút, học 20 phút rồi mới chạy' : 'Vận động 10 phút trước khi mở điện thoại';
  $('#l-lang').textContent = '20 phút tiếng ' + lg;
  $('#l-stream-s').textContent = 'Lịch cố định: ' + (late ? '20:00–23:00' : '19:30–22:00') + '. Tick là tự cộng ' + dur(streamLen(cur)) + ' content';
  $('#l-sleep').textContent = 'Lên giường trước ' + bed;
  $('#l-sleep-s').textContent = late ? 'Mai là ngày tự do. Không thức khuya làm bù' : 'Mai chạy Grab từ sáng sớm';
  for (const f of ['wake', 'stream', 'photo', 'lang', 'gym', 'sleep']) $('#f-' + f).checked = !!d[f];
  $('#o-deep').textContent = dur(d.deep);
  $('#o-content').textContent = dur(d.content);
  $('#o-commit').textContent = d.commit;
  $('#o-vlong').textContent = d.vlong;
  $('#o-vshort').textContent = d.vshort;
  $('#o-cvl').textContent = cur === tk ? 'CV gửi hôm nay' : 'CV gửi ngày này';
  $('#o-cvn').textContent = cv;
  $('#o-cvlist').textContent = cv ? S.apps.list.filter(a => a.date === cur).map(a => a.co).join(', ') : 'Gửi xong ghi luôn, mất 10 giây';
  const fm = $('#f-money'), fc = fundsState().cur;
  if (document.activeElement !== fm) fm.value = d.money ? d.money / 1000 : '';
  $('#money-note').textContent = d.money ? '= ' + vnd(d.money) + (fc ? ', dồn vào ' + fc.name : ', cả 3 quỹ đã đủ') : 'Gõ 450 là 450.000 đ';
  $('#rv-hint').textContent = g ? 'Ngày Grab: 1 dòng là đủ.' : 'Viết 1 dòng cho mỗi ô trước khi ngủ.';
  for (const f of ['r1', 'r2', 'r3']) { const el = $('#f-' + f); if (document.activeElement !== el) el.value = d[f] || ''; }
  renderNow();
}

/* ---------- render: Tuần ---------- */
function mrow(m, w) {
  const lab = '<span>' + m.l + (m.s ? '<small>' + m.s + '</small>' : '') + '</span>';
  if (!m.t) return '<div class="mrow">' + lab.replace('</span>', '<small>Tuần ' + w + ' không đặt chỉ tiêu</small></span>') + '<div class="bar none"></div><span class="val">' + num(m.v) + m.u + '</span></div>';
  return '<div class="mrow">' + lab + '<div class="bar"><i style="width:' + Math.min(100, m.v / m.t * 100).toFixed(1) + '%"></i></div><span class="val">' + num(m.v) + ' / ' + m.t + m.u + '</span></div>';
}
function renderWeek() {
  const w = wkSel, ks = weekDays(w), tk = todayKey(), n = ks.length;
  const free = ks.filter(k => !isGrab(k)).length, counted = ks.filter(k => status(k) !== 'none').length;
  $('#w-title').textContent = 'Tuần ' + w + (ks.includes(tk) ? ' (tuần này)' : '');
  $('#w-sub').textContent = vn(parse(ks[0])) + ' – ' + vn(parse(ks[n - 1])) + ' · ' + phaseOf(w) + ' · ' + counted + '/' + n + ' ngày được tính · ' + (n - free) + ' ngày Grab';
  $('#w-strip').innerHTML = ks.map(k => {
    const d = parse(k), g = isGrab(k);
    return '<button type="button" class="dc ' + cellState(k) + (k === tk ? ' today' : '') + '" data-d="' + k + '" aria-label="' + WDF[d.getDay()] + ' ' + vn(d) + (g ? ', ngày Grab' : ', ngày tự do') + '"><span>' + WD[d.getDay()] + '</span><b>' + d.getDate() + '</b><small>' + (g ? 'Grab' : '&nbsp;') + '</small></button>';
  }).join('');
  const G = weekGoals(ks, CVT[w - 1]), saved = ks.reduce((s, k) => s + (+day(k).money || 0), 0);
  $('#w-rows').innerHTML = G.map(([h, ms]) => '<div class="mgrp">' + h + '</div>' + ms.map(m => mrow(m, w)).join('')).join('') +
    '<div class="mgrp">Tiền</div><div class="mrow"><span>Để dành tuần này</span><div class="bar none"></div><span class="val">' + money(saved) + '</span></div>';
  // tip: the weakest goal, worded for a finished week or for the week still running
  const goals = G.flatMap(x => x[1]).filter(m => m.t).map(m => ({ l: m.l, r: m.v / m.t })).sort((a, b) => a.r - b.r);
  const left = ks.filter(k => k > tk).length;
  $('#w-tip').textContent = ks[0] > tk ? 'Tuần ' + w + ' chưa bắt đầu.'
    : !goals.length || goals[0].r >= 1 ? 'Tuần ' + w + ' đã đạt đủ mọi chỉ tiêu.'
    : ks.includes(tk) ? 'Đang thấp nhất: ' + goals[0].l + '. ' + (left ? 'Còn ' + left + ' ngày nữa hết tuần.' : 'Hôm nay là ngày cuối tuần.')
    : 'Yếu nhất tuần ' + w + ': ' + goals[0].l + '. Tuần sau ưu tiên sửa đúng chỉ số này.';
}

/* ---------- render: Mục tiêu ---------- */
function renderGrid() {
  const tk = todayKey();
  let h = '<span></span>';
  for (let w = 1; w <= WEEKS; w++) h += '<span class="wh">' + w + '</span>';
  // one column per Monday-to-Sunday week, one row per weekday (T2 on top)
  const cols = Array.from({ length: WEEKS }, (_, i) => weekSlots(i + 1));
  for (let r = 0; r < 7; r++) {
    h += '<span class="wl">' + WD[WORDER[r]] + '</span>';
    for (const col of cols) {
      const k = col[r];
      if (!k) { h += '<span></span>'; continue; }
      const d = parse(k), c = cellState(k);
      const lbl = (isGrab(k) ? 'ngày Grab, ' : 'ngày tự do, ') + { full: 'ngày đủ', min: 'giữ chuỗi', miss: 'bỏ lỡ', fut: 'chưa tới' }[c];
      h += '<button type="button" class="c ' + c + (k === tk ? ' today' : '') + '" data-d="' + k + '" title="' + WDF[d.getDay()] + ' ' + vn(d) + ': ' + lbl + '" aria-label="' + vn(d) + ', ' + lbl + '"></button>';
    }
  }
  $('#grid').innerHTML = h;
}
function renderRoad() {
  const tk = todayKey(), nowW = idxOf(tk) >= 0 ? roadWeek(weekOf(tk)) : 1;
  const open = new Set([...document.querySelectorAll('#road details.wk[open]')].map(x => x.dataset.w));
  let w = 0;
  $('#road').innerHTML = ROAD.map(ph => {
    let tot = 0, dn = 0;
    const cards = ph.w.map(ts => {
      w++;
      // roadmap week 12 also covers plan week 13, so it runs to the last day
      const wn = w, mon = addD(START, (wn - 1) * 7 - OFF), st = wn === 1 ? START : mon, en = addD(mon, wn === 12 ? 13 : 6);
      const done = ts.filter((t, i) => S.road.done['w' + wn + '-' + i]).length;
      tot += ts.length; dn += done;
      const isOpen = open.size ? open.has(String(wn)) : wn === nowW;
      return '<details class="wk' + (wn === nowW ? ' now' : '') + '" data-w="' + wn + '"' + (isOpen ? ' open' : '') + '><summary><b>Tuần ' + (wn === 12 ? '12–13' : wn) + '</b><span class="sub">' + vn(st) + '–' + vn(en) + ' · ' + done + '/' + ts.length + ' việc</span>' + (wn === nowW ? '<span class="here">Bạn đang ở đây</span>' : '') + '</summary><div class="body">' + taskList(wn) + '</div></details>';
    }).join('');
    return '<div class="ph"><h2>' + ph.n + ' <span class="sub">· ' + dn + '/' + tot + ' việc</span></h2>' + cards + '</div>';
  }).join('');
}
function renderMoney() {
  const { F, cur: c, left, total } = fundsState(), host = $('#funds'), fin = $('#fund-in'), ed = $('#m-edit');
  if (!host.children.length) host.innerHTML = F.map(f => '<div class="fund" data-f="' + f.id + '"><div class="fh"><span><b>' + f.name + '</b><small> · ' + f.note + '</small></span><span class="fv"></span></div><div class="bar"><i></i></div></div>').join('');
  for (const f of F) {
    const el = host.querySelector('[data-f="' + f.id + '"]');
    el.classList.toggle('cur', !!c && c.id === f.id);
    el.querySelector('.fv').textContent = f.tg ? money(f.got) + ' / ' + money(f.tg) : 'Chưa đặt mục tiêu';
    el.querySelector('.bar i').style.width = (f.tg ? Math.min(100, f.got / f.tg * 100) : 0).toFixed(1) + '%';
  }
  if (!fin.children.length) fin.innerHTML = F.map(f => '<label class="f" for="tg-' + f.id + '">' + f.name + ' (triệu đồng)</label><input type="number" class="num wide-in" id="tg-' + f.id + '" data-tg="' + f.id + '" inputmode="decimal" min="0" step="0.5">').join('');
  for (const f of F) { const inp = $('#tg-' + f.id); if (document.activeElement !== inp) inp.value = f.tg ? f.tg / 1e6 : ''; }
  // with no target yet the edit fields are the next step: open them once, and never close them here,
  // since this runs on every keystroke in those fields
  if (!ed.dataset.touched && !F.some(f => f.tg)) ed.open = true;
  const st = $('#m-start');
  if (document.activeElement !== st) st.value = S.prefs.start ? S.prefs.start / 1e6 : '';
  $('#m-sum').textContent = 'Tổng đã để dành: ' + money(total) + '. ' + (c
    ? (c.tg ? 'Đang dồn cho ' + c.name + ', còn thiếu ' + money(c.tg - c.got) + '.' : 'Nhập mục tiêu cho ' + c.name + ' để tiền đổ tiếp vào quỹ này.')
    : 'Cả 3 quỹ đã đủ' + (left ? ', dư ' + money(left) : '') + '.');
}

/* ---------- render: Khác ---------- */
function renderSettings() {
  const set = grabSet(todayKey()), pick = $('#gd-pick');
  if (!pick.children.length) pick.innerHTML = WORDER.map(n => '<label><input type="checkbox" data-gd="' + n + '">' + WD[n] + '</label>').join('');
  for (const inp of pick.querySelectorAll('input')) inp.checked = set.includes(+inp.dataset.gd);
  $('#wk-plan').innerHTML = WORDER.map(n => {
    const g = set.includes(n), nextG = set.includes((n + 1) % 7), bed = nextG ? '22:30' : '23:30';
    const desc = g ? 'Dậy 5:45 · ngôn ngữ 20 phút · chạy 6:30–21:00 · lên giường ' + bed
      : 'Dậy 7:30 · IT 8:30–11:30 · content 13:30–16:30 · gym · stream ' + (nextG ? '19:30–22:00' : '20:00–23:00') + ' · lên giường ' + bed;
    return '<li><time>' + WDF[n] + '</time><div><b>' + (g ? 'Chạy Grab' : 'Ngày tự do') + '</b><small>' + desc + '</small></div></li>';
  }).join('');
}
function renderAll() { renderToday(); renderWeek(); renderGrid(); renderRoad(); renderMoney(); renderSettings(); renderApps(); }

/* ---------- render: CV ---------- */
function renderApps() {
  const L = S.apps.list.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  $('#a-count').textContent = '(' + L.length + ' CV)';
  $('#a-table tbody').innerHTML = L.length ? L.map(a => {
    const dt = isDayKey(String(a.date)) ? vn(parse(a.date)) : esc(a.date);
    return '<tr><td class="c-date nw">' + dt + '</td><td class="c-co">' + esc(a.co) + '</td><td class="c-role">' + (a.role ? esc(a.role) : '<span class="sr">Chưa ghi vị trí</span>') + '</td><td class="c-track">' + esc(TRACKS[a.track] || a.track) + '</td><td class="c-st"><select data-sid="' + esc(a.id) + '" aria-label="Trạng thái ' + esc(a.co) + '">' + Object.keys(STS).map(s => '<option value="' + s + '"' + (s === a.status ? ' selected' : '') + '>' + STS[s] + '</option>').join('') + '</select></td><td class="c-del"><button type="button" data-del="' + esc(a.id) + '" aria-label="Xoá CV ' + esc(a.co) + '">Xoá</button></td></tr>';
  }).join('') : '<tr><td colspan="6" class="empty">Chưa có CV nào. Gửi CV nào thì ghi CV đó ở khung "Ghi một CV vừa gửi".</td></tr>';
  let best = null;
  $('#a-stats').innerHTML = Object.keys(TRACKS).map(t => {
    const all = S.apps.list.filter(a => a.track === t), g = all.filter(a => GOOD.includes(a.status)).length, r = all.length ? g / all.length : 0;
    if (all.length >= 5 && (!best || r > best.r)) best = { t, r };
    return '<div class="mrow"><span>' + TRACKS[t] + '</span><div class="bar"><i style="width:' + (r * 100).toFixed(1) + '%"></i></div><span class="val">' + g + ' / ' + all.length + ' CV</span></div>';
  }).join('');
  const iv = S.apps.list.filter(a => a.status === 'interview' || a.status === 'offer').length;
  $('#a-hint').textContent = 'Số đầu là CV có phản hồi tốt (phản hồi, phỏng vấn, offer). ' +
    (best ? 'Đang dẫn đầu: ' + TRACKS[best.t] + ' với ' + Math.round(best.r * 100) + '%. ' : 'Mỗi hướng cần từ 5 CV mới so sánh được. ') +
    'Công ty mời phỏng vấn: ' + iv + '/3.';
}

/* ---------- tabs (hash routing) ---------- */
const VIEWS = ['hom-nay', 'tuan', 'muc-tieu', 'cv', 'khac'];
function route() {
  let v = location.hash.slice(1);
  if (v === 'lo-trinh') v = 'muc-tieu';
  if (!VIEWS.includes(v)) v = 'hom-nay';
  for (const x of VIEWS) $('#v-' + x).hidden = x !== v;
  for (const a of document.querySelectorAll('.tabs a')) { if (a.dataset.v === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
function openDay(k) { cur = k; wkSel = weekOf(k); renderAll(); if (location.hash !== '#hom-nay') location.hash = 'hom-nay'; else window.scrollTo(0, 0); }

/* ---------- events ---------- */
function setField(f, v, delay) { const d = day(cur); d[f] = v; S.days[cur] = d; save('d-' + cur, delay); }
function go(k) { cur = k; wkSel = weekOf(k); renderAll(); }
const parseNum = s => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) && v > 0 ? v : 0; };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// A short message above the tab bar, so a tick far down the list still shows what it changed.
function toast(msg) {
  const t = $('#toast');
  clearTimeout(toast.timer);
  t.textContent = msg; t.classList.add('show');
  toast.timer = setTimeout(() => { t.classList.remove('show'); setTimeout(() => { if (!t.classList.contains('show')) t.textContent = ''; }, 300); }, 2800);
}
// Run an edit of the open day, re-render, and say so when the day's status moved (streak kept, full day, or lost).
function edited(fn, note) {
  const before = status(cur);
  fn(); renderAll();
  const after = status(cur), tk = todayKey(), who = cur === tk ? 'Hôm nay' : 'Ngày ' + vn(parse(cur));
  // the streak runs back from today (or from yesterday while today is still empty); name it only for a day inside that run
  const n = streak(), end = status(tk) === 'none' ? key(addD(parse(tk), -1)) : tk;
  const run = n && cur <= end && cur > key(addD(parse(end), -n)) ? ' Chuỗi ' + n + ' ngày.' : '';
  let msg = '';
  if (after !== before) {
    if (after === 'full') msg = who + (isGrab(cur) ? ' là ngày Grab trọn vẹn.' : ' là ngày đủ.') + run;
    else if (after === 'min') msg = before === 'full' ? who + (isGrab(cur) ? ' không còn trọn vẹn' : ' không còn đủ') + ', vẫn giữ chuỗi.' : who + ' đã giữ chuỗi.' + run;
    else msg = who + ' chưa được tính.';
  }
  const text = [note, msg].filter(Boolean).join(' ');
  if (text) toast(text);
}

$('#d-prev').addEventListener('click', () => go(key(addD(parse(cur), -1))));
$('#d-next').addEventListener('click', () => go(key(addD(parse(cur), 1))));
$('#d-today').addEventListener('click', () => go(todayKey()));
$('#w-prev').addEventListener('click', () => { wkSel = clampW(wkSel - 1); renderWeek(); });
$('#w-next').addEventListener('click', () => { wkSel = clampW(wkSel + 1); renderWeek(); });
$('#m-edit summary').addEventListener('click', () => { $('#m-edit').dataset.touched = '1'; });
document.addEventListener('click', e => {
  const cell = e.target.closest('.c,.dc');
  if (cell) { openDay(cell.dataset.d); return; }
  // the KPIs are about the current week, so their link opens that week (the link itself switches the tab)
  if (e.target.closest('.kpis')) { wkSel = weekOf(todayKey()); renderWeek(); return; }
  const tb = e.target.closest('[data-type]');
  if (tb) {
    // day type for the open day only; equal to the weekly default means no override is stored
    const want = tb.dataset.type;
    if ((want === 'grab') === isGrab(cur)) return;
    edited(() => {
      const d = day(cur);
      if ((want === 'grab') === defGrab(cur)) delete d.type; else d.type = want;
      S.days[cur] = d; save('d-' + cur);
    }, 'Đã đổi thành ' + (want === 'grab' ? 'ngày chạy Grab.' : 'ngày tự do.'));
    return;
  }
  const b = e.target.closest('.step button');
  if (b) {
    const st = b.parentElement, k = st.dataset.k, s = +st.dataset.s, mx = +st.dataset.max;
    let v = day(cur)[k] + s * (+b.dataset.v);
    v = Math.max(0, Math.min(mx, Math.round(v * 2) / 2));
    edited(() => setField(k, v));
    return;
  }
  const del = e.target.closest('[data-del]');
  if (del) {
    if (del.dataset.arm) { S.apps.list = S.apps.list.filter(a => a.id !== del.dataset.del); save('apps'); renderAll(); }
    else {
      del.dataset.arm = '1'; del.textContent = 'Xoá thật?'; del.classList.add('pri');
      setTimeout(() => { if (del.isConnected) { delete del.dataset.arm; del.textContent = 'Xoá'; del.classList.remove('pri'); } }, 3000);
    }
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id && t.id.startsWith('f-') && t.type === 'checkbox') edited(() => setField(t.id.slice(2), t.checked));
  else if (t.dataset.t) { if (t.checked) S.road.done[t.dataset.t] = true; else delete S.road.done[t.dataset.t]; save('road'); renderToday(); renderRoad(); }
  else if (t.dataset.sid) { const a = S.apps.list.find(x => x.id === t.dataset.sid); if (a) { a.status = t.value; save('apps'); renderAll(); } }
  else if (t.dataset.gd) {
    // a new Grab-day set applies from today on; days already past keep the set they had
    const tk = todayKey(), n = +t.dataset.gd, days = grabSet(tk).filter(x => x !== n).concat(t.checked ? [n] : []).sort();
    const G = S.prefs.grab.filter(g => g.from !== tk).concat([{ from: tk, days }]).sort((a, b) => a.from.localeCompare(b.from));
    S.prefs.grab = G; save('prefs'); renderAll();
  }
});
// on leaving the field, show the amount back in thousands (450000 typed becomes 450); after Enter the field still has focus, so change is too early
$('#f-money').addEventListener('focusout', () => setTimeout(renderToday));
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'f-money') {
    // the field is in thousands; a number this large can only be a full amount typed in đồng (450000 for 450 nghìn)
    const v = +t.value.replace(/\D/g, '');
    setField('money', v >= 10000 ? v : v * 1000, 900); renderAll();
  }
  else if (t.id === 'm-start') { S.prefs.start = Math.round(parseNum(t.value) * 1e6); save('prefs', 900); renderAll(); }
  else if (t.dataset.tg) { S.prefs.targets[t.dataset.tg] = Math.round(parseNum(t.value) * 1e6); save('prefs', 900); renderAll(); }
});
for (const f of ['r1', 'r2', 'r3']) $('#f-' + f).addEventListener('input', e => setField(f, e.target.value, 900));

const trackOpts = Object.keys(TRACKS).map(t => '<option value="' + t + '">' + TRACKS[t] + '</option>').join('');
$('#a-track').innerHTML = trackOpts;
$('#q-track').innerHTML = trackOpts;

// quick CV log on the Today tab: company and track only, dated on the open day
function showQuick(open) {
  $('#qcv').hidden = !open; $('#q-open').setAttribute('aria-expanded', String(open));
  $('#q-err').textContent = '';
  if (open) $('#q-co').focus(); else $('#q-open').focus();
}
$('#q-open').addEventListener('click', () => showQuick($('#qcv').hidden));
$('#q-cancel').addEventListener('click', () => showQuick(false));
$('#q-co').addEventListener('input', () => { $('#q-err').textContent = ''; });
$('#qcv').addEventListener('submit', e => {
  e.preventDefault();
  const co = $('#q-co').value.trim();
  if (!co) { $('#q-err').textContent = 'Nhập tên công ty để lưu CV này.'; $('#q-co').focus(); return; }
  edited(() => { S.apps.list.push({ id: newId(), co: co.slice(0, 120), role: '', track: $('#q-track').value, date: cur, status: 'sent' }); save('apps'); }, 'Đã ghi CV ' + co + '.');
  $('#q-co').value = '';
  showQuick(false);
});

$('#a-date').value = todayKey();
$('#a-co').addEventListener('input', () => { $('#a-err').textContent = ''; });
$('#aform').addEventListener('submit', e => {
  e.preventDefault();
  const co = $('#a-co').value.trim();
  $('#a-err').classList.toggle('ok', !!co);
  if (!co) { $('#a-err').textContent = 'Nhập tên công ty để lưu CV này.'; $('#a-co').focus(); return; }
  S.apps.list.push({ id: newId(), co: co.slice(0, 120), role: $('#a-role').value.trim().slice(0, 120), track: $('#a-track').value, date: $('#a-date').value || todayKey(), status: 'sent' });
  save('apps');
  $('#a-co').value = ''; $('#a-role').value = '';
  $('#a-err').textContent = 'Đã lưu ' + co + '.';
  renderAll();
});

/* auth */
async function authCall(btn, fn) {
  if (!sb) return;
  const email = $('#u-email').value.trim(), password = $('#u-pass').value;
  if (!email || password.length < 6) { $('#u-err').textContent = 'Nhập email và mật khẩu từ 6 ký tự trở lên.'; return; }
  btn.disabled = true; $('#u-err').textContent = '';
  const { data, error } = await fn({ email, password });
  btn.disabled = false;
  if (error) { $('#u-err').textContent = 'Supabase báo: ' + error.message; return; }
  if (!data.session) $('#u-err').textContent = 'Đã tạo tài khoản. Mở email để xác nhận rồi bấm Đăng nhập.';
}
$('#auth-in').addEventListener('submit', e => { e.preventDefault(); authCall($('#u-login'), c => sb.auth.signInWithPassword(c)); });
$('#u-signup').addEventListener('click', () => authCall($('#u-signup'), c => sb.auth.signUp(c)));
$('#u-out').addEventListener('click', async () => {
  const { error } = await sb.auth.signOut();
  if (error) setSync('Đăng xuất lỗi: ' + error.message, true);
});
$('#u-sync').addEventListener('click', () => pull());
// The page stayed open past midnight while showing today: move it to the new day.
function rollDay() {
  if (!$('#d-today').hidden || cur === todayKey()) return false;
  cur = todayKey(); wkSel = weekOf(cur); renderAll();
  return true;
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (!rollDay()) renderAll(); pull(); } });
window.addEventListener('online', () => pull());
setInterval(() => { if (!rollDay() && !$('#v-hom-nay').hidden && cur === todayKey()) renderNow(); }, 30000);

/* backup */
$('#x-export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ app: 'lo-trinh-90-ngay', version: 2, exportedAt: new Date().toISOString(), days: S.days, road: S.road, apps: S.apps, prefs: S.prefs }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'lo-trinh-90-ngay-' + todayKey() + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $('#x-msg').textContent = 'Đã tạo file sao lưu.';
});
$('#x-import').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const v = JSON.parse(await file.text());
    if (!v || v.app !== 'lo-trinh-90-ngay' || typeof v.days !== 'object') throw new Error('file không phải bản sao lưu của trang này');
    let n = 0;
    for (const k of Object.keys(v.days)) if (isDayKey(k) && v.days[k] && typeof v.days[k] === 'object') { applyDoc('d-' + k, v.days[k]); save('d-' + k); n++; }
    if (v.road) { applyDoc('road', v.road); save('road'); }
    if (v.apps) { applyDoc('apps', v.apps); save('apps'); }
    if (v.prefs) { applyDoc('prefs', v.prefs); save('prefs'); }
    renderAll();
    $('#x-msg').textContent = 'Đã nhập ' + n + ' ngày và ' + S.apps.list.length + ' CV.';
  } catch (err) { $('#x-msg').textContent = 'Không nhập được: ' + err.message + '.'; }
});

window.__LT90_BRIDGE__ = {
  exportSnapshot() {
    return {
      app: 'lo-trinh-90-ngay',
      version: 2,
      exportedAt: new Date().toISOString(),
      days: clone(S.days),
      road: clone(S.road),
      apps: clone(S.apps),
      prefs: clone(S.prefs)
    };
  },
  importSnapshot(v) {
    if (!v || v.app !== 'lo-trinh-90-ngay' || typeof v.days !== 'object') {
      throw new Error('Dữ liệu sao lưu không hợp lệ');
    }
    let n = 0;
    for (const k of Object.keys(v.days)) {
      if (isDayKey(k) && v.days[k] && typeof v.days[k] === 'object') {
        applyDoc('d-' + k, v.days[k]);
        save('d-' + k);
        n++;
      }
    }
    if (v.road) { applyDoc('road', v.road); save('road'); }
    if (v.apps) { applyDoc('apps', v.apps); save('apps'); }
    if (v.prefs) { applyDoc('prefs', v.prefs); save('prefs'); }
    renderAll();
    return { days: n, apps: S.apps.list.length };
  }
};

loadLocal();
{ // open the goal phase we are in now
  const tk = todayKey(), p = tk < '2027-02-06' ? 1 : tk < '2027-07-01' ? 2 : 3, el = document.querySelector('details[data-p="' + p + '"]');
  el.open = true; el.classList.add('now');
}
route();
renderAll();
initSync();
}
