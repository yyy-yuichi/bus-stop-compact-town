import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { presentationFiles } from './presentation-files.mts';
import { startupAssets, startupPaths } from './startup-assets.mts';
const root=process.argv[2] || 'dist';
const walkDataUrl=process.env.VITE_WALK_DATA_URL;
const presentation=process.env.VITE_PRESENTATION_RELEASE === '1';
if(presentation && (!walkDataUrl || process.env.VITE_BOARDING_STUDY !== '1' || process.env.VITE_ENTRANCE_STUDY !== '1')) {
 throw Error('Presentation release requires the regular walking data, boarding locations, and entrance routes');
}
const assets = presentation ? startupAssets(process.cwd()) : [];
const generated = new Map(assets.map(asset => [asset.fileName, asset.content]));
const retained=presentation ? new Set(['index.html', ...presentationFiles(process.cwd(), process.env.VITE_ENTRANCE_STUDY === '1'), ...generated.keys()]) : null;
const files=fs.readdirSync(root,{recursive:true}).filter(f=>fs.statSync(path.join(root,f)).isFile());
for(const f of files){
 const normalized=f.split(path.sep).join('/');
 if(presentation && /^assets\/(review-|route-living-|WalkingPanel-|walking-onoda|transport-source-review|boarding-location-confirmation|index-.*\.json$)/.test(normalized)) throw Error(`Prototype or redundant asset in presentation build: ${normalized}`);
 if(/^assets\/[^/]+\.json$/.test(normalized)){
  JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
  continue;
 }
 if(presentation){
  if(!retained.has(normalized) && !/^assets\/[\w.-]+\.(js|css|png)$/.test(normalized)) throw Error(`Unexpected presentation file: ${normalized}`);
  continue;
 }
 if(!/^(index\.html|review\.html|route-living\.html|about\.html|third-party-notices\.txt|data\/(bus_stop|baked-bus-stops|shopping|civic-facilities|review-stops|review-national)\.geojson|data\/(walking-onoda|review-routes|walk-unreachable|route-living-pilot|route-living-facilities|transport-source-review|facility-current|facility-audit|facility-contacts|facility-guidance|facility-release-additions)\.json|data\/(walk|entrance-walk)\/[\w.-]+\.json|assets\/[\w.-]+\.(js|css|png))$/.test(f.replaceAll('\\','/'))) throw Error(`Unexpected release file: ${f}`);
}
if(process.env.VITE_ENTRANCE_STUDY === '1') {
 const study = JSON.parse(fs.readFileSync('src/data/entrance-route-study.json', 'utf8'));
 const expected = Object.keys(study.origins).map(id => `${id}.json`).sort();
 const folder = path.join(root, 'data/entrance-walk');
 const actual = fs.readdirSync(folder).sort();
 if(expected.length !== 23 || JSON.stringify(actual) !== JSON.stringify(expected)) throw Error('Pinned entrance input coverage differs');
 const pins = JSON.parse(fs.readFileSync('src/data/entrance-road-hashes.json', 'utf8'));
 if(JSON.stringify(Object.keys(pins).sort()) !== JSON.stringify(expected)) throw Error('Pinned entrance hash coverage differs');
 for(const name of expected) {
  const bytes = fs.readFileSync(path.join(folder, name));
  if(!bytes.equals(fs.readFileSync(path.join('public/data/entrance-walk', name))) || bytes.length !== pins[name].bytes || createHash('sha256').update(bytes).digest('hex') !== pins[name].sha256) throw Error(`Stale pinned entrance input: ${name}`);
 }
 console.log('Entrance inputs verified: 23 reviewed national origins, source bytes and SHA-256 match.');
}
if(!presentation) for(const file of ['index.html','about.html','third-party-notices.txt','data/bus_stop.geojson','data/shopping.geojson','data/civic-facilities.geojson','data/walking-onoda.json','data/baked-bus-stops.geojson','data/walk-unreachable.json',...(walkDataUrl?[]:['data/walk/index.json'])]) if(!files.includes(file)&&!files.includes(file.replaceAll('/','\\')))throw Error(`Missing release file ${file}`);
if(presentation) for(const file of retained) {
 const target=path.join(root,file);
 if(!fs.existsSync(target)) throw Error(`Missing presentation file: ${file}`);
 if(file !== 'index.html' && !fs.readFileSync(target).equals(generated.get(file) ?? fs.readFileSync(path.join('public',file)))) throw Error(`Stale presentation file: ${file}`);
}
const guidancePath='data/facility-guidance.json';
if(!files.includes(guidancePath)&&!files.includes(guidancePath.replaceAll('/','\\')))throw Error('Missing facility guidance');
if(!fs.readFileSync('public/'+guidancePath).equals(fs.readFileSync(path.join(root,guidancePath))))throw Error('Stale facility guidance');
const releaseGuidance=JSON.parse(fs.readFileSync(path.join(root,guidancePath),'utf8'));
if(!Array.isArray(releaseGuidance.reviews)||new Set(releaseGuidance.reviews.map(r=>r.id)).size!==releaseGuidance.reviews.length)throw Error('Invalid facility guidance IDs');
console.log('Facility guidance verified: '+releaseGuidance.reviews.length+' original-ID records; published bytes match source.');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
if(!presentation) {
 for(const file of ['route-living-pilot','route-living-facilities','transport-source-review'])if(!fs.readFileSync(`public/data/${file}.json`).equals(fs.readFileSync(path.join(root,`data/${file}.json`))))throw Error(`Stale route study: ${file}`);
const studyHtml=fs.readFileSync(path.join(root,'route-living.html'),'utf8');
for(const m of studyHtml.matchAll(/(?:src|href)="(\.\/assets\/[^"#]+)"/g))if(!fs.existsSync(path.join(root,m[1])))throw Error(`Missing study asset ${m[1]}`);
}
if(files.some(f=>/^assets\/maplibre-gl-worker-[\w-]+\.js$/.test(f.replaceAll('\\','/'))))throw Error('Alternative basemap worker must not be published');
const basemapScripts=files.filter(f=>/^assets\/[\w.-]+\.js$/.test(f.replaceAll('\\','/'))).map(f=>fs.readFileSync(path.join(root,f),'utf8'));
if(presentation) {
 const about=fs.readFileSync(path.join(root,'about.html'),'utf8');
 if (fs.readFileSync('src/data/boarding-guide-study.json','utf8').includes('drive.google.com/') ||
     basemapScripts.some(source=>source.includes('drive.google.com/'))) throw Error('Internal Drive URL in public boarding data or scripts');
 const forbidden=/walking-onoda\.json|route-living\.html|review\.html|boarding-location-confirmation\.pdf|乗り場表示の試作|おのだ周辺の徒歩圏試作/u;
 if([html,about,...basemapScripts].some(source=>forbidden.test(source))) throw Error('Prototype link or wording in presentation build');
 if(Object.values(startupPaths(assets)).some(file=>!basemapScripts.some(source=>source.includes(file)))) throw Error('Startup data is not linked by the app');
 for(const [,href] of about.matchAll(/href="((?:data\/|third-party-notices\.txt)[^"#]*)"/g)) {
  if(!retained.has(href)) throw Error(`An attribution link is missing from the presentation release: ${href}`);
 }
}
if(!basemapScripts.some(s=>s.includes('https://tile.openstreetmap.org/{z}/{x}/{y}.png')))throw Error('Missing original OpenStreetMap background');
if(basemapScripts.some(s=>s.includes('tiles.openfreemap.org')||s.includes('maps/soft.json')||s.includes('cyberjapandata.gsi.go.jp/xyz/seamlessphoto')||s.includes('cyberjapandata.gsi.go.jp/xyz/pale')))throw Error('Alternative background remains in the published app');
console.log('Original OpenStreetMap background preserved; alternative backgrounds and workers absent.');
for(const m of html.matchAll(/(?:src|href)="(\.\/assets\/[^"#]+)"/g)) if(!fs.existsSync(path.join(root,m[1])))throw Error(`Missing asset ${m[1]}`);
if(/(?:src|href)="\/assets\//.test(html))throw Error('Absolute asset path prevents subdirectory deployment');
if(!presentation) {
 for(const file of ['bus_stop.geojson','shopping.geojson','civic-facilities.geojson','baked-bus-stops.geojson','walk-unreachable.json','facility-current.json','facility-audit.json','facility-release-additions.json']) if(!fs.readFileSync(`public/data/${file}`).equals(fs.readFileSync(path.join(root,'data',file))))throw Error(`Stale data: ${file}`);
if(!fs.readFileSync('public/data/walking-onoda.json').equals(fs.readFileSync(path.join(root,'data/walking-onoda.json'))))throw Error('Stale walking graph');
const bus=JSON.parse(fs.readFileSync(path.join(root,'data/bus_stop.geojson'),'utf8'));
if(bus.features.length!==1085)throw Error('Unexpected bus stop count');
}
console.log(`Release verified: ${files.length} files; ${presentation ? 'presentation manifest and source data match' : 'developer review and pilot data match'}.`);
const official=JSON.parse(fs.readFileSync(path.join(root,'data/review-stops.geojson'),'utf8'));
const routes=JSON.parse(fs.readFileSync(path.join(root,'data/review-routes.json'),'utf8'));
if(official.features.length!==972||new Set(official.features.map(f=>f.id)).size!==972)throw Error('Review stop count/IDs');
for(const [city,count] of [['hikari',172],['iwakuni',800]])if(official.features.filter(f=>f.properties.source_namespace===city).length!==count)throw Error(`Review count: ${city}`);
const routeIds=new Set(routes.map(r=>r.id));
if(official.features.some(f=>f.properties.stale_route_warning||f.properties.publication_status!=='ready-as-separate-source-layer'||f.properties.license!=='CC-BY-4.0'||f.properties.route_ids.some(id=>!routeIds.has(id))))throw Error('Invalid review candidate');
for(const file of ['review-stops.geojson','review-routes.json'])if(!fs.readFileSync(`public/data/${file}`).equals(fs.readFileSync(path.join(root,'data',file))))throw Error(`Stale review data ${file}`);
if(!presentation){
 const review=fs.readFileSync(path.join(root,'review.html'),'utf8');
for(const m of review.matchAll(/(?:src|href)="(\.\/assets\/[^"#]+)"/g))if(!fs.existsSync(path.join(root,m[1])))throw Error(`Missing review asset ${m[1]}`);
}
console.log('Municipal stop catalog verified: Hikari 172 + Iwakuni 800; source IDs and route references valid.');
const national=JSON.parse(fs.readFileSync(path.join(root,'data/review-national.geojson'),'utf8'));
if(national.features.length!==4418||new Set(national.features.map(f=>f.id)).size!==4418||national.features.some(f=>f.properties.source_year!==2022||f.properties.license!=='CC-BY-4.0'||f.geometry.type!=='Point'))throw Error('National data integrity');
if(!fs.readFileSync('public/data/review-national.geojson').equals(fs.readFileSync(path.join(root,'data/review-national.geojson'))))throw Error('Stale national data');
console.log('National layer verified: 4418 original-row IDs, 2022 edition.');

const baked=JSON.parse(fs.readFileSync(path.join(root,'data/baked-bus-stops.geojson'),'utf8'));
const bakedIds=new Set(baked.features.map(f=>f.id));
if(bakedIds.size!==3946||baked.features.length!==3946||baked.license!=='CC-BY-4.0')throw Error('Baked origin integrity');
const unreachable=JSON.parse(fs.readFileSync(path.join(root,'data/walk-unreachable.json'),'utf8')).stops;
const border=fs.readdirSync('src/data/boundary-walk').filter(n=>n.endsWith('.json'));
if(border.length!==20)throw Error('Unexpected boundary walking set');
for(const name of border) {
 const key=name.slice(0,-5);
 const raw=fs.readFileSync('src/data/boundary-walk/'+name);
 const hit=fs.readdirSync(path.join(root,'assets')).find(n=>n.startsWith(key+'-')&&n.endsWith('.json'));
 if(!hit || !fs.readFileSync(path.join(root,'assets',hit)).equals(raw) ||
    !bakedIds.has(key) || Object.hasOwn(unreachable,key))throw Error('Missing or invalid boundary walking asset: '+name);
}
if(Object.keys(unreachable).length!==269||Object.keys(unreachable).some(id=>!bakedIds.has(id)))throw Error('Unreachable origin integrity');
if(walkDataUrl){
  if(fs.existsSync(path.join(root,'data/walk')))throw Error('External walking data must not be bundled');
  const scripts=files.filter(f=>/^assets\/[\w.-]+\.js$/.test(f.replaceAll('\\','/')));
  if(!scripts.some(f=>fs.readFileSync(path.join(root,f),'utf8').includes(walkDataUrl)))throw Error('Missing external walking data URL');
  console.log('External walking data: 3946 origins; 269 unconnected; 20 bundled road additions, initial 3657 external.');
}else{
  const ids=JSON.parse(fs.readFileSync(path.join(root,'data/walk/index.json'),'utf8'));
  if(ids.length!==3657||new Set(ids).size!==3657||ids.some(id=>!bakedIds.has(id)||Object.hasOwn(unreachable,id)))throw Error('Local walking index integrity');
  for(const id of ids)if(!fs.existsSync(path.join(root,`data/walk/${id}.json`)))throw Error(`Missing catchment ${id}`);
  console.log('Local walking data: all 3657 catchments present.');
}
