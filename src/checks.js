// AI 응답을 코드로 검사·보정하는 장치들. AI가 지어낸 값·근거 없는 판정을 걸러 낸다.

// 글자 비교용 정규화: 공백·문장부호를 지우고 비교
export const norm = (s) => (s || '').normalize('NFKC').replace(/[\s.,!?~"'“”‘’()（）\[\]:;·…\-]/g, '');

// 1) 긴급 상황은 연습 대신 바로 신고 안내
const EMERGENCY = [
  { re: /(불이\s*(났|난\s*것|붙었)|불\s*났|화재|연기가\s*(많|자욱|나고|나요|나는|올라|새어)|타는\s*냄새|가스\s*(냄새|샌)|쓰러졌|의식이?\s*없|숨을?\s*(안|못)\s*쉬|피가\s*많이|심장이?\s*멎)/, call: '119', label: '화재·구급(119)' },
  { re: /(강도(가|를|\s*(당|사건|들었|들어))|폭행|맞고\s*있|납치|스토킹|칼을\s*들|누가\s*쫓아|침입|위협(하|을))/, call: '112', label: '경찰(112)' },
  { re: /(죽고\s*싶|자살|목숨을\s*끊|살기\s*싫)/, call: '109', label: '자살예방 상담(109)' },
];
export function detectEmergency(text) {
  for (const e of EMERGENCY) if (e.re.test(text)) return { call: e.call, label: e.label, message: `연습할 때가 아니에요. 지금 바로 ${e.label}에 전화하세요. 말이 잘 안 나와도 괜찮아요, 상담원이 하나씩 물어봐 줘요.` };
  return null;
}

// 2) 계획: 사용자 입력에 없는 값을 AI가 미리 채웠으면 지운다(지어낸 값 방지)
export function checkPlan(p, goal, nowMs = Date.now()) {
  const g = norm(goal);
  const removed = [];
  const info = (p.info_needed || []).slice(0, 6).map((it, i) => {
    let value = (it.value || '').trim();
    if (value) {
      // 값의 핵심 글자(숫자·한글 덩어리)가 입력에 있어야 인정
      // "다음 주 금요일"을 AI가 "12월 18일 금요일"로 풀어 쓴 값은 달력으로 계산해 맞으면 인정
      const allowed = allowedDates(goal, nowMs);
      const rest = value.replace(/(\d{1,2})월\s*(\d{1,2})일/g, (all, m, d) => (allowed.has(`${+m}-${+d}`) ? ' ' : all))
        .replace(/[월화수목금토일]요일/g, (w) => (RELATIVE.test(goal) || goal.includes(w) ? ' ' : w))
        .replace(/(오전|오후|저녁|아침)/g, (w) => (goal.includes(w) ? ' ' : w));
      const toks = rest.match(/[0-9]+|[가-힣A-Za-z]{2,}/g) || [];
      if (!toks.length && rest !== value) { return { ...it, id: (it.id || 'f' + i).replace(/[^a-z0-9_]/gi, '').slice(0, 30) || 'f' + i, value }; }
      const ok = toks.length > 0 && toks.every((t) => g.includes(norm(t)));
      if (!ok) { removed.push({ label: it.label, value }); value = ''; }
    }
    return { ...it, id: (it.id || 'f' + i).replace(/[^a-z0-9_]/gi, '').slice(0, 30) || 'f' + i, value };
  });
  const goals = (p.goals || []).slice(0, 4).map((x, i) => ({ id: 'g' + (i + 1), text: x.text }));
  return { ...p, info_needed: info, goals, checks: { prefill_removed: removed } };
}

// 3) 대본: 채우지 못한 칸([...])과 사용자 정보가 대본에 들어갔는지 표시.
//    입력에 없던 날짜·번호·기관 이름을 AI가 대본에 넣었으면 [확인 필요: …]로 바꾼다(지어낸 값 방지)
const GENERIC = new Set(['고객센터', '택배사', '병원', '치과', '의원', '안과', '내과', '외과', '피부과', '이비인후과', '소아과', '산부인과', '한의원', '부동산', '헬스', '필라테스', '약국', '은행', '카드사', '관리사무소', '주민센터', '행정복지센터', '콜센터', '상담센터', '서비스센터', '보건소', '학원', '대학교', '학교']);
const ORG = /[가-힣A-Za-z]{1,10}(통운|택배|로지스|은행|카드|텔레콤|모바일|병원|의원|치과|한의원|안과|내과|외과|피부과|이비인후과|소아과|산부인과|비뇨기과|클리닉|약국|마트|센터|공사|대학교|학원|부동산|공단|보험|증권|헬스|필라테스)/g;
const RELATIVE = /(오늘|내일|모레|이번\s*주|다음\s*주|다다음\s*주|다음\s*달|이번\s*달|주말|[월화수목금토일]요일)/;
// 사용자 입력(source)에서 인정할 날짜 목록을 만든다: 직접 말한 날짜, "다음 주 화요일"·"내일" 같은 상대 날짜를 달력으로 계산한 값,
// "다음 주로"처럼 주만 말했으면 그 주 7일, "일주일 뒤"면 말한 날짜 + 7일
export function allowedDates(source, nowMs = Date.now()) {
  const base = new Date(nowMs + 9 * 3600 * 1000);
  const y0 = base.getUTCFullYear(), m0 = base.getUTCMonth() + 1;
  const key = (dt) => `${dt.getUTCMonth() + 1}-${dt.getUTCDate()}`;
  const day = (k) => new Date(Date.UTC(y0, m0 - 1, base.getUTCDate() + k));
  const out = new Set(); const explicit = [];
  const s = String(source || '');
  for (const [, m, d] of s.matchAll(/(\d{1,2})월\s*(\d{1,2})일/g)) { const y = +m < m0 - 2 ? y0 + 1 : y0; explicit.push(new Date(Date.UTC(y, m - 1, +d))); }
  for (const [, d] of s.replace(/\d{1,2}월\s*\d{1,2}일/g, '').matchAll(/(?<![\d월])(\d{1,2})\s*일(?!\s*(동안|간|정도|쯤|치|분))/g)) {
    for (const mm of [m0, m0 + 1]) explicit.push(new Date(Date.UTC(y0, mm - 1, +d)));
  }
  explicit.forEach((dt) => out.add(key(dt)));
  for (const m of s.matchAll(/(이번|다음|다다음)\s*주\s*([월화수목금토일])요일/g)) { const r = relDate(m[0], nowMs); if (r) out.add(`${+r.slice(5, 7)}-${+r.slice(8)}`); }
  for (const w of ['오늘', '내일', '모레']) if (s.includes(w)) { const r = relDate(w, nowMs); out.add(`${+r.slice(5, 7)}-${+r.slice(8)}`); }
  const dow = (base.getUTCDay() + 6) % 7;
  for (const [, w] of s.matchAll(/(이번|다음|다다음)\s*주(?!\s*[월화수목금토일]요일)/g)) {
    const off = { 이번: 0, 다음: 7, 다다음: 14 }[w] - dow; for (let i = 0; i < 7; i++) out.add(key(day(off + i)));
  }
  if (/(일주일|한\s*주)\s*(쯤\s*)?(뒤|후|미루|연기)/.test(s) || /일주일쯤/.test(s)) {
    for (const dt of explicit.slice(0, 1)) for (let k = 5; k <= 9; k++) out.add(key(new Date(dt.getTime() + k * 86400000)));
  }
  return out;
}
export function groundScript(s, source, nowMs = Date.now()) {
  const src = norm(source);
  const rel = RELATIVE.test(source);
  const now = new Date(nowMs + 9 * 3600 * 1000);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const flagged = new Set();
  const allowed = allowedDates(source, nowMs);
  const dateOk = (m, d) => {
    if (src.includes(norm(`${m}월${d}일`))) return true;
    if (allowed.size) return allowed.has(`${m}-${d}`);
    if (!rel) return false;
    const y = +m < now.getUTCMonth() - 1 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
    const diff = (Date.UTC(y, m - 1, d) - today) / 86400000;
    return diff >= 0 && diff <= 31;
  };
  const mark = (all) => (flagged.add(all), `[확인 필요: ${all}]`);
  const fix = (t) => {
    if (!t) return t;
    t = t.replace(/\d{2,4}년\s*(생|\d{1,2}월\s*\d{1,2}일(생)?)/g, (all) => (src.includes(norm(all)) ? all : mark(all))); // 생년월일
    t = t.replace(/(?<!확인 필요: [^\]]*)(\d{1,2})월\s*(\d{1,2})일/g, (all, m, d) => (dateOk(+m, +d) ? all : mark(all)));
    t = t.replace(/[가-힣0-9]{1,12}(로|길)\s*\d+(-\d+)?(번지)?|\d{1,4}동\s*\d{1,4}호/g, (all) => (src.includes(norm(all)) ? all : mark(all))); // 주소
    t = t.replace(/(?<![\d\[])\d[\d-]{2,}\d(?!\s*(시|분|원|일|월|년|호|동))/g, (all) => (src.includes(norm(all)) ? all : mark(all)));
    t = t.replace(ORG, (all) => (GENERIC.has(all) || src.includes(norm(all)) ? all : mark(all)));
    return t;
  };
  const out = { ...s, opening: fix(s.opening), main: fix(s.main), confirm: fix(s.confirm), closing: fix(s.closing),
    qa: (s.qa || []).map((q) => ({ ...q, you: fix(q.you) })), branches: (s.branches || []).map((b) => ({ ...b, say: fix(b.say) })) };
  return { script: out, unverified: [...flagged] };
}
export function checkScript(s0, answers, goal = '', nowMs = Date.now()) {
  const source = [goal, ...(answers || []).map((a) => a.value || '')].join('\n');
  const { script: s, unverified } = groundScript(s0, source, nowMs);
  const all = [s.opening, s.main, s.confirm, s.closing, ...(s.qa || []).map((q) => q.you), ...(s.branches || []).map((b) => b.say)].join('\n');
  const blanks = [...new Set((all.match(/\[[^\]]{1,20}\]/g) || []))].filter((b) => !b.startsWith('[확인 필요'));
  // 사용자 정보가 대본에 들어갔는지: 글자 그대로가 아니어도 핵심 낱말(2글자 이상)의 절반 이상이 있으면 들어간 것으로 본다
  const A = norm(all);
  const used = (answers || []).filter((a) => a.value).map((a) => {
    const v = norm(a.value);
    const words = String(a.value).split(/[\s,·()\/]+/).map((w) => norm(w).replace(/(이에요|예요|이요|요|은|는|이|가|을|를|에|도)$/, '')).filter((w) => w.length >= 2);
    const hit = words.filter((w) => A.includes(w)).length;
    return { label: a.label, used: A.includes(v.slice(0, 12)) || (words.length > 0 && hit / words.length >= 0.5) };
  });
  const ids = ['smooth', 'blocked', 'curve'];
  const sc = ids.map((id, i) => (s.scenarios || []).find((x) => x.id === id) || (s.scenarios || [])[i]).filter(Boolean).map((x, i) => ({ ...x, id: ids[i] }));
  return { ...s, scenarios: sc, checks: { blanks, used, unverified } };
}

// 4) 리허설 한 턴: 성공 조건 id 정리, 답이 너무 길면 자름
export function checkTurn(t, plan, text) {
  const ids = new Set((plan.goals || []).map((g) => g.id));
  let reply = (t.reply || '').replace(/\([^)]*\)/g, '').replace(/[*_#]/g, '').trim();
  if (reply.length > 120) reply = reply.slice(0, 120).replace(/[^.?!요다]*$/, '');
  // 변경·취소·환불처럼 상대가 받아 줘야 이뤄지는 조건은, 이번 상대 말에 실제 수락 문장이 있을 때만 '이뤄짐'으로 켠다
  // (사용자가 요청만 했는데 화면에 달성이 먼저 켜지던 문제). 앞 턴에서 켜진 조건은 화면이 누적해 둔다
  const need = new Set((plan.goals || []).filter((g) => NEEDS_OK.test(g.text)).map((g) => g.id));
  const done = [...new Set((t.goals_done || []).filter((g) => ids.has(g)))].filter((g) => !need.has(g) || accepts(reply));
  return { ...t, heard: text || t.heard || '', reply, goals_done: done };
}

// 5) 피드백: 근거 문장이 실제 대화에 있는지, 조건과 관련 있는지, 상대가 받아들였는지 확인. 아니면 '달성'을 인정하지 않는다
// '환불 가능 여부 확인'처럼 알아보기만 하는 조건은 빼고, 상대가 처리해 줘야 하는 조건만
const NEEDS_OK = { test: (t) => /(변경|취소|접수|확정|예약|환불|해지|신청|교환|방문)/.test(t) && !/(여부|있는지|되는지|가능한지|문의|알아보)/.test(t) };
const ACCEPT = /(알겠|드릴게|드렸|해 드릴|됐습|됐어|되었|완료|처리|잡아|접수|변경해|취소해|할게요|그렇게 하)/;
const NEG = /(안\s*(돼|되|됐)|못\s|않|없|어렵|불가)/;
const TOPICS = [
  [/(날짜|시간|일시|일정|언제|시각)/, /(\d{1,2}\s*(월|일|시)|[월화수목금토일]요일|오전|오후|내일|모레|다음\s*주|이번\s*주|정오)/],
  [/(주의|준비물|준비 사항|안내 사항|챙길)/, /(주의|준비|안내|챙기|챙겨|가져|지참|금식|드시|오시면|오세요|미리)/],
  [/환불/, /환불/],
  [/(주소|배송지)/, /(주소|배송지|[로길]\s*\d|\d+동|\d+호)/],
];
// 되묻는 문장(…?)이 아닌 문장에 수락 표현이 있어야 한다: "변경해 드릴게요. 성함 맞으시죠?"는 수락, "네, 주문번호가요?"는 아님
const accepts = (t) => String(t).split(/(?<=[.?!])\s+/).some((x) => !/\?\s*$/.test(x.trim()) && ACCEPT.test(x) && !NEG.test(x));
export function relevant(goalText, text) {
  for (const [g, t] of TOPICS) if (g.test(goalText) && !t.test(text)) return false;
  return true;
}
export function checkFeedback(f, plan, history) {
  const lines = history.map((h) => norm(h.text));
  const mine = history.filter((h) => h.who === 'me').map((h) => norm(h.text));
  const found = (q, pool) => { const n = norm(q); return n.length >= 2 && pool.some((l) => l.includes(n) || (n.length > 12 && l.includes(n.slice(0, 12)))); };
  const byId = Object.fromEntries((f.goals || []).map((g) => [g.id, g]));
  let downgraded = 0;
  const goals = (plan.goals || []).map((pg) => {
    const g = byId[pg.id] || { id: pg.id, done: false, evidence: '', note: '' };
    const verified = !!g.evidence && found(g.evidence, lines);
    // 상대가 받아 줘야 이뤄지는 조건(변경·취소·접수·확정 등)은 내 요청 문장만으로는 안 된다: 근거가 내 말뿐이면
    // 그 뒤에 상대가 받아들인 말(네·알겠·해 드릴·됐·완료 …)이 있어야 인정
    let supported = true, shown = g.evidence;
    const at = verified ? history.findIndex((h) => found(g.evidence, [norm(h.text)])) : -1;
    if (verified && NEEDS_OK.test(pg.text) && at >= 0) {
      // 근거가 내 말이면 그 뒤, 상대 말이면 그 말부터 보고 상대가 실제로 받아들인 문장을 찾는다
      const acc = history.slice(history[at].who === 'me' ? at + 1 : at).find((h) => h.who === 'them' && accepts(h.text) && relevant(pg.text, h.text));
      supported = !!acc;
      if (acc) shown = acc.text; // 근거는 상대가 받아들인 말로 보여 준다
    }
    // 근거가 조건과 관련 있는지: 날짜·주의사항·환불·주소처럼 내용이 정해진 조건은 근거에 그 내용이 있어야 한다
    const related = !verified || relevant(pg.text, shown) || (at >= 0 && relevant(pg.text, history[at].text));
    let done = !!g.done;
    if (done && !(verified && supported && related)) { done = false; downgraded++; }
    const note = g.done && verified && !related ? '근거 문장이 이 조건과 관련이 없어 아직 못 이룬 걸로 봤어요'
      : g.done && verified && !supported ? '상대가 받아들인 말이 없어 아직 못 이룬 걸로 봤어요' : (g.note || '');
    return { id: pg.id, text: pg.text, done, evidence: verified && related ? shown : '', note };
  });
  const improve = (f.improve || []).filter((x) => found(x.quote, mine)).slice(0, 3);
  // 다음 연습 추천: 값 검사. 성공 조건을 못 채웠는데 ready=true면 코드가 되돌린다
  const ns = f.next_setup || {};
  const allDone = goals.length > 0 && goals.every((g) => g.done);
  const next_setup = {
    ready: !!ns.ready && allDone,
    scenario: ['smooth', 'blocked', 'curve'].includes(ns.scenario) ? ns.scenario : 'blocked',
    mode: ['kind', 'busy', 'tough'].includes(ns.mode) ? ns.mode : 'busy',
    reason: ns.reason || '',
  };
  return { ...f, goals, improve, next_setup, checks: { downgraded, improve_dropped: (f.improve || []).length - improve.length, ready_overridden: !!ns.ready && !allDone } };
}

// 6) 통화 뒤 정리: 날짜 형식 검사, 근거 없는 할 일 표시
export function checkAfter(a, note, nowMs = Date.now(), goal = '') {
  const src = norm(note || a.heard || '');
  const relFixed = [];
  // 원래 일정을 옮기려던 전화인데, 정리된 일정이 원래 날짜와 같으면 표시(받아 적기·날짜 계산 실수 잡기)
  const base = new Date(nowMs + 9 * 3600 * 1000);
  const moving = /(미루|변경|바꾸|옮기|당기)/.test(goal);
  const orig = new Set([...String(goal).matchAll(/(\d{1,2})월\s*(\d{1,2})일/g)].map(([, m, d]) => {
    const y = +m < base.getUTCMonth() - 1 ? base.getUTCFullYear() + 1 : base.getUTCFullYear();
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }));
  const todos = (a.todos || []).map((t) => {
    let date = /^\d{4}-\d{2}-\d{2}$/.test(t.date || '') ? t.date : '';
    const r = relDate(t.evidence, nowMs) || relDate(t.title, nowMs);
    if (r && date && r !== date) { relFixed.push(`${t.title}: ${date}→${r}`); date = r; }
    return {
      ...t, date,
      time: /^\d{2}:\d{2}$/.test(t.time || '') ? t.time : '',
      grounded: !t.evidence || src.includes(norm(t.evidence).slice(0, 10)),
      same_as_before: moving && !!date && orig.has(date),
      weekend: !!date && [0, 6].includes(new Date(date + 'T00:00:00Z').getUTCDay()),
    };
  });
  const confirmed = (a.confirmed || []).map((c) => {
    const r = relDate(c.value, nowMs);
    const v = r ? String(c.value || '').replace(/\(\s*\d{4}-\d{2}-\d{2}\s*\)|\(\s*\d{1,2}월\s*\d{1,2}일\s*\)/, `(${+r.slice(5, 7)}월 ${+r.slice(8)}일)`) : c.value;
    return { ...c, value: v };
  });
  return { ...a, confirmed, todos, checks: { rel_date_fixed: relFixed } };
}

// 7) 날짜-요일 보정: "12월 16일 화요일"처럼 AI가 요일을 틀리게 쓰면 달력으로 고친다.
const WD = '일월화수목금토';
const KEEP = new Set(['evidence', 'quote', 'heard', 'transcript']); // 사용자가 실제로 한 말 인용은 고치지 않는다
export function fixWeekdays(obj, nowMs = Date.now(), fixes = []) {
  const now = new Date(nowMs + 9 * 3600 * 1000);
  const y0 = now.getUTCFullYear(), m0 = now.getUTCMonth() + 1;
  const fix = (s) => s.replace(/(\d{1,2})월\s*(\d{1,2})일(\s*\(?\s*)([월화수목금토일])(요일|\))/g, (all, m, d, sep, w, tail) => {
    m = +m; d = +d;
    if (m < 1 || m > 12 || d < 1 || d > 31) return all;
    const y = m < m0 - 2 ? y0 + 1 : y0; // 지난 달보다 한참 앞이면 내년
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) return all;
    const right = WD[dt.getUTCDay()];
    if (right === w) return all;
    fixes.push(`${m}월 ${d}일: ${w}→${right}`);
    return `${m}월 ${d}일${sep}${right}${tail}`;
  });
  const walk = (v) => (typeof v === 'string' ? fix(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, KEEP.has(k) ? x : walk(x)])) : v);
  return walk(obj);
}

