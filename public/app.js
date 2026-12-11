// 통화 리허설 화면 로직. 서버는 아무것도 저장하지 않고, 기록은 이 기기(localStorage)에만 남는다.
const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const marks = (s) => esc(s).replace(/\[([^\]]{1,20})\]/g, '<span class="blank">[$1]</span>');

// 예시 날짜는 오늘 기준으로 만든다(요일이 틀리지 않게)
const soon = (() => { const d = new Date(); d.setDate(d.getDate() + 5); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`; })();
const SAMPLES = [
  { icon: '🦷', label: '치과 예약 미루기', goal: `다니는 치과 예약을 ${soon} 오후 2시에서 일주일쯤 뒤로 미루고 싶어요. 제 이름은 박형빈이에요.` },
  { icon: '📦', label: '택배 분실 문의', goal: '택배가 배송 완료로 떴는데 문 앞에 없어요. 운송장 번호는 5512-3381-0045이고 어제 저녁 7시에 완료로 떴어요. 택배사 고객센터에 전화해야 해요.' },
  { icon: '🧋', label: '알바 결근 연락', goal: '카페 알바인데 오늘 열이 38도라서 오후 5시 출근을 못 할 것 같아요. 점장님께 전화로 말씀드려야 해요.' },
  { icon: '💧', label: '관리사무소 누수 신고', goal: '욕실 천장에서 물이 떨어져요. 윗집 문제 같아요. 101동 1203호에 살고 관리사무소에 전화해서 확인을 요청하려고요.' },
  { icon: '📱', label: '요금제 해지', goal: '안 쓰는 OTT 부가서비스가 휴대폰 요금에 매달 9,900원씩 나가고 있어요. 통신사 고객센터에 전화해서 해지하고, 지난달 요금 환불이 되는지도 물어보고 싶어요.' },
];
const MODES = [
  { id: 'kind', icon: '🙂', title: '친절한 상대', desc: '천천히 기다려 주고 부드럽게 되물어요' },
  { id: 'busy', icon: '⏱️', title: '바쁜 상대', desc: '말이 짧고 빨라요. 용건을 바로 말해야 해요' },
  { id: 'tough', icon: '🧐', title: '깐깐한 상대', desc: '본인 확인과 근거를 한 번 더 물어요' },
];
const SC_ICON = { smooth: '🟢', blocked: '🟠', curve: '🔀' };
const SC_DESC = { smooth: '원하는 대로 잘 풀리는 통화', blocked: '원하는 대로 안 되고 대안을 받는 통화', curve: '예상 못 한 질문이 나오는 통화' };

let S = loadCur() || null; // 현재 진행 중인 통화 준비
function newSession(goal) { return { id: 'c' + Date.now().toString(36), created: Date.now(), goal, plan: null, answers: [], script: null, practices: [], after: null }; }
function loadCur() { try { return JSON.parse(sessionStorage.getItem('cr.cur') || 'null'); } catch { return null; } }
function saveCur() { if (S) { sessionStorage.setItem('cr.cur', JSON.stringify(S)); saveRecord(S); } }
function records() { try { return JSON.parse(localStorage.getItem('cr.records') || '[]'); } catch { return []; } }
function saveRecord(s) {
  if (!s.plan || s.plan.emergency) return;
  const all = records().filter((r) => r.id !== s.id);
  const slim = { ...s, practices: s.practices.map((p) => ({ ...p, audio: undefined })) };
  all.unshift(slim);
  try { localStorage.setItem('cr.records', JSON.stringify(all.slice(0, 30))); } catch {}
}

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms);
}

async function api(path, body) {
  const r = await fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({ error: '서버 응답을 읽지 못했어요' }));
  if (!r.ok || d.error) throw new Error(d.error || '잠시 후 다시 해 주세요');
  return d;
}

function progress(n) { return `<div class="progress">${[1, 2, 3, 4, 5].map((i) => `<span class="${i <= n ? 'on' : ''}"></span>`).join('')}</div>`; }
function cta(html) { return `<div class="cta"><div>${html}</div></div>`; }
function top() { window.scrollTo(0, 0); }

function loading(title, steps) {
  view.innerHTML = `<section class="sec loading"><div class="spinner"></div><h2>${esc(title)}</h2><ul class="steps">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></section>`;
  top();
  const lis = [...view.querySelectorAll('.steps li')]; let i = 0;
  const tick = () => { lis.forEach((li, k) => { li.className = k < i ? 'done' : k === i ? 'on' : ''; }); };
  tick();
  const h = setInterval(() => { if (i < lis.length - 1) { i++; tick(); } }, 2200);
  return () => clearInterval(h);
}
function failView(msg, retry, back) {
  view.innerHTML = `<section class="sec"><p class="eyebrow">잠깐 문제가 생겼어요</p><h2>${esc(msg)}</h2><p class="muted" style="margin-top:8px">AI 서버가 붐비면 이럴 때가 있어요. 다시 시도하면 대부분 바로 돼요.</p>
  <div class="stack" style="margin-top:20px"><button class="btn" id="retry">다시 시도</button><button class="btn ghost" id="back">돌아가기</button></div></section>`;
  $('#retry').onclick = retry; $('#back').onclick = back;
}

/* ---------------- 1. 첫 화면 ---------------- */
function home(prefill = '') {
  view.innerHTML = `
  <section class="sec">
    <p class="eyebrow">전화가 부담스러운 사람을 위한 AI 에이전트</p>
    <h1 class="hero">해야 할 전화,<br>AI랑 한 번 미리 해 봐요</h1>
    <p class="muted">어떤 전화를 해야 하는지 적으면, 필요한 정보를 묻고 대본을 만든 뒤 AI 상대역과 목소리로 연습할 수 있어요. 끝나면 무엇을 빠뜨렸는지 알려 줘요.</p>
    <h3>어떤 전화를 해야 하나요?</h3>
    <textarea id="goal" maxlength="600" placeholder="예) 다니는 치과 예약을 다음 주로 미루고 싶어요">${esc(prefill)}</textarea>
    <div class="chips">${SAMPLES.map((s, i) => `<button class="chip" data-s="${i}">${s.icon} ${esc(s.label)}</button>`).join('')}</div>
  </section>
  <section class="sec">
    <h2>이렇게 도와줘요</h2>
    <div class="how">
      <div><i>📝</i><div><b>필요한 것 묻기</b><p>상대가 물어볼 정보(이름, 날짜, 번호)를 미리 짚어 줘요. 입력에 없는 값은 지어내지 않아요.</p></div></div>
      <div><i>📄</i><div><b>대본과 대처 문장</b><p>첫마디부터 끝인사까지, 원하는 대로 안 될 때 할 말까지 만들어요.</p></div></div>
      <div><i>📞</i><div><b>AI 상대역과 음성 연습</b><p>상대는 숨은 사정(자리가 없음, 서류가 더 필요함 등)을 갖고 진짜처럼 받아요. 친절·바쁨·깐깐함 중에 골라요.</p></div></div>
      <div><i>✅</i><div><b>근거 있는 피드백</b><p>성공 조건을 실제로 말했는지 대화 문장으로 확인하고, 고칠 말을 짚어 줘요.</p></div></div>
      <div><i>🗓️</i><div><b>진짜 통화 뒤 정리</b><p>결과를 말하면 확정된 내용과 할 일을 정리하고 달력(.ics)에 넣어 줘요.</p></div></div>
    </div>
  </section>
  <p class="foot">음성과 대화는 연습하는 동안만 AI에 보내고 서버에 저장하지 않아요.<br>기록은 이 기기에만 남아요. 급한 상황은 연습 말고 바로 112·119에 전화하세요.</p>
  ${cta(`<button class="btn" id="go">통화 준비 시작</button>`)}`;
  top();
  view.querySelectorAll('.chip').forEach((b) => (b.onclick = () => { $('#goal').value = SAMPLES[b.dataset.s].goal; $('#goal').focus(); }));
  $('#go').onclick = () => {
    const goal = $('#goal').value.trim();
    if (goal.length < 4) { toast('어떤 전화인지 조금 더 적어 주세요'); return; }
    S = newSession(goal); makePlan();
  };
}

/* ---------------- 2. 계획: 필요한 정보 묻기 ---------------- */
async function makePlan() {
  const stop = loading('통화를 준비하고 있어요', ['통화 상대와 목적 파악', '상대가 물어볼 정보 고르기', '성공 조건 정하기']);
  try {
    const plan = await api('plan', { goal: S.goal });
    stop();
    S.plan = plan;
    if (plan.emergency) return emergencyView(plan.emergency);
    if (plan.is_phone_call === false) return notCallView();
    S.answers = plan.info_needed.map((i) => ({ id: i.id, label: i.label, value: i.value || '' }));
    saveCur(); planView();
  } catch (e) { stop(); failView(e.message, makePlan, () => home(S.goal)); }
}
function emergencyView(em) {
  view.innerHTML = `<section class="sec"><p class="eyebrow" style="color:var(--red)">연습할 때가 아니에요</p><h1 class="hero">지금 바로 ${esc(em.call)}에 전화하세요</h1><p class="muted">${esc(em.message)}</p>
  <div class="stack" style="margin-top:22px"><a class="btn red" href="tel:${esc(em.call)}">${esc(em.label)} 전화 걸기</a><button class="btn ghost" id="back">처음으로</button></div></section>`;
  $('#back').onclick = () => home();
}
function notCallView() {
  view.innerHTML = `<section class="sec"><p class="eyebrow">전화와 관련된 일만 도와줄 수 있어요</p><h2>누구에게 무슨 일로 전화해야 하는지 적어 주세요</h2><p class="muted" style="margin-top:8px">예) "헬스장 회원권을 한 달 정지하고 싶어서 헬스장에 전화해야 해요"</p>
  <div class="stack" style="margin-top:20px"><button class="btn" id="back">다시 적기</button></div></section>`;
  $('#back').onclick = () => home(S.goal);
}
function planView() {
  const p = S.plan;
  const removed = p.checks?.prefill_removed || [];
  view.innerHTML = `
  <section class="sec">
    ${progress(1)}
    <p class="eyebrow">${esc(p.call_type)} · ${esc(p.counterpart_kind)}</p>
    <h1 class="hero">${esc(p.counterpart)}에<br>전화하는 거죠?</h1>
    <p class="muted">목적: ${esc(p.purpose)}</p>
    <h3>통화가 끝날 때 이것만 이루면 돼요</h3>
    ${p.goals.map((g, i) => `<div class="goal"><span class="dot">${i + 1}</span><div>${esc(g.text)}</div></div>`).join('')}
  </section>
  <section class="sec">
    <h2>상대가 물어볼 거예요</h2>
    <p class="muted">미리 채워 두면 대본에 들어가요. 모르면 비워 두세요. 대본에 빈칸으로 남겨 둘게요.</p>
    ${removed.length ? `<div class="notice blue">AI가 입력에 없던 값을 채우려 해서 지웠어요: ${removed.map((r) => `${esc(r.label)}(${esc(r.value)})`).join(', ')}</div>` : ''}
    <div id="fields">${p.info_needed.map((it, i) => `
      <div class="field"><label for="f${i}">${esc(it.label)}${it.required ? '<span class="req">필수</span>' : ''}</label>
      <p class="why">${esc(it.question)} · ${esc(it.why)}</p>
      <input type="text" id="f${i}" data-i="${i}" value="${esc(S.answers[i]?.value || '')}" placeholder="예) ${esc(it.example)}" maxlength="200"></div>`).join('')}
    </div>
  </section>
  <section class="sec">
    <h2>전화 걸기 전에 준비해요</h2>
    <ul class="list">${(p.prepare || []).map((x) => `<li>${esc(x)}</li>`).join('')}<li>${esc(p.best_time)}</li></ul>
  </section>
  ${cta(`<button class="btn" id="go">대본 만들기</button>`)}`;
  top();
  view.querySelectorAll('#fields input').forEach((inp) => (inp.oninput = () => { S.answers[inp.dataset.i].value = inp.value; }));
  $('#go').onclick = () => {
    const miss = p.info_needed.filter((it, i) => it.required && !S.answers[i].value.trim());
    if (miss.length && !$('#go').dataset.warned) { $('#go').dataset.warned = 1; toast(`필수 정보 ${miss.length}개가 비었어요. 그대로 가면 대본에 빈칸으로 남아요`, 3200); return; }
    saveCur(); makeScript();
  };
}

/* ---------------- 3. 대본 ---------------- */
async function makeScript() {
  const stop = loading('대본을 쓰고 있어요', ['첫마디와 핵심 요청', '예상 질문과 대답', '안 될 때 할 말', '연습 상황 3가지 만들기']);
  try {
    const sc = await api('script', { goal: S.goal, plan: S.plan, answers: S.answers });
    stop(); S.script = sc; saveCur(); scriptView();
  } catch (e) { stop(); failView(e.message, makeScript, planView); }
}
function scriptView() {
  const s = S.script; const blanks = s.checks?.blanks || [];
  const pick = { sc: S.lastSc || 'blocked', mode: S.lastMode || 'kind' };
  view.innerHTML = `
  <section class="sec">
    ${progress(2)}
    <p class="eyebrow">소리 내어 읽어 보세요</p>
    <h1 class="hero">이렇게 말하면 돼요</h1>
    ${s.checks?.unverified?.length ? `<div class="notice">입력에 없던 내용 ${s.checks.unverified.length}개(${s.checks.unverified.map(esc).join(', ')})를 AI가 대본에 넣어서 [확인 필요]로 바꿨어요. 맞는 값으로 고쳐 말하세요.</div>` : ''}
    ${blanks.length ? `<div class="notice">빈칸 ${blanks.length}개(${blanks.map(esc).join(', ')})는 모르는 정보라 비워 뒀어요. <button class="chip" id="fill" style="margin-left:4px">정보 채우기</button></div>` : ''}
    <div class="script">
      <div class="line them"><div class="who">상대</div><p>네, ${esc(s.org_name)}입니다.</p></div>
      <div class="line me"><div class="who">첫마디</div><p>${marks(s.opening)}</p></div>
      <div class="line me"><div class="who">용건</div><p>${marks(s.main)}</p></div>
    </div>
    <h3>이렇게 물어보면</h3>
    <div class="qa">${s.qa.map((q) => `<div><b>"${esc(q.they)}"</b><span>→ ${marks(q.you)}</span></div>`).join('')}</div>
    <h3>원하는 대로 안 되면</h3>
    <div class="qa">${s.branches.map((q) => `<div><b>${esc(q.situation)}</b><span>→ ${marks(q.say)}</span></div>`).join('')}</div>
    <h3>끊기 전에</h3>
    <div class="script"><div class="line me"><div class="who">되묻기</div><p>${marks(s.confirm)}</p></div><div class="line me"><div class="who">끝인사</div><p>${marks(s.closing)}</p></div></div>
    <p class="small" style="margin-top:12px">받아 적을 것: ${s.memo_fields.map(esc).join(' · ')}</p>
  </section>
  <section class="sec">
    <h2>어떤 통화로 연습할까요?</h2>
    <p class="muted">상대역은 상황의 속사정을 알고 있지만, 무슨 일이 생길지는 통화해 봐야 알아요.</p>
    <div class="opt" id="scs">${s.scenarios.map((x) => `<button class="optbtn ${x.id === pick.sc ? 'on' : ''}" data-id="${x.id}"><i>${SC_ICON[x.id]}</i><div><b>${esc(x.title)}</b><span>${SC_DESC[x.id]}</span></div></button>`).join('')}</div>
    <h3>상대는 이런 사람</h3>
    <div class="opt" id="modes">${MODES.map((m) => `<button class="optbtn ${m.id === pick.mode ? 'on' : ''}" data-id="${m.id}"><i>${m.icon}</i><div><b>${m.title}</b><span>${m.desc}</span></div></button>`).join('')}</div>
  </section>
  <section class="sec"><button class="btn ghost" id="real">연습은 건너뛰고 진짜 전화하기</button></section>
  ${cta(`<button class="btn" id="go">📞 연습 전화 걸기</button>`)}`;
  top();
  const sel = (id, key) => view.querySelectorAll(`#${id} .optbtn`).forEach((b) => (b.onclick = () => { view.querySelectorAll(`#${id} .optbtn`).forEach((x) => x.classList.toggle('on', x === b)); pick[key] = b.dataset.id; }));
  sel('scs', 'sc'); sel('modes', 'mode');
  if ($('#fill')) $('#fill').onclick = planView;
  $('#real').onclick = realView;
  $('#go').onclick = () => { S.lastSc = pick.sc; S.lastMode = pick.mode; saveCur(); callView(pick.sc, pick.mode); };
}

