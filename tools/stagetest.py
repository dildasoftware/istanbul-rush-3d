"""Seviyeler, yarış akışı ve sonuç ekranı: gerçek oyunda. python3 tools/stagetest.py"""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import featuretest as F
from playwright.async_api import async_playwright
ok, ERR, SH = F.ok, F.ERR, os.environ.get('SHOTS', '/tmp/shots')
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=F.ARGS)
        g = await (await b.new_context(viewport={'width': 960, 'height': 540})).new_page(); ev = g.evaluate
        g.on('pageerror', lambda e: ERR.append(str(e)[:300])); g.on('console', lambda m: ERR.append(m.text[:300]) if m.type == 'error' and 'net::' not in m.text else None)
        await g.goto(F.URL); await g.wait_for_function('window.__irush && __irush.state==="menu"', timeout=120000)
        r = await ev("()=>[__irush.settings.mode,document.getElementById('lvChip').innerText.replace(/\\n/g,' ')]"); ok('İlk açılışta Seviyeler modu ve seviye rozeti', r[0] == 'levels' and '1' in r[1], r)
        await g.click('#goBtn'); await g.wait_for_timeout(500); await g.screenshot(path=SH + '/s_map.png')
        r = await ev("()=>{const b=[...document.querySelectorAll('.lvG button')];return [b.length,b.filter(x=>!x.disabled).length,document.querySelector('#lvGo').textContent]}"); ok('Bölüm haritası: 30 bölüm, 1 açık', r[0] == 30 and r[1] == 1, r)
        await ev(F.HELP); await g.set_viewport_size({'width':760,'height':428}); await ev("""()=>{window.CD=()=>new Promise(r=>{const f=()=>__irush.G.countdown<=0?r():setTimeout(f,80);f()});window.RS=async()=>{for(let i=0;i<200&&__irush.state!=='results';i++)await W(100);await W(1600)};window.W=(ms)=>new Promise(r=>setTimeout(r,ms));
          window.lap=async(to)=>{const I=__irush,P=I.M.paths.race,v=I.player.veh;let a=Math.max(0,I.G.progress||0);while(a<to*P.len+60&&!I.G.finished){a+=50;const q=I.M.samplePath(P,a%P.len,0);v.reset(q.x,q.z,Math.atan2(q.dx,q.dz));v.vf=12;v.vx=q.dx*12;v.vz=q.dz*12;await new Promise(r=>requestAnimationFrame(()=>r()))}}}""")
        await g.click('#lvGo'); await g.wait_for_timeout(700); await g.screenshot(path=SH + '/s_intro.png')
        r = await ev("""async()=>{const I=__irush,c=I.G.countdown;await CD();const v=I.player.veh;return [c,I.G.kind,I.G.track,I.racers.length,I.traffic.cars.length,I.racers.every(q=>q.progress>I.G.progress),document.getElementById('lights').className]}""")
        ok('Bölüm 1: tanıtım kamerası, 5 rakip, kapalı yol, oyuncu en arkada', r[0] > 3.4 and r[1] == 'race' and r[2] == 'anadolu' and r[3] == 5 and r[4] == 0 and r[5], r)
        r = await ev("""async()=>{const I=__irush,x=I.records.xp;await T.wait(3);const mv=I.racers.map(q=>+q.veh.speed.toFixed(0));await lap(2);await W(500);const o=[mv,I.G.finished,I.G.pos,I.G.fin];await RS();o.push(I.state,I.records.stages[1],document.getElementById('resTitle').textContent,I.records.xp-x,I.LV.open(I.records,2),!document.getElementById('resNext').classList.contains('hidden'),document.getElementById('resXp').innerText.replace(/\\n/g,' '));return o}""")
        ok('Bölüm 1: rakipler kalkar, birinci bitiş 3 yıldız', min(r[0]) > 5 and r[1] and r[2] == 1 and r[4] == 'results' and r[5] == 3, r[:7]); ok('TP kazanılır, sonraki bölüm açılır', r[7] > 150 and r[8] and r[9], r[7:]); await g.screenshot(path=SH + '/s_res.png')
        r = await ev("""async()=>{const I=__irush;document.getElementById('resNext').click();await W(400);const a=[I.G.kind,I.G.track,I.G.event.stage.n];await CD();I.G.t=999;await lap(1);await RS();a.push(I.state,(I.records.stages[2]||0),document.getElementById('resNext').classList.contains('hidden'),document.getElementById('resTitle').textContent,I.records.time_k||null);return a}""")
        ok('Süre bölümü: geç kalınca geçilmez, rekoru bozmaz', r[0] == 'time' and r[2] == 2 and r[3] == 'results' and r[4] == 0 and r[5] and r[7] is None, r)
        r = await ev("""async()=>{const I=__irush;I.toGarage();I.startRun(I.stageEvent(I.LV.STAGES[3]));await CD();const o=[I.racers.length];I.G.sHint=0;const P=I.M.paths.race,n0=I.world.scene.children.length;
          for(let k=0;k<4&&!I.G.finished;k++){const m=Math.max(...I.racers.map(q=>q.progress))+40,q=I.M.samplePath(P,m%P.len,0);I.player.veh.reset(q.x,q.z,Math.atan2(q.dx,q.dz));I.G.sHint=m%P.len;I.G.prevS=m%P.len;await T.wait(.1);I.G.elimT=.05;await T.wait(.4);o.push(I.racers.length)}
          o.push(I.G.finished,I.G.pos,I.world.scene.children.length<n0);await RS();o.push(I.state,I.records.stages[4]);return o}""")
        ok('Eleme: her seferinde sonuncu gider, son kalan 3 yıldız', r[:5] == [4, 3, 2, 1, 0] and r[5] and r[6] == 1 and r[8] == 'results' and r[9] == 3, r)
        r = await ev("""async()=>{const I=__irush;I.startRun(I.stageEvent(I.LV.STAGES[3]));await CD();const P=I.M.paths.race,q=I.M.samplePath(P,0,0);I.player.veh.reset(q.x,q.z,Math.atan2(q.dx,q.dz));await T.wait(3);const mn=Math.min(...I.racers.map(q=>q.progress));I.G.elimT=.05;await T.wait(.5);return [I.G.finished,I.G.pos,I.racers.length,mn|0]}"""); ok('Eleme: sonuncuysan elenirsin', r[0] and r[1] == 5, r)
        r = await ev("""async()=>{const I=__irush;I.toGarage();I.startRun(I.stageEvent(I.LV.STAGES[5]));await CD();const o=[I.racers.length,I.racers[0].name];await T.wait(1);await lap(2);await RS();o.push(I.records.stages[6],document.getElementById('resBody').innerText.includes('fark'));return o}"""); ok('Düello: tek rakip, farkla kazanınca yıldız', r[0] == 1 and r[1] == 'Moda Mehmet' and r[2] == 3 and r[3], r)
        r = await ev("""async()=>{const I=__irush;I.toGarage();I.settings.car=11;I.startRun(I.stageEvent(I.LV.STAGES[4]));await CD();const o=[!!I.player.def.bike,I.G.mode];I.G.cup.score=99999;I.G.cup.left=.1;await T.wait(.4);await RS();o.push(I.state,I.records.stages[5]);I.settings.car=0;I.startRun(I.stageEvent(I.LV.STAGES[7]));await CD();o.push(I.traffic.cars.length>10,I.G.laps);return o}"""); ok('Drift bölümü (motor seçiliyken araba) ve trafikli yarış', r == [False, 'drift', 'results', 3, True, 1], r)
        r = await ev("""async()=>{const I=__irush;T.start('free');await T.wait(.4);const a=I.traffic.cars.length;T.start('race',{track:'bogaz'});await CD();const o=[a>20,I.traffic.cars.length,I.racers.length,I.G.kind];I.driver.add(5000,'test');await W(300);o.push(document.getElementById('bdPop').className,I.records.wraps.includes('serit'));I.toGarage();o.push(document.querySelector('#lvChip b').textContent);return o}"""); ok('Serbestte trafik var, yarışta yok; seviye atlama kartı', r[0] and r[1] == 0 and r[2] == 5 and r[3] is None and 'show' in r[4] and r[5] and int(r[6]) > 5, r)
        ok('Tarayıcı hatası yok', not ERR, ERR[:4]); await b.close()
    bad = [n for k, n in F.R if not k]; print(f'\n{len(F.R)-len(bad)}/{len(F.R)} geçti' + (': KALANLAR ' + '; '.join(bad) if bad else '')); sys.exit(bool(bad))
asyncio.run(run())
