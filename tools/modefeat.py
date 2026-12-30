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

async def plaka(g, ev):
    await g.set_viewport_size({'width': 640, 'height': 440})
    r = await ev("""async()=>{const I=T.I,S=I.settings,$=(i)=>document.getElementById(i);S.car=0;if(I.state!=='menu')I.toGarage();await new Promise(r=>setTimeout(r,400));I.records.money=700;I.records.wraps=[];if(S.tune&&S.tune.gt)S.tune.gt.wrap='';I.showGarageCar();$('wsBtn').click();
      const bt=()=>[...$('wsWrap').children];const dis=bt().map(b=>b.disabled);bt()[4].click();const o=[I.state,bt().length,I.records.money,I.records.wraps.slice(),I.garageCar.paint.userData.wrapU.wrId.value,S.tune.gt.wrap];bt()[0].click();o.push(I.garageCar.paint.userData.wrapU.wrId.value);bt()[4].click();o.push(I.records.money,bt()[7].disabled);
      let n=0;I.garageCar.group.traverse(q=>{if(q.isMesh&&q.geometry.attributes.wrP)n++});o.push(n);return o}""")
    ok('Kaplama: satın alınır, bir kez ödenir, paran yetmeyen kapalı', r[1] == 8 and r[2] == 100 and r[3] == ['cini'] and r[4] == 4 and r[5] == 'cini' and r[6] == 0 and r[7] == 100 and r[8] and r[9] > 0, r)
    await g.fill('#wsPlate', '82 ab 12'); await g.click('#wsPlateOk'); a = await ev("()=>[T.I.settings.plate||null,document.getElementById('wsPlateMsg').className]")
    await g.fill('#wsPlate', ''); await g.type('#wsPlate', '27 dlr 027'); await g.keyboard.press('Enter'); b = await ev("()=>[T.I.settings.plate,document.getElementById('wsPlateMsg').className,T.I.state,document.getElementById('wsPlate').value]")
    ok('Plaka: geçersiz reddedilir, geçerli takılır, yazarken kısayol çalışmaz', a[1] == 'bad' and b == ['27 DLR 027', 'ok', 'menu', '27 DLR 027'], [a, b]); await g.screenshot(path=SHOTS + '/m_plaka.png')
    r = await ev("""async()=>{const I=T.I;document.getElementById('wsClose').click();T.start('race',{track:'bogaz'});await T.wait(.3);let own=0;I.player.car.group.traverse(q=>{if(q.isMesh&&q.material.userData.text)own+=q.material.userData.text==='27 DLR 027'});let others=0;I.world.scene.traverse(q=>{if(q.isMesh&&!Array.isArray(q.material)&&q.material.userData&&q.material.userData.text)others++});const U=I.player.car.paint.userData.wrapU;const s=JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>localStorage[k].includes('27 DLR')))||'{}');return [own,others,U.wrId.value,!!JSON.stringify(s).includes('cini')]}""")
    ok('Kaplama ve plaka yarışa taşınır, rakiplere geçmez, kaydedilir', r[0] >= 1 and r[0] == r[1] and r[2] == 4 and r[3], r)

