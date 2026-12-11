// 단계별 프롬프트와 응답 스키마 (Gemini responseSchema 형식)
const S = (description) => ({ type: 'STRING', description });
const B = (description) => ({ type: 'BOOLEAN', description });
const A = (items, description) => ({ type: 'ARRAY', items, description });
const O = (properties, required = Object.keys(properties)) => ({ type: 'OBJECT', properties, required });

export const PLAN_SCHEMA = O({
  is_phone_call: B('입력이 "누군가에게 전화를 걸어야 하는 일"이면 true. 잡담·질문·전화와 무관하면 false'),
  call_type: S('통화 종류 한 단어구. 예: 예약 변경, 분실 문의, 고장 신고, 결근 연락, 해지 요청'),
  counterpart: S('전화를 받는 쪽. 예: 다니는 치과 접수 데스크'),
  counterpart_kind: { type: 'STRING', enum: ['가게·식당', '병원·약국', '관공서·공공기관', '고객센터·회사', '집주인·관리사무소', '직장·알바', '학교·학원', '기타'] },
  purpose: S('이번 통화로 이루려는 것 한 문장(40자 이내, ~하기)'),
  info_needed: A(O({
    id: S('영문 소문자 짧은 id. 예: name, old_date'),
    label: S('칸 이름(10자 이내). 예: 예약자 이름'),
    question: S('사용자에게 묻는 질문(~인가요?)'),
    why: S('상대가 왜 이걸 물어보는지 한 문장'),
    value: S('사용자 입력에 이미 그 값이 나와 있으면 그 값(원문 그대로), 없으면 빈 문자열. 절대 지어내지 말 것'),
    required: B('이게 없으면 통화가 안 되면 true'),
    example: S('입력 예시'),
  }), '통화 전에 사용자가 알고 있어야 할 정보 3~6개. 상대가 물어볼 법한 순서대로'),
  prepare: A(S(''), '통화 전에 손에 들고 있을 것 2~4개(예: 예약 문자, 달력, 주문번호). 짧게'),
  goals: A(O({ id: S('g1, g2 ...'), text: S('통화가 끝날 때 이뤄야 할 것(25자 이내). 예: 새 예약 날짜·시간 확정') }), '통화의 성공 조건 2~4개. 말해야 할 것과 받아 내야 할 것'),
  likely_questions: A(S(''), '상대가 물어볼 법한 질문 3~5개'),
  best_time: S('전화하기 좋은 때 한 문장(예: 점심시간 12~2시는 피하기). 일반적인 상식 수준으로만'),
});

export const SCRIPT_SCHEMA = O({
  org_name: S('상대가 전화를 받을 때 말할 이름. 사용자가 알려 준 이름이 있으면 그대로, 없으면 실제 회사·브랜드 이름을 쓰지 말고 가상의 이름(예: 하늘치과, 택배사 고객센터)'),
  opening: S('첫마디: 인사 + 내 이름(알면) + 용건을 한 번에. 1~2문장'),
  main: S('핵심 요청을 구체적으로(날짜·번호 등 사용자 정보를 넣어서). 1~2문장'),
  qa: A(O({ they: S('상대가 할 법한 질문'), you: S('그때 할 대답(사용자 정보로 채움)') }), '예상 질문과 대답 3~5쌍'),
  branches: A(O({ situation: S('이런 말을 들으면(짧게)'), say: S('이렇게 말하기') }), '원하는 대로 안 될 때의 대처 3~4개(안 된다고 할 때, 담당자가 없을 때, 다시 전화하라고 할 때 등)'),
  confirm: S('끊기 전에 정해진 내용을 되묻는 한 문장. 예: "그럼 12월 18일 오후 3시로 바뀐 거 맞죠?"'),
  closing: S('끝인사 한 문장'),
  memo_fields: A(S(''), '통화 중 받아 적을 것 2~4개'),
  scenarios: A(O({
    id: { type: 'STRING', enum: ['smooth', 'blocked', 'curve'] },
    title: S('연습 상황 이름(12자 이내). 예: 원하는 시간이 꽉 찼어요'),
    setup: S('상대역만 아는 사실. 상대가 일관되게 연기할 수 있도록 구체적으로(가능한 대안 날짜·시간, 필요한 서류, 담당자 사정 등)'),
  }), '연습용 상황 정확히 3개: smooth(순조로움), blocked(원하는 대로 안 되고 대안을 제시함), curve(예상 못 한 질문이나 요구가 나옴)'),
});

