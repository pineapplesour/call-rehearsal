// AI 응답을 코드로 검사·보정하는 장치들. AI가 지어낸 값·근거 없는 판정을 걸러 낸다.

// 글자 비교용 정규화: 공백·문장부호를 지우고 비교
export const norm = (s) => (s || '').normalize('NFKC').replace(/[\s.,!?~"'“”‘’()（）\[\]:;·…\-]/g, '');

// 1) 긴급 상황은 연습 대신 바로 신고 안내
const EMERGENCY = [
  { re: /(불이\s*났|화재|연기가\s*(많|자욱)|가스\s*(냄새|샌)|쓰러졌|의식이?\s*없|숨을?\s*(안|못)\s*쉬|피가\s*많이|심장이?\s*멎)/, call: '119', label: '화재·구급(119)' },
  { re: /(강도|폭행|맞고\s*있|납치|스토킹|칼을\s*들|누가\s*쫓아|침입|위협(하|을))/, call: '112', label: '경찰(112)' },
  { re: /(죽고\s*싶|자살|목숨을\s*끊|살기\s*싫)/, call: '109', label: '자살예방 상담(109)' },
];
export function detectEmergency(text) {
  for (const e of EMERGENCY) if (e.re.test(text)) return { call: e.call, label: e.label, message: `연습할 때가 아니에요. 지금 바로 ${e.label}에 전화하세요. 말이 잘 안 나와도 괜찮아요, 상담원이 하나씩 물어봐 줘요.` };
  return null;
}

// 2) 계획: 사용자 입력에 없는 값을 AI가 미리 채웠으면 지운다(지어낸 값 방지)
export function checkPlan(p, goal) {
  const g = norm(goal);
  const removed = [];
  const info = (p.info_needed || []).slice(0, 6).map((it, i) => {
    let value = (it.value || '').trim();
    if (value) {
      // 값의 핵심 글자(숫자·한글 덩어리)가 입력에 있어야 인정
      const toks = value.match(/[0-9]+|[가-힣A-Za-z]{2,}/g) || [];
      const ok = toks.length > 0 && toks.every((t) => g.includes(norm(t)));
      if (!ok) { removed.push({ label: it.label, value }); value = ''; }
    }
    return { ...it, id: (it.id || 'f' + i).replace(/[^a-z0-9_]/gi, '').slice(0, 30) || 'f' + i, value };
  });
  const goals = (p.goals || []).slice(0, 4).map((x, i) => ({ id: 'g' + (i + 1), text: x.text }));
  return { ...p, info_needed: info, goals, checks: { prefill_removed: removed } };
}

// 3) 대본: 채우지 못한 칸([...])과 사용자 정보가 대본에 들어갔는지 표시
export function checkScript(s, answers) {
  const all = [s.opening, s.main, s.confirm, s.closing, ...(s.qa || []).map((q) => q.you), ...(s.branches || []).map((b) => b.say)].join('\n');
  const blanks = [...new Set((all.match(/\[[^\]]{1,20}\]/g) || []))];
  const used = (answers || []).filter((a) => a.value).map((a) => ({ label: a.label, used: norm(all).includes(norm(a.value).slice(0, 12)) }));
  const ids = ['smooth', 'blocked', 'curve'];
  const sc = ids.map((id, i) => (s.scenarios || []).find((x) => x.id === id) || (s.scenarios || [])[i]).filter(Boolean).map((x, i) => ({ ...x, id: ids[i] }));
  return { ...s, scenarios: sc, checks: { blanks, used } };
}

// 4) 리허설 한 턴: 성공 조건 id 정리, 답이 너무 길면 자름
export function checkTurn(t, plan, text) {
  const ids = new Set((plan.goals || []).map((g) => g.id));
  let reply = (t.reply || '').replace(/\([^)]*\)/g, '').replace(/[*_#]/g, '').trim();
  if (reply.length > 120) reply = reply.slice(0, 120).replace(/[^.?!요다]*$/, '');
  return { ...t, heard: text || t.heard || '', reply, goals_done: [...new Set((t.goals_done || []).filter((g) => ids.has(g)))] };
}

// 5) 피드백: 근거 문장이 실제 대화에 있는지 확인. 없으면 '달성'을 인정하지 않는다
export function checkFeedback(f, plan, history) {
  const lines = history.map((h) => norm(h.text));
  const mine = history.filter((h) => h.who === 'me').map((h) => norm(h.text));
  const found = (q, pool) => { const n = norm(q); return n.length >= 2 && pool.some((l) => l.includes(n) || (n.length > 12 && l.includes(n.slice(0, 12)))); };
  const byId = Object.fromEntries((f.goals || []).map((g) => [g.id, g]));
  let downgraded = 0;
  const goals = (plan.goals || []).map((pg) => {
    const g = byId[pg.id] || { id: pg.id, done: false, evidence: '', note: '' };
    const verified = !!g.evidence && found(g.evidence, lines);
    let done = !!g.done;
    if (done && !verified) { done = false; downgraded++; }
    return { id: pg.id, text: pg.text, done, evidence: verified ? g.evidence : '', note: g.note || '' };
  });
  const improve = (f.improve || []).filter((x) => found(x.quote, mine)).slice(0, 3);
  return { ...f, goals, improve, checks: { downgraded, improve_dropped: (f.improve || []).length - improve.length } };
}

// 6) 통화 뒤 정리: 날짜 형식 검사, 근거 없는 할 일 표시
export function checkAfter(a, note) {
  const src = norm(note || a.heard || '');
  const todos = (a.todos || []).map((t) => ({
    ...t,
    date: /^\d{4}-\d{2}-\d{2}$/.test(t.date || '') ? t.date : '',
    time: /^\d{2}:\d{2}$/.test(t.time || '') ? t.time : '',
    grounded: !t.evidence || src.includes(norm(t.evidence).slice(0, 10)),
  }));
  return { ...a, todos };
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
  const out = [];
  for (let i = 0; i < 21; i++) {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + i));
    out.push(`${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]})`);
  }
  return `달력(오늘부터 3주, 요일은 반드시 이 표를 따를 것): ${out.join(' ')}`;
}
