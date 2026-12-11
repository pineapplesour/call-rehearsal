// 통화 리허설 - 전화가 부담스러운 사람을 위한 AI 통화 준비·연습 에이전트 (Cloudflare Worker)
// 정적 화면은 assets(public/)에서, AI 호출은 /api/* 에서 처리한다. 서버는 아무것도 저장하지 않는다.
import { PLAN_SCHEMA, SCRIPT_SCHEMA, TURN_SCHEMA, FEEDBACK_SCHEMA, AFTER_SCHEMA, planPrompt, scriptPrompt, turnPrompt, feedbackPrompt, afterPrompt } from './prompts.js';
import { checkPlan, checkScript, checkTurn, checkFeedback, checkAfter, detectEmergency, fixWeekdays, calendarText } from './checks.js';

const SMART = ['gemini-flash-lite-latest', 'gemini-3-flash-preview', 'gemini-flash-latest'];
const FAST = ['gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-3-flash-preview'];
const TTS_MODELS = ['gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts'];
const MAX_BODY = 6_000_000;
const RATE = new Map();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function limited(ip) {
  const now = Date.now();
  const arr = (RATE.get(ip) || []).filter((t) => now - t < 60_000);
  if (arr.length >= 40) return true;
  arr.push(now);
  RATE.set(ip, arr);
  if (RATE.size > 5000) RATE.clear();
  return false;
}

function kstNow() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} (${'일월화수목금토'[d.getUTCDay()]}요일)\n${calendarText()}`;
}

// AI 결과 속 날짜-요일 오류를 달력으로 고치고, 고친 내역을 날짜보정 목록에 남긴다
function withDateFix(r) {
  const fixes = [];
  const out = fixWeekdays(r, Date.now(), fixes);
  if (fixes.length) out.dateFixes = fixes;
  return out;
}

function keysOf(env) {
  const keys = (env.GEMINI_API_KEYS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!keys.length) throw new Error('서버에 AI 키가 설정되지 않았어요');
  return keys;
}

// 구조화 출력(JSON 스키마) 호출. 429/5xx 이면 다른 키·모델로 넘어간다.
// 한 모델에 한 번 요청한다(429면 다른 키로 한 번 더). 실패하면 이유를 담아 throw.
async function askOnce(env, model, { parts, schema, system, temperature, timeout, history }, signal) {
  const keys = keysOf(env);
  const contents = history ? [...history, { role: 'user', parts }] : [{ role: 'user', parts }];
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { temperature, responseMimeType: 'application/json', responseSchema: schema },
  };
  if (/^gemini-(3|flash-latest)/.test(model)) body.generationConfig.thinkingConfig = { thinkingLevel: 'low' };
  let err = '';
  for (let i = 0; i < 2; i++) {
    const key = keys[Math.floor(Math.random() * keys.length)];
    const t0 = Date.now();
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
    });
    if (r.status === 429) { err = `${model} 429`; continue; }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${model} ${r.status}`);
    const txt = d?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text || '').join('') || '';
    if (!txt) { err = `${model} 빈 응답`; continue; }
    return { model: d.modelVersion || model, ms: Date.now() - t0, data: JSON.parse(txt) };
  }
  throw new Error(err);
}

// 구조화 출력(JSON 스키마) 호출. 첫 모델이 hedge 초 안에 답하지 않거나 실패하면 다음 모델을 겹쳐 띄우고,
// 가장 먼저 온 성공 응답을 쓴다(나머지는 취소). Gemini 쪽 지연이 들쭉날쭉해서 꼬리 지연을 줄이려는 장치.
export async function callJSON(env, { parts, schema, system, models = SMART, temperature = 0.4, timeout = 30000, history, hedge = 7000 }) {
  const ctl = new AbortController();
  const errs = [];
  const t0 = Date.now();
  return await new Promise((resolve, reject) => {
    let started = 0, failed = 0, done = false, timer = null;
    const launch = () => {
      if (done || started >= models.length) return;
      const model = models[started++];
      clearTimeout(timer);
      if (started < models.length) timer = setTimeout(launch, hedge);
      askOnce(env, model, { parts, schema, system, temperature, timeout, history }, ctl.signal)
        .then((r) => { if (done) return; done = true; clearTimeout(timer); ctl.abort(); resolve({ ...r, ms: Date.now() - t0 }); })
        .catch((e) => {
          if (done) return;
          errs.push(e.name === 'TimeoutError' ? `${model} 시간 초과` : e.message);
          failed++;
          if (failed >= models.length) { done = true; clearTimeout(timer); reject(new Error('AI 응답을 받지 못했어요 (' + errs.join(', ') + ')')); }
          else if (failed >= started) launch(); // 돌고 있는 게 없으면 바로 다음 모델
        });
    };
    launch();
  });
}

function pcmToWav(pcm, rate = 24000) {
  const buf = new ArrayBuffer(44 + pcm.length);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, pcm.length, true);
  new Uint8Array(buf, 44).set(pcm);
  return buf;
}