export const TURN_SCHEMA = O({
  heard: S('사용자가 이번에 한 말. 음성이 있으면 들리는 그대로 받아 적고(고치지 말 것), 글이면 그대로'),
  unclear: B('음성이 비었거나 알아들을 수 없으면 true'),
  reply: S('전화 받는 사람으로서 할 다음 말. 실제 통화처럼 짧게 1~2문장(최대 60자). 존댓말. 이모지·괄호 지문 금지'),
  goals_done: A(S(''), '성공 조건 id(g1, g2 …) 중 지금까지 대화에서 이미 이뤄진 것 전부(누적). 예: ["g1"]. 하나도 없으면 빈 배열'),
  end_call: B('상대가 통화를 끝내는 말을 했으면 true(사용자가 끝인사를 했거나 볼일이 끝나 인사로 마무리할 때)'),
  hint: S('사용자가 이어서 할 만한 말 한 문장(대본 참고). 사용자의 성공 조건을 지키는 쪽으로(상대 제안에 무조건 따르라고 하지 말고 원하는 조건을 말하거나 조율하게). 끝났으면 빈 문자열'),
});

export const FEEDBACK_SCHEMA = O({
  goals: A(O({
    id: S('성공 조건 id'),
    done: B('대화에서 실제로 이뤄졌으면 true'),
    evidence: S('그 근거가 된 대화 한 줄을 글자 그대로 복사. 없으면 빈 문자열'),
    note: S('짧은 설명(30자 이내)'),
  }), '성공 조건마다 하나씩'),
  good: A(S(''), '잘한 점 2개. 실제로 한 말을 짚어서 구체적으로'),
  improve: A(O({
    quote: S('사용자가 실제로 한 말 그대로'),
    better: S('이렇게 말하면 더 좋은 문장'),
    why: S('이유 한 문장'),
  }), '고치면 좋은 말 1~3개. 없으면 빈 배열'),
  missed: A(S(''), '말하지 않아서 다시 전화해야 할 수도 있는 정보. 없으면 빈 배열'),
  agreed: S('이 연습 통화에서 정해진 결과 한 문장(예: 12월 18일 오후 3시로 변경). 정해진 게 없으면 빈 문자열'),
  next_try: S('다음 연습 때 하나만 신경 쓸 것 한 문장'),
  progress: S('지난 연습 기록이 있으면, 그때 짚은 점을 이번에 고쳤는지 대화 근거로 한 문장. 첫 연습이면 빈 문자열'),
  next_setup: O({
    ready: B('성공 조건을 다 채웠고 막힘이 적어 진짜 통화를 걸어도 되면 true'),
    scenario: { type: 'STRING', enum: ['smooth', 'blocked', 'curve'] },
    mode: { type: 'STRING', enum: ['kind', 'busy', 'tough'] },
    reason: S('ready=false면 왜 이 상황·성격으로 한 번 더 연습하면 좋은지, ready=true면 왜 이제 진짜로 걸어도 되는지만 한 문장(ready=true인데 더 연습하라고 쓰지 말 것). 고른 scenario·mode와 맞는 이유만 쓸 것'),
  }),
});

export const AFTER_SCHEMA = O({
  heard: S('사용자가 말한 통화 결과. 음성이면 받아 적은 그대로, 글이면 그대로'),
  outcome: { type: 'STRING', enum: ['해결됐어요', '일부만 됐어요', '안 됐어요', '다시 연락해야 해요'] },
  summary: S('통화 결과 한 문장'),
  confirmed: A(O({ label: S('항목'), value: S('값(원문 그대로. 다음 주 수요일처럼 상대 날짜면 뒤에 기준 시각으로 계산한 날짜를 괄호로, 예: 다음 주 수요일 오후 4시(12월 16일))') }), '확정된 사실(날짜·시간·금액·번호·담당자 등). 사용자 말에 없는 건 넣지 말 것'),
  todos: A(O({
    title: S('할 일(25자 이내, 동사로 끝)'),
    date: S('YYYY-MM-DD. 사용자 말에 날짜가 있을 때만, 상대 표현은 기준 시각으로 계산. 없으면 빈 문자열'),
    time: S('HH:MM 24시간. 없으면 빈 문자열'),
    evidence: S('근거가 된 사용자 말 그대로'),
  }), '이 통화 때문에 생긴 할 일·일정. 정해진 예약·방문 일정 자체도 하나로 넣기(예: 치과 진료 받기, 날짜·시간 포함)'),
  follow_up: S('결과 때문에 다시 걸어야 할 전화가 있으면 그 전화를 한 줄로(예: 내일 오전에 택배사에 다시 전화해 조사 결과 묻기). 사용자 말에 근거가 없으면 빈 문자열'),
});

