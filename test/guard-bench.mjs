// 검사 장치가 실제 AI 답에서 얼마나 자주 작동하는지 재는 측정 (배포본 API 사용)
// 사용: node test/guard-bench.mjs [URL] > bench.json   (요청은 IP당 분당 40회 제한이라 천천히 돈다)
const URL = process.argv[2] || 'https://call-rehearsal.redberrybagel1.workers.dev';
const GOALS = [
  '다니는 치과 예약을 다음 주 수요일 오후 2시에서 그다음 주로 미루고 싶어요.',
  '택배가 배송 완료로 떴는데 문 앞에 없어요. 택배사에 전화해야 해요.',
  '카페 알바인데 오늘 열이 나서 오후 5시 출근을 못 할 것 같아요. 점장님께 말씀드려야 해요.',
  '욕실 천장에서 물이 떨어져요. 관리사무소에 전화해서 확인을 요청하려고요.',
  '휴대폰 요금에 안 쓰는 부가서비스가 붙어 있어요. 통신사에 해지 요청하고 싶어요.',
  '피부과 진료 예약을 새로 잡고 싶어요. 평일 저녁이 좋아요.',
  '주문한 운동화 사이즈가 작아서 교환하고 싶어요. 쇼핑몰 고객센터에 전화해야 해요.',
  '헬스장 회원권을 중간에 환불받고 싶어요.',
  '동사무소에 전입신고에 뭐가 필요한지 물어보고 싶어요.',
  '교수님 조교실에 과제 제출 기한 연장이 되는지 여쭤보려고요.',
  '미용실 예약을 토요일 오전으로 잡고 싶어요.',
  '집주인에게 보일러가 고장 났다고 연락해야 해요.',
  '은행에 카드를 잃어버려서 분실 신고를 하고 싶어요.',
  '동물병원에 강아지 예방접종 예약을 하고 싶어요.',
  '식당에 금요일 저녁 7시 4명 예약하고 싶어요.',
  '중고거래 판매자에게 물건 상태를 전화로 물어보고 싶어요.',
  '아르바이트 면접 시간을 다른 날로 바꿔 달라고 하고 싶어요.',
  '인터넷이 자꾸 끊겨서 통신사에 기사 방문을 요청하려고요.',
  '병원에 건강검진 결과를 언제 받을 수 있는지 물어보려고요.',
  '세탁소에 맡긴 코트를 언제 찾을 수 있는지 물어보려고요.',
];
const post = async (path, body) => {
  const t = Date.now();
  const r = await fetch(`${URL}/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { d: await r.json(), ms: Date.now() - t, ok: r.ok };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
for (const goal of GOALS) {
  const row = { goal };
  try {
    const p = await post('plan', { goal }); row.plan_ms = p.ms; row.plan_model = p.d.meta?.model;
    row.prefill_removed = p.d.checks?.prefill_removed?.length || 0; row.plan_date_fixes = (p.d.dateFixes || []).length;
    const s = await post('script', { goal, plan: p.d, answers: [] }); row.script_ms = s.ms;
    row.unverified = s.d.checks?.unverified || []; row.blanks = s.d.checks?.blanks?.length || 0; row.script_date_fixes = (s.d.dateFixes || []).length;
    const sc = (s.d.scenarios || [])[1] || {};
    const t = await post('turn', { goal, plan: p.d, answers: [], scenario: sc, mode: 'busy', history: [{ who: 'them', text: `네, ${s.d.org_name}입니다.` }], text: s.d.opening });
    row.turn_ms = t.ms; row.turn_model = t.d.meta?.model;
    row.ok = p.ok && s.ok && t.ok;
  } catch (e) { row.error = e.message; row.ok = false; }
  rows.push(row); console.error(rows.length, row.ok, row.plan_ms, row.script_ms, row.turn_ms, row.prefill_removed, row.unverified);
  await sleep(4000);
}
const med = (k) => { const v = rows.map((r) => r[k]).filter(Number.isFinite).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
const summary = {
  date: new Date().toISOString(), n: rows.length, ok: rows.filter((r) => r.ok).length,
  median_ms: { plan: med('plan_ms'), script: med('script_ms'), turn: med('turn_ms') },
  prefill_removed: { cases: rows.filter((r) => r.prefill_removed).length, items: sum((r) => r.prefill_removed || 0) },
  script_unverified: { cases: rows.filter((r) => (r.unverified || []).length).length, items: sum((r) => (r.unverified || []).length) },
  weekday_fixes: sum((r) => (r.plan_date_fixes || 0) + (r.script_date_fixes || 0)),
  blanks_left_for_user: sum((r) => r.blanks || 0),
};
console.log(JSON.stringify({ summary, rows }, null, 1));