async def vapur(g, ev):
    await g.set_viewport_size({'width': 640, 'height': 360})
    r = await ev("""async()=>{const I=T.I,S=I.settings;S.car=0;S.cam=0;I.setCam(0);I.records.money=100;T.start('free');await T.wait(.3);const F=I.carFerry,d=F.docks[0],v=T.put(d.wx+30*-d.nx,d.wz+30*-d.nz,d.h);await T.wait(.6);const a=[F.docked(0)];
      T.put(d.wx,d.wz,d.h+2.2);for(let i=0;i<60&&!I.G.ride;i++)await T.wait(.2);a.push(!!I.G.ride,I.records.money);
      let bad=0,ymin=9,jump=0,px=v.x,pz=v.z,py=v.y;window._rideWatch=setInterval(()=>{const q=I.player.veh;if(!Number.isFinite(q.x+q.y+q.z+q.h))bad++;ymin=Math.min(ymin,q.y)},50);window._ride=()=>[bad,ymin];
      for(let i=0;i<20&&I.G.ride&&I.G.ride.d<9;i++)await T.wait(.15);a.push(I.G.ride.ph,v.y.toFixed(2));return a}""")
    ok('Vapur: alanda durunca biner, ücret bir kez alınır', r[1] and r[2] == 75, r); await g.screenshot(path=SHOTS + '/m_vapur1.png')
    r = await ev("""async()=>{const I=T.I;for(let i=0;i<60&&I.G.ride&&I.G.ride.ph!=='sail';i++)await T.wait(.3);await T.wait(1);return [I.G.ride.ph,document.getElementById('rideSkip').className]}"""); await g.screenshot(path=SHOTS + '/m_vapur2.png')
    ok('Vapur: güverteye çıkar, geç düğmesi görünür', r == ['sail', ''], r)
    r = await ev("""async()=>{const I=T.I;let n=0;while(I.G.ride&&I.G.ride.ph==='sail'&&I.carFerry.u<.5&&n++<200)await T.wait(.2);const o=[I.carFerry.u,I.player.veh.x,I.G.ride.ph];return o}"""); await g.screenshot(path=SHOTS + '/m_vapur3.png')
    await ev("async()=>{document.getElementById('camBtn').click();await T.wait(.6)}"); await g.screenshot(path=SHOTS + '/m_vapur4.png')
    ok('Vapur: Boğaz ortasına kendi hızıyla gelir', 0.4 < r[0] < 0.75 and r[2] == 'sail', r)
    r = await ev("""async()=>{const I=T.I;let n=0;while(I.G.ride&&n++<300)await T.wait(.2);await T.wait(.3);const v=I.player.veh,w=_ride();clearInterval(_rideWatch);const d=I.carFerry.docks[1];const s0=v.x;const h=v.h;T.key('KeyW',true);await T.wait(1.6);T.up();return [I.G.ride,w,Math.hypot(s0-d.wx,v.y)<8,+(v.y).toFixed(2),+v.speed.toFixed(1),(I.records.stat||{}).ferry,document.body.className,I.player.veh.y]}""")
    ok('Vapur: karşı yakada iner, kontrol geri gelir, hatalı konum yok', r[0] is None and r[1][0] == 0 and r[1][1] > -5 and r[2] and r[4] > 2 and r[5] == 1 and 'riding' not in r[6], r); await g.screenshot(path=SHOTS + '/m_vapur5.png')
    r = await ev("""async()=>{const I=T.I,F=I.carFerry,d=F.docks[1];T.put(d.wx,d.wz,0);for(let i=0;i<60&&!I.G.ride;i++)await T.wait(.2);for(let i=0;i<60&&I.G.ride&&I.G.ride.ph!=='sail';i++)await T.wait(.3);await T.wait(.5);document.getElementById('rideSkip').click();await new Promise(r=>setTimeout(r,900));await T.wait(.3);const a=[I.G.ride&&I.G.ride.ph,F.u];let n=0;while(I.G.ride&&n++<100)await T.wait(.2);a.push(I.G.ride,Math.hypot(I.player.veh.x-F.docks[0].wx,I.player.veh.z-F.docks[0].wz)<4);
      const e=F.docks[0];await T.wait(1.5);a.push(!!I.G.ride);return a}""")
    ok('Vapur: dönüş ve geç düğmesi, inince hemen geri bindirmez', r[0] == 'leave' and r[1] == 0 and r[2] is None and r[3] and not r[4], r)
    r = await ev("""async()=>{const I=T.I,F=I.carFerry,d=F.docks[0];T.put(d.x-d.nx*40,d.z-d.nz*40,0);await T.wait(.4);T.put(d.wx,d.wz,0);for(let i=0;i<60&&!I.G.ride;i++)await T.wait(.2);const a=[!!I.G.ride];await T.wait(.6);T.start('race',{track:'bogaz'});await T.wait(.4);a.push(I.G.ride,I.player.veh.y,document.body.className.includes('riding'));T.start('free');await T.wait(.3);T.put(330,342,0);await T.wait(.5);a.push(F.to,F.t<1||F.u===1);return a}""")
    ok('Vapur: binerken mod değişince temiz çıkar; vapur oyuncunun yakasına gelir', r[0] and r[1] is None and r[2] == 0 and not r[3] and r[4] == 1 and r[5], r)