const fmtAnswers = (answers) => (answers || []).filter((a) => a && a.value).map((a) => `- ${a.label}: ${a.value}`).join('\n') || '(입력 없음)';
const fmtGoals = (plan) => (plan.goals || []).map((g) => `- ${g.id}: ${g.text}`).join('\n');
const fmtHist = (history) => history.map((h) => `${h.who === 'me' ? '나(전화 건 사람)' : '상대'}: ${h.text}`).join('\n');

export function planPrompt(goal, now) {
  return `지금(한국 시각): ${now}
사용자가 해야 하는 전화: """${goal}"""

이 사람은 전화 통화를 부담스러워해요. 통화를 준비하도록 돕기 위해 아래를 정리하세요.
1. 통화 상대, 목적, 성공 조건을 정하세요.
2. 상대가 물어볼 정보(이름, 날짜, 주문번호, 주소 등)를 info_needed 로 뽑으세요. 사용자 입력에 이미 나와 있는 값은 value 에 그대로 넣고, 없는 값은 빈 문자열로 두세요. 값을 지어내면 안 돼요.
3. 개인정보는 꼭 필요한 것만 물으세요(주민등록번호·카드번호 전체·비밀번호는 묻지 말 것).
4. 모든 문장은 쉬운 한국어 ~해요 체.`;
}

export function scriptPrompt(goal, plan, answers, now) {
  return `지금(한국 시각): ${now}
해야 하는 전화: """${goal}"""
상대: ${plan.counterpart || ''} / 목적: ${plan.purpose || ''}
성공 조건:
${fmtGoals(plan)}
사용자가 알려 준 정보:
${fmtAnswers(answers)}

실제로 소리 내어 읽을 수 있는 통화 대본을 쓰세요.
- 사용자 정보는 대본에 그대로 넣으세요. 모르는 정보(날짜·번호·회사 이름 등)는 지어내지 말고 [예약자 이름]처럼 대괄호로 남기세요. 실제 회사·브랜드 이름을 짐작해 넣지 마세요.
- qa 의 대답(you)도 사용자가 준 정보로만 채우세요. 사용자가 말하지 않은 사실(병력·수술 이력·계좌·주소 등)은 지어내지 말고 [수술 이력]처럼 대괄호로 남기세요.
- 문장은 짧게, 한 번에 한 가지씩. 공손하지만 너무 길지 않은 실제 통화 말투(~요, ~습니다 섞어도 됨).
- 대처 문장은 원하는 걸 놓치지 않으면서 예의 있게.
- scenarios 는 상대역 AI가 연기할 숨은 사실이에요. 상대 쪽 사정(가능한 대안 시간 2개, 추가로 요구하는 것 등)을 구체적으로 정하세요. 사용자 정보와 모순되면 안 돼요.`;
}

const MODE_TXT = {
  kind: '친절하고 차분한 응대. 사용자가 머뭇거려도 기다려 주고, 필요한 걸 부드럽게 되묻는다.',
  busy: '바쁜 응대. 말이 짧고 빠르다. "네, 말씀하세요", "잠깐만요" 같은 말. 사용자가 용건을 길게 돌려 말하면 "그래서 어떤 거요?"라고 재촉한다. 무례하지는 않다.',
  tough: '깐깐한 응대. 규정과 확인 절차를 중시한다. 본인 확인 정보나 근거를 한두 번 더 묻고, 애매한 말은 그대로 넘어가지 않는다.',
};

