# 통화 리허설 E2E: 실제 배포본을 모바일 화면으로 끝까지 조작하고 장면마다 캡처한다
# 사용: python3 tools/e2e.py [URL] [출력폴더] [폭]
import asyncio, sys, os, time
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'https://call-rehearsal.redberrybagel1.workers.dev'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'shots'
W = int(sys.argv[3]) if len(sys.argv) > 3 else 390
CH = os.environ.get('CHROME') or None  # 비우면 Playwright 기본 크로미움
os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CH, args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': W, 'height': 844}, device_scale_factor=2, locale='ko-KR', timezone_id='Asia/Seoul', accept_downloads=True)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
        t = time.time()
        async def shot(n, full=True): await pg.screenshot(path=f'{OUT}/{n}.png', full_page=full); print(n, round(time.time()-t,1), flush=True)
        await pg.goto(URL); await pg.wait_for_selector('.chip'); await shot('01-home')
        await pg.click('.chip >> nth=0'); await pg.click('#go')
        await pg.wait_for_selector('#fields', timeout=90000); await shot('02-plan')
        for inp in await pg.locator('#fields input').all():
            lab = await inp.evaluate("e => e.closest('.field').querySelector('label').textContent")
            if not await inp.input_value() and ('예약' in lab or '날짜' in lab or '시간' in lab): await inp.fill('12월 22일 화요일 오후 3시')
        await pg.click('#go'); await pg.wait_for_timeout(300)
        if await pg.locator('#fields').count(): await pg.click('#go')
        await pg.wait_for_selector('#scs', timeout=120000); await shot('03-script')
        await pg.click('#modes .optbtn >> nth=1'); await pg.click('#go')
        await pg.click('#snd')  # 소리 끔(헤드리스 속도)
        await pg.wait_for_selector('.bub.them', timeout=60000)
        await pg.wait_for_function("!document.querySelector('#send').disabled", timeout=60000)
        await pg.click('#hintb')
        for say in ['안녕하세요, 16일 수요일 오후 2시에 예약한 박형빈인데요, 예약을 일주일쯤 뒤로 미루고 싶어서요.', '22일 화요일 오후 3시 가능할까요?', '네 그 시간으로 해 주세요. 그럼 바뀐 날짜랑 시간 한 번만 다시 말씀해 주시겠어요?', '네 감사합니다. 안녕히 계세요.']:
            if await pg.locator('#fb').count(): break
            await pg.fill('#say', say); await pg.click('#send')
            if say.startswith('네 그'): await pg.wait_for_function("document.querySelector('#fb') || !document.querySelector('#send').disabled", timeout=60000); await shot('04-call', full=False)
            await pg.wait_for_function("document.querySelector('#fb') || !document.querySelector('#send').disabled", timeout=60000)
        await shot('04-call', full=False)
        if not await pg.locator('#fb').count(): await pg.click('#hang')
        await pg.click('#fb'); await pg.wait_for_selector('.score', timeout=90000); await shot('05-feedback')
        if await pg.locator('#nextbox').count(): await pg.locator('#nextbox').scroll_into_view_if_needed(); await pg.evaluate("window.scrollBy(0,-200)"); await shot('05b-next', full=False)
        await pg.click('#real'); await pg.wait_for_selector('#note'); await shot('06-real')
        await pg.fill('#note', '12월 23일 수요일 오후 4시로 바꿨어요. 하루 전에 문자 준대요. 바꾼 뒤에 또 취소하면 위약금이 있대요. 그리고 스케일링도 같이 받을 수 있는지는 내일 오전에 제가 다시 전화해서 물어보기로 했어요.')
        await pg.click('#go'); await pg.wait_for_selector('.todo, .kv', timeout=90000); await shot('07-after')
        if await pg.locator('#follow').count(): print('FOLLOW_UP ok')
        async with pg.expect_download() as dl:
            await pg.click('.todo .btn >> nth=0')
        d = await dl.value; await d.save_as(f'{OUT}/todo.ics')
        await pg.click('#log'); await shot('08-log')
        await pg.click('[data-go=about]'); await shot('09-about')
        # 긴급 상황
        await pg.click('.brand'); await pg.fill('#goal', '집에 불이 났어요 연기가 많이 나요'); await pg.click('#go')
        await pg.wait_for_selector('a.btn.red', timeout=30000); await shot('10-emergency')
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
