# AI 통화 리허설

해야 할 전화를 AI 상대역과 목소리로 미리 해 보고, 진짜 통화 뒤 결과까지 정리해 주는 AI 에이전트입니다.
병원 예약 변경, 택배 분실 문의, 아르바이트 결근 연락처럼 몇 분이면 끝나지만 자꾸 미루게 되는 전화를 돕습니다.

- 실행 URL: https://call-rehearsal.redberrybagel1.workers.dev
- 만든 사람: 박형빈 (연세대학교 의공학과)
- 세종사이버대학교 AI응용소프트웨어공학과 「일상을 바꿀 생성형 AI·AI 에이전트 활용 공모전」 출품작 (A유형, 프로그래밍 기반)

## 이용 방법

1. 휴대폰이나 PC 브라우저에서 실행 URL을 엽니다. 설치·가입은 없습니다.
2. 해야 할 전화를 한 줄로 적거나 예시를 고릅니다. 예: "치과 예약을 다음 주로 미뤄야 해요"
3. AI가 정리한 통화 계획(상대·목적·성공 조건)을 보고, 상대가 물어볼 정보(이름, 기존 예약 시간 등)를 채웁니다.
4. 대본을 만듭니다. 첫마디, 용건, 예상 질문과 대답, 원하는 대로 안 될 때 할 말, 끊기 전에 확인할 말이 나옵니다.
5. 연습 상황(순조로움 / 원하는 시간이 이미 참 / 예상 밖 질문)과 상대 성격(친절 / 바쁨 / 깐깐)을 고르고 연습 통화를 겁니다.
   마이크 버튼을 누르고 말한 뒤 한 번 더 누르면 됩니다. 마이크가 없으면 글로 적어도 됩니다.
6. 끊으면 피드백이 나옵니다. 성공 조건마다 실제 대화 문장을 근거로 달성 여부를 보여 줍니다.
7. 진짜 통화를 겁니다(통화용 짧은 대본 제공). 끝나고 결과를 말로 남기면 확정 사항과 할 일을 뽑아 달력 파일(.ics)로 줍니다.

화재·폭행 같은 긴급 상황을 적으면 연습 대신 119·112로 바로 안내합니다.

## 구조

```
public/        화면 (순수 JavaScript, 프레임워크 없음)
  index.html
  app.js       단계 흐름, 마이크 녹음(WAV), 기록(localStorage), .ics 만들기
  style.css
src/
  worker.js    Cloudflare Worker. /api/plan, /api/script, /api/turn, /api/tts, /api/feedback, /api/after
  prompts.js   단계별 지시문과 JSON 스키마 (Gemini 구조화 출력)
  checks.js    AI 답을 코드로 검사·보정하는 장치
wrangler.toml
```

### AI가 하는 일

| 단계 | API | 모델 |
| --- | --- | --- |
| 통화 계획 | `/api/plan` | Gemini 구조화 출력 (gemini-3-flash-preview, 늦으면 gemini-2.5-flash를 함께 호출) |
| 대본·연습 상황 | `/api/script` | 같음 |
| 상대역 한 턴 | `/api/turn` | Gemini. 마이크 녹음을 오디오로 함께 보내 받아 적기와 상대역 답을 한 번에 처리 |
| 상대 목소리 | `/api/tts` | Gemini TTS (성격마다 다른 목소리) |
| 피드백 | `/api/feedback` | Gemini 구조화 출력 |
| 통화 뒤 정리 | `/api/after` | Gemini (음성 또는 글) |

### 코드가 확인하는 일 (`src/checks.js`)

- 계획: 사용자가 말하지 않은 값(예약번호, 날짜 등)을 AI가 채우면 지우고 다시 묻기
- 대본: 남은 빈칸 `[...]`, 사용자 정보가 실제로 들어갔는지 표시. 날짜와 요일이 어긋나면 달력 기준으로 바로잡기
- 상대역: 너무 긴 답 자르기, 성공 조건 id 정리
- 피드백: 근거 문장이 실제 대화에 없으면 "달성" 판정을 취소. 고칠 말 인용도 실제로 한 말만 남김
- 통화 뒤 정리: 날짜·시간 형식 검사, 근거 없는 할 일 표시
- 긴급 상황: AI 호출 전에 문구로 걸러 112·119·109 안내

말한 횟수와 머뭇거린 시간은 AI가 아니라 화면에서 직접 잰 값입니다.

### 개인정보

서버는 요청을 처리만 하고 아무것도 저장하지 않습니다. 준비한 통화와 연습 기록은 사용자의 브라우저(localStorage)에만 남습니다.

## 직접 실행·배포

Node.js 18 이상과 Cloudflare 계정, Gemini API 키가 필요합니다.

```bash
npm i -g wrangler
wrangler secret put GEMINI_API_KEYS   # 키 하나 또는 쉼표로 여러 개
wrangler dev                          # 로컬 실행 (http://localhost:8787)
wrangler deploy                       # 배포
```

`wrangler.toml`의 `[[ratelimits]]`는 IP당 60초 40회 이용 제한입니다. `[placement]`는 Gemini API를 쓸 수 있는 리전에 워커를 고정합니다.

## 개발 도구

Cloudflare Workers, Google Gemini API, JavaScript, Playwright(E2E 검사), 코딩 보조로 Claude Code를 썼습니다.