/* ---------------- 음성: 녹음(WAV 16kHz)과 재생 ---------------- */
const Rec = {
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.node = this.ctx.createScriptProcessor(4096, 1, 1);
    this.chunks = [];
    this.node.onaudioprocess = (e) => this.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    src.connect(this.node); this.node.connect(this.ctx.destination);
    this.t0 = Date.now();
  },
  async stop() {
    this.node.disconnect(); this.stream.getTracks().forEach((t) => t.stop());
    const rate = this.ctx.sampleRate; await this.ctx.close();
    const len = this.chunks.reduce((a, c) => a + c.length, 0); const all = new Float32Array(len); let o = 0;
    for (const c of this.chunks) { all.set(c, o); o += c.length; }
    const ratio = rate / 16000; const n = Math.floor(len / ratio); const pcm = new Int16Array(n); let peak = 0;
    for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, all[Math.floor(i * ratio)])); pcm[i] = v * 32767; peak = Math.max(peak, Math.abs(v)); }
    const buf = new ArrayBuffer(44 + n * 2); const dv = new DataView(buf);
    const w = (off, s) => [...s].forEach((ch, i) => dv.setUint8(off + i, ch.charCodeAt(0)));
    w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, 16000, true); dv.setUint32(28, 32000, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 2, true);
    new Int16Array(buf, 44).set(pcm);
    const bytes = new Uint8Array(buf); let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { b64: btoa(bin), secs: n / 16000, peak };
  },
};
let player = null;
async function speak(text, mode, onEnd0) {
  if (player) { player.pause(); player = null; }
  // 어떤 경우에도 onEnd는 한 번만, 그리고 반드시 불리게 한다(음성이 막혀 통화가 멈추지 않게)
  let fired = false; const onEnd = () => { if (fired) return; fired = true; clearTimeout(guard); onEnd0 && onEnd0(); };
  let guard = setTimeout(onEnd, 30000);
  try {
    const r = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, mode }), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('tts');
    const url = URL.createObjectURL(await r.blob());
    player = new Audio(url); player.onended = () => { URL.revokeObjectURL(url); onEnd(); }; player.onerror = onEnd;
    await player.play();
  } catch {
    // 서버 음성이 안 되면 브라우저 내장 음성으로 대신 읽는다. 내장 음성이 없거나 끝 신호가 안 오면 글 길이만큼 기다렸다 넘어간다
    clearTimeout(guard); guard = setTimeout(onEnd, 1500 + text.length * 180);
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(text); u.lang = 'ko-KR'; u.rate = mode === 'busy' ? 1.25 : 1.05;
      u.onend = onEnd; u.onerror = onEnd; speechSynthesis.cancel(); speechSynthesis.speak(u);
    } else onEnd();
  }
}

