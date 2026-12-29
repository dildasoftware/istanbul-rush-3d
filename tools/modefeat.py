"""Yeni modların oyun içi testi. Kullanım: python3 tools/modefeat.py [kurye] [drift] [plaka] [vapur] [ikili]"""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import featuretest as F
from playwright.async_api import async_playwright
ok, ERR, SHOTS = F.ok, F.ERR, os.environ.get('SHOTS', '/tmp/shots')
want = lambda k: len(sys.argv) < 2 or k in sys.argv[1:]

async def kurye(g, ev):
    r = await ev("""async()=>{const I=T.I;I.records.money=0;T.start('kurye');await T.wait(.6);const S=I.G.shift,t=S.target,b=[];const box=[];I.player.car.visual.traverse(o=>{if(o.isMesh&&o.material.map&&o.geometry.type==='BoxGeometry'&&o.visible)box.push(1)});
      const v=T.put(t.x,t.z,0);await T.wait(.5);b.push(S.phase);return [!!I.player.def.bike,I.player.def.id,box.length,I.settings.car,b,S.drops.length]}""")
    ok('Kurye: araba seçiliyken motor verilir, seçim değişmez', r[0] and r[3] == 0 and r[2] >= 1, r); ok('Kurye: lokantada paket alınır', r[4] == ['drop'], r[4:])
    await g.wait_for_timeout(800); await g.screenshot(path=SHOTS + '/m_kurye.png')
    r = await ev("""async()=>{const I=T.I,S=I.G.shift,l0=S.left,m=I.records.money;T.put(S.target.x,S.target.z,0);await T.wait(.5);return [S.done,S.earned,I.records.money-m,S.streak,S.left-l0]}""")
    ok('Kurye: teslimat para, seri ve süre kazandırır', r[0] == 1 and r[1] == r[2] > 30 and r[3] == 1 and r[4] > 10, r)
    r = await ev("""async()=>{const I=T.I,S=I.G.shift;if(S.phase==='shop'){T.put(S.target.x,S.target.z,0);await T.wait(.5)}const q=S.quality;T.put(-770,262,Math.PI/2,50);await T.wait(1.4);return [q,S.quality,I.crash.on]}""")
    ok('Kurye: çarpınca paket zarar görür', r[1] < r[0] and not r[2], r)
    r = await ev("""async()=>{const I=T.I;I.G.shift.left=.3;await T.wait(.6);await new Promise(r=>setTimeout(r,1500));const o=[I.state,document.getElementById('resTitle').textContent,I.records.courierBest,(I.records.lb.courier||[]).length];document.getElementById('againBtn').click();await T.wait(.5);o.push(I.state,I.G.shift.left);T.start('free');await T.wait(.4);let vis=0;I.world.scene.traverse(o=>{if(o.isMesh&&o.material.map&&o.geometry.type==='BoxGeometry'&&o.geometry.parameters.width===.44){let p=o,v=true;while(p){v=v&&p.visible;p=p.parent}vis+=v&&o.parent.parent?1:0}});o.push(I.G.shift,vis,I.player.def.id);return o}""")
    ok('Kurye: vardiya sonucu, rekor, tekrar ve serbest sürüşe dönüş', r[0] == 'results' and r[2] > 0 and r[3] >= 1 and r[4] == 'play' and r[5] > 140 and r[6] is None and r[7] == 0 and r[8] == 'gt', r)

async def drift(g, ev):
    r = await ev("""async()=>{const I=T.I;I.settings.car=8;T.start('drift',{track:'orman'});await T.wait(.2);const a=[I.player.def.id,!!I.player.def.bike,I.traffic.cars.length,I.settings.car];await new Promise(r=>{const f=()=>I.G.countdown<=0?r():setTimeout(f,100);f()});const C=I.G.cup,l0=C.left;const v=I.player.veh;let mx=0;
      for(let k=0;k<3;k++){T.put(-690,-400,0,85);T.key('KeyW',true);T.key('KeyD',true);T.key('Space',true);await T.max(1.2,()=>{mx=Math.max(mx,C.chain);return 0});T.up();}
      a.push(l0-C.left,Math.round(mx),I.traffic.blob.visible);return a}""")
    ok('Drift: motor seçiliyken araba verilir, trafik yok', not r[1] and r[2] == 0 and r[3] == 8 and not r[6], r); ok('Drift: kayınca zincir puanı artar, süre akar', r[5] > 100 and r[4] > 2, r[4:6])
    await g.wait_for_timeout(300); await g.screenshot(path=SHOTS + '/m_drift.png')
    r = await ev("""async()=>{const I=T.I,C=I.G.cup;T.put(-690,-400,0,0);await T.wait(1.6);const s=C.score;C.chain=500;C.idle=0;T.put(-762,262,Math.PI/2,60);await T.max(1.2,()=>0);const lost=C.lost;C.score=99999;C.left=.2;await T.wait(.6);await new Promise(r=>setTimeout(r,1500));const o=[s,lost,I.state,document.getElementById('resTitle').textContent,I.records.cup_o,C.table().map(q=>q.p)];I.settings.car=0;T.start('free');await T.wait(.4);o.push(I.traffic.cars.length,I.traffic.blob.visible);return o}""")
    ok('Drift: zincir bankaya geçer, çarpınca yanar', r[0] > 50 and r[1] >= 1, r[:2]); ok('Drift: sonuç, rekor, trafik geri gelir', r[2] == 'results' and 'şampiyon' in r[3] and r[4] == 99999 and r[6] > 20 and r[7], r[2:])

async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=F.ARGS)
        c = await b.new_context(viewport={'width': 960, 'height': 540}); g = await c.new_page()
        g.on('pageerror', lambda e: ERR.append(str(e)[:300])); g.on('console', lambda m: ERR.append(m.text[:300]) if m.type == 'error' and 'net::' not in m.text else None)
        await g.goto(F.URL); await g.wait_for_function('window.__irush && __irush.state==="menu"', timeout=120000); await g.evaluate(F.HELP)
        for n in ('kurye', 'drift', 'plaka', 'vapur', 'ikili'):
            if want(n) and n in globals():
                print('\n— ' + n); await globals()[n](g, g.evaluate)
        ok('Tarayıcı hatası yok', not ERR, ERR[:4]); await b.close()
    bad = [n for k, n in F.R if not k]; print(f'\n{len(F.R) - len(bad)}/{len(F.R)} geçti' + (': KALANLAR ' + '; '.join(bad) if bad else '')); sys.exit(bool(bad))
if __name__ == '__main__': asyncio.run(run())
