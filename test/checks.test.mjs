// AI 답 검사 장치(src/checks.js) 단위 시험: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPlan, checkScript, checkTurn, checkFeedback, checkAfter, detectEmergency, fixWeekdays, relDate } from '../src/checks.js';

const NOW = Date.UTC(2026, 11, 11, 0, 0); // 2026-12-11(금) 09:00 KST

test('계획: 입력에 없는 값을 AI가 채우면 지운다', () => {
  const goal = '택배가 안 왔어요. 운송장 번호는 5512-3381-0045예요';
  const p = checkPlan({ info_needed: [
    { id: 'tracking', label: '운송장 번호', value: '5512-3381-0045' },
    { id: 'name', label: '받는 사람', value: '김민수' },
  ], goals: [{ text: '분실 접수' }] }, goal);
  assert.equal(p.info_needed[0].value, '5512-3381-0045');
  assert.equal(p.info_needed[1].value, '');
  assert.deepEqual(p.checks.prefill_removed, [{ label: '받는 사람', value: '김민수' }]);
});

test('대본: 지어낸 회사 이름·지난 날짜·번호를 [확인 필요]로 바꾼다', () => {
  const goal = '택배가 배송 완료로 떴는데 문 앞에 없어요. 운송장 번호는 5512-3381-0045예요';
  const s = checkScript({
    org_name: '택배사 고객센터',
    opening: '안녕하세요, 대한통운 고객센터죠? 12월 4일부터 배송이 멈춰 있어서요.',
    main: '운송장 번호는 5512-3381-0045이고, 연락처는 010-2222-3333이에요.',
    qa: [], branches: [], confirm: '', closing: '', scenarios: [],
  }, [], goal, NOW);
  assert.match(s.opening, /\[확인 필요: 대한통운\]/);
  assert.match(s.opening, /\[확인 필요: 12월 4일\]/);
  assert.match(s.main, /5512-3381-0045이고/); // 입력에 있던 번호는 그대로
  assert.match(s.main, /\[확인 필요: 010-2222-3333\]/);
  assert.deepEqual(s.checks.unverified.sort(), ['010-2222-3333', '12월 4일', '대한통운'].sort());
});

test('대본: "다음 주"라고 했으면 계산한 앞날짜는 인정한다', () => {
  const s = checkScript({ opening: '', main: '12월 15일 화요일로 바꿀 수 있을까요?', qa: [], branches: [], confirm: '', closing: '', scenarios: [] },
    [{ label: '바꿀 시간', value: '다음 주 화요일 오후' }], '치과 예약을 다음 주로 미루고 싶어요', NOW);
  assert.equal(s.main, '12월 15일 화요일로 바꿀 수 있을까요?'); // 12-11(금) 기준 다음 주 화요일
  assert.deepEqual(s.checks.unverified, []);
});

test('날짜-요일 어긋남을 달력으로 바로잡는다', () => {
  const fixes = [];
  const out = fixWeekdays({ main: '12월 22일(수) 오후 3시', evidence: '12월 22일(수)' }, NOW, fixes);
  assert.equal(out.main, '12월 22일(화) 오후 3시');
  assert.equal(out.evidence, '12월 22일(수)'); // 사용자가 실제로 한 말 인용은 고치지 않음
  assert.deepEqual(fixes, ['12월 22일: 수→화']);
});

test('피드백: 근거 문장이 대화에 없으면 "해냈다"를 취소한다', () => {
  const plan = { goals: [{ id: 'g1', text: '새 예약 시간 확정' }, { id: 'g2', text: '이름 말하기' }] };
  const history = [{ who: 'them', text: '네, 바른치과입니다.' }, { who: 'me', text: '박형빈인데요, 예약을 미루고 싶어요.' }];
  const f = checkFeedback({ goals: [
    { id: 'g1', done: true, evidence: '23일 오후 3시로 잡아 드릴게요' },
    { id: 'g2', done: true, evidence: '박형빈인데요, 예약을 미루고 싶어요.' },
  ], improve: [{ quote: '하지 않은 말', better: 'x', why: 'y' }], next_setup: { ready: true, scenario: 'curve', mode: 'tough' } }, plan, history);
  assert.equal(f.goals[0].done, false);
  assert.equal(f.goals[1].done, true);
  assert.equal(f.checks.downgraded, 1);
  assert.equal(f.improve.length, 0);
  assert.equal(f.next_setup.ready, false); // 못 채운 조건이 있으면 "걸어도 된다"를 되돌림
  assert.equal(f.checks.ready_overridden, true);
});