/* ---------------- 4. 연습 통화 ---------------- */
function callView(scId, mode) {
  const sc = { ...S.script.scenarios.find((x) => x.id === scId), org_name: S.script.org_name };
  const P = { sc: scId, mode, history: [], waits: [], started: Date.now(), goalsDone: [], hint: '', ended: false, sound: S.sound !== false };
  let readyAt = 0, busy = false, recOn = false, hintOn = false;
  view.innerHTML = `
  <section class="call">
    <div class="call-top"><div class="org">${esc(S.script.org_name)}</div><div class="st" id="st">연결하는 중…</div></div>
    <div class="call-goals" id="cg">${S.plan.goals.map((g) => `<span data-id="${g.id}">${esc(g.text)}</span>`).join('')}</div>
    <div class="talk" id="talk"></div>
    <div class="hint" id="hint" hidden></div>
    <div class="dock">
      <div class="typing"><input type="text" id="say" placeholder="말 대신 글로 적어도 돼요" maxlength="400" enterkeyhint="send"><button class="send" id="send">보내기</button></div>
      <div class="keys">
        <button class="side" id="hintb"><span class="ic">💡</span>힌트</button>
        <button class="mic" id="mic" aria-label="눌러서 말하기" disabled>🎙️</button>
        <button class="side hang" id="hang"><span class="ic">📞</span>끊기</button>
      </div>
      <div class="mic-label" id="ml">상대가 받는 중이에요</div>
      <div style="display:flex;justify-content:center;margin-top:6px"><button class="side ${P.sound ? 'on' : ''}" id="snd" style="flex-direction:row;gap:6px"><span>${P.sound ? '🔊 상대 목소리 켬' : '🔇 상대 목소리 끔(글로만)'}</span></button></div>
    </div>
  </section>`;
  window.scrollTo(0, 0);
  const talk = $('#talk'), st = $('#st'), mic = $('#mic'), ml = $('#ml');
  const tick = setInterval(() => { if (!P.ended) { const s = Math.floor((Date.now() - P.started) / 1000); st.textContent = `통화 중 ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')} · ${MODES.find((m) => m.id === mode).title} · ${sc.title}`; } }, 500);
  const bubble = (who, text) => { const d = document.createElement('div'); d.className = 'bub ' + who; d.textContent = text; talk.appendChild(d); talk.scrollTop = talk.scrollHeight; return d; };
  const setBusy = (b, label) => { busy = b; mic.disabled = b; $('#send').disabled = b; ml.textContent = label || (b ? '상대가 말하는 중이에요' : '마이크를 눌러 말하고, 다 말하면 한 번 더 눌러요'); };
  const markReady = () => { readyAt = Date.now(); setBusy(false); };
  const firstAct = () => { if (readyAt) { P.waits.push((Date.now() - readyAt) / 1000); readyAt = 0; } };
  const showGoals = () => $('#cg').querySelectorAll('span').forEach((s) => s.classList.toggle('done', P.goalsDone.includes(s.dataset.id)));
  const showHint = () => { const h = $('#hint'); h.hidden = !hintOn || !P.hint; h.textContent = '💡 이렇게 말해 보세요: ' + P.hint; };

  async function turn({ text = '', audio = '' } = {}) {
    setBusy(true, '상대가 듣고 있어요…');
    let mine = null;
    if (text) { mine = bubble('me', text); }
    else if (audio) { mine = bubble('me', '🎙️ …'); }
    try {
      const d = await api('turn', { goal: S.goal, plan: S.plan, answers: S.answers, scenario: sc, mode, history: P.history, text, audio, focus: S.practices.at(-1)?.feedback?.next_try || '' });
      if (audio) {
        if (d.unclear || !d.heard) { mine.textContent = '🎙️ (잘 안 들렸어요)'; }
        else { mine.textContent = d.heard; }
      }
      const heard = text || (d.unclear ? '' : d.heard);
      if (heard) P.history.push({ who: 'me', text: heard });
      P.history.push({ who: 'them', text: d.reply });
      P.goalsDone = [...new Set([...P.goalsDone, ...(d.goals_done || [])])]; P.hint = d.hint || ''; showGoals(); showHint();
      bubble('them', d.reply);
      const after = () => {
        if (d.end_call) return endCall('상대가 전화를 끊었어요');
        markReady();
      };
      if (P.sound) { setBusy(true); speak(d.reply, mode, after); } else after();
    } catch (e) {
      if (mine && audio) mine.textContent = '🎙️ (전달되지 않았어요)';
      bubble('sys', e.message + ' 다시 말해 주세요.');
      markReady();
    }
  }
  function endCall(reason) {
    if (P.ended) return; P.ended = true; clearInterval(tick);
    if (player) player.pause(); if ('speechSynthesis' in window) speechSynthesis.cancel();
    bubble('sys', reason);
    const mineN = P.history.filter((h) => h.who === 'me').length;
    $('.dock').innerHTML = mineN ? `<button class="btn" id="fb">피드백 받기</button>` : `<button class="btn ghost" id="fb">아무 말도 안 했어요. 대본으로 돌아가기</button>`;
    $('#fb').onclick = () => (mineN ? feedback(P, sc) : scriptView());
  }
  mic.onclick = async () => {
    if (busy && !recOn) return;
    if (!recOn) {
      try { if (player) player.pause(); firstAct(); await Rec.start(); recOn = true; mic.classList.add('rec'); mic.textContent = '■'; ml.textContent = '듣는 중… 다 말하면 눌러요 (최대 40초)';
        Rec.timer = setTimeout(() => recOn && mic.click(), 40000);
      } catch { toast('마이크를 쓸 수 없어요. 글로 적어서 연습해도 돼요', 3200); }
    } else {
      clearTimeout(Rec.timer); recOn = false; mic.classList.remove('rec'); mic.textContent = '🎙️';
      const r = await Rec.stop();
      if (r.secs < 0.6 || r.peak < 0.02) { toast('소리가 거의 안 들렸어요. 다시 말해 주세요'); markReady(); return; }
      turn({ audio: r.b64 });
    }
  };
  const sendText = () => { const v = $('#say').value.trim(); if (!v || busy) return; firstAct(); $('#say').value = ''; turn({ text: v }); };
  $('#send').onclick = sendText;
  $('#say').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) sendText(); else if (readyAt && e.key.length === 1) firstAct(); };
  $('#hintb').onclick = () => { hintOn = !hintOn; $('#hintb').classList.toggle('on', hintOn); if (hintOn && !P.hint) toast('지금은 대본의 첫마디부터 말해 보세요'); showHint(); };
  $('#hang').onclick = () => endCall('전화를 끊었어요');
  $('#snd').onclick = () => { P.sound = !P.sound; S.sound = P.sound; $('#snd').classList.toggle('on', P.sound); $('#snd span').textContent = P.sound ? '🔊 상대 목소리 켬' : '🔇 상대 목소리 끔(글로만)'; if (!P.sound && player) { player.pause(); markReady(); } };
  turn();
}

