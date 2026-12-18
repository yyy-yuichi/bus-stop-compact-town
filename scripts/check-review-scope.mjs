// Read only. Pass the folder made by reproduce-akiyoshidai.py --inventory,
// a snapshot of the walking service's index.json, and a separate output directory.
import {createServer} from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const [base,external,out]=process.argv.slice(2);
if (!base || !external || !out) throw Error('Expected: computed roads folder, index.json, new report folder');
// Mirror the Pages flags so that an omitted shell variable cannot silently omit stops.
for (const [,key,value] of fs.readFileSync('.github/workflows/pages.yml','utf8').matchAll(/^      (VITE_\w+): '([01])'/gm)) process.env[key]=value;
const load=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const data=f=>load('public/data/'+f), source=f=>load('src/data/'+f+'.json');
const ids=new Set(load(external)), bad=data('walk-unreachable.json').stops;
const extra=new Set(fs.readdirSync('src/data/boundary-walk').filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5)));
const origins=data('baked-bus-stops.geojson').features;
for (const s of origins) assert.equal(+ids.has(s.id)+Number(extra.has(s.id))+Number(Object.hasOwn(bad,s.id)),1,s.id);
const cities=source('stop-municipalities');
const server=await createServer({configFile:false,envFile:false,server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true},logLevel:'error'});
const a={};
try {
for(const name of ['stopCatalog','boardingGuide','boardingWalkingStudy','entranceRouteStudy','linkedEntranceStudy','bakedWalking','resolveMapFacilities','shunanPlatform6','kudamatsuHallEntrance','hikariHallEntrance','yanaiHallEntrance','hagiHallEntrance','prefectureHallEntrance','dailyEntranceRoutes','shimonosekiHallEntrance','facilityCatalog','facilityMapLocation','facilityFreshness'])
  Object.assign(a,await server.ssrLoadModule('/src/'+name+'.ts'));
const nat=a.nationalCatalog(data('review-national.geojson')).features;
const muni=a.municipalCatalog(data('review-stops.geojson'),data('review-routes.json'));
const guided=a.attachBoardingGuides([...nat,...muni],source('boarding-guide-study'));
const reviewed=a.attachLocationReviews(a.attachStudyWalks(guided),source('boarding-location-review'));
const all=a.addDailyEntrancePlatforms(a.addPrefectureHallPlatforms(a.addHagiPlatforms(a.addHikariPlatforms(a.addYanaiPlatforms(a.addKudamatsuPlatform(a.addShunanPlatforms(reviewed)))))));
assert.deepEqual(new Set(all.map(s=>s.id)),new Set(Object.keys(cities)));
const facilities=a.resolveMapFacilities(a.facilitySources.map(data)), prepared=a.prepareFacilities(facilities);
const csv=(name,rows)=>fs.writeFileSync(path.join(out,name),'\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n');
if (fs.existsSync(out) && fs.readdirSync(out).length) throw Error('Use a new or empty output folder');
fs.mkdirSync(out,{recursive:true});
const number=(m)=>Math.ceil(m/ a.WALKING_METERS_PER_MINUTE);
const basic=c=>a.bakedFacilityCandidates(c,prepared);
for (const name of ['flat','standard','threeKmh']) {
  let c=a.parseCatchment(load(path.join(base,name+'.json')));
  console.log(name,basic(c).map(b=>[b.facility.properties.name,number(b.meters)]).slice(0,6))
}
let rows=[],seen=new Set(),links=[],gaps=[],examples=[],detours=[],connected=new Set(),cached=new Map();
for (const stop of all) {
  const p=stop.properties,id=String(stop.id),city=cities[id],bw=p.boarding_walk, nat=p.source_kind==='national';
  const key=nat?a.nationalCatchmentId(stop):(bw?.id||id), coord=stop.geometry.coordinates;
  const review=p.boarding_guide?.review||p.boarding_guide?.assignment_hold;
  let file=null;
  if(!review&&nat&&!Object.hasOwn(bad,key)){
    if(a.entranceInputFor(key,coord)) file='public/data/entrance-walk/'+key+'.json';
    else file=extra.has(key)?'src/data/boundary-walk/'+key+'.json':path.join(base,'roads',key+'.json');
  }else if(!review&&bw?.url) file=decodeURIComponent(bw.url.replace(/^\//,'').split('?')[0]);
  if(nat&&Object.hasOwn(bad,key)&&!seen.has(key)){
    const gap=bad[key];gaps.push([city,p.name,key,gap,gap==null?'距離記録なし':gap<=60?'30m超60m以内':gap<=150?'60m超150m以内':'150m超']);
  }
  if(nat)seen.add(key);
  let list=[];
  if(file){
    // Different registration IDs may share the same rounded road file.
    const cacheKey=a.hasLinkedEntrance(key) ? file+'#'+id : file;
    let current=cached.get(cacheKey);
    if(!current){
      const c=a.parseCatchment(load(file));
      assert.equal(c.stopId,key);
      const candidates=basic(c);
      current=a.applyEntranceStudy(candidates,a.entranceStudyFor(c)??a.linkedEntranceStudy(c,coord,candidates,id),'confirmed').candidates;
      cached.set(cacheKey,current);
    }
    list=current;
  }
  let entrance;
  if(!review&&(bw||nat)){
    entrance=a.hikariHallCandidate(key,coord,facilities)??a.hagiHallCandidate(key,coord,facilities)??a.prefectureHallCandidate(key,coord,facilities)??a.dailyEntranceCandidate(key,coord,facilities);
    if(!entrance&&file) entrance=a.shunanEntranceCandidate(key,coord,facilities)??a.shimonosekiHallCandidate(key,coord,facilities)??a.kudamatsuHallCandidate(key,coord,facilities)??a.yanaiHallCandidate(key,coord,facilities);
    if(entrance)list=[...list.filter(x=>x.facility.id!==entrance.facility.id),entrance];
  }
  list=list.filter(c=>c.meters<=1000);
  for(const c of list) {
    connected.add(c.facility.id);
    if (c.entranceRoute) links.push([city,p.name,id,c.facility.properties.name,c.entranceRoute.endLabel||c.entranceRoute.label,c.entranceRoute.scope,c.entranceRoute.provisional,number(c.meters)]);
    const direct=a.distance(coord,c.roadPoint);
    if(!c.entranceRoute&&c.meters>=direct*3&&c.meters-direct>=300&&(c.group==='medical'||a.categoryOf(c.facility).id==='supermarket'))
      detours.push([city,p.name,id,c.facility.properties.name,c.facility.id,Math.round(direct),Math.round(c.meters)]);
    if(c.facility.id==='official-mrk09-atlas-hagi'||['mlit-p11-22-35:1476','mlit-p11-22-35:37','mlit-p11-22-35:38','mlit-p11-22-35:2112'].includes(id)&&['medical','shopping'].includes(c.group))
       examples.push([city,p.name,id,c.facility.properties.name,number(c.meters),c.entranceRoute?.endLabel||'近くの道路']);
  }
  rows.push([city,p.name,id,nat?'国':p.source_kind==='municipal'?'市町':'個別',key,file?'徒歩圏あり':entrance?'入口経路のみ':'徒歩圏なし',list.length,+list.some(c=>a.categoryOf(c.facility).id==='supermarket'),+list.some(c=>c.group==='medical'),+list.some(c=>c.entranceRoute)]);
}
const scope=[];
for(const city of [...new Set(Object.values(cities))].sort((a,b)=>a.localeCompare(b,'ja'))){
  const r=rows.filter(row=>row[0]===city), count=t=>r.filter(x=>x[3]===t).length;
  let n=new Set(r.filter(x=>x[3]==='国').map(x=>x[4]));
  scope.push([city,r.length,count('国'),count('市町'),count('個別'),n.size,[...n].filter(x=>!Object.hasOwn(bad,x)).length,gaps.filter(x=>x[0]===city).length,...[7,8,9].map(i=>r.filter(x=>x[i]).length)]);
}
const sum=scope.reduce((acc,r)=>r.map((n,i)=>i?(acc[i]||0)+n:'全県'),[]);
console.log({nat:nat.length,twoCityCatalog:muni.length,municipal:sum[3],all:all.length,ids:ids.size,extra:extra.size,missing:gaps.length,facilities:facilities.length,locationIssues:facilities.filter(a.hasMapLocationIssue).length,entrances:links.length,uniqueDestinations:new Set(links.map(x=>x[3])).size,sum,hagi:scope.find(r=>r[0]==='萩市')});
assert.equal(scope.length,19);assert.equal(all.length,6207);assert.equal(sum[3],995);assert.equal(sum[4],794);
assert.equal(ids.size,3657);assert.equal(extra.size,20);assert.equal(gaps.length,269);assert.equal(sum[5],3946);assert.equal(sum[6],3677);
csv('municipalities.csv',[['市町','全登録','国の登録','市町の登録','個別登録','国の位置','うち計算済','うち接続未確認','食品スーパー候補あり登録','医療候補あり登録','入口等経路あり登録'],...scope,sum]);
csv('all-stops.csv',[['市町','停留所','登録ID','区分','計算ID','対象','候補数','スーパーあり','医療あり','入口等経路あり'],...rows]);
csv('missing.csv',[['市町','停留所','座標','道路との間隔m','区分'],...gaps]);
csv('entrances.csv',[['市町','停留所','登録ID','施設','確認した終点','区分','暫定','目安分'],...links]);
csv('examples.csv',[['市町','停留所','登録ID','施設','目安分','確認した終点'],...examples]);
csv('detours.csv',[['市町','停留所','登録ID','施設','施設ID','近くの道路までの直線距離m','勾配込みの平地換算m'],...detours]);
csv('locations-review.csv',[['施設ID','施設名','登録分類','位置に課題','候補に掲載','市町等'],...facilities.filter(x=>a.categoryOf(x).id==='supermarket'||a.categoryOf(x).group==='medical').map(x=>[x.id,x.properties.name,a.categoryOf(x).id,+a.hasMapLocationIssue(x),+connected.has(x.id),x.properties.address||x.properties.city])]);
} finally {await server.close()}