test('통화 뒤 정리: 날짜 형식이 틀리면 비우고, 근거 없는 할 일을 표시한다', () => {
  const a = checkAfter({ todos: [
    { title: '치과 가기', date: '2026-12-23', time: '15:00', evidence: '23일 오후 3시로 바꿨어' },
    { title: '보험 서류 챙기기', date: '12/24', time: '3pm', evidence: '서류 가져오래' },
  ] }, '23일 오후 3시로 바꿨어');
  assert.equal(a.todos[0].grounded, true);
  assert.equal(a.todos[1].date, '');
  assert.equal(a.todos[1].time, '');
  assert.equal(a.todos[1].grounded, false);
});

test('긴급 상황은 AI 호출 전에 걸러 신고 번호를 안내한다', () => {
  assert.equal(detectEmergency('집에 불이 났어요 연기가 많이 나요').call, '119');
  assert.equal(detectEmergency('누가 쫓아와요').call, '112');
  assert.equal(detectEmergency('치과 예약을 미루고 싶어요'), null);
});

test('긴급 감지: "강도 높은 운동" 같은 말은 오탐하지 않는다', () => {
  assert.equal(detectEmergency('헬스장에 강도 높은 PT 수업 환불 문의 전화'), null);
  assert.equal(detectEmergency('집에 강도가 들었어요')?.call, '112');
});

test('상대 날짜: "다음 주 수요일"을 달력으로 계산하고 AI가 틀린 날짜를 고친다', () => {
  assert.equal(relDate('다음 주 수요일 오후 4시', NOW), '2026-12-16'); // 12-11(금) 기준
  assert.equal(relDate('이번 주 일요일', NOW), '2026-12-13');
  assert.equal(relDate('내일 오전', NOW), '2026-12-12');
  const a = checkAfter({ confirmed: [{ label: '새 예약 일시', value: '다음 주 수요일 오후 4시(2026-12-23)' }],
    todos: [{ title: '치과 진료 받기', date: '2026-12-23', time: '16:00', evidence: '다음 주 수요일 오후 4시로 바꿨어요' }] },
    '다음 주 수요일 오후 4시로 바꿨어요', NOW);
  assert.equal(a.todos[0].date, '2026-12-16');
  assert.equal(a.confirmed[0].value, '다음 주 수요일 오후 4시(12월 16일)');
  assert.equal(a.checks.rel_date_fixed.length, 1);
});

test('통화 뒤 정리: 옮기려던 원래 날짜로 다시 잡히면 표시한다', () => {
  const goal = '치과 예약을 12월 16일 수요일 오후 2시에서 일주일쯤 뒤로 미루고 싶어요';
  const a = checkAfter({ todos: [
    { title: '치과 진료 받기', date: '2026-12-16', time: '16:00', evidence: '' },
    { title: '치과 진료 받기', date: '2026-12-23', time: '16:00', evidence: '' },
  ] }, '', NOW, goal);
  assert.equal(a.todos[0].same_as_before, true);
  assert.equal(a.todos[1].same_as_before, false);
});

test('대본: 사용자가 말한 날짜와 다른 날짜를 AI가 쓰면 [확인 필요]', () => {
  const goal = '치과 예약을 12월 16일 수요일 오후 2시에서 일주일쯤 뒤로 미루고 싶어요';
  const s = checkScript({ org_name: '하늘치과', opening: '', main: '12월 29일 화요일로 바꾸고 싶어요.', confirm: '12월 22일 화요일 오후 3시로 변경된 거 맞죠?', closing: '', qa: [], branches: [], scenarios: [] },
    [{ label: '희망 날짜', value: '12월 22일 화요일 오후 3시' }], goal, NOW);
  assert.match(s.main, /\[확인 필요: 12월 29일\]/);
  assert.doesNotMatch(s.confirm, /확인 필요/);
});

test('통화 뒤 정리: 주말 날짜 할 일을 표시한다', () => {
  const a = checkAfter({ todos: [{ title: '치과에 다시 전화하기', date: '2026-12-13', time: '', evidence: '' }] }, '', NOW, '');
  assert.equal(a.todos[0].weekend, true);
});