/* ---------------- 5. 피드백 ---------------- */
async function feedback(P, sc) {
  const mine = P.history.filter((h) => h.who === 'me');
  const stats = {
    turns: mine.length,
    avgChars: Math.round(mine.reduce((a, h) => a + h.text.length, 0) / mine.length),
    avgWait: P.waits.length ? +(P.waits.reduce((a, b) => a + b, 0) / P.waits.length).toFixed(1) : null,
    secs: Math.round((Date.now() - P.started) / 1000),
    mode: P.mode,
  };
  const stop = loading('통화를 돌아보고 있어요', ['성공 조건을 대화에서 찾기', '근거 문장 확인', '고칠 말 고르기']);
  try {
    const past = S.practices.slice(-3).map((p) => ({ sc: p.sc, mode: p.mode, done: p.feedback.goals.filter((g) => g.done).length, all: p.feedback.goals.length, next_try: p.feedback.next_try }));
    const f = await api('feedback', { goal: S.goal, plan: S.plan, answers: S.answers, scenario: sc, history: P.history, stats, past });
    stop();
    const rec = { at: Date.now(), sc: P.sc, mode: P.mode, title: sc.title, history: P.history, stats, feedback: f };
    S.practices.push(rec); saveCur(); feedbackView(rec);
  } catch (e) { stop(); failView(e.message, () => feedback(P, sc), scriptView); }
}
function feedbackView(rec) {
  const f = rec.feedback, st = rec.stats;
  const done = f.goals.filter((g) => g.done).length, all = f.goals.length;
  const head = done === all ? '성공 조건을 모두 해냈어요' : done ? `${all}개 중 ${done}개를 해냈어요` : '이번엔 성공 조건을 못 채웠어요';
  view.innerHTML = `
  <section class="sec">
    ${progress(4)}
    <p class="eyebrow">${SC_ICON[rec.sc]} ${esc(rec.title)} · ${esc(MODES.find((m) => m.id === rec.mode).title)} · ${S.practices.length}번째 연습</p>
    <h1 class="hero">${head}</h1>
    <div class="score"><b>${done}</b><span>/ ${all}</span></div>
    ${f.goals.map((g) => `<div class="goal ${g.done ? 'done' : ''}"><span class="dot">${g.done ? '✓' : '·'}</span><div>${esc(g.text)}${g.evidence ? `<small>근거: "${esc(g.evidence)}"</small>` : g.note ? `<small>${esc(g.note)}</small>` : ''}</div></div>`).join('')}
    ${f.checks?.downgraded ? `<div class="notice blue">AI가 '해냈다'고 했지만 대화에서 근거 문장을 찾지 못한 ${f.checks.downgraded}개는 '못 함'으로 바꿨어요.</div>` : ''}
    ${f.agreed ? `<div class="notice green">이 통화에서 정해진 것: ${esc(f.agreed)}</div>` : ''}
    <div class="stats"><div><b>${st.turns}번</b><span>내가 말한 횟수</span></div><div><b>${st.avgChars}자</b><span>한 번에 평균</span></div><div><b>${st.avgWait == null ? '-' : st.avgWait + '초'}</b><span>상대 말 뒤 머뭇거림</span></div></div>
    <p class="small" style="margin-top:8px">횟수·글자 수·머뭇거림은 AI가 아니라 화면에서 직접 잰 값이에요.</p>
  </section>
  <section class="sec">
    <h2>잘한 점</h2>
    <ul class="list">${f.good.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    ${f.improve.length ? `<h3>이렇게 말하면 더 좋아요</h3>${f.improve.map((x) => `<div class="fix"><div class="q">"${esc(x.quote)}"</div><div class="a">→ "${esc(x.better)}"</div><div class="y">${esc(x.why)}</div></div>`).join('')}` : ''}
    ${f.missed.length ? `<h3>빠뜨리면 다시 전화해야 해요</h3><ul class="list">${f.missed.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <div class="notice blue">다음엔 이것 하나만: ${esc(f.next_try)}</div>
  </section>
  ${f.next_setup ? `<section class="sec" id="nextbox">
    <p class="eyebrow">AI 코치가 고른 다음 단계</p>
    ${f.progress ? `<div class="notice" style="margin:8px 0 12px">지난 연습과 비교: ${esc(f.progress)}</div>` : ''}
    ${f.next_setup.ready ? `<h2>이제 진짜 전화를 걸어도 돼요</h2><p class="muted">${esc(f.next_setup.reason)}</p>`
      : `<h2>${SC_ICON[f.next_setup.scenario]} ${esc(S.script.scenarios.find((x) => x.id === f.next_setup.scenario)?.title || SC_DESC[f.next_setup.scenario])} · ${esc(MODES.find((m) => m.id === f.next_setup.mode).title)}</h2><p class="muted">${esc(f.next_setup.reason)}</p>
      <button class="btn sub" id="nextgo" style="margin-top:12px">추천대로 바로 다시 걸기</button>`}
    ${f.checks?.ready_overridden ? '<p class="small">AI는 "걸어도 된다"고 했지만 못 채운 성공 조건이 있어 한 번 더 연습을 권해요.</p>' : ''}
  </section>` : ''}
  <section class="sec"><h2>대화 다시 보기</h2><div class="script">${rec.history.map((h) => `<div class="line ${h.who === 'me' ? 'me' : ''}"><div class="who">${h.who === 'me' ? '나' : '상대'}</div><p>${esc(h.text)}</p></div>`).join('')}</div></section>
  ${cta(`<div class="row2"><button class="btn sub" id="again">다시 연습</button><button class="btn" id="real">진짜 전화하기</button></div>`)}`;
  top();
  $('#again').onclick = scriptView; $('#real').onclick = realView;
  const ng = $('#nextgo'); if (ng) ng.onclick = () => { S.lastSc = f.next_setup.scenario; S.lastMode = f.next_setup.mode; saveCur(); callView(f.next_setup.scenario, f.next_setup.mode); };
}

/* ---------------- 6. 진짜 통화 + 결과 정리 ---------------- */
function realView() {
  const s = S.script;
  view.innerHTML = `
  <section class="sec">
    ${progress(5)}
    <p class="eyebrow">통화하면서 이 화면만 보세요</p>
    <h1 class="hero">이제 진짜 전화예요</h1>
    <div class="script">
      <div class="line me"><div class="who">첫마디</div><p>${marks(s.opening)}</p></div>
      <div class="line me"><div class="who">용건</div><p>${marks(s.main)}</p></div>
      <div class="line me"><div class="who">안 된다고 하면</div><p>${marks(s.branches[0]?.say || '')}</p></div>
      <div class="line me"><div class="who">끊기 전에</div><p>${marks(s.confirm)}</p></div>
    </div>
    <h3>받아 적을 것</h3>
    <ul class="list">${s.memo_fields.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
  </section>
  <section class="sec">
    <h2>통화가 끝났나요?</h2>
    <p class="muted">어떻게 됐는지 말하거나 적어 주세요. 확정된 것과 할 일을 정리하고 달력에 넣어 줄게요.</p>
    <textarea id="note" maxlength="1500" placeholder="예) 다음 주 수요일 오후 4시로 바꿨고, 전날 문자 준대요"></textarea>
    <div class="row2" style="margin-top:10px"><button class="btn ghost" id="rec">🎙️ 말로 남기기</button><button class="btn" id="go">정리하기</button></div>
  </section>`;
  top();
  let on = false;
  $('#rec').onclick = async () => {
    if (!on) { try { await Rec.start(); on = true; $('#rec').textContent = '■ 다 말했어요'; $('#rec').classList.add('red'); } catch { toast('마이크를 쓸 수 없어요. 글로 적어 주세요'); } return; }
    on = false; const r = await Rec.stop(); $('#rec').textContent = '🎙️ 말로 남기기'; $('#rec').classList.remove('red');
    if (r.secs < 0.6 || r.peak < 0.02) { toast('소리가 거의 안 들렸어요'); return; }
    after({ audio: r.b64 });
  };
  $('#go').onclick = () => { const note = $('#note').value.trim(); if (!note) { toast('통화 결과를 적어 주세요'); return; } after({ note }); };
}
async function after(input) {
  const stop = loading('통화 결과를 정리하고 있어요', ['결과 받아 적기', '확정된 내용 뽑기', '할 일·일정 만들기']);
  try {
    const a = await api('after', { goal: S.goal, plan: S.plan, answers: S.answers, ...input });
    stop(); S.after = { ...a, at: Date.now() }; saveCur(); afterView();
  } catch (e) { stop(); failView(e.message, () => after(input), realView); }
}
const OUT_PILL = { '해결됐어요': 'green', '일부만 됐어요': 'orange', '안 됐어요': 'red', '다시 연락해야 해요': 'orange' };
function afterView() {
  const a = S.after;
  view.innerHTML = `
  <section class="sec">
    <p class="eyebrow">통화 결과</p>
    <span class="pill ${OUT_PILL[a.outcome] || 'grey'}">${esc(a.outcome)}</span>
    <h1 class="hero" style="margin-top:10px">${esc(a.summary)}</h1>
    ${a.heard ? `<p class="small">내가 남긴 말: "${esc(a.heard)}"</p>` : ''}
    ${a.confirmed.length ? `<h3>확정된 것</h3><div class="kv">${a.confirmed.map((c) => `<div><span class="k">${esc(c.label)}</span><span class="v">${esc(c.value)}</span></div>`).join('')}</div>` : ''}
  </section>
  <section class="sec">
    <h2>할 일</h2>
    ${a.follow_up ? `<div class="notice blue">다시 걸어야 할 전화: ${esc(a.follow_up)} <button class="chip" id="follow" style="margin-left:4px">이 전화 준비하기</button></div>` : ''}
    ${a.todos.length ? a.todos.map((t, i) => `<div class="todo"><div><b>${esc(t.title)}</b><span>${t.date ? esc(t.date) + (t.time ? ' ' + esc(t.time) : '') : '날짜 없음'}${t.grounded ? '' : ' · 근거 확인 필요'}${t.same_as_before ? ' · 원래 예약 날짜와 같아요, 바뀐 날짜가 맞는지 확인하세요' : ''}${t.weekend && /전화|문의|연락/.test(t.title) ? ' · 주말이에요, 그날 전화를 받는지 확인하세요' : ''}</span></div>${t.date ? `<button class="btn sm sub" data-i="${i}">달력에 넣기</button>` : ''}</div>`).join('') : '<p class="muted">새로 생긴 할 일은 없어요.</p>'}
  </section>
  ${cta(`<div class="row2"><button class="btn ghost" id="log">내 기록</button><button class="btn" id="home">새 통화 준비</button></div>`)}`;
  top();
  view.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => ics(a.todos[b.dataset.i])));
  $('#log').onclick = logView; $('#home').onclick = () => { S = null; sessionStorage.removeItem('cr.cur'); home(); };
  const fu = $('#follow'); if (fu) fu.onclick = () => { const g = a.follow_up; S = null; sessionStorage.removeItem('cr.cur'); home(g); };
}
function ics(t) {
  const d = t.date.replace(/-/g, ''); const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  let when;
  if (t.time) { const [h, m] = t.time.split(':').map(Number); const e = new Date(2000, 0, 1, h, m + 30); when = `DTSTART;TZID=Asia/Seoul:${d}T${t.time.replace(':', '')}00\r\nDTEND;TZID=Asia/Seoul:${d}T${String(e.getHours()).padStart(2, '0')}${String(e.getMinutes()).padStart(2, '0')}00`; }
  else { const n = new Date(t.date + 'T00:00:00'); n.setDate(n.getDate() + 1); when = `DTSTART;VALUE=DATE:${d}\r\nDTEND;VALUE=DATE:${n.getFullYear()}${String(n.getMonth() + 1).padStart(2, '0')}${String(n.getDate()).padStart(2, '0')}`; }
  const body = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//call-rehearsal//KO\r\nBEGIN:VEVENT\r\nUID:${Date.now()}@call-rehearsal\r\nDTSTAMP:${stamp}\r\n${when}\r\nSUMMARY:${t.title.replace(/[,;]/g, ' ')}\r\nDESCRIPTION:통화 리허설에서 정리한 할 일\r\nBEGIN:VALARM\r\nTRIGGER:-PT1H\r\nACTION:DISPLAY\r\nDESCRIPTION:${t.title.replace(/[,;]/g, ' ')}\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar' })); a.download = `${t.title.slice(0, 20)}.ics`; a.click();
  toast('달력 파일을 받았어요. 열면 일정에 들어가요');
}

/* ---------------- 내 기록 ---------------- */
function logView() {
  const all = records();
  view.innerHTML = `
  <section class="sec">
    <p class="eyebrow">이 기기에만 저장돼요</p>
    <h1 class="hero">내 통화 기록</h1>
    ${all.length ? `<div class="stats" style="margin-bottom:8px"><div><b>${all.length}개</b><span>준비한 통화</span></div><div><b>${all.reduce((a, r) => a + r.practices.length, 0)}번</b><span>연습</span></div><div><b>${all.filter((r) => r.after).length}개</b><span>실제로 건 통화</span></div></div>` : ''}
    ${all.length ? all.map((r, i) => `<button class="rec-item" data-i="${i}"><i>${r.after ? '✅' : '📞'}</i><div><b>${esc(r.plan.purpose || r.goal.slice(0, 30))}</b><span>${new Date(r.created).toLocaleDateString('ko-KR')} · 연습 ${r.practices.length}번${r.after ? ' · ' + esc(r.after.outcome) : ''}</span></div></button>`).join('') : '<p class="muted">아직 준비한 통화가 없어요.</p>'}
  </section>
  ${all.length ? `<section class="sec"><button class="btn ghost" id="clear">기록 모두 지우기</button></section>` : ''}
  ${cta(`<button class="btn" id="home">새 통화 준비</button>`)}`;
  top();
  view.querySelectorAll('.rec-item').forEach((b) => (b.onclick = () => { S = all[b.dataset.i]; sessionStorage.setItem('cr.cur', JSON.stringify(S)); S.after ? afterView() : S.script ? scriptView() : planView(); }));
  if ($('#clear')) $('#clear').onclick = () => { if (confirm('기록을 모두 지울까요?')) { localStorage.removeItem('cr.records'); logView(); } };
  $('#home').onclick = () => home();
}

/* ---------------- 작동 원리 ---------------- */
function aboutView() {
  view.innerHTML = `
  <section class="sec">
    <p class="eyebrow">작동 원리</p>
    <h1 class="hero">AI가 하는 일,<br>코드가 확인하는 일</h1>
    <p class="muted">통화 리허설은 한 번의 질문-답이 아니라, 통화 준비부터 결과 정리까지 6단계를 이어서 처리하는 에이전트예요. 단계마다 AI는 정해진 JSON 형식으로 답하고, 코드가 그 답을 검사해요.</p>
    <div class="flow">
      <div><b>1</b><p><strong>계획</strong> - 용건에서 통화 상대·목적·성공 조건·필요한 정보를 뽑아요. 긴급 상황(화재·폭행 등)은 AI를 부르기 전에 코드가 걸러 112·119로 안내해요. 입력에 없는 값을 AI가 채우면 코드가 지워요.</p></div>
      <div><b>2</b><p><strong>대본</strong> - 사용자 정보로 첫마디·예상 질문·대처 문장을 써요. 모르는 정보는 [빈칸]으로 남기고, 코드가 빈칸 수를 세어 알려 줘요. AI에게는 3주 달력을 같이 주고, 그래도 "16일 화요일"처럼 요일이 달력과 다르면 코드가 고쳐요. 이때 상대역이 몰래 쓸 연습 상황 3가지(순조·막힘·돌발)도 만들어요.</p></div>
      <div><b>3</b><p><strong>상대역</strong> - 숨은 상황과 성격(친절·바쁨·깐깐)을 지키며 한 턴씩 받아요. 음성은 AI가 직접 듣고 받아 적은 뒤 답해요. 상대 목소리는 음성 합성(TTS)으로 들려줘요.</p></div>
      <div><b>4</b><p><strong>피드백</strong> - 성공 조건마다 근거 문장을 대화에서 글자 그대로 가져오게 하고, 그 문장이 실제 대화에 없으면 코드가 '못 함'으로 바꿔요. 말한 횟수·머뭇거린 시간은 화면에서 직접 재요.</p></div>
      <div><b>5</b><p><strong>결과 정리</strong> - 진짜 통화 뒤 말한 내용에서 확정 사항과 할 일을 뽑아 달력 파일(.ics)로 만들어요. 날짜 형식이 틀리면 코드가 비워요.</p></div>
    </div>
    <h3>쓰는 기술</h3>
    <ul class="list"><li>언어 모델: Google Gemini (Flash 계열, 구조화 출력)</li><li>음성 인식: Gemini 멀티모달 입력(WAV)</li><li>음성 합성: Gemini TTS</li><li>서버: Cloudflare Workers (저장소 없음, IP당 요청 제한)</li><li>화면: HTML·CSS·JavaScript, 기록은 브라우저 localStorage</li></ul>
  </section>
  ${cta(`<button class="btn" id="home">통화 준비하러 가기</button>`)}`;
  top();
  $('#home').onclick = () => home();
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-go]'); if (!a) return; e.preventDefault();
  if (player) player.pause();
  ({ home: () => home(), log: logView, about: aboutView })[a.dataset.go]();
});
home();