const VOICES = { kind: 'Aoede', busy: 'Puck', tough: 'Charon', default: 'Kore' };
const TONE = {
  kind: '친절하고 차분한 전화 상담원 말투로, 자연스러운 속도로',
  busy: '바쁜 가게 직원처럼 조금 빠르고 짧게, 무뚝뚝하지만 무례하지 않게',
  tough: '깐깐하고 사무적인 담당자 말투로, 또박또박',
};

async function handleTTS(b, env) {
  const text = (b.text || '').toString().slice(0, 400).trim();
  if (!text) return json({ error: '읽을 글이 없어요' }, 400);
  const mode = ['kind', 'busy', 'tough'].includes(b.mode) ? b.mode : 'kind';
  const keys = keysOf(env);
  let lastErr = '';
  for (const model of TTS_MODELS) {
    for (let i = 0; i < 3; i++) {
      const key = keys[Math.floor(Math.random() * keys.length)];
      const body = {
        contents: [{ parts: [{ text: `${TONE[mode]} 한국어로 읽어 주세요: ${text}` }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICES[mode] } } } },
      };
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(body), signal: AbortSignal.timeout(25000),
        });
        if (!r.ok) { lastErr = `${model} ${r.status}`; continue; }
        const d = await r.json();
        const b64 = d?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData?.data;
        if (!b64) { lastErr = `${model} 빈 음성`; continue; }
        const bin = atob(b64); const pcm = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) pcm[k] = bin.charCodeAt(k);
        return new Response(pcmToWav(pcm), { headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store', 'x-model': model } });
      } catch (e) { lastErr = `${model} ${e.message}`; }
    }
  }
  return json({ error: '음성을 만들지 못했어요 (' + lastErr + ')' }, 502);
}

const clip = (v, n) => (v == null ? '' : String(v)).slice(0, n);

async function handlePlan(b, env) {
  const goal = clip(b.goal, 600).trim();
  if (goal.length < 4) return json({ error: '어떤 전화를 해야 하는지 조금 더 적어 주세요' }, 400);
  const emergency = detectEmergency(goal);
  if (emergency) return json({ emergency });
  const { model, ms, data } = await callJSON(env, { parts: [{ text: planPrompt(goal, kstNow()) }], schema: PLAN_SCHEMA, system: 'You are a careful Korean phone-call preparation assistant. Output JSON only.', temperature: 0.3, timeout: 40000, hedge: 8000 });
  return json({ ...withDateFix(checkPlan(data, goal)), meta: { model, ms } });
}

async function handleScript(b, env) {
  const goal = clip(b.goal, 600);
  const plan = b.plan || {};
  const answers = Array.isArray(b.answers) ? b.answers.slice(0, 12).map((a) => ({ id: clip(a.id, 40), label: clip(a.label, 60), value: clip(a.value, 200) })) : [];
  const { model, ms, data } = await callJSON(env, { parts: [{ text: scriptPrompt(goal, plan, answers, kstNow()) }], schema: SCRIPT_SCHEMA, system: 'You write realistic Korean phone-call scripts. Output JSON only.', temperature: 0.5, timeout: 45000, hedge: 12000 });
  return json({ ...checkScript(withDateFix(data), answers, goal), meta: { model, ms } });
}

// 음성 받아 적기는 대화 맥락 없이 따로 한다. 상대역 턴과 한 번에 하면 AI가 "성함이요?" 다음엔 이름을 말했겠지 하고
// 들리지 않은 말을 지어내는 일이 실측에서 나왔다(2026-12-11, 3번 중 3번).
const ASR_SCHEMA = { type: 'OBJECT', properties: { heard: { type: 'STRING' }, unclear: { type: 'BOOLEAN' } }, required: ['heard', 'unclear'] };
async function transcribe(env, audio) {
  const { data } = await callJSON(env, { parts: [{ text: '첨부한 한국어 음성을 들리는 그대로 받아 적으세요. 앞뒤 사정을 추측해 채우거나 고치지 말고, 말이 없거나 알아들을 수 없으면 heard는 빈 문자열, unclear=true.' }, { inlineData: { mimeType: 'audio/wav', data: audio } }], schema: ASR_SCHEMA, system: 'You are a Korean speech transcriber. Output JSON only.', models: FAST, temperature: 0, timeout: 15000, hedge: 5000 });
  const heard = (data.heard || '').trim();
  return { heard, unclear: !!data.unclear || !heard };
}

