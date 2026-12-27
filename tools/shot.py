import asyncio, sys, json, time
from playwright.async_api import async_playwright

URL = 'file:///home/claude/istanbul-rush-3d/docs/index.html'
OUT = '/tmp/shots'
import os; os.makedirs(OUT, exist_ok=True)

async def main():
    steps = json.loads(sys.argv[1]) if len(sys.argv) > 1 else []
    w = int(os.environ.get('W', 1280)); h = int(os.environ.get('H', 720))
    touch = os.environ.get('TOUCH') == '1'
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl','--autoplay-policy=no-user-gesture-required','--disable-background-networking','--disable-sync','--no-first-run','--disable-component-update'])
        ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch, device_scale_factor=1)
        page = await ctx.new_page()
        logs = []
        page.on('console', lambda m: logs.append(f'[{m.type}] {m.text}'))
        page.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
        t0 = time.time()
        await page.goto(URL)
        try:
            await page.wait_for_function('window.__irush && window.__irush.state === "menu"', timeout=120000)
        except Exception as e:
            print('menu timeout', e)
        print('load seconds', round(time.time()-t0,1))
        for st in steps:
            kind = st[0]
            if kind == 'shot':
                await page.screenshot(path=f'{OUT}/{st[1]}.png')
            elif kind == 'js':
                try:
                    r = await page.evaluate(st[1])
                    if r is not None: print('js ->', r)
                except Exception as e:
                    print('js error', str(e)[:300])
            elif kind == 'wait':
                await page.wait_for_timeout(st[1])
            elif kind == 'down':
                await page.keyboard.down(st[1])
            elif kind == 'up':
                await page.keyboard.up(st[1])
            elif kind == 'press':
                await page.keyboard.press(st[1])
        for l in logs[:40]: print(l)
        await b.close()
asyncio.run(main())