test('대본: 바르게 계산한 상대 날짜는 그대로 두고, 생년월일·주소 같은 지어낸 값은 [확인 필요]', () => {
  const goal = '인터넷 설치 날짜를 다음 주 화요일로 바꾸고 싶어요. 이름은 박형빈이에요';
  const s = checkScript({ org_name: '통신사 고객센터', opening: '', main: '12월 15일 화요일로 바꿔 주세요. 생년월일은 85년 5월 12일이고 주소는 서울시 마포구 백범로 123이에요.', confirm: '', closing: '', qa: [], branches: [], scenarios: [] }, [], goal, NOW);
  assert.match(s.main, /12월 15일 화요일로/);
  assert.doesNotMatch(s.main, /확인 필요: 12월 15일/);
  assert.match(s.main, /\[확인 필요: 85년 5월 12일\]/);
  assert.match(s.main, /\[확인 필요: 백범로 123\]/);
});

test('대본: "일주일쯤 뒤로"면 원래 날짜 + 7일 언저리는 인정', () => {
  const goal = '치과 예약을 12월 16일 수요일 오후 2시에서 일주일쯤 뒤로 미루고 싶어요';
  const s = checkScript({ org_name: '하늘치과', opening: '', main: '12월 23일 수요일로 바꾸고 싶어요.', confirm: '12월 30일로 맞죠?', closing: '', qa: [], branches: [], scenarios: [] }, [], goal, NOW);
  assert.doesNotMatch(s.main, /확인 필요/);
  assert.match(s.confirm, /\[확인 필요: 12월 30일\]/);
});

test('피드백: 내 요청 문장만으로는 "취소 완료"를 인정하지 않는다', () => {
  const plan = { goals: [{ id: 'g1', text: '기존 토요일 일정 취소' }] };
  const history = [{ who: 'them', text: '네, 헬스장입니다.' }, { who: 'me', text: '토요일 PT 일정 취소하고 싶어서요.' }, { who: 'them', text: '성함이 어떻게 되세요?' }];
  const f = checkFeedback({ goals: [{ id: 'g1', done: true, evidence: '토요일 PT 일정 취소하고 싶어서요.' }] }, plan, history);
  assert.equal(f.goals[0].done, false);
  const ok = checkFeedback({ goals: [{ id: 'g1', done: true, evidence: '토요일 PT 일정 취소하고 싶어서요.' }] }, plan, [...history.slice(0, 2), { who: 'them', text: '네, 토요일 일정 취소해 드렸어요.' }]);
  assert.equal(ok.goals[0].done, true);
});

test('대본: 사용자 정보가 글자 그대로가 아니어도 들어갔으면 used=true', () => {
  const s = checkScript({ org_name: '집주인', opening: '', main: '온수가 안 나오고 보일러에 E-12 오류가 떠요.', confirm: '', closing: '', qa: [], branches: [], scenarios: [] },
    [{ label: '고장 증상', value: '온수 안 나옴, E-12' }], '보일러 고장', NOW);
  assert.equal(s.checks.used[0].used, true);
});

test('피드백: 근거가 조건과 관련 없으면(주의사항 조건에 날짜 되묻기) 달성을 취소하고, 상대가 받아들인 말을 근거로 보여 준다', () => {
  const plan = { goals: [{ id: 'g1', text: '기존 예약 취소 확인' }, { id: 'g2', text: '변경 후 주의사항 확인' }] };
  const history = [
    { who: 'them', text: '네, 밝은치과입니다.' },
    { who: 'me', text: '16일 예약을 일주일 뒤로 미루고 싶어요.' },
    { who: 'them', text: '네, 22일 화요일 오전 11시로 변경해 드렸습니다.' },
    { who: 'them', text: '바뀐 날짜랑 시간 한번만 다시 말씀해 주시겠어요?' },
  ];
  const f = checkFeedback({ goals: [
    { id: 'g1', done: true, evidence: '16일 예약을 일주일 뒤로 미루고 싶어요.' },
    { id: 'g2', done: true, evidence: '바뀐 날짜랑 시간 한번만 다시 말씀해 주시겠어요?' },
  ] }, plan, history);
  assert.equal(f.goals[0].done, true);
  assert.equal(f.goals[0].evidence, '네, 22일 화요일 오전 11시로 변경해 드렸습니다.');
  assert.equal(f.goals[1].done, false);
  assert.match(f.goals[1].note, /관련이 없어/);
});

test('피드백: 상대가 "네"만 하고 되물으면 받아들인 것으로 보지 않는다', () => {
  const plan = { goals: [{ id: 'g1', text: '환불 접수' }] };
  const history = [{ who: 'me', text: '지난주 산 신발 환불하고 싶어요.' }, { who: 'them', text: '네, 주문번호가 어떻게 되세요?' }];
  const f = checkFeedback({ goals: [{ id: 'g1', done: true, evidence: '지난주 산 신발 환불하고 싶어요.' }] }, plan, history);
  assert.equal(f.goals[0].done, false);
});