async function handleTurn(b, env) {
  const mode = ['kind', 'busy', 'tough'].includes(b.mode) ? b.mode : 'kind';
  const history = Array.isArray(b.history) ? b.history.slice(-24).map((h) => ({ who: h.who === 'me' ? 'me' : 'them', text: clip(h.text, 400) })) : [];
  const text = clip(b.text, 400).trim();
  const audio = typeof b.audio === 'string' && b.audio.length > 100 ? b.audio : '';
  if (!text && !audio && history.length) return json({ error: '말이 들리지 않았어요. 다시 말하거나 글로 적어 주세요.' }, 400);
  let said = text;
  if (!said && audio) {
    const asr = await transcribe(env, audio);
    if (asr.unclear) return json({ heard: '', unclear: true, reply: '죄송한데 잘 안 들렸어요. 다시 한번 말씀해 주시겠어요?', goals_done: [], end_call: false, hint: '', meta: { model: 'asr' } });
    said = asr.heard;
  }
  const parts = [{ text: kstNow() + '\n' + turnPrompt({ goal: clip(b.goal, 600), plan: b.plan || {}, answers: b.answers || [], scenario: b.scenario || {}, mode, history, text: said, hasAudio: false, focus: clip(b.focus, 200), turnNo: history.filter((h) => h.who === 'me').length + 1 }) }];
  const { model, ms, data } = await callJSON(env, { parts, schema: TURN_SCHEMA, system: 'You role-play the person who answers a Korean phone call, for rehearsal. Stay in character. Output JSON only.', models: FAST, temperature: 0.7, timeout: 20000, hedge: 4500 });
  return json({ ...withDateFix(checkTurn({ ...data, heard: said, unclear: false }, b.plan || {}, said)), meta: { model, ms } });
}

async function handleFeedback(b, env) {
  const history = Array.isArray(b.history) ? b.history.slice(-40).map((h) => ({ who: h.who === 'me' ? 'me' : 'them', text: clip(h.text, 400) })) : [];
  if (history.filter((h) => h.who === 'me').length === 0) return json({ error: '아직 말한 내용이 없어요' }, 400);
  const { model, ms, data } = await callJSON(env, { parts: [{ text: kstNow() + '\n' + feedbackPrompt({ goal: clip(b.goal, 600), plan: b.plan || {}, answers: b.answers || [], scenario: b.scenario || {}, history, stats: b.stats || {}, past: Array.isArray(b.past) ? b.past.slice(-3).map((p) => ({ sc: clip(p.sc, 10), mode: clip(p.mode, 10), done: +p.done || 0, all: +p.all || 0, next_try: clip(p.next_try, 160) })) : [] }) }], schema: FEEDBACK_SCHEMA, system: 'You are a warm but honest Korean phone-call coach. Output JSON only.', temperature: 0.3 });
  return json({ ...withDateFix(checkFeedback(data, b.plan || {}, history)), meta: { model, ms } });
}

async function handleAfter(b, env) {
  const note = clip(b.note, 1500).trim();
  const audio = typeof b.audio === 'string' && b.audio.length > 100 ? b.audio : '';
  if (!note && !audio) return json({ error: '통화 결과를 말하거나 적어 주세요' }, 400);
  let said = note;
  if (!said && audio) {
    const asr = await transcribe(env, audio);
    if (asr.unclear) return json({ error: '말이 잘 들리지 않았어요. 다시 말하거나 글로 적어 주세요.' }, 400);
    said = asr.heard;
  }
  const parts = [{ text: afterPrompt({ goal: clip(b.goal, 600), plan: b.plan || {}, answers: b.answers || [], note: said, hasAudio: false, now: kstNow() }) }];
  const { model, ms, data } = await callJSON(env, { parts, schema: AFTER_SCHEMA, system: 'You summarize the outcome of a real phone call into a Korean memo. Output JSON only.', temperature: 0.2 });
  return json({ ...withDateFix(checkAfter({ ...data, heard: said }, said, Date.now(), clip(b.goal, 600))), meta: { model, ms } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/health') return json({ ok: true, now: kstNow() });
      if (req.method !== 'POST') return json({ error: 'POST 만 받아요' }, 405);
      const ip = req.headers.get('cf-connecting-ip') || 'local';
      let blocked = false;
      if (env.LIMITER) { try { blocked = !(await env.LIMITER.limit({ key: ip })).success; } catch { blocked = limited(ip); } }
      else blocked = limited(ip);
      if (blocked) return json({ error: '요청이 너무 많아요. 1분 뒤에 다시 해 주세요.' }, 429);
      if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return json({ error: '녹음이 너무 길어요. 한 번에 40초 이내로 말해 주세요.' }, 413);
      const b = await req.json().catch(() => null);
      if (!b) return json({ error: '요청 형식이 잘못됐어요' }, 400);
      try {
        if (url.pathname === '/api/plan') return await handlePlan(b, env);
        if (url.pathname === '/api/script') return await handleScript(b, env);
        if (url.pathname === '/api/turn') return await handleTurn(b, env);
        if (url.pathname === '/api/tts') return await handleTTS(b, env);
        if (url.pathname === '/api/feedback') return await handleFeedback(b, env);
        if (url.pathname === '/api/after') return await handleAfter(b, env);
      } catch (e) {
        return json({ error: e.message || '알 수 없는 오류' }, 502);
      }
      return json({ error: 'not found' }, 404);
    }
    return env.ASSETS.fetch(req);
  },
};
