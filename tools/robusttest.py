# Dayanıklılık testi: arka plana geçiş, Esc sırası, ekran kartı kopması, bozuk kayıt, alçak ekranda mola penceresi
import asyncio, json, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import featuretest as F
from playwright.async_api import async_playwright
BAD = {'boş': ('{}', '{}'), 'yarım yazılmış': ('{x', '[[['), 'eski/bilinmeyen': ('{"car":99,"mode":"yok","track":"yok","route":"yok","time":"yok","weather":"yok","quality":"yok","paints":null,"tune":null}', '{"nazar":null,"money":"abc","race":"x","career":[],"badges":5,"stages":7,"xp":"q"}')}
n = [0, 0]
def ok(name, c, extra=''): n[0 if c else 1] += 1; print(('GEÇTİ ' if c else 'KALDI ') + name, extra, flush=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=F.ARGS); er = []
        for name, (s, r) in BAD.items():
            c = await b.new_context(viewport={'width': 480, 'height': 270}); g = await c.new_page(); e = []; g.on('pageerror', lambda x: e.append(str(x)[:200]))
            await g.add_init_script("localStorage.setItem('irush_settings',%s);localStorage.setItem('irush_records',%s)" % (json.dumps(s), json.dumps(r)))
            try:
                await g.goto(F.URL); await g.wait_for_function('window.__irush && __irush.state==="menu"', timeout=90000)
                await g.evaluate("async()=>{lvChip.click();document.getElementById('levels').classList.add('hidden');__irush.settings.mode='free';await __irush.startRun()}"); await g.wait_for_timeout(2000)
                ok('Bozuk kayıtla açılış: ' + name, await g.evaluate('__irush.state') == 'play' and not e, e)
            except Exception as x: ok('Bozuk kayıtla açılış: ' + name, False, (str(x)[:100], await g.evaluate('loadTip.textContent')))
            await c.close()
        c = await b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True); g = await c.new_page(); g.on('pageerror', lambda x: er.append(str(x)[:200]))
        await g.goto(F.URL); await g.wait_for_function('window.__irush && Object.keys(__irush.warm.done).length', timeout=150000)
        await g.evaluate("async()=>{const s=__irush.settings;s.mode='free';s.tutorialDone=true;await __irush.startRun()}"); await g.wait_for_timeout(3000)
        hide = "h=>{Object.defineProperty(document,'hidden',{value:h,configurable:true});Object.defineProperty(document,'visibilityState',{value:h?'hidden':'visible',configurable:true});document.dispatchEvent(new Event('visibilitychange'))}"
        a0 = await g.evaluate('__irush.audio.ctx.state'); await g.evaluate(hide, True); await g.wait_for_timeout(700); r = await g.evaluate('[__irush.state,__irush.audio.ctx.state]')
        ok('Arka planda mola ve sessizlik', r == ['paused', 'suspended'], (a0, r))
        await g.evaluate(hide, False); await g.wait_for_timeout(700); r = await g.evaluate('[__irush.state,__irush.audio.ctx.state]'); ok('Dönünce ses hazır, oyun seni bekliyor', r[0] == 'paused' and r[1] == a0, r)
        for w, h in ((844, 390), (740, 360), (568, 320), (390, 780)):
            await g.set_viewport_size({'width': w, 'height': h}); await g.wait_for_timeout(300)
            r = await g.evaluate("()=>{const p=document.querySelector('#pause .panel').getBoundingClientRect(),bad=[...document.querySelectorAll('#pause .obtn')].filter(b=>{b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect();return r.top<0||r.bottom>innerHeight}).length;return [Math.round(p.top),Math.round(p.bottom),bad]}")
            ok(f'Mola penceresi {w}x{h}', r[0] >= 0 and r[1] <= h and r[2] == 0, r)
            if w == 568 or w == 844: await g.evaluate("document.querySelector('#pause .panel').scrollTop=0"); await g.screenshot(path=f'/tmp/mola{w}.png')
        await g.evaluate('pauseSetBtn.click()'); await g.keyboard.press('Escape'); r = await g.evaluate("[__irush.state,settingsOv.classList.contains('hidden')]"); ok('Esc önce ayarları kapatır, oyun başlamaz', r == ['paused', True], r)
        await g.keyboard.press('Escape'); ok('İkinci Esc oyunu sürdürür', await g.evaluate('__irush.state') == 'play')
        await g.evaluate("()=>__irush.toGarage()"); await g.evaluate("setBtn.click()"); await g.keyboard.press('Escape'); ok('Garajda Esc pencereyi kapatır', await g.evaluate("settingsOv.classList.contains('hidden')"))
        await g.set_viewport_size({'width': 844, 'height': 390}); await g.evaluate("async()=>{await __irush.startRun()}"); await g.wait_for_timeout(1500)
        await g.evaluate("()=>{toast.textContent='Sürmek için sağ alttaki GAZ düğmesine basılı tut';toast.classList.add('show')}"); await g.wait_for_timeout(200)
        r = await g.evaluate("()=>{const t=toast.getBoundingClientRect();return [...document.querySelectorAll('#touch .tb')].filter(b=>{const r=b.getBoundingClientRect();return r.width&&Math.min(r.right,t.right)-Math.max(r.left,t.left)>2&&Math.min(r.bottom,t.bottom)-Math.max(r.top,t.top)>2}).map(b=>b.id)}"); ok('İpucu yazısı düğmelerin altına girmiyor', not r, r); await g.screenshot(path='/tmp/ipucu.png')
        # yarıştan drift'e geçince eski sıralama kalmasın
        await g.evaluate("async()=>{const I=__irush;I.settings.mode='race';I.toGarage();await I.startRun()}"); await g.wait_for_timeout(9000); await g.evaluate("async()=>{const I=__irush;I.toGarage();I.settings.mode='drift';await I.startRun()}"); await g.wait_for_timeout(300)
        r = await g.evaluate("document.querySelectorAll('#board>div').length"); ok("Drift'te eski yarış sıralaması yok", r in (0, 4), r)
        await g.evaluate("()=>{const x=__irush.renderer.getContext().getExtension('WEBGL_lose_context');x.loseContext()}"); await g.wait_for_timeout(1200); r = await g.evaluate("[__irush.state,crashLost.classList.contains('hidden')]"); ok('Ekran kartı kopunca açıklama çıkar', r == ['paused', False], r); 
        await g.evaluate('clReload.click()'); await g.wait_for_timeout(1500); await g.wait_for_function('window.__irush && __irush.state==="menu"', timeout=150000); ok('Yeniden aç düğmesi çalışır', True)
        ok('Hata yok', not er, er[:3]); await b.close(); print(f'{n[0]} geçti, {n[1]} kaldı')
if __name__ == '__main__': asyncio.run(main())