test('대본: 입력에 없던 병원 이름(밝은안과)은 [확인 필요]로 바꾼다', () => {
  const s = checkScript({ org_name: '밝은안과', opening: '안녕하세요, 밝은안과죠? 예약 때문에 전화드렸어요.', main: '', confirm: '', closing: '', qa: [], branches: [], scenarios: [] }, [], '안과 검진 예약하고 싶어요', NOW);
  assert.match(s.opening, /\[확인 필요: 밝은안과\]/);
});

test('계획: 사용자가 말한 "다음 주 금요일 오후"를 날짜로 풀어 쓴 값은 지우지 않는다', () => {
  const goal = '치과 예약을 다음 주 금요일 오후로 잡고 싶어요';
  const want = relDate('다음 주 금요일', NOW); const md = `${+want.slice(5, 7)}월 ${+want.slice(8)}일`;
  const p = checkPlan({ info_needed: [{ id: 'when', label: '희망 일시', value: `${md} 금요일 오후` }, { id: 'name', label: '이름', value: '김민수' }], goals: [] }, goal, NOW);
  assert.equal(p.info_needed[0].value, `${md} 금요일 오후`);
  assert.equal(p.info_needed[1].value, '');
});

test('피드백: "변경해 드릴게요. 성함 맞으시죠?"처럼 뒤에 확인 질문이 붙어도 수락으로 본다', () => {
  const plan = { goals: [{ id: 'g1', text: '원래 예약을 취소하기' }, { id: 'g2', text: '원하는 날짜로 새 예약 확정하기' }] };
  const history = [
    { who: 'me', text: '16일 예약을 일주일 뒤로 미루고 싶어요.' },
    { who: 'me', text: '네 그 시간으로 해 주세요.' },
    { who: 'them', text: '네, 그럼 12월 23일 수요일 오후 4시로 변경해 드릴게요. 성함 박형빈 님 맞으시죠?' },
  ];
  const f = checkFeedback({ goals: [
    { id: 'g1', done: true, evidence: '16일 예약을 일주일 뒤로 미루고 싶어요.' },
    { id: 'g2', done: true, evidence: '네 그 시간으로 해 주세요.' },
  ] }, plan, history);
  assert.equal(f.goals[0].done, true);
  assert.equal(f.goals[1].done, true);
  assert.match(f.goals[1].evidence, /변경해 드릴게요/);
});

test('피드백: "아직 확정 안 됐습니다…가능해요"처럼 제안만 한 상대 말은 수락이 아니다', () => {
  const plan = { goals: [{ id: 'g1', text: '기존 예약 취소하기' }] };
  const history = [
    { who: 'me', text: '22일로 바꿀 수 있을까요?' },
    { who: 'them', text: '아직 확정 안 됐습니다. 22일은 안 되고, 23일 수요일은 오전 10시나 오후 4시 반만 가능해요.' },
  ];
  const f = checkFeedback({ goals: [{ id: 'g1', done: true, evidence: '아직 확정 안 됐습니다. 22일은 안 되고, 23일 수요일은 오전 10시나 오후 4시 반만 가능해요.' }] }, plan, history);
  assert.equal(f.goals[0].done, false);
});

test('긴급: "불이 난 것 같아요", "연기가 나고"도 119로 안내하고, "불이 나게 바빠요"·"강도 높은 운동"은 아님', () => {
  assert.equal(detectEmergency('윗집에서 연기가 나고 불이 난 것 같아요').call, '119');
  assert.equal(detectEmergency('복도에서 타는 냄새가 나요').call, '119');
  assert.equal(detectEmergency('강도 높은 운동 PT 예약 바꾸기'), null);
});

test('통화 중: 상대가 받아들이기 전에는 "환불 접수" 조건을 켜지 않고, "가능 여부 확인"은 답만 들으면 켠다', () => {
  const plan = { goals: [{ id: 'g1', text: '환불 접수하기' }, { id: 'g2', text: '환불 가능 여부 확인' }] };
  const t1 = checkTurn({ reply: '네, 주문번호가 어떻게 되세요?', goals_done: ['g1'] }, plan, '환불 받고 싶어서 전화드렸어요');
  assert.deepEqual(t1.goals_done, []);
  const t2 = checkTurn({ reply: '네, 환불 가능해요. 지금 접수해 드릴게요.', goals_done: ['g1', 'g2'] }, plan, '12345예요');
  assert.deepEqual(t2.goals_done, ['g1', 'g2']);
});
