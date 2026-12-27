import * as M from '../src/map.js';
const t=Date.now();
M.buildMap();
console.log('ms',Date.now()-t);
console.log('roads',M.roads.length,'segs',M.segments.length,'buildings',M.buildings.length,'trees',M.trees.length,'lamps',M.lamps.length,'signs',M.signs.length);
console.log('landmarks',Object.keys(M.landmarks).map(k=>k+':'+(M.landmarks[k].x!==undefined?M.landmarks[k].x.toFixed(0)+','+M.landmarks[k].z.toFixed(0):'')).join(' '));
console.log('race len',M.paths.race.len.toFixed(0),'traffic paths',M.paths.traffic.length, M.paths.traffic.map(p=>p.path.len.toFixed(0)).join(','));
console.log('dest',M.destinations.length);
const sp=M.spawnPoint(); console.log('spawn',sp, 'sdf',M.sdfAt(sp.x,sp.z).toFixed(2));
const rp=M.spawnPoint('race'); console.log('race spawn',rp,'sdf',M.sdfAt(rp.x,rp.z).toFixed(2));
// race path clearance check
let bad=0,minS=99; for(let s=0;s<M.paths.race.len;s+=2){const p=M.samplePath(M.paths.race,s); const d=M.sdfAt(p.x,p.z); if(d<1.2){bad++;} minS=Math.min(minS,d);} console.log('race path low-clearance samples',bad,'min',minS.toFixed(2));
for(const tp of M.paths.traffic){let b=0;for(let s=0;s<tp.path.len;s+=3){const p=M.samplePath(tp.path,s,tp.lane);if(M.sdfAt(p.x,p.z)<0.8)b++;} if(b) console.log('traffic lane',tp.lane,'len',tp.path.len.toFixed(0),'bad',b);}
const styles={};for(const b of M.buildings)styles[b.style]=(styles[b.style]||0)+1;console.log(styles);
