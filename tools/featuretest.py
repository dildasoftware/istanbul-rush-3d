"""Özellik testi: her özelliği gerçek oyunda çalıştırır ve sonucunu ölçer.
Kullanım: python3 tools/featuretest.py   (docs/index.html üzerinde, yazılımsal WebGL ile)"""
import asyncio, io, sys, os, pathlib
from playwright.async_api import async_playwright
from PIL import Image, ImageChops, ImageStat
URL = 'file://' + str(pathlib.Path(__file__).resolve().parent.parent / 'docs' / 'index.html')
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-networking', '--no-first-run']
R, ERR = [], []
def ok(name, cond, val=''):
    R.append((bool(cond), name)); print(('GEÇTİ ' if cond else 'KALDI ') + name.ljust(52) + str(val), flush=True)

HELP = """()=>{const I=window.__irush,s=I.settings;const P=I.perf;for(const k of ['bloomOff','shadowOff','reflOff'])Object.defineProperty(P,k,{get:()=>false,set(){}});Object.defineProperty(P,'scale',{get:()=>1,set(){}});
 Object.assign(s,{tutorialDone:true,perfHinted:true,portraitOk:true,tiltTried:true,quality:'medium',car:0});s.ctl.lane=0;document.body.classList.add('portraitOk');
 const T=window.T={I,keys:new Set(),
  wait:(sec)=>new Promise(r=>{const t0=I.G.t||0,w=performance.now();const f=()=>{((I.G.t||0)-t0>=sec||performance.now()-w>sec*1000*8+4000)?r():requestAnimationFrame(f)};requestAnimationFrame(f)}),
  key(c,on){window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code:c,key:c,bubbles:true}));on?T.keys.add(c):T.keys.delete(c)},
  up(){for(const k of [...T.keys])T.key(k,false)},
  start(mode,o={}){T.up();if(I.state!=='menu')I.toGarage();Object.assign(s,{mode,time:'day',weather:'clear'},o);I.applyTimeSetting(true);I.startRun();I.setCam(0)},
  put(x,z,h,kmh=0){const v=I.player.veh;v.reset(x,z,h);const q=kmh/3.6;v.vx=Math.sin(h)*q;v.vz=Math.cos(h)*q;v.vf=q;I.snapCam();for(const c of I.traffic.cars)if(Math.hypot(c.x-x,c.z-z)<60)c.s+=130;return v},
  clearTraffic(){for(const c of I.traffic.cars){c.s=0;}},
  max:async(sec,f)=>{let m=-1e9;const t0=I.G.t,w=performance.now();while(I.G.t-t0<sec&&performance.now()-w<sec*8000+4000){await new Promise(requestAnimationFrame);m=Math.max(m,f())}return m},
  min:async(sec,f)=>-(await T.max(sec,()=>-f()))};}"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=ARGS)
        c = await b.new_context(viewport={'width': 640, 'height': 360}); g = await c.new_page()
        g.on('pageerror', lambda e: ERR.append(str(e)[:300])); g.on('console', lambda m: ERR.append(m.text[:300]) if m.type == 'error' and 'net::' not in m.text else None)
        await g.goto(URL); await g.wait_for_function('window.__irush && __irush.state==="menu"', timeout=120000); await g.evaluate(HELP)
        ev = g.evaluate
        async def shot(): return Image.open(io.BytesIO(await g.screenshot())).convert('RGB')
        def diff(a, b2, box=None):
            if box: a, b2 = a.crop(box), b2.crop(box)
            return sum(ImageStat.Stat(ImageChops.difference(a, b2)).mean) / 3
        lum = lambda im, box: sum(ImageStat.Stat(im.crop(box)).mean) / 3
        hud = "()=>{for(const e of document.querySelectorAll('body > *:not(canvas)'))if(!e.querySelector('canvas')||e.id==='hud')e.style.visibility='hidden'}"

        print('\n— Görsellik ve ışık')
        r = await ev("""async()=>{T.start('free');T.put(-94,25,Math.PI);await T.wait(2.5);let cc=0,met=0;T.I.player.car.group.traverse(o=>{const m=o.material;if(m&&m.clearcoat>cc){cc=m.clearcoat;met=m.metalness}});const f0=T.I.liveRefl.faces;await T.wait(1.5);return [cc,met,T.I.liveU.liveOn.value,T.I.liveRefl.faces-f0]}""")
        ok('Kaporta: vernik (clear coat) ve metalik boya', r[0] >= .8 and r[1] > .1, f'vernik {r[0]:.2f} metalik {r[1]:.2f}')
        ok('Kaportada canlı çevre yansıması yenileniyor', r[2] > .9 and r[3] > 0, f'{r[3]} yüz')
        r = await ev("""()=>{let o={};T.I.world.scene.traverse(m=>{const a=m.material;if(a===T.I.world.mats.road)o={n:!!a.normalMap,r:!!a.roughnessMap,m:!!a.map}});return o}""")
        ok('Asfalt: renk, normal ve pürüzlülük haritası (PBR)', r.get('n') and r.get('r') and r.get('m'), r)
        r = await ev("""()=>{let s=null;T.I.world.scene.traverse(o=>{if(o.isDirectionalLight&&o.castShadow)s=o});return s?[s.shadow.mapSize.x,!!s.shadow.map]:null}""")
        ok('Dinamik gölge haritası', r and r[1], r)
        await ev(hud)
        await ev("async()=>{T.start('free',{time:'night',weather:'rain'});T.put(-94,25,Math.PI);await T.wait(4)}")
        w = await ev("()=>[T.I.wetU.wetAmt.value,T.I.wetU.reflOn.value]")
        a = await shot(); a2 = await shot(); base = diff(a, a2, (0, 200, 640, 360))
        await ev("()=>{const u=T.I.wetU.reflOn;T.sv=Object.getOwnPropertyDescriptor(u,'value');Object.defineProperty(u,'value',{get:()=>0,set(){},configurable:true})}"); await g.wait_for_timeout(900); b2 = await shot()
        await ev("()=>{const u=T.I.wetU.reflOn;Object.defineProperty(u,'value',{value:1,writable:true,configurable:true,enumerable:true})}")
        d = diff(a, b2, (0, 200, 640, 360)); ok('Islak zeminde yansıma ekranda görünüyor', w[0] > .5 and w[1] > .5 and d > base * 1.3 + .6, f'yansıma kapalıyken fark {d:.1f}, doğal fark {base:.1f}')
        await ev("async()=>{T.start('free',{time:'night'});T.put(-560,-577.5,-1.75);await T.wait(3)}"); a = await shot(); hi = await ev("()=>[T.I.lampU.headI.value,T.I.player.beamMat.uniforms.op.value]")
        await ev("()=>{const u=T.I.lampU.headI;Object.defineProperty(u,'value',{get:()=>0,set(){},configurable:true});T.I.player.spot.visible=false}"); await g.wait_for_timeout(900); b2 = await shot()
        await ev("()=>{const u=T.I.lampU.headI;Object.defineProperty(u,'value',{value:2,writable:true,configurable:true,enumerable:true})}")
        box = (200, 130, 440, 230); ok('Gece farlar yolu aydınlatıyor, hüzme var', hi[0] > 1 and hi[1] > 0 and lum(a, box) > lum(b2, box) * 1.15, f'far açık {lum(a,box):.0f} kapalı {lum(b2,box):.0f}')

        print('\n— Atmosfer')
        r = await ev("""async()=>{const o=[];T.start('free');for(const [x,z,h] of [[-380,-296,1.57],[-60,-656,1.57],[-645,-580,-1.6],[-788,420,0]]){T.put(x,z,h);await T.wait(5);o.push(T.I.haze.mist[0]*1000)}return o}""")
        ok('Pus semte göre değişiyor: orman > köprü > cadde', r[2] > r[1] > r[0] and r[3] > r[0], ' '.join(f'{x:.2f}' for x in r))
        async def move(name, cam, box, th):
            await ev("async(q)=>{T.start('free');T.put(q[6],q[7],0);T.I.camOverride([q[0],q[1],q[2]],[q[3],q[4],q[5]],40);await T.wait(2.5)}", cam); a = await shot(); await ev("()=>T.wait(1.3)"); b3 = await shot(); d = diff(a, b3, box); await ev("()=>T.I.camOverride(null)"); ok(name, d > th, f'fark {d:.2f}')
        await move('Ağaçlar rüzgârda sallanıyor (Belgrad Ormanı)', [-600, 4, -575, -640, 11, -590, -590, -575], (80, 20, 560, 200), .5)
        await move('Boğaz suyu dalgalanıyor', [-60, 9, -560, 40, -7, -600, -110, -560], (80, 160, 560, 340), 1.5)
        r = await ev("async()=>{T.start('free');T.put(-600,-575,-1.6);await T.wait(1);const f=T.I.world.fallLeaves;const a=f&&f.visible;T.put(-380,-296,1.57);await T.wait(.6);return [a,f&&f.visible]}")
        ok('Yaprak dökülmesi yalnız ormanda', r[0] and not r[1], r)

        print('\n— Sürüş ve hız hissi')
        r = await ev("""async()=>{T.start('free');const I=T.I,o=[];for(const k of [0,110,220]){const v=T.put(-690,-380,0,k);T.key('KeyW',k>0);const f=await T.max(1.6,()=>{if(k){const q=k/3.6;v.vz=q;v.vx=0;v.vf=q;v.h=0;v.x=-690;if(v.z>-150)v.z=-380}return I.camera.fov});T.up();o.push(I.camera.fov)}return o}""")
        ok('Hızlandıkça görüş açısı açılıyor', r[0] + 6 < r[1] < r[2] - 3, ' → '.join(f'{x:.0f}°' for x in r))
        r = await ev("""async()=>{const I=T.I,v=I.player.veh,f=async(k)=>{const a=[];T.put(-690,-380,0,k);await T.max(1.6,()=>{const q=k/3.6;v.vz=q;v.vx=0;v.vf=q;v.h=0;v.x=-690;if(v.z>-150)v.z=-380;a.push(I.camera.position.x);return 0});const m=a.slice(4);let s=0;for(let i=1;i<m.length;i++)s+=Math.abs(m[i]-m[i-1]);return s/m.length*1000};return [await f(50),await f(230)]}""")
        ok('Yüksek hızda hafif kamera titreşimi', r[1] > r[0] + .5, f'50 km/s {r[0]:.1f} mm, 230 km/s {r[1]:.1f} mm')
        r = await ev("""async()=>{const I=T.I,out=[];for(const k of ['KeyA','KeyD']){const v=T.put(-690,-380,0,90);T.key('KeyW',true);T.key(k,true);let e=0;await T.max(.9,()=>{const q=I.player.car.visual.rotation.z;if(Math.abs(q)>Math.abs(e))e=q;return 0});T.up();out.push(e*57.3)}
          let v=T.put(-690,-380,0,110);await T.wait(.5);T.key('KeyS',true);const br=await T.max(.8,()=>I.player.car.visual.rotation.x*57.3);T.up();v=T.put(-690,-380,0,0);await T.wait(.8);T.key('KeyW',true);const ac=await T.min(.9,()=>I.player.car.visual.rotation.x*57.3);T.up();return [...out,br,ac]}""")
        ok('Virajda gövde yana yatıyor (iki yönde ters)', r[0] * r[1] < 0 and min(abs(r[0]), abs(r[1])) > .8, f'{r[0]:.1f}° / {r[1]:.1f}°')
        ok('Frende öne dalıyor, gazda arkaya çöküyor', r[2] > .5 and r[3] < -.3, f'fren {r[2]:.1f}°, gaz {r[3]:.1f}°')
        r = await ev("""async()=>{const I=T.I;const v=T.put(-690,-400,0,95);const n0=I.skid.n,e0=I.parts.i;T.key('KeyW',true);T.key('KeyD',true);T.key('Space',true);const sk=await T.max(1.3,()=>v.skid);T.up();return [I.skid.n-n0,I.parts.i-e0,sk]}""")
        ok('Drift: lastik izi ve duman', r[0] > 4 and r[1] != 0, f'{r[0]} iz parçası, {r[1]} duman, kayma {r[2]:.2f}')
        r = await ev("""async()=>{const I=T.I;const v=T.put(-690,-400,0,140);await T.wait(.2);const n0=I.skid.n;T.key('KeyS',true);T.key('Space',true);await T.wait(1.2);T.up();return I.skid.n-n0}""")
        ok('Sert frende lastik izi', r > 2, r)
        r = await ev("""async()=>{const I=T.I,v=I.player.veh;I.settings.ctl.blur=true;T.put(-690,-380,0,210);T.key('KeyW',true);const m=await T.max(1.4,()=>{const q=58;v.vz=q;v.vx=0;v.vf=q;v.h=0;v.x=-690;if(v.z>-150)v.z=-380;return I.grade?I.grade.uniforms.blur.value:-1});T.up();return m}""")
        ok('Hız bulanıklığı', r > .005, f'{r:.3f}')

        print('\n— Oyun özellikleri')
        r = await ev("""async()=>{T.start('free');const I=T.I,n=I.acts.nazars.find(q=>!q.got);const c=I.records.nazar.length;T.put(n.x,n.z,0);await T.wait(.6);return [c,I.records.nazar.length,I.acts.nazars.length]}""")
        ok('Nazar boncuğu toplama', r[1] == r[0] + 1, r)
        r = await ev("""async()=>{const I=T.I,q=I.acts.radars[0];delete I.records.radar[q.id];T.put(q.x-q.dx*18,q.z-q.dz*18,Math.atan2(q.dx,q.dz),120);T.key('KeyW',true);await T.wait(1.4);T.up();return I.records.radar[q.id]||0}""")
        ok('Hız radarı ölçüyor', 90 < r < 200, f'{r} km/s')
        r = await ev("""async()=>{const I=T.I,q=I.M.ramps[0];const v=T.put(q.x-q.dx*30,q.z-q.dz*30,q.ang,125);T.key('KeyW',true);const y=await T.max(2,()=>v.y);T.up();return y}""")
        ok('Rampadan atlama', r > .8, f'{r:.1f} m yükseldi')
        r = await ev("""async()=>{const I=T.I,q=I.acts.zones[3],p=I.M.pointAt(q.road,q.s0+30);T.put(p.x,p.z,Math.atan2(p.dx,p.dz));await T.wait(.5);return [q.name,q.active]}""")
        ok('Drift bölgesi (Orman Virajları) açılıyor', r[1], r)
        r = await ev("""async()=>{const I=T.I,s=I.M.stations[0];I.records.money=5000;const v=T.put(s.x,s.z-4,1.57);v.fuel=.3;v.damage=.3;await T.wait(2.2);return [v.fuel,v.damage,I.records.money]}""")
        ok('Benzinlik: yakıt ve tamir', r[0] > .95 and r[1] == 0 and r[2] < 5000, r)
        r = await ev("""async()=>{T.start('taxi');await T.wait(.8);const I=T.I,t=I.G.taxi;const a=t.phase;T.put(t.pick.rx??t.pick.x,t.pick.rz??t.pick.z,0);await T.wait(2.5);const t2=I.G.taxi,b=t2&&t2.phase,m=I.records.money;if(t2&&t2.dst){T.put(t2.dst.x,t2.dst.z,0);await T.wait(3)}return [a,b,I.records.money-m]}""")
        ok('Taksi: yolcu al, bırak, para kazan', r[0] == 'pick' and r[1] == 'drop' and r[2] > 0, r)
        r = await ev("""async()=>{T.start('police');await T.wait(5);return [T.I.police.cops.length,T.I.police.heat]}""")
        ok('Polis kovalamacası', r[0] > 0, f'{r[0]} polis aracı')
        for t in ['bogaz', 'yarimada', 'kopru', 'anadolu', 'buyuk', 'orman', 'marmara']:
            r = await ev("""async(t)=>{T.start('race',{track:t});await T.wait(6.5);const I=T.I,v=I.player.veh;const x=v.x,z=v.z;T.key('KeyW',true);await T.wait(2.2);T.up();return [I.M.paths.trackId,Math.hypot(v.x-x,v.z-z),I.traffic.blob.visible]}""", t)
            ok(f'Yarış pisti: {t}', r[0] == t and r[1] > 8, f'{r[1]:.0f} m gidildi')
        r = await ev("""async()=>{T.start('time',{track:'yarimada'});await T.wait(5);return T.I.G.laps}"""); ok('Zamana karşı', r == 1, r)
        await ev("()=>T.I.toGarage()")
        r = await ev("""async()=>{const I=T.I,o=[];const n=I.settings.car;for(let i=0;i<11;i++){I.settings.car=i;T.start('free');await T.wait(.5);T.key('KeyW',true);const k=await T.max(1.6,()=>I.player.veh.kmh);T.up();o.push([I.player.def.name,Math.round(k)])}I.settings.car=n;return o}""")
        ok('11 aracın hepsi hareket ediyor', len(r) == 11 and all(k > 12 for _, k in r), ', '.join(f'{n} {k}' for n, k in r))
        r = await ev("""async()=>{const I=T.I,o=[];T.start('free');for(let i=0;i<5;i++){I.setCam(i);await T.wait(.5);o.push(Number.isFinite(I.camera.position.x)&&I.camera.fov>30)}I.setCam(0);return o}"""); ok('5 kamera açısı', all(r), r)
        n = 0
        for t in ['sunset', 'day', 'night', 'cycle']:
            for w in ['clear', 'cloudy', 'rain', 'storm', 'fog', 'lodos', 'snow']:
                r = await ev("""async([t,w])=>{T.start('free',{time:t,weather:w});T.put(-560,-577.5,-1.75);await T.wait(.5);return T.I.world.weather}""", [t, w]); im = await shot(); s = ImageStat.Stat(im); n += r == w and 3 < sum(s.mean) / 3 < 245 and sum(s.stddev) / 3 > 5
        ok('4 zaman × 7 hava (28 birleşim) çiziliyor', n == 28, f'{n}/28')
        r = await ev("""async()=>{T.start('free');await T.wait(.5);T.I.enterPhoto();await new Promise(r=>setTimeout(r,600));const a=T.I.state;T.I.exitPhoto();await new Promise(r=>setTimeout(r,300));return [a,T.I.state]}"""); ok('Fotoğraf modu', r[0] == 'photo' and r[1] != 'photo', r)
        r = await ev("""async()=>{const I=T.I,o={};for(const [lv,car,k] of [[2,0,60],[2,0,115],[2,0,190],[1,0,190],[0,0,190],[3,0,80],[2,8,45],[2,8,75],[2,8,150],[1,8,150]]){I.settings.car=car;I.settings.ctl.crashLv=lv;T.start('free');const v=T.put(-764,262,Math.PI/2,k);let r='hasar';await T.max(1.4,()=>{if(I.crash.on&&I.crash.state)r=I.crash.state.dead?'ağır':'takla';return 0});o[(car?'motor':'araba')+' '+['kapalı','hafif','dengeli','gerçekçi'][lv]+' '+k]=r;I.toGarage()}I.settings.car=0;I.settings.ctl.crashLv=2;return o}""")
        ok('Kaza hassasiyeti: yavaşta yalnız hasar, hızlıda takla', list(r.values()) == ['hasar', 'takla', 'ağır', 'takla', 'hasar', 'takla', 'hasar', 'takla', 'ağır', 'takla'], r)
        r = await ev("""async()=>{const I=T.I;I.settings.ctl.crashLv=2;T.start('free');T.put(-764,262,Math.PI/2,190);await new Promise(r=>{const t0=performance.now(),f=()=>{!document.getElementById('deadBox').classList.contains('hidden')||performance.now()-t0>45000?r():setTimeout(f,200)};f()});const a=!document.getElementById('deadBox').classList.contains('hidden');document.getElementById('deadGo').click();await T.wait(.5);return [a,I.crash.on,I.player.veh.damage,I.M.sdfAt(I.player.veh.x,I.player.veh.z)>1]}""")
        ok('Ağır kazadan sonra kaldığın yerden devam', r[0] and not r[1] and .2 < r[2] < .5 and r[3], r)
        r = await ev("""async()=>{const I=T.I,b=I.badges,n=b.count(),m=I.records.money;I.addBadge('launch',5);await new Promise(r=>setTimeout(r,700));const p=document.getElementById('bdPop'),sh=p.classList.contains('show'),tx=p.textContent;I.toGarage();await new Promise(r=>setTimeout(r,500));document.getElementById('bdBtn').click();return [b.count()-n,I.records.money-m,sh,document.querySelectorAll('.bd').length,document.querySelectorAll('.bd.ok').length,b.total]}""")
        ok('Rozet açılıyor, ödül veriyor, listede görünüyor', r[0] >= 1 and r[1] >= 300 and r[2] and r[3] == r[5] and r[4] >= 1, r); await ev("()=>document.getElementById('bdClose').click()")

        print('\n— Yeni yapılar')
        r = await ev("""()=>{const M=T.I.M,L=M.landmarks;return {kopru:M.BRIDGES.length,sur:L.walls.length,kapi:L.walls.filter(w=>w.gate).length,fener:L.lighthouses.map(f=>M.zoneAt(f.x-f.side*-1*9,f.z)),orman:M.trees.filter(t=>t.type===3).length}}""")
        ok('Köprü, surlar, Altın Kapı, fenerler, orman yerinde', r['kopru'] == 3 and r['sur'] >= 4 and r['kapi'] == 1 and len(r['fener']) == 2 and r['orman'] > 1500, r)
        ok('Tarayıcı hatası yok', not ERR, ERR[:4]); await b.close()
    bad = [n for k, n in R if not k]; print(f'\n{len(R) - len(bad)}/{len(R)} geçti' + (': KALANLAR ' + '; '.join(bad) if bad else '')); sys.exit(bool(bad))
if __name__ == '__main__': asyncio.run(main())