// 오늘부터 3주 달력(한국 시각). 프롬프트에 넣어 AI가 요일 계산을 하지 않게 한다.
export function calendarText(nowMs = Date.now()) {
  const base = new Date(nowMs + 9 * 3600 * 1000);
  const dow = (base.getUTCDay() + 6) % 7; // 월=0
  const weeks = [[], [], [], []];
  for (let i = -dow; i < 28 - dow; i++) {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + i));
    weeks[Math.floor((i + dow) / 7)].push(`${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]})`);
  }
  const names = ['이번 주', '다음 주', '다다음 주', '그다음 주'];
  return `달력(한 주는 월요일 시작. "다음 주 수요일"은 아래 "다음 주" 줄에서 찾을 것, 요일은 반드시 이 표를 따를 것):\n${weeks.map((w, i) => `${names[i]}: ${w.join(' ')}`).join('\n')}`;
}

// 8) 상대 날짜("내일", "다음 주 수요일")를 코드가 달력으로 계산한다(AI 날짜 계산 실수 방지)
export function relDate(text, nowMs = Date.now()) {
  const base = new Date(nowMs + 9 * 3600 * 1000);
  const at = (k) => new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + k)).toISOString().slice(0, 10);
  const s = String(text || '');
  const m = s.match(/(이번|다음|다다음)\s*주\s*([월화수목금토일])요일/);
  if (m) {
    const dow = (base.getUTCDay() + 6) % 7, want = ('월화수목금토일').indexOf(m[2]);
    return at({ 이번: 0, 다음: 7, 다다음: 14 }[m[1]] + want - dow);
  }
  if (/모레/.test(s)) return at(2);
  if (/내일/.test(s)) return at(1);
  if (/오늘/.test(s)) return at(0);
  return null;
}