export function turnPrompt({ goal, plan, answers, scenario, mode, history, text, hasAudio, turnNo, focus = '' }) {
  const first = history.length === 0 && !text && !hasAudio;
  return `[연습 통화 상대역 지시]
당신은 "${scenario.org_name || plan.counterpart || '상대'}"에서 전화를 받는 사람이에요. 사용자가 통화 연습을 하고 있어요.
응대 성격: ${MODE_TXT[mode]}
상대만 아는 사실(숨은 상황): ${scenario.setup || '특별한 사정 없음'}
사용자가 하려는 일: ${goal}
성공 조건(사용자 쪽):
${fmtGoals(plan)}
사용자가 미리 준비한 정보(사용자가 실제로 말하기 전에는 모르는 척):
${fmtAnswers(answers)}

규칙:
- 실제 전화처럼 짧게 말하세요. 한 번에 1~2문장. 묻는 건 한 번에 하나.
- 숨은 상황을 일관되게 지키세요. 사용자가 원하는 게 숨은 상황상 안 되면 대안을 제시하세요.
- 사용자가 말하지 않은 정보를 아는 척하지 마세요. 필요한 정보는 직접 물어보세요.
- 사용자가 끝인사를 하거나 볼일이 끝나면 짧게 인사하고 end_call=true.
- 연습이라는 걸 말하지 말고, 코칭하지 말고, 상대역만 하세요. 코칭은 hint 칸에만.
${focus ? `- 코치 메모(사용자 모르게): 지난 연습에서 사용자가 약했던 점은 "${String(focus).slice(0, 120)}"이에요. 상대역으로서 이 점을 다시 연습하게 되는 상황(예: 그 부분을 되묻거나 애매하게 답하기)을 한 번은 자연스럽게 만드세요.\n` : ''}- ${turnNo}번째 사용자 발화예요. 대화가 12번 넘게 오가면 자연스럽게 마무리하세요.
${first ? '- 지금은 전화를 막 받은 순간이에요. 받는 인사만 하세요(예: "네, OO입니다."). heard 는 빈 문자열.' : ''}

지금까지 대화:
${fmtHist(history) || '(없음)'}

${hasAudio ? '사용자의 이번 말은 첨부한 음성이에요. 먼저 들리는 그대로 heard 에 받아 적고, 그 말에 답하세요. 소리가 비었거나 알아들을 수 없으면 unclear=true, reply 는 "네? 잘 안 들려서요, 다시 한번 말씀해 주시겠어요?"' : first ? '' : `사용자의 이번 말: "${text}"`}`;
}

export function feedbackPrompt({ goal, plan, answers, scenario, history, stats, past = [] }) {
  return `사용자가 아래 통화를 연습했어요. 따뜻하지만 정확하게 평가하세요.
해야 하는 전화: ${goal}
연습 상황: ${scenario.title || ''} (${scenario.setup || ''})
성공 조건:
${fmtGoals(plan)}
사용자 정보:
${fmtAnswers(answers)}
측정값(코드로 잰 것): 사용자 발화 ${stats.turns ?? '?'}번, 평균 ${stats.avgChars ?? '?'}자, 상대 말이 끝나고 말을 시작하기까지 평균 ${stats.avgWait ?? '?'}초

지난 연습 기록(오래된 것부터):
${past.length ? past.map((p, i) => `${i + 1}회차 ${p.sc}/${p.mode}: 성공 조건 ${p.done}/${p.all}, 그때 짚은 점: ${p.next_try}`).join('\n') : '(이번이 첫 연습)'}

대화:
${fmtHist(history)}

규칙:
- goals 의 done 은 대화에 실제로 있을 때만 true, evidence 는 위 대화의 한 줄을 글자 그대로(앞의 "나:"/"상대:" 빼고) 복사.
- improve 의 quote 는 사용자가 실제로 한 말 그대로. 사소한 말투 지적보다 통화 목적에 영향을 준 것 위주로.
- 칭찬은 실제로 한 말을 근거로. 빈말 금지. 쉬운 ~해요 체.
- next_setup: 이번 결과를 보고 다음 연습을 직접 고르세요. 못 채운 성공 조건이나 머뭇거린 부분을 연습할 수 있는 상황(smooth/blocked/curve)과 성격(kind/busy/tough)을 고르고, 이번과 지난 연습에서 이미 해낸 조합은 피하세요(이번: ${['smooth', 'blocked', 'curve'].includes(scenario.id) ? scenario.id : '?'} / ${['kind', 'busy', 'tough'].includes(stats.mode) ? stats.mode : '?'}). 성공 조건을 모두 채웠고 이미 어려운 상황(blocked·curve)을 해냈다면 ready=true.`;
}

export function afterPrompt({ goal, plan, answers, note, hasAudio, now }) {
  return `기준 시각(한국): ${now}
사용자가 실제로 전화를 걸고 나서 결과를 말해 줬어요. 메모로 정리하세요.
원래 하려던 전화: ${goal}
성공 조건:
${fmtGoals(plan)}
${hasAudio ? '사용자 말은 첨부한 음성이에요. 먼저 들리는 그대로 heard 에 받아 적으세요.' : `사용자 말: """${note}"""`}

규칙: 사용자 말에 없는 사실은 넣지 마세요. 날짜는 기준 시각으로 계산해 YYYY-MM-DD. 쉬운 ~해요 체.`;
}