async def ikili(g, ev):
    r = await ev("""async()=>{const I=T.I,S=I.settings;S.car=0;T.start('free');await T.wait(.3);window._n0=I.world.scene.children.length;let L=0;I.world.scene.traverse(o=>{if(o.isLight)L++});window._l0=L;I.toGarage();Object.assign(S,{mode:'duo',track:'bogaz',time:'day',weather:'clear'});document.getElementById('goBtn').click();await new Promise(r=>setTimeout(r,300));const o=[I.state,!document.getElementById('duoStart').classList.contains('hidden'),document.getElementById('duoP1').textContent,document.getElementById('duoP2').textContent];document.getElementById('duoNext').click();document.getElementById('duoSame').click();o.push(document.getElementById('duoP2').textContent);return o}""")
    ok('İkili: başlatma penceresi, araç seçimi', r[0] == 'menu' and r[1] and r[4] == r[2], r); await g.screenshot(path=SHOTS + '/m_duo0.png')
    r = await ev("""async()=>{const I=T.I;await I.warmCity('ekran');document.getElementById('duoGo').click();await new Promise(r=>setTimeout(r,800));const D=I.G.duo;let L=0;I.world.scene.traverse(o=>{if(o.isLight)L++});const o=[!!D,I.traffic.cars.length,L===_l0,D.p[0].veh!==D.p[1].veh,D.p[0].paint!==D.p[1].paint];T.key('KeyW',true);await new Promise(r=>setTimeout(r,1500));o.push(D.p[0].veh.speed<.5);T.up();while(I.G.countdown>0)await new Promise(requestAnimationFrame);
      const V=D.p.map(p=>p.veh),x=V.map(v=>v.speed);T.key('KeyW',true);await T.max(1.5,()=>0);o.push(V[0].speed>5,V[1].speed<1.5);T.up();T.key('ArrowUp',true);T.key('ArrowRight',true);const h=V[1].h;await T.max(1.5,()=>0);o.push(V[1].speed>5,Math.abs(V[1].h-h)>.05,D.inp[0].throttle===0);T.up();return o}""")
    ok('İkili: iki araç ayrı tuşlarla sürülür, trafik yok, ışık sayısı aynı', r[0] and r[1] == 0 and all(r[2:]), r); await g.screenshot(path=SHOTS + '/m_duo1.png'); await g.set_viewport_size({'width': 480, 'height': 270})
    r = await ev("""async()=>{const I=T.I,D=I.G.duo,V=D.p.map(p=>p.veh),q=I.M.samplePath(D.P,120,0),h=Math.atan2(q.dx,q.dz);V[0].reset(q.x,q.z,h);V[1].reset(q.x+q.dx*9,q.z+q.dz*9,h);V[0].vx=q.dx*22;V[0].vz=q.dz*22;V[0].vf=22;await T.wait(.8);const o=[V[1].speed>4,Math.hypot(V[0].x-V[1].x,V[0].z-V[1].z)>2.5];T.key('KeyP',true);T.up();await new Promise(r=>setTimeout(r,300));o.push(I.state);document.getElementById('resumeBtn')?document.getElementById('resumeBtn').click():I.input.emit('pause');await new Promise(r=>setTimeout(r,200));o.push(I.state);return o}""")
    ok('İkili: çarpışmada itme, duraklat ve devam', r[0] and r[1] and r[2] == 'paused' and r[3] == 'play', r)
    r = await ev("""async()=>{const I=T.I,D=I.G.duo,go=async(i,to)=>{const P=D.P,v=D.p[i].veh;let s=D.pr[i].s;const end=to*P.len+ (to>=2?6:0);let a=D.pr[i].lap*P.len+D.pr[i].s;while(a<end&&D.pr[i].fin==null){a+=52;const q=I.M.samplePath(P,a%P.len,0);v.reset(q.x,q.z,Math.atan2(q.dx,q.dz));v.vf=10;await new Promise(r=>requestAnimationFrame(()=>r()))}};
      await go(1,1.3);const o=[D.pr[1].lap,D.pr[0].lap,document.querySelector('#dp1 .dPos').textContent,document.querySelector('#dp0 .dPos').textContent];await go(1,2.02);o.push(D.pr[1].fin!=null,I.state,D.wait>20);await go(0,2.02);o.push(D.pr[0].fin!=null);await new Promise(r=>setTimeout(r,2600));o.push(I.state,document.getElementById('resTitle').textContent,I.duoSeries.slice());return o}""")
    ok('İkili: tur, sıra, bitiş ve kazanan doğru', r[0] == 1 and r[1] == 0 and r[2] == '1.' and r[3] == '2.' and r[4] and r[5] == 'play' and r[6] and r[7] and r[8] == 'results' and r[9].startswith('2. Oyuncu') and r[10] == [0, 1], r); await g.screenshot(path=SHOTS + '/m_duo2.png')
    r = await ev("""async()=>{const I=T.I;document.getElementById('againBtn').click();await new Promise(r=>setTimeout(r,700));const o=[I.state,!!I.G.duo,I.duoSeries.join()];const D=I.G.duo;while(I.G.countdown>0)await new Promise(requestAnimationFrame);D.pr[0].fin=I.G.t;D.wait=.2;await T.wait(.6);await new Promise(r=>setTimeout(r,1800));o.push(I.state,document.getElementById('resTitle').textContent);I.toGarage();await new Promise(r=>setTimeout(r,300));T.start('free');await T.wait(.5);let L=0;I.world.scene.traverse(q=>{if(q.isLight)L++});o.push(I.G.duo,document.body.className,L===_l0,I.world.scene.children.length-_n0,I.traffic.cars.length>20,I.player.def.id);const v=I.player.veh;T.key('KeyW',true);await T.wait(1);T.up();o.push(v.speed>3);return o}""")
    ok('İkili: rövanş, süre dolunca biter, sonra tek kişilik oyun bozulmaz', r[0] == 'play' and r[1] and r[2] == '0,1' and r[3] == 'results' and r[4].startswith('1. Oyuncu') and r[5] is None and 'duo' not in r[6] and r[7] and r[8] <= 0 and r[9] and r[11], r); await g.screenshot(path=SHOTS + '/m_duo3.png')

async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=F.ARGS)
        c = await b.new_context(viewport={'width': 960, 'height': 540}); g = await c.new_page()
        g.on('pageerror', lambda e: ERR.append(str(e)[:300])); g.on('console', lambda m: ERR.append(m.text[:300]) if m.type == 'error' and 'net::' not in m.text else None)
        await g.goto(F.URL); await g.wait_for_function('window.__irush && __irush.warm.done.rt', timeout=120000); await g.evaluate(F.HELP)
        for n in ('kurye', 'drift', 'plaka', 'vapur', 'ikili'):
            if want(n) and n in globals():
                print('\n— ' + n); await globals()[n](g, g.evaluate)
        ok('Tarayıcı hatası yok', not ERR, ERR[:4]); await b.close()
    bad = [n for k, n in F.R if not k]; print(f'\n{len(F.R) - len(bad)}/{len(F.R)} geçti' + (': KALANLAR ' + '; '.join(bad) if bad else '')); sys.exit(bool(bad))
if __name__ == '__main__': asyncio.run(run())
