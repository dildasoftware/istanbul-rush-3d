# Garaj testi: aracı her yolla çevirme (fare, parmak, dokunmatik yüzey, tuş, düğme) ve kilitsiz araçlar
import asyncio, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import featuretest as F
from playwright.async_api import async_playwright
n = [0, 0]
def ok(name, c, extra=''): n[0 if c else 1] += 1; print(('GEÇTİ ' if c else 'KALDI ') + name, extra, flush=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=F.ARGS); er = []
        for t, w, h in ((0, 1097, 853), (1, 412, 820), (1, 844, 390)):
            c = await b.new_context(viewport={'width': w, 'height': h}, has_touch=bool(t), is_mobile=bool(t)); g = await c.new_page(); g.on('pageerror', lambda x: er.append(str(x)[:200]))
            await g.goto(F.URL); await g.wait_for_function('window.__irush && Object.keys(__irush.warm.done).length', timeout=150000)
            rot = lambda: g.evaluate('__irush.garageRot'); x, y = (w * .68, h * .4) if w > h else (w * .5, h * .33); nm = f"{'telefon' if t else 'bilgisayar'} {w}x{h}"
            cdp = await c.new_cdp_session(g)
            async def drag(dx):
                a = await rot()
                if t:
                    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
                    for i in range(1, 6): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x + dx * i / 5, 'y': y}]})
                    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
                else:
                    await g.mouse.move(x, y); await g.mouse.down()
                    for i in range(1, 6): await g.mouse.move(x + dx * i / 5, y)
                    await g.mouse.up()
                await g.wait_for_timeout(300); return await rot() - a
            r, l = await drag(130), await drag(-130); ok(f'Sürükleyince iki yöne döner · {nm}', r > .4 and l < -.4, (round(r, 2), round(l, 2)))
            d = []
            for s in ('#cbR', '#cbL'):
                bx = await g.locator(s).bounding_box(); a = await rot(); q = (bx['x'] + bx['width'] / 2, bx['y'] + bx['height'] / 2)
                if t: await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': q[0], 'y': q[1]}]})
                else: await g.mouse.move(*q); await g.mouse.down()
                await g.wait_for_timeout(1500); d.append(round(await rot() - a, 2))
                if t: await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
                else: await g.mouse.up()
            ok(f'⟳ ⟲ düğmeleri · {nm}', d[0] > .2 and d[1] < -.2, d)
            if not t:
                d = []
                for k in ('ArrowRight', 'ArrowLeft', 'd', 'a'): a = await rot(); await g.keyboard.down(k); await g.wait_for_timeout(1500); await g.keyboard.up(k); d.append(round(await rot() - a, 2))
                ok('Ok tuşları ve A/D', d[0] > .2 and d[1] < -.2 and d[2] > .2 and d[3] < -.2, d)
                await g.mouse.move(x, y); a = await rot(); await g.mouse.wheel(-100, 0); await g.wait_for_timeout(500); m = await rot(); await g.mouse.wheel(200, 0); await g.wait_for_timeout(500); e = await rot(); ok('Dokunmatik yüzeyde iki parmakla kaydırma', m - a > .3 and e - m < -.5, (round(m - a, 2), round(e - m, 2)))
            await g.wait_for_timeout(1500); a = await rot(); await g.wait_for_timeout(9500); ok(f'Dokunduktan sonra kendi kendine dönmez · {nm}', abs(await rot() - a) < .02)
            await g.evaluate('cbView.click()'); await g.wait_for_timeout(500); r = await drag(130); ok(f'İncele görünümünde döner · {nm}', r > .4, round(r, 2)); await g.screenshot(path=f'/tmp/g{w}i.png'); await g.evaluate('cbView.click()'); await g.wait_for_timeout(600); await g.screenshot(path=f'/tmp/g{w}.png')
            if not t:
                r = await g.evaluate("""async()=>{const I=__irush,bad=[];for(let i=0;i<I.defs.length;i++){if(I.state!=='menu')I.toGarage();I.settings.car=i;I.settings.mode='free';I.settings.tutorialDone=true;I.showGarageCar();if(goBtn.textContent.includes('KİLİT'))bad.push(I.defs[i].id+' yazı');goBtn.click();await new Promise(r=>setTimeout(r,900));if(I.state!=='play'||I.player.def.id!==I.defs[i].id)bad.push(I.defs[i].id)}I.toGarage();return [I.defs.length,bad]}""")
                ok('Yeni oyuncu bütün araçlarla SÜR diyebilir', not r[1], r)
                await g.evaluate("()=>{__irush.settings.car=7;__irush.openLevels()}"); r = await g.evaluate("[document.querySelectorAll('#levels .lvG button').length,document.querySelectorAll('#levels .lvG button:disabled').length]"); ok('30 bölüm açık', r == [30, 0], r)
                await g.evaluate("document.querySelectorAll('#levels .lvG button')[29].click()"); await g.evaluate("document.querySelector('#lvGo').click()"); await g.wait_for_timeout(1500); r = await g.evaluate("[__irush.state,__irush.G.event&&__irush.G.event.stage.n]"); ok('Son bölüm doğrudan oynanır', r == ['play', 30], r)
                await g.evaluate("()=>{__irush.toGarage();__irush.settings.mode='career';goBtn.click()}"); r = await g.evaluate("document.querySelectorAll('#career .crEv:disabled').length"); await g.evaluate("[...document.querySelectorAll('#career .crEv')].pop().click()"); await g.wait_for_timeout(1500); ok('Kariyerin son etkinliği doğrudan oynanır', r == 0 and await g.evaluate('__irush.state') == 'play')
            await c.close()
        # her ekran şeklinde ve yakınlıkta kamera garajın içinde, araç kadrajda
        g = await (await b.new_context(viewport={'width': 412, 'height': 820})).new_page(); await g.goto(F.URL); await g.wait_for_function('window.__irush && Object.keys(__irush.warm.done).length', timeout=150000); bad = []
        for w, h in ((360, 640), (360, 740), (360, 800), (412, 915), (500, 900), (820, 1180), (844, 390), (1920, 900)):
            await g.set_viewport_size({'width': w, 'height': h})
            r = await g.evaluate('''async()=>{const I=__irush,o=[],F=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));for(const car of [0,9,11])for(const ins of [0,1])for(const [z,el] of ins?[[1,0],[1.35,.75],[.38,0]]:[[1,0]]){I.settings.car=car;I.showGarageCar();I.setInspect(!!ins);I.gv.k=ins;I.gv.zoom=z;I.gv.el=el;I.setGarage(1.4);await F();const c=I.gCam,p=c.position,v=p.clone().set(0,.6,0).project(c);if(Math.abs(p.x)>14.1||Math.abs(p.z)>12||p.y>4.7||p.y<.05||Math.abs(v.x)>.75||Math.abs(v.y)>.8||v.z>1)o.push([car,ins,z,[p.x,p.y,p.z,v.x,v.y].map(q=>+q.toFixed(2))])}I.setGarage(null);return o}''')
            if r: bad.append((w, h, r[:2]))
        ok('Kamera hep garajın içinde, araç kadrajda (8 ekran, 3 araç)', not bad, bad[:3])
        ok('Hata yok', not er, er[:3]); await b.close(); print(f'{n[0]} geçti, {n[1]} kaldı')
if __name__ == '__main__': asyncio.run(main())
