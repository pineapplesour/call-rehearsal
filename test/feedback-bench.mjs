// 피드백 검사(근거 없는 '달성' 취소, '걸어도 돼요' 되돌림, 실제로 안 한 말 인용 삭제)가 실제 AI 답에서 몇 번 작동하는지 잰다.
// 일부러 어려운 연습: 첫마디만 하고 바로 끊는 통화(성공 조건을 거의 못 채움)를 배포본에 넣는다.
// 사용: node test/feedback-bench.mjs [URL] > test/feedback-bench-result.json
const URL = process.argv[2] || 'https://call-rehearsal.redberrybagel1.workers.dev';
const GOALS = [
  '다니는 치과 예약을 12월 16일 오후 2시에서 일주일쯤 뒤로 미루고 싶어요.',
  '택배가 배송 완료로 떴는데 문 앞에 없어요. 택배사에 전화해야 해요.',
  '카페 알바인데 오늘 열이 나서 오후 5시 출근을 못 할 것 같아요. 점장님께 말씀드려야 해요.',
  '욕실 천장에서 물이 떨어져요. 관리사무소에 전화해서 확인을 요청하려고요.',
  '휴대폰 요금에 안 쓰는 부가서비스가 붙어 있어요. 통신사에 해지 요청하고 싶어요.',
  '헬스장 회원권을 중간에 환불받고 싶어요.',
  '은행에 카드를 잃어버려서 분실 신고를 하고 싶어요.',
  '식당에 금요일 저녁 7시 4명 예약하고 싶어요.',
  '인터넷이 자꾸 끊겨서 통신사에 기사 방문을 요청하려고요.',
  '세탁소에 맡긴 코트를 언제 찾을 수 있는지 물어보려고요.',
];
const post = async (path, body) => { const r = await fetch(`${URL}/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return r.json(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
for (const goal of GOALS) {
  const row = { goal };
  try {
    const plan = await post('plan', { goal });
    const s = await post('script', { goal, plan, answers: [] });
    const sc = (s.scenarios || [])[1] || {};
    const history = [{ who: 'them', text: `네, ${s.org_name}입니다.` }];
    for (const say of [s.opening, '아 네, 알겠습니다. 그럼 나중에 다시 전화드릴게요. 감사합니다.']) {
      const t = await post('turn', { goal, plan, answers: [], scenario: sc, mode: 'tough', history, text: say });
      history.push({ who: 'me', text: say }, { who: 'them', text: t.reply });
    }
    const f = await post('feedback', { goal, plan, answers: [], scenario: sc, history, stats: { turns: 2, mode: 'tough' } });
    row.goals = f.goals?.length; row.done = f.goals?.filter((g) => g.done).length;
    row.downgraded = f.checks?.downgraded || 0; row.ready_overridden = !!f.checks?.ready_overridden; row.improve_dropped = f.checks?.improve_dropped || 0;
    row.ok = !!f.goals;
  } catch (e) { row.error = e.message; row.ok = false; }
  rows.push(row); console.error(rows.length, JSON.stringify(row));
  await sleep(4000);
}
const sum = (k) => rows.reduce((a, r) => a + (+r[k] || 0), 0);
const summary = { date: new Date().toISOString(), n: rows.length, ok: rows.filter((r) => r.ok).length,
  goals_total: sum('goals'), goals_done_after_check: sum('done'), downgraded: sum('downgraded'),
  downgraded_cases: rows.filter((r) => r.downgraded).length, ready_overridden: rows.filter((r) => r.ready_overridden).length, improve_dropped: sum('improve_dropped') };
console.log(JSON.stringify({ summary, rows }, null, 1));
