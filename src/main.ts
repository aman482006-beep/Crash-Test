import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import RAPIER from '@dimforge/rapier3d-compat';
import bridge from '@playgama/bridge';
import { EVENT_NAME, INTERSTITIAL_STATE } from '@playgama/bridge/constants';
import './style.css';

type CarKind = 'hatch'|'sport'|'muscle'|'buggy'|'van'|'monster'|'bus';
type CarDef = { id:string; name:string; kind:CarKind; color:number; mass:number; power:number; grip:number; width:number; length:number; wheel:number; };
type ArenaDef = { id:string; name:string; subtitle:string; icon:string; floor:number; wall:number; sky:number; accent:number; friction:number; };
type SurfaceZone = { minX:number; maxX:number; minZ:number; maxZ:number; friction:number; rolling:number; label:string };
type SurfacePreset = { grip:number; rolling:number };
const surfacePresets:Record<string,SurfacePreset> = {
 'DRY ASPHALT':{grip:1.00,rolling:.05},
 'CONCRETE':{grip:.95,rolling:.07},
 'WET ASPHALT':{grip:.75,rolling:.12},
 'GRAVEL':{grip:.70,rolling:.18},
 'GRASS':{grip:.60,rolling:.24},
 'MUD':{grip:.50,rolling:.38},
 'SAND':{grip:.45,rolling:.36},
 'PACKED SNOW':{grip:.40,rolling:.12},
 'ICE':{grip:.18,rolling:.035},
 'SHALLOW WATER':{grip:.16,rolling:.42}
};
const baseSurfaceByArena:Record<string,string> = {
 industrial:'CONCRETE',desert:'SAND',ice:'PACKED SNOW',coastal:'GRASS',
 mountain:'GRAVEL',city:'DRY ASPHALT',forest:'GRASS',neon:'DRY ASPHALT'
};
type Target = { body:RAPIER.RigidBody; start:THREE.Vector3; counted:boolean };
type Debris = { body:RAPIER.RigidBody; mesh:THREE.Mesh; life:number };
type ImpactParticle = { mesh:THREE.Mesh; velocity:THREE.Vector3; spin:THREE.Vector3; life:number; maxLife:number };
type LoosePart = { mesh:THREE.Mesh; local:THREE.Vector3; label:string; detached:boolean };
type CarModel = { root:THREE.Group; wheels:THREE.Group[]; parts:LoosePart[]; def:CarDef };

const cars:CarDef[] = [
 {id:'hatch',name:'CITY HATCH',kind:'hatch',color:0xf0523c,mass:1050,power:1.0,grip:1.0,width:1.75,length:3.35,wheel:.35},
 {id:'coupe',name:'BMW M4 COMPETITION',kind:'sport',color:0x128fd0,mass:1725,power:1.48,grip:1.13,width:1.90,length:4.79,wheel:.36},
 {id:'muscle',name:'MUSCLE V8',kind:'muscle',color:0xffb52e,mass:1480,power:1.28,grip:.91,width:2.0,length:4.05,wheel:.38},
 {id:'buggy',name:'RALLY BUGGY',kind:'buggy',color:0x7bd56c,mass:900,power:1.15,grip:1.35,width:1.95,length:3.25,wheel:.43},
 {id:'van',name:'DELIVERY VAN',kind:'van',color:0xa58af2,mass:1760,power:.87,grip:.9,width:2.0,length:4.0,wheel:.37},
 {id:'monster',name:'MONSTER TRUCK',kind:'monster',color:0xff7145,mass:2150,power:1.08,grip:.82,width:2.3,length:4.25,wheel:.58},
 {id:'bus',name:'CITY BUS',kind:'bus',color:0x42cdbf,mass:4200,power:.72,grip:.7,width:2.35,length:6.2,wheel:.46}
];
const arenas:ArenaDef[] = [
 {id:'industrial',name:'INDUSTRIAL TEST LAB',subtitle:'CONCRETE / CRASH BARRIERS / RAMPS',icon:'🏭',floor:0x777b7f,wall:0xaab0b6,sky:0x202b38,accent:0xff8050,friction:.95},
 {id:'desert',name:'DESERT RANGE',subtitle:'SAND / DUNES / ROCKY QUARRY',icon:'🏜️',floor:0xb68a56,wall:0x9a6946,sky:0xc98c5b,accent:0xe3b46f,friction:.45},
 {id:'ice',name:'SNOW & ICE FIELD',subtitle:'FROZEN LAKE / LOW-GRIP TEST',icon:'❄️',floor:0xb7d5e5,wall:0xe5f4f8,sky:0x789db6,accent:0x65cbe9,friction:.4},
 {id:'coastal',name:'COASTAL ISLAND',subtitle:'ASPHALT / BEACH / CLIFF ROADS',icon:'🏝️',floor:0x9d9b82,wall:0x758c99,sky:0x6b9db9,accent:0x4eb3c8,friction:.6},
 {id:'mountain',name:'MOUNTAIN PASS',subtitle:'ELEVATION / SWITCHBACKS / TUNNELS',icon:'⛰️',floor:0x717b7a,wall:0x8d9798,sky:0x829cb1,accent:0x9cae90,friction:.7},
 {id:'city',name:'DOWNTOWN CITY',subtitle:'URBAN ROADS / TRAFFIC / BREAKABLES',icon:'🏙️',floor:0x424a52,wall:0x76828b,sky:0x253547,accent:0xffa46c,friction:1},
 {id:'forest',name:'FOREST / OFF-ROAD QUARRY',subtitle:'MUD / LOGS / BOULDERS / ROUGH TERRAIN',icon:'🌲',floor:0x53624a,wall:0x776a4d,sky:0x718b83,accent:0x9b8c62,friction:.6},
 {id:'neon',name:'NEON GRID',subtitle:'AFTER-DARK DRIFT & IMPACT ARENA',icon:'🌃',floor:0x171a31,wall:0x6662b2,sky:0x090d22,accent:0x9a8cff,friction:1}
];

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML =
'<main id="game">'+
'<canvas id="scene"></canvas><div class="vignette"></div><div class="grain"></div>'+
'<header class="topbar"><div class="brand"><div class="brand-mark">✹</div><div><b>CRASH TEST LAB</b><small>VEHICLE IMPACT DIVISION</small></div></div><div class="top-stats"><div class="stat">CREDITS <b id="credits">1,250</b></div><div class="stat">BEST IMPACT <b id="best">0</b></div><button class="sound-btn" id="sound" aria-label="Toggle sound">♫ SOUND ON</button></div></header>'+
'<div class="objective" id="objective"><i></i><span>FREE DRIVE</span> EXPLORE · DRIFT · CRASH ANYWHERE</div>'+
'<aside class="panel vehicle-panel"><div class="eyebrow">01 / VEHICLE SELECT</div><h2>CHOOSE YOUR TEST CAR</h2><div class="vehicle-grid" id="vehicle-list"></div><div class="panel-rule"></div><div class="eyebrow">VEHICLE TELEMETRY</div><div class="telemetry" id="specs"></div></aside>'+
'<aside class="panel arena-panel"><div class="eyebrow">02 / TEST LOCATION</div><h2>SELECT ARENA</h2><div class="arena-sub" id="map-subtitle">THE CLASSIC CONCRETE TEST</div><div class="arena-list" id="map-list"></div></aside>'+
'<div class="impact-banner" id="impact"><strong id="impact-score">0</strong><span>IMPACT SCORE</span><small id="impact-detail">WALL BREACHED</small></div>'+
'<div class="toast" id="toast"></div>'+
'<div class="mobile-steer"><button id="left-steer">◀</button><button id="right-steer">▶</button></div><div class="drive-pedals"><button id="brake-control">BRAKE</button><button id="handbrake-control">DRIFT</button><button id="throttle-control">GAS</button></div>'+
'<footer class="bottom-hud"><div class="power-card"><div class="control-head"><span>ENGINE OUTPUT</span><b id="power-value">100%</b></div><input id="power" type="range" min="50" max="130" value="100"><div class="speed-readout"><b id="speed-value">0</b><small>KM/H</small><span id="surface-value">ASPHALT</span></div></div><button class="launch-btn" id="launch">START DRIVE</button><button class="reset-btn" id="reset">↻ RESPAWN</button></footer>'+
'<div class="help" id="control-hint">W / ↑ GAS · S / ↓ BRAKE<br>A / D STEER · SPACE / SHIFT DRIFT · R RESPAWN</div>'+
'<div class="overlay" id="welcome"><div class="welcome-card"><div class="welcome-art">🚘<span>💥</span></div><div class="eyebrow">THE IMPACT EXPERIMENTS BEGIN</div><h1>CRASH TEST<br><em>LAB</em></h1><p>Drive the BMW M4 across distinct open environments. Explore, drift, hit props and trigger cinematic crash replays.</p><div class="welcome-facts"><span>7 VEHICLES</span><span>8 MAPS</span><span>FREE ROAM</span></div><button class="launch-btn" id="start">ENTER THE LAB <b>→</b></button><small id="welcome-hint">Best experienced with sound on. Use WASD or touch controls.</small></div></div>'+
'<div class="result-overlay" id="result"><div class="result-card"><div class="eyebrow">TEST REPORT</div><h2>IMPACT COMPLETE</h2><strong id="result-score">0</strong><span>FINAL IMPACT SCORE</span><p id="result-copy">Nice hit. Try a different car or arena.</p><div class="result-actions"><button id="again" class="launch-btn">RUN IT AGAIN</button><button id="change" class="reset-btn">CHANGE TEST</button></div><button id="copy-report" class="reset-btn copy-report-btn">COPY CRASH REPORT</button><small id="copy-report-status" class="copy-report-status" aria-live="polite"></small></div></div>'+
'</main>';

const $ = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
let selectedCar = 1, selectedArena = 0, launchPower = 100, credits = 1250, best = 0, soundOn = true;
let world:RAPIER.World, eventQueue:RAPIER.EventQueue, carBody:RAPIER.RigidBody, carCollider:RAPIER.Collider;
let scene:THREE.Scene, camera:THREE.PerspectiveCamera, renderer:THREE.WebGLRenderer;
let carModel:CarModel, targets:Target[] = [], arenaBodies:RAPIER.RigidBody[] = [], arenaMeshes:THREE.Object3D[] = [], debris:Debris[] = [];
let impactParticles:ImpactParticle[] = [];
let surfaceZones:SurfaceZone[]=[];
let currentSurface='ASPHALT';
let throttle=0, brake=0, handbrake=0;
let replayUntil=0, replayStarted=0;
let carColliderHandles=new Set<number>();
let m4EngineBay:THREE.Group|null=null;
let m4BodyShells:THREE.Mesh[]=[];
let launched = false, impactHandled = false, resultShown = false, elapsed = 0, scoreTimer = -1, impactValue = 0, pendingImpactSpeed = 0, lastApproachSpeed = 0;
let steering = 0, slowMotion = 1, impactFlash = 0, audioCtx:AudioContext|null = null;
let bridgeReady=false, platformPaused=false, platformAudioEnabled=true, animationFrameId=0;
let pendingAdResolve:(()=>void)|null=null;
let fixedAccumulator = 0, lastTime = 0, shake = 0, launchStartedAt = 0, resultDueAt = 0;
const materialCache = new Map<string,THREE.MeshStandardMaterial>();
type TerrainTextureSet={map:THREE.Texture;normal?:THREE.Texture};
const terrainTextureCache=new Map<string,TerrainTextureSet>();
const terrainTextureLoads=new Map<string,Promise<void>>();
const ownedTerrainTextures=new Set<THREE.Texture>();
const terrainAssetByArena:Record<string,string>={industrial:'asphalt_02',city:'pavement_02',desert:'sand_02',ice:'snow_02',coastal:'forrest_ground_01',mountain:'gravel_road',forest:'mud_forest'};
const roadAssetsByArena:Record<string,string[]>={industrial:['asphalt_02'],city:['asphalt_02'],desert:['dirt'],ice:['snow_02'],coastal:['asphalt_02','sand_02'],mountain:['asphalt_02'],forest:['mud_forest'],neon:[]};
function cloneTerrainTexture(texture:THREE.Texture,repeatX=1,repeatY=1){
 const clone=texture.clone();clone.wrapS=THREE.RepeatWrapping;clone.wrapT=THREE.RepeatWrapping;clone.repeat.set(repeatX,repeatY);clone.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());clone.needsUpdate=true;ownedTerrainTextures.add(clone);return clone;
}
function terrainTextureSet(assetId:string,repeatX=1,repeatY=1):TerrainTextureSet|undefined{
 const asset=terrainTextureCache.get(assetId);if(!asset)return undefined;
 return{map:cloneTerrainTexture(asset.map,repeatX,repeatY),normal:asset.normal?cloneTerrainTexture(asset.normal,repeatX,repeatY):undefined};
}
async function loadTerrainTextureAssets(requestedIds:string[]=['asphalt_02']){
 const loader=new THREE.TextureLoader();
 await Promise.all([...new Set(requestedIds)].map(async id=>{
  if(terrainTextureCache.has(id))return;
  let pending=terrainTextureLoads.get(id);
  if(!pending){
   pending=(async()=>{
    try{
     const [map,normal]=await Promise.all([loader.loadAsync('/textures/polyhaven/'+id+'_diff_1k.jpg'),loader.loadAsync('/textures/polyhaven/'+id+'_nor_gl_1k.jpg')]);
     map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
     normal.colorSpace=THREE.NoColorSpace;normal.wrapS=normal.wrapT=THREE.RepeatWrapping;normal.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
     terrainTextureCache.set(id,{map,normal});
    }catch(error){terrainTextureLoads.delete(id);console.warn('Terrain PBR map unavailable; using generated fallback for '+id,error);}
   })();
   terrainTextureLoads.set(id,pending);
  }
  await pending;
 }));
 $('game').dataset.terrainTextureAssets=String(terrainTextureCache.size);
}
function textureAssetsForArena(id:string){
 return [...new Set([terrainAssetByArena[id],...(roadAssetsByArena[id]||[])].filter((value):value is string=>Boolean(value)))];
}
const M4_MODEL_URL='/models/bmw-m4.web.glb';
const m4Loader=new GLTFLoader();
m4Loader.setMeshoptDecoder(MeshoptDecoder);
let m4AssetPromise:Promise<THREE.Group>|null=null;
function loadM4Asset() {
 if(!m4AssetPromise) {
  m4AssetPromise=m4Loader.loadAsync(M4_MODEL_URL).then(gltf=>gltf.scene).catch(error=>{m4AssetPromise=null;throw error;});
 }
 return m4AssetPromise;
}
const clock = new THREE.Clock();

// Deterministic impact impulses are available only to QA runs that supply qaSeed.
// Presentation effects continue to use Math.random so the release game stays varied.
let impactRandomState:number|null=null;
function resetImpactRandomForRun() {
 const params=new URLSearchParams(location.search);
 const rawSeed=params.has('qa')?params.get('qaSeed'):null;
 if(rawSeed===null) { impactRandomState=null; return; }
 const seed=Number(rawSeed);
 impactRandomState=Number.isFinite(seed)?(Math.trunc(seed)>>>0):null;
 if(impactRandomState===0)impactRandomState=1;
}
function impactRandom() {
 if(impactRandomState===null)return Math.random();
 impactRandomState=(Math.imul(1664525,impactRandomState)+1013904223)>>>0;
 return impactRandomState/0x100000000;
}

function mat(color:number, rough=.7, metal=.08) {
 const key = color+'|'+rough+'|'+metal;
 let m = materialCache.get(key);
 if (!m) { m = new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal}); materialCache.set(key,m); }
 return m;
}
function meshBox(parent:THREE.Object3D,w:number,h:number,d:number,color:number,x:number,y:number,z:number,rough=.65,metal=.08) {
 const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(color,rough,metal));
 m.position.set(x,y,z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
function addArenaMesh(m:THREE.Object3D) { scene.add(m); arenaMeshes.push(m); return m; }
function addArenaBody(b:RAPIER.RigidBody) { arenaBodies.push(b); return b; }
function rigidBox(size:THREE.Vector3,pos:THREE.Vector3,color:number,density=1.25,rotation=0,target=false) {
 const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x,pos.y,pos.z).setRotation({x:0,y:Math.sin(rotation/2),z:0,w:Math.cos(rotation/2)}).setLinearDamping(.16).setAngularDamping(.24));
 world.createCollider(RAPIER.ColliderDesc.cuboid(size.x/2,size.y/2,size.z/2).setDensity(density).setFriction(.72).setRestitution(.22),body);
 const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x,size.y,size.z),mat(color,.72,.08)); mesh.position.copy(pos); mesh.rotation.y=rotation; mesh.castShadow=true; mesh.receiveShadow=true; scene.add(mesh);
 targets.push(...(target ? [{body,start:pos.clone(),counted:false}] : []));
 debris.push({body,mesh,life:999});
 return {body,mesh};
}
function staticBox(size:THREE.Vector3,pos:THREE.Vector3,color:number,friction=.8) {
 const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x,pos.y,pos.z));
 world.createCollider(RAPIER.ColliderDesc.cuboid(size.x/2,size.y/2,size.z/2).setFriction(friction),body);
 addArenaBody(body);
 const m=meshBox(scene,size.x,size.y,size.z,color,pos.x,pos.y,pos.z); arenaMeshes.push(m);
 return m;
}

function buildCar(def:CarDef):CarModel {
 m4BodyShells=[];m4EngineBay=null;
 const root=new THREE.Group(); scene.add(root);
 const fallback=new THREE.Group(); root.add(fallback);
 const wheels:THREE.Group[]=[]; const parts:LoosePart[]=[];
 const bodyMat=mat(def.color,.36,.3), glass=mat(0x142a3d,.18,.48), rubber=mat(0x11151b,.92), rim=mat(0x9eabb6,.28,.76), dark=mat(0x252b34,.55,.24);
 const w=def.width,l=def.length, wheel=def.wheel;
 const bodyH=def.kind==='bus'?.95:def.kind==='van'?1.05:def.kind==='monster'?1.0:.72;
 meshBox(fallback,w,bodyH,l,def.color,0,0,0,.38,.28);
 // Front fascia, headlights and grille: the car nose faces -Z.
 meshBox(fallback,w*.8,.18,.15,0x222a33,0,-.18,-l*.49,.64,.2);
 for (const side of [-1,1]) {
  meshBox(fallback,.32,.12,.045,0xffe7b0,side*w*.34,-.03,-l*.505,.2,.2);
  meshBox(fallback,.28,.13,.045,0xff302a,side*w*.34,-.04,l*.505,.2,.2);
 }
 const cabinH=def.kind==='bus'?1.15:def.kind==='van'?1.0:def.kind==='monster'?.52:.62;
 const cabinL=def.kind==='bus'?l*.64:def.kind==='van'?l*.5:def.kind==='monster'?l*.38:l*.52;
 const cabinY=bodyH*.48+cabinH*.38;
 const cabin=meshBox(fallback,w*.78,cabinH,cabinL,0x182d40,0,cabinY,.02,.2,.48);
 if(def.kind==='bus'||def.kind==='van') {
  for(let z=-cabinL*.38;z<=cabinL*.39;z+=.56) {
   for(const side of [-1,1]) meshBox(fallback,.025,cabinH*.66,.045,0x88a7b7,side*w*.397,cabinY,z,.28,.3);
  }
  if(def.kind==='bus') for(let z=-cabinL*.45;z<cabinL*.5;z+=.56) meshBox(fallback,w*.72,.025,.035,0x6b8799,0,cabinY,z,.3,.2);
 } else {
  // Framed windscreen and rear window.
  meshBox(fallback,w*.72,.045,.055,def.color,0,cabinY+cabinH*.45,-cabinL*.43,.42,.22);
  meshBox(fallback,w*.72,.045,.055,def.color,0,cabinY+cabinH*.45,cabinL*.43,.42,.22);
 }
 if(def.kind==='sport'||def.kind==='muscle') {
  meshBox(fallback,w*.82,.1,.35,0x1b222c,0,.37,l*.43,.5,.25);
  meshBox(fallback,.12,.32,.12,0x262d38,-w*.31,.27,l*.43,.5,.2);
  meshBox(fallback,.12,.32,.12,0x262d38,w*.31,.27,l*.43,.5,.2);
 }
 if(def.kind==='buggy') {
  for(const x of [-1,1]) {
   const bar=meshBox(fallback,.075,.95,.075,0x303b43,x*w*.36,.62,-l*.13,.5,.5); bar.rotation.z=x*.12;
   const roof=meshBox(fallback,w*.78,.07,.08,0x303b43,0,1.08,-l*.13,.5,.5);
  }
 }
 if(def.kind==='monster') {
  meshBox(fallback,w*1.1,.22,.36,0x343b42,0,-.18,-l*.52,.45,.58);
  for(const x of [-1,1]) meshBox(fallback,.22,.7,l*.76,def.color,x*(w*.5+.05),-.15,0,.48,.22);
 }
 if(def.kind==='van') meshBox(fallback,w*.88,.14,.12,0xeeeeef,0,-.1,-l*.52,.3,.35);
 if(def.kind==='bus') {
  meshBox(fallback,w*.84,.18,.12,0xe5e7e9,0,-.44,-l*.52,.4,.15);
  meshBox(fallback,w*.84,.12,.12,0xe5e7e9,0,-.44,l*.52,.4,.15);
 }
 // Distinct lower chassis and side trim.
 meshBox(fallback,w*.92,.13,l*.82,0x252b34,0,-bodyH*.47,0,.78,.2);
 for(const side of [-1,1]) {
  const rocker=meshBox(fallback,.08,.18,l*.62,0x29333e,side*w*.48,-.26,0,.58,.25);
  void rocker;
 }
 // Separate damage panels are detachable when the first major impact lands.
 const hood=meshBox(fallback,w*.82,.13,l*.28,def.color,0,.27,-l*.34,.36,.3);
 const bumper=meshBox(fallback,w*1.04,.17,.22,0x343b44,0,-.25,-l*.54,.55,.24);
 if(def.kind!=='sport') parts.push({mesh:hood,local:hood.position.clone(),label:'HOOD PANEL',detached:false},{mesh:bumper,local:bumper.position.clone(),label:'FRONT BUMPER',detached:false});
 // Wheel assemblies. These are visual wheels; chassis and debris are simulated by Rapier rigid bodies.
 const axles=def.kind==='bus'?[-.37,.0,.37]:[-.34,.34];
 for(const zf of axles) for(const side of [-1,1]) {
  const g=new THREE.Group();g.position.set(side*(w*.49),wheel-.52,zf*l);fallback.add(g);
  const tire=new THREE.Mesh(new THREE.CylinderGeometry(wheel,wheel,.26,20),rubber);tire.rotation.z=Math.PI/2;tire.castShadow=true;g.add(tire);
  const hub=new THREE.Mesh(new THREE.CylinderGeometry(wheel*.48,wheel*.48,.275,16),rim);hub.rotation.z=Math.PI/2;g.add(hub);
  const hubCore=new THREE.Mesh(new THREE.CylinderGeometry(wheel*.2,wheel*.2,.28,12),dark);hubCore.rotation.z=Math.PI/2;g.add(hubCore);
  wheels.push(g);
 }
 const rootPos=new THREE.Vector3(0,.52,7);
 root.position.copy(rootPos);
if(def.kind==='sport') {
 const game=$('game');
 game.dataset.carModel='bmw-m4-g82';
 game.dataset.carModelStatus='loading';
 void loadM4Asset().then(source=>{
  if(root.parent!==scene)return;
  const m4=source.clone(true);
  m4.position.set(0,0,0);
  m4.rotation.set(0,Math.PI,0);
  m4.scale.set(1,1,1);
  m4.updateMatrixWorld(true);
  const sourceBounds=new THREE.Box3().setFromObject(m4);
  const sourceSize=sourceBounds.getSize(new THREE.Vector3());
  if(sourceSize.x<=0||sourceSize.y<=0||sourceSize.z<=0) throw new Error('BMW M4 model has invalid bounds');
  m4.scale.set(def.width/sourceSize.x,1.40/sourceSize.y,def.length/sourceSize.z);
  m4.updateMatrixWorld(true);
  const fittedBounds=new THREE.Box3().setFromObject(m4);
  const center=fittedBounds.getCenter(new THREE.Vector3());
  m4.position.set(-center.x,-.52-fittedBounds.min.y,-center.z);
  m4.updateMatrixWorld(true);
  let bodyPaintMaterials=0;
  let hiddenLiveryMeshes=0;
  let m4MeshCount=0, m4VisibleMeshCount=0;
  const m4MeshNames:string[]=[];
  m4.traverse(object=>{
   if(!(object instanceof THREE.Mesh))return;
   m4MeshCount++;m4MeshNames.push(object.name);
   object.userData.runtimeM4Asset=true;
   object.geometry=object.geometry.clone();
   const materials=Array.isArray(object.material)?object.material.map(material=>material.clone()):object.material.clone();
   object.material=materials;
   const materialList=Array.isArray(materials)?materials:[materials];
   const hasLivery=object.name.toLowerCase().includes('livery')||materialList.some(material=>material.name.toLowerCase().includes('livery'));
   if(object.name==='Object_28'||hasLivery) {object.visible=false;hiddenLiveryMeshes++;}
   for(const material of materialList) {
    if(material instanceof THREE.MeshStandardMaterial) {
     const materialName=material.name.toLowerCase();
     // These two material slots cover the G82's exterior shell and lower body panels.
     if(materialName==='mesheszx1mtl'||materialName==='meshesbody151mtl') {
      material.color.setHex(def.color);material.metalness=.78;material.roughness=.21;bodyPaintMaterials++;
      if(!m4BodyShells.includes(object)){
       m4BodyShells.push(object);
       const position=object.geometry.getAttribute('position');
       const rest=new Float32Array(position.count*3);
       // glTF may use an interleaved vertex buffer; its raw array is not xyzxyz...
       for(let vertex=0;vertex<position.count;vertex++){
        const offset=vertex*3;
        rest[offset]=position.getX(vertex);
        rest[offset+1]=position.getY(vertex);
        rest[offset+2]=position.getZ(vertex);
       }
       object.userData.m4RestPositions=rest;
      }
     }
     if(materialName.includes('m8rim')) {
      material.color.setHex(0x171c23);
      material.metalness=.86;
      material.roughness=.23;
     }
    }
   }
   object.castShadow=true;
   object.receiveShadow=true;
  });
  game.dataset.carPaintMaterials=String(bodyPaintMaterials);
  game.dataset.carLiveryHidden=String(hiddenLiveryMeshes>0);
  m4.traverse(object=>{if(object instanceof THREE.Mesh&&object.visible)m4VisibleMeshCount++;});
  game.dataset.carMeshCount=String(m4MeshCount);
  game.dataset.carVisibleMeshCount=String(m4VisibleMeshCount);
  game.dataset.carMeshNames=m4MeshNames.join('|');
  root.add(m4);
  root.updateMatrixWorld(true);
  m4.updateMatrixWorld(true);
  const m4WorldBounds=new THREE.Box3().setFromObject(m4);
  const m4WorldSize=m4WorldBounds.getSize(new THREE.Vector3());
  const m4WorldCenter=m4WorldBounds.getCenter(new THREE.Vector3());
  const m4Corners:THREE.Vector3[]=[];
  for(const x of [m4WorldBounds.min.x,m4WorldBounds.max.x])for(const y of [m4WorldBounds.min.y,m4WorldBounds.max.y])for(const z of [m4WorldBounds.min.z,m4WorldBounds.max.z])m4Corners.push(new THREE.Vector3(x,y,z).project(camera));
  const m4Ndc={minX:Math.min(...m4Corners.map(p=>p.x)),maxX:Math.max(...m4Corners.map(p=>p.x)),minY:Math.min(...m4Corners.map(p=>p.y)),maxY:Math.max(...m4Corners.map(p=>p.y))};
  game.dataset.carWorldBounds=[m4WorldCenter.x,m4WorldCenter.y,m4WorldCenter.z,m4WorldSize.x,m4WorldSize.y,m4WorldSize.z].map(v=>v.toFixed(2)).join(',');
  game.dataset.carMeshNdc=[m4Ndc.minX,m4Ndc.maxX,m4Ndc.minY,m4Ndc.maxY].map(v=>v.toFixed(3)).join(',');
  if(new URLSearchParams(location.search).has('qa')){
   (window as any).__crashTestQA={scene,camera,renderer,carRoot:root,carMesh:m4};
  }
  const engineBay=new THREE.Group();engineBay.position.set(0,.34,-1.58);engineBay.visible=false;
  const engineBlock=new THREE.Mesh(new THREE.BoxGeometry(1.12,.34,.9),mat(0x151d26,.55,.62));engineBlock.position.y=.02;engineBlock.castShadow=true;engineBay.add(engineBlock);
  const engineHead=new THREE.Mesh(new THREE.BoxGeometry(.82,.16,.66),mat(0x68747d,.46,.72));engineHead.position.set(0,.25,0);engineHead.castShadow=true;engineBay.add(engineHead);
  for(const x of [-.3,.3]){const intake=new THREE.Mesh(new THREE.CylinderGeometry(.08,.08,.48,10),mat(0x9baab3,.35,.84));intake.rotation.x=Math.PI/2;intake.position.set(x,.3,.12);engineBay.add(intake);}
  root.add(engineBay);m4EngineBay=engineBay;
  fallback.visible=false;
  game.dataset.carModelStatus='loaded';
 }).catch(error=>{
  if(root.parent!==scene)return;
  game.dataset.carModelStatus='fallback';
  console.warn('BMW M4 model could not load; using procedural fallback.',error);
 });
} else {
 const game=$('game');
 game.dataset.carModel=def.id;
 game.dataset.carModelStatus='loaded';
}
return {root,wheels,parts,def};
}
function removeCar() {
 if(carModel) { scene.remove(carModel.root); carModel.root.traverse(o=>{if(o instanceof THREE.Mesh && o.geometry) { o.geometry.dispose(); if(o.userData.runtimeM4Asset) { const materials=Array.isArray(o.material)?o.material:[o.material]; materials.forEach(material=>material.dispose()); } }}); }
 if(carBody && world) world.removeRigidBody(carBody);
}
function resetWorldObjects() {
 for(const b of arenaBodies) world.removeRigidBody(b);
 arenaBodies=[];
 for(const m of arenaMeshes) {
  scene.remove(m);
  if(m instanceof THREE.Mesh) {
   m.geometry.dispose();
   const materials=Array.isArray(m.material)?m.material:[m.material];
   for(const material of materials) {
    if(m.userData.runtimeTerrainTexture&&material instanceof THREE.MeshStandardMaterial){
     material.map=null;material.normalMap=null;material.roughnessMap=null;material.dispose();
    } else if(material instanceof THREE.MeshBasicMaterial&&material.map){material.map.dispose();material.map=null;}
   }
  }
 }
 // All texture clones created by terrainTextureSet() and procedural fallback
 // canvases are arena-owned. Dispose them centrally rather than relying on a
 // specific mesh flag being set at every creation site. Source-cache textures
 // loaded by loadTerrainTextureAssets() are intentionally retained.
 $('game').dataset.ownedTerrainTexturesBeforeDispose=String(ownedTerrainTextures.size);
 $('game').dataset.terrainSourceTexturesBeforeDispose=String([...terrainTextureCache.values()].reduce((n,set)=>n+1+(set.normal?1:0),0));
 $('game').dataset.terrainSourceAssetsBeforeDispose=String(terrainTextureCache.size);
 for(const texture of ownedTerrainTextures)texture.dispose();
 ownedTerrainTextures.clear();
 $('game').dataset.ownedTerrainTextures='0';
 arenaMeshes=[];
 for(const d of debris) {if(d.body) world.removeRigidBody(d.body);scene.remove(d.mesh);d.mesh.geometry.dispose();}
 debris=[];
 for(const particle of impactParticles) {scene.remove(particle.mesh);particle.mesh.geometry.dispose();}
 impactParticles=[];
 $('game').dataset.impactParticleCount='0';
 targets=[];
}
function getArenaSpawn(){
 // Spawn and chase camera must both remain inside the arena perimeter. A spawn too
 // close to z=+49 placed the chase camera behind the full-width rear wall, hiding the car.
 const positions:[number,number,number][]=[
  [-4,30,0],       // Industrial: straight concrete test lane
  [0,14,-1.02],    // Desert: clear central approach aligned with the packed-dirt route
  [-24,18,-.7],    // Ice: frozen valley road
  [-12,30,-.7],    // Coastal: elevated island road, clear of the water zone
  [-28,30,.35],    // Mountain: first elevated switchback
  [0,0,0],         // City: central road intersection
  [-26,20,-Math.PI/2], // Forest: dirt trail
  [-28,24,-Math.PI/2]  // Neon: open drift pad
 ];
 const [x,z,yaw]=positions[selectedArena]||positions[0];
 return{x,y:terrainHeightAt(arenas[selectedArena].id,x,z)+.62,z,yaw};
}
function presetForSurface(label:string):SurfacePreset{
 const key=label.toUpperCase();
 if(key.includes('BLACK ICE')||key==='ICE')return surfacePresets.ICE;
 if(key.includes('SNOW'))return surfacePresets['PACKED SNOW'];
 if(key.includes('SAND'))return surfacePresets.SAND;
 if(key.includes('MUD'))return surfacePresets.MUD;
 if(key.includes('WATER'))return surfacePresets['SHALLOW WATER'];
 if(key.includes('GRAVEL')||key.includes('DIRT'))return surfacePresets.GRAVEL;
 if(key.includes('GRASS')||key.includes('FOREST'))return surfacePresets.GRASS;
 if(key.includes('WET'))return surfacePresets['WET ASPHALT'];
 if(key.includes('CONCRETE'))return surfacePresets.CONCRETE;
 return surfacePresets['DRY ASPHALT'];
}
function rollingForSurface(label:string){return presetForSurface(label).rolling;}
function surfaceAt(x:number,z:number){
 const baseLabel=baseSurfaceByArena[arenas[selectedArena].id]||'DRY ASPHALT';
 const basePreset=surfacePresets[baseLabel];
 const base={friction:basePreset.grip,rolling:basePreset.rolling,label:baseLabel};
 let friction=base.friction,rolling=base.rolling,label=base.label;
 for(const s of surfaceZones){
  const edge=Math.min(x-s.minX,s.maxX-x,z-s.minZ,s.maxZ-z);
  if(edge< -1.25)continue;
  const weight=THREE.MathUtils.smoothstep(edge,-1.25,1.25);
  if(weight<=0)continue;
  friction=THREE.MathUtils.lerp(friction,s.friction,weight);
  rolling=THREE.MathUtils.lerp(rolling,s.rolling,weight);
  if(weight>.52)label=s.label;
 }
 return{friction,rolling,label};
}
function addSurfaceZone(minX:number,maxX:number,minZ:number,maxZ:number,friction:number,label:string,rolling=rollingForSurface(label)){
 surfaceZones.push({minX,maxX,minZ,maxZ,friction,rolling,label});
}
function sampleVehicleSurface(position:THREE.Vector3,rotation:THREE.Quaternion,def:CarDef){
 const offsets=[
  new THREE.Vector3(-def.width*.38,0,-def.length*.34),
  new THREE.Vector3(def.width*.38,0,-def.length*.34),
  new THREE.Vector3(-def.width*.38,0,def.length*.34),
  new THREE.Vector3(def.width*.38,0,def.length*.34)
 ];
 let friction=0,rolling=0;const labels=new Set<string>();
 for(const offset of offsets){
  const point=offset.applyQuaternion(rotation).add(position);
  const sample=surfaceAt(point.x,point.z);
  friction+=sample.friction;rolling+=sample.rolling;labels.add(sample.label);
 }
 friction/=offsets.length;rolling/=offsets.length;
 return{friction,rolling,label:labels.size===1?[...labels][0]:'MIXED SURFACE',samples:offsets.length};
}
function addRoad(points:THREE.Vector3[],width:number,color:number,friction:number,label:string){
 if(points.length<2)return;const vertices:number[]=[],uvs:number[]=[],indices:number[]=[];let distance=0;
 for(let i=0;i<points.length;i++){
  const before=points[Math.max(0,i-1)],after=points[Math.min(points.length-1,i+1)],t=new THREE.Vector3(after.x-before.x,0,after.z-before.z).normalize(),side=new THREE.Vector3(-t.z,0,t.x).multiplyScalar(width*.5),p=points[i];
  if(i>0)distance+=p.distanceTo(points[i-1]);
  vertices.push(p.x+side.x,p.y+.045,p.z+side.z,p.x-side.x,p.y+.045,p.z-side.z);
  uvs.push(distance/4,0,distance/4,width/4);
  if(i<points.length-1){const n=i*2;indices.push(n,n+2,n+1,n+1,n+2,n+3);}
 }
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.computeVertexNormals();
 const low=label.toLowerCase(),assetId=low.includes('mud')?'mud_forest':low.includes('ice')||low.includes('snow')?'snow_02':low.includes('sand')?'sand_02':low.includes('dirt')||low.includes('packed')?'dirt':low.includes('gravel')?'gravel_road':'asphalt_02';
 const maps=terrainTextureSet(assetId,1,1);
 const material=new THREE.MeshStandardMaterial({color:maps?0xffffff:color,map:maps?.map??null,normalMap:maps?.normal??null,normalScale:new THREE.Vector2(.32,.32),roughness:.88,side:THREE.DoubleSide});
 const mesh=new THREE.Mesh(geometry,material);mesh.receiveShadow=true;mesh.userData.runtimeTerrainTexture=Boolean(maps);mesh.userData.terrainAsset=maps?assetId:'procedural';scene.add(mesh);arenaMeshes.push(mesh);
 const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed());world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices)).setFriction(friction),body);addArenaBody(body);
 for(let i=0;i<points.length-1;i++){const a=points[i],b=points[i+1],pad=width*.55;addSurfaceZone(Math.min(a.x,b.x)-pad,Math.max(a.x,b.x)+pad,Math.min(a.z,b.z)-pad,Math.max(a.z,b.z)+pad,friction,label);}
}
function orientedStaticBox(size:THREE.Vector3,pos:THREE.Vector3,color:number,friction=.82,rotY=0){const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,rotY,0)),body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x,pos.y,pos.z).setRotation({x:q.x,y:q.y,z:q.z,w:q.w}));world.createCollider(RAPIER.ColliderDesc.cuboid(size.x/2,size.y/2,size.z/2).setFriction(friction),body);addArenaBody(body);const mesh=meshBox(scene,size.x,size.y,size.z,color,pos.x,pos.y,pos.z,.84,.08);mesh.quaternion.copy(q);arenaMeshes.push(mesh);}
function spawnBarrel(x:number,z:number,color:number){const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x,.55,z).setLinearDamping(.12).setAngularDamping(.2));world.createCollider(RAPIER.ColliderDesc.cylinder(.46,.31).setDensity(.9).setFriction(.54).setRestitution(.28),body);const mesh=new THREE.Mesh(new THREE.CylinderGeometry(.31,.31,.92,16),mat(color,.5,.25));mesh.position.set(x,.55,z);mesh.castShadow=true;scene.add(mesh);targets.push({body,start:new THREE.Vector3(x,.55,z),counted:false});debris.push({body,mesh,life:999});}
function addTree(x:number,z:number,pine=true){const h=pine?2.3:3,trunk=new THREE.Mesh(new THREE.CylinderGeometry(.16,.24,h,8),mat(0x674b35,.95));trunk.position.set(x,h/2,z);trunk.castShadow=true;scene.add(trunk);arenaMeshes.push(trunk);const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x,h/2,z));world.createCollider(RAPIER.ColliderDesc.cylinder(h/2,.22).setFriction(.82),body);addArenaBody(body);for(let i=0;i<(pine?3:1);i++){const crown=new THREE.Mesh(pine?new THREE.ConeGeometry(1.15-i*.16,1.9,7):new THREE.SphereGeometry(1.05,8,6),mat(pine?0x28543d:0x3f7748,.96));crown.position.set(x,h+i*.7,z);crown.castShadow=true;scene.add(crown);arenaMeshes.push(crown);}}
function addRock(x:number,z:number,size:number,color:number){const mesh=new THREE.Mesh(new THREE.DodecahedronGeometry(size,0),mat(color,.98));mesh.position.set(x,size*.35,z);mesh.scale.set(1,.68,.9);mesh.castShadow=true;scene.add(mesh);arenaMeshes.push(mesh);const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x,size*.35,z));world.createCollider(RAPIER.ColliderDesc.cuboid(size*.8,size*.55,size*.8).setFriction(.85),body);addArenaBody(body);}
function addPalm(x:number,z:number){const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.13,.23,3.2,7),mat(0x8a6541,.95));trunk.position.set(x,1.6,z);trunk.rotation.z=.08;trunk.castShadow=true;scene.add(trunk);arenaMeshes.push(trunk);const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x,1.6,z));world.createCollider(RAPIER.ColliderDesc.cylinder(1.6,.18).setFriction(.8),body);addArenaBody(body);for(let i=0;i<6;i++){const leaf=new THREE.Mesh(new THREE.ConeGeometry(.22,2.7,5),mat(0x31744a,.95));leaf.position.set(x+Math.cos(i*Math.PI/3),3.15,z+Math.sin(i*Math.PI/3));leaf.rotation.z=-Math.PI/2+Math.sin(i*Math.PI/3)*.45;leaf.castShadow=true;scene.add(leaf);arenaMeshes.push(leaf);}}

function addBiomeTreeBelt(id:'ice'|'forest'){
 const route:[number,number,number][]=id==='ice'
  ?[[-40,34,.05],[-24,18,.05],[-8,10,.05],[8,-2,.05],[24,-18,.05],[39,-37,.05]]
  :[[-42,38,.06],[-26,20,.06],[-10,26,.08],[4,8,.12],[20,-4,.06],[34,-24,.1],[42,-40,.1]];
 const capacity=260;
 const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,7),mat(id==='ice'?0x554637:0x503724,.98),capacity);
 const pines=new THREE.InstancedMesh(new THREE.ConeGeometry(1,2.8,7),mat(id==='ice'?0x234a3a:0x254b2c,.98),capacity);
 const broadleaf=new THREE.InstancedMesh(new THREE.SphereGeometry(1,8,6),mat(0x315b35,.98),capacity);
 const snowCaps=id==='ice'?new THREE.InstancedMesh(new THREE.ConeGeometry(1,1.7,7),mat(0xe5f0f4,.98),capacity):null;
 const colliderBody=world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
 const dummy=new THREE.Object3D();
 let treeCount=0,pineCount=0,broadCount=0,snowCount=0,seed=id==='ice'?0x71f43a:0x35a1d7;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/0x100000000;};
 for(let row=-8;row<=8;row++)for(let col=-8;col<=8;col++){
  const x=col*5.6+(random()-.5)*2.5,z=row*5.6+(random()-.5)*2.5;
  if(Math.abs(x)>46||Math.abs(z)>46)continue;
  const routeDistance=closestRouteProfile(x,z,route).distance;
  if(routeDistance<(id==='ice'?8.6:8.1))continue;
  const spawn=id==='ice'?[-24,18]:[-26,20];
  if(Math.hypot(x-spawn[0],z-spawn[1])<10.5)continue;
  const ground=terrainHeightAt(id,x,z);
  const trunkHeight=(id==='ice'?4.2:3.4)+random()*(id==='ice'?1.7:2.3);
  const trunkRadius=.14+random()*.075;
  dummy.position.set(x,ground+trunkHeight*.5,z);
  dummy.rotation.set(0,random()*Math.PI*2,0);
  dummy.scale.set(trunkRadius,trunkHeight,trunkRadius);
  dummy.updateMatrix();
  trunks.setMatrixAt(treeCount,dummy.matrix);
  world.createCollider(RAPIER.ColliderDesc.cylinder(trunkHeight*.5,trunkRadius*1.18).setTranslation(x,ground+trunkHeight*.5,z).setFriction(.84),colliderBody);
  treeCount++;
  const pine=id==='ice'||random()>.43;
  if(pine){
   const crownScale=.92+random()*.38;
   dummy.position.set(x,ground+trunkHeight+1.15,z);
   dummy.rotation.set(0,random()*Math.PI*2,0);
   dummy.scale.set(crownScale,1.6+random()*.35,crownScale);
   dummy.updateMatrix();
   pines.setMatrixAt(pineCount,dummy.matrix);
   pineCount++;
   if(snowCaps){
    // Snow cap sits over the pine tip instead of floating halfway up the crown.
    dummy.position.y=ground+trunkHeight+2.92;
    dummy.scale.set(crownScale*.56,.72,crownScale*.56);
    dummy.updateMatrix();
    snowCaps.setMatrixAt(snowCount,dummy.matrix);
    snowCount++;
   }
  }else{
   // Smaller broadleaf crowns keep the third-person drive camera clear.
   const crownScale=.82+random()*.32;
   dummy.position.set(x,ground+trunkHeight+.48,z);
   dummy.rotation.set(random()*.1,random()*Math.PI*2,random()*.1);
   dummy.scale.set(crownScale,.84+random()*.22,crownScale);
   dummy.updateMatrix();
   broadleaf.setMatrixAt(broadCount,dummy.matrix);
   broadCount++;
  }
 }
 trunks.count=treeCount;pines.count=pineCount;broadleaf.count=broadCount;
 const instanceMeshes:THREE.InstancedMesh[]=[trunks,pines,broadleaf];
 if(snowCaps)instanceMeshes.push(snowCaps);
 for(const mesh of instanceMeshes){
  mesh.instanceMatrix.needsUpdate=true;
  mesh.computeBoundingSphere();
  mesh.castShadow=true;mesh.receiveShadow=true;
  scene.add(mesh);arenaMeshes.push(mesh);
 }
 addArenaBody(colliderBody);
 $('game').dataset.biomeFoliageInstances=String(treeCount);
 $('game').dataset.biomeTreeColliders=String(colliderBody.numColliders());
 $('game').dataset.biomePineInstances=String(pineCount);
 $('game').dataset.biomeBroadleafInstances=String(broadCount);
}

function addMountainTunnelAndGuardrails(){
 const route:[number,number][]=[[-42,42],[-28,30],[-34,14],[-18,2],[0,-7],[18,-20],[32,-38]];
 const guardrailBody=world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
 const railCapacity=280,postCapacity=320;
 const rails=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),mat(0x879397,.52,.58),railCapacity);
 const posts=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),mat(0x566267,.58,.52),postCapacity);
 const dummy=new THREE.Object3D();
 let railCount=0,postCount=0;
 for(let i=0;i<route.length-1;i++){
  const a=route[i],b=route[i+1],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  const steps=Math.max(1,Math.ceil(length/2.9)),sectionLength=length/steps+.14;
  const yaw=Math.atan2(-dz,dx),qy=Math.sin(yaw/2),qw=Math.cos(yaw/2);
  const normalX=-dz/length,normalZ=dx/length;
  for(const side of [-1,1]){
   for(let j=0;j<steps;j++){
    const t=(j+.5)/steps,x=a[0]+dx*t+normalX*side*5.15,z=a[1]+dz*t+normalZ*side*5.15;
    const ground=terrainHeightAt('mountain',x,z),y=ground+.88;
    dummy.position.set(x,y,z);dummy.rotation.set(0,yaw,0);dummy.scale.set(sectionLength,.16,.2);dummy.updateMatrix();
    rails.setMatrixAt(railCount++,dummy.matrix);
    world.createCollider(RAPIER.ColliderDesc.cuboid(sectionLength*.5,.08,.1).setTranslation(x,y,z).setRotation({x:0,y:qy,z:0,w:qw}).setFriction(.9),guardrailBody);
   }
   for(let j=0;j<=steps;j++){
    const t=j/steps,x=a[0]+dx*t+normalX*side*5.15,z=a[1]+dz*t+normalZ*side*5.15;
    const ground=terrainHeightAt('mountain',x,z),y=ground+.43;
    dummy.position.set(x,y,z);dummy.rotation.set(0,yaw,0);dummy.scale.set(.13,.9,.13);dummy.updateMatrix();
    posts.setMatrixAt(postCount++,dummy.matrix);
    world.createCollider(RAPIER.ColliderDesc.cuboid(.065,.45,.065).setTranslation(x,y,z).setFriction(.9),guardrailBody);
   }
  }
 }
 rails.count=railCount;posts.count=postCount;
 for(const mesh of [rails,posts]){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);arenaMeshes.push(mesh);}
 addArenaBody(guardrailBody);
 $('game').dataset.mountainGuardrailSections=String(railCount);
 $('game').dataset.mountainGuardrailColliders=String(guardrailBody.numColliders());

 // The middle switchback has a roofed, collidable tunnel rather than a decorative arch alone.
 const start=[-18,2],end=[0,-7],dx=end[0]-start[0],dz=end[1]-start[1],length=Math.hypot(dx,dz),yaw=Math.atan2(-dz,dx);
 const midX=(start[0]+end[0])*.5,midZ=(start[1]+end[1])*.5,baseY=terrainHeightAt('mountain',midX,midZ);
 const normalX=Math.sin(yaw),normalZ=Math.cos(yaw);
 const local=(along:number,across:number)=>({x:midX+Math.cos(yaw)*along+normalX*across,z:midZ-Math.sin(yaw)*along+normalZ*across});
 const wallLength=length-.8;
 for(const side of [-1,1]){
  const p=local(0,side*5.18);
  orientedStaticBox(new THREE.Vector3(wallLength,4.8,.62),new THREE.Vector3(p.x,baseY+2.4,p.z),0x515a5d,.94,yaw);
 }
 orientedStaticBox(new THREE.Vector3(wallLength,.72,10.95),new THREE.Vector3(midX,baseY+5.05,midZ),0x343d42,.94,yaw);
 for(const along of [-wallLength*.5+.25,wallLength*.5-.25]){
  const p=local(along,0);
  orientedStaticBox(new THREE.Vector3(.42,.32,10.45),new THREE.Vector3(p.x,baseY+4.62,p.z),0xd29b53,.88,yaw);
 }
 for(const along of [-wallLength*.43,0,wallLength*.43]){
  const points:THREE.Vector3[]=[];
  for(let i=0;i<=16;i++){
   const angle=Math.PI*i/16,across=Math.cos(angle)*4.85,y=baseY+.22+Math.sin(angle)*4.22,p=local(along,across);
   points.push(new THREE.Vector3(p.x,y,p.z));
  }
  const curve=new THREE.CatmullRomCurve3(points);
  const arch=new THREE.Mesh(new THREE.TubeGeometry(curve,32,.17,7,false),mat(0x8d999a,.48,.5));
  arch.castShadow=true;scene.add(arch);arenaMeshes.push(arch);
 }
 for(const along of [-5.8,0,5.8]){
  const p=local(along,0),light=new THREE.PointLight(0xffdba5,5.2,13,2);
  light.position.set(p.x,baseY+4.12,p.z);scene.add(light);arenaMeshes.push(light);
 }
 $('game').dataset.mountainTunnel='true';
 $('game').dataset.mountainTunnelColliders='5';
 $('game').dataset.mountainTunnelArches='3';
}

function addCoastalLighthouseAndCliff(){
 const lighthouseX=-22.2,lighthouseZ=-37,ground=terrainHeightAt('coastal',lighthouseX,lighthouseZ);
 const platform=new THREE.Mesh(new THREE.CylinderGeometry(2.55,2.8,.48,20),mat(0x8e928c,.92,.12));
 platform.position.set(lighthouseX,ground+.24,lighthouseZ);platform.receiveShadow=true;platform.castShadow=true;scene.add(platform);arenaMeshes.push(platform);
 const platformBody=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(lighthouseX,ground+.24,lighthouseZ));
 world.createCollider(RAPIER.ColliderDesc.cylinder(.24,2.55).setFriction(.9),platformBody);addArenaBody(platformBody);
 const towerHeight=7.8,tower=new THREE.Mesh(new THREE.CylinderGeometry(.72,1.02,towerHeight,18),mat(0xe5e1d5,.72,.04));
 tower.position.set(lighthouseX,ground+.48+towerHeight*.5,lighthouseZ);tower.castShadow=true;tower.receiveShadow=true;scene.add(tower);arenaMeshes.push(tower);
 const towerBody=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(lighthouseX,ground+.48+towerHeight*.5,lighthouseZ));
 world.createCollider(RAPIER.ColliderDesc.cylinder(towerHeight*.5,.9).setFriction(.9),towerBody);addArenaBody(towerBody);
 for(const y of [1.45,4.55,6.9]){
  const stripe=new THREE.Mesh(new THREE.CylinderGeometry(.89,.91,.42,18),mat(0xc64a39,.62,.06));
  stripe.position.set(lighthouseX,ground+.48+y,lighthouseZ);scene.add(stripe);arenaMeshes.push(stripe);
 }
 const balcony=new THREE.Mesh(new THREE.TorusGeometry(1.04,.095,7,28),mat(0x333c40,.48,.66));
 balcony.rotation.x=Math.PI/2;balcony.position.set(lighthouseX,ground+8.3,lighthouseZ);scene.add(balcony);arenaMeshes.push(balcony);
 const glass=new THREE.Mesh(new THREE.CylinderGeometry(.69,.69,1.02,16),new THREE.MeshStandardMaterial({color:0xa7c8d3,emissive:0xffc46f,emissiveIntensity:.55,transparent:true,opacity:.48,metalness:.34,roughness:.18}));
 glass.position.set(lighthouseX,ground+9.12,lighthouseZ);scene.add(glass);arenaMeshes.push(glass);
 const roof=new THREE.Mesh(new THREE.ConeGeometry(.96,.88,16),mat(0x333b40,.5,.6));
 roof.position.set(lighthouseX,ground+10.04,lighthouseZ);scene.add(roof);arenaMeshes.push(roof);
 const cap=new THREE.Mesh(new THREE.SphereGeometry(.13,8,6),mat(0x20282d,.4,.6));
 cap.position.set(lighthouseX,ground+10.55,lighthouseZ);scene.add(cap);arenaMeshes.push(cap);
 const beam=new THREE.PointLight(0xffd99a,20,32,1.35);beam.position.set(lighthouseX,ground+9.1,lighthouseZ);scene.add(beam);arenaMeshes.push(beam);
 // Rock ledges form a broken volcanic coastline. The road remains on the inland side.
 const cliffBody=world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
 const cliffGeometry=new THREE.DodecahedronGeometry(1,1);
 const cliffMat=mat(0x62665f,.99,.02);
 const cliff=new THREE.InstancedMesh(cliffGeometry,cliffMat,24),dummy=new THREE.Object3D();
 let count=0,seed=0x6c8e9cf;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/0x100000000;};
 for(let i=0;i<24;i++){
  const z=-47+i*4.05+(random()-.5)*1.4,x=-27.4+(random()-.5)*2.2,size=2.5+random()*2.2;
  const y=Math.max(-.12,terrainHeightAt('coastal',x,z))+size*.24;
  dummy.position.set(x,y,z);dummy.rotation.set(random()*.18,random()*Math.PI*2,random()*.18);dummy.scale.set(size*1.2,size*.82,size*.88);dummy.updateMatrix();cliff.setMatrixAt(count++,dummy.matrix);
  world.createCollider(RAPIER.ColliderDesc.cuboid(size*.64,size*.43,size*.48).setTranslation(x,y,z).setFriction(.88),cliffBody);
 }
 cliff.count=count;cliff.instanceMatrix.needsUpdate=true;cliff.computeBoundingSphere();cliff.castShadow=true;cliff.receiveShadow=true;scene.add(cliff);arenaMeshes.push(cliff);addArenaBody(cliffBody);
 $('game').dataset.coastalLighthouse='true';
 $('game').dataset.coastalCliffInstances=String(count);
 $('game').dataset.coastalCliffColliders=String(cliffBody.numColliders());
}
function addCoastalBridge(){
 // A raised causeway spans the narrow inlet on the middle coastal switchback.
 const mid=new THREE.Vector3(15,.31,-2.5),yaw=Math.atan2(15,-8),length=13.4,width=9.2;
 orientedStaticBox(new THREE.Vector3(length,.5,width),mid,0x747c7e,.9,yaw);
 const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,yaw,0));
 const across=new THREE.Vector3(0,0,1).applyQuaternion(q);
 for(const side of [-1,1]){
  const x=mid.x+across.x*side*(width*.5+.1),z=mid.z+across.z*side*(width*.5+.1);
  orientedStaticBox(new THREE.Vector3(length,.34,.22),new THREE.Vector3(x,mid.y+.95,z),0x9da7a8,.88,yaw);
  for(const along of [-length*.42,0,length*.42]){
   const px=mid.x+Math.cos(yaw)*along+across.x*side*(width*.5+.1);
   const pz=mid.z-Math.sin(yaw)*along+across.z*side*(width*.5+.1);
   orientedStaticBox(new THREE.Vector3(.14,.92,.14),new THREE.Vector3(px,mid.y+.45,pz),0x56636a,.9,yaw);
  }
 }
 for(const along of [-length*.28,length*.28]){
  const p=new THREE.Vector3(mid.x+Math.cos(yaw)*along,mid.y-1.45,mid.z-Math.sin(yaw)*along);
  staticBox(new THREE.Vector3(.72,3,.72),p,0x565f63,.88);
 }
 $('game').dataset.coastalBridge='true';
 $('game').dataset.coastalBridgeColliders='9';
}

function addVolcanicCoastLandmark(){
 const center=new THREE.Vector3(28,12.3,-29);
 const cone=new THREE.Mesh(new THREE.ConeGeometry(19,24.6,32,5),mat(0x272b2b,.99,.02));
 cone.position.copy(center);cone.rotation.y=.17;cone.castShadow=true;scene.add(cone);arenaMeshes.push(cone);
 const crater=new THREE.Mesh(new THREE.TorusGeometry(3.1,.42,10,40),mat(0x17191a,.98,.02));
 crater.rotation.x=Math.PI/2;crater.position.set(center.x,24.25,center.z);scene.add(crater);arenaMeshes.push(crater);
 const craterGlow=new THREE.Mesh(new THREE.CircleGeometry(2.75,32),new THREE.MeshStandardMaterial({color:0x9b3215,emissive:0xd83d08,emissiveIntensity:1.6,roughness:.55,side:THREE.DoubleSide}));
 craterGlow.rotation.x=-Math.PI/2;craterGlow.position.set(center.x,24.22,center.z);scene.add(craterGlow);arenaMeshes.push(craterGlow);
 const lavaMaterial=new THREE.MeshStandardMaterial({color:0xff6728,emissive:0xff3508,emissiveIntensity:2.1,roughness:.38,metalness:.02});
 const lavaPaths=[
  [[28,23.7,-29],[30.5,20.5,-27.8],[32,16.4,-26.5],[35,11.2,-25],[38,4.5,-23.8],[40,.35,-23]],
  [[26.4,23.8,-29],[24,20,-29.8],[21,15.7,-30.8],[18,9.2,-31.8],[15,.3,-33]],
  [[30,23.5,-30],[33,20,-32],[36,15,-34],[39,8,-36],[42,.3,-38]]
 ];
 for(const path of lavaPaths){
  const curve=new THREE.CatmullRomCurve3(path.map(p=>new THREE.Vector3(p[0],p[1],p[2])));
  const flow=new THREE.Mesh(new THREE.TubeGeometry(curve,28,.11,6,false),lavaMaterial);
  flow.castShadow=false;scene.add(flow);arenaMeshes.push(flow);
 }
 const plume=new THREE.Mesh(new THREE.SphereGeometry(3.4,10,8),new THREE.MeshStandardMaterial({color:0x555657,roughness:1,transparent:true,opacity:.38,depthWrite:false}));
 plume.position.set(center.x+1.2,29,center.z);plume.scale.set(1,1.8,1);scene.add(plume);arenaMeshes.push(plume);
 const glow=new THREE.PointLight(0xff5b20,45,34);glow.position.set(center.x,23,center.z);scene.add(glow);arenaMeshes.push(glow);
 $('game').dataset.volcanoLandmark='true';
}


function addArenaDetailBox(size:THREE.Vector3,pos:THREE.Vector3,color:number,rough=.72,metal=.12,rotation=0){
 const mesh=meshBox(scene,size.x,size.y,size.z,color,pos.x,pos.y,pos.z,rough,metal);
 mesh.rotation.y=rotation;arenaMeshes.push(mesh);return mesh;
}
function addIndustrialWarehouse(x:number,z:number,width:number,depth:number,height:number){
 staticBox(new THREE.Vector3(width,height,depth),new THREE.Vector3(x,height*.5,z),0x59636a,.88);
 addArenaDetailBox(new THREE.Vector3(width+.55,.42,depth+.55),new THREE.Vector3(x,height+.18,z),0x303940,.65,.42);
 addArenaDetailBox(new THREE.Vector3(width*.82,.26,depth*.62),new THREE.Vector3(x,height+.48,z),0x68727a,.62,.42);
 const front=z+depth*.5+.09,doorWidth=width*.48,doorHeight=height*.56;
 for(const side of [-1,1]){
  const doorX=x+side*width*.24;
  addArenaDetailBox(new THREE.Vector3(doorWidth*.82,doorHeight,.12),new THREE.Vector3(doorX,doorHeight*.5,front),0x202a31,.48,.3);
  addArenaDetailBox(new THREE.Vector3(doorWidth*.9,.22,.18),new THREE.Vector3(doorX,doorHeight+.18,front),0xe4a341,.45,.35);
  for(let row=1;row<8;row++)addArenaDetailBox(new THREE.Vector3(doorWidth*.78,.035,.04),new THREE.Vector3(doorX,row*doorHeight/8,front+.09),0x68747b,.42,.42);
  for(const edge of [-1,1])addArenaDetailBox(new THREE.Vector3(.32,doorHeight+.55,.42),new THREE.Vector3(doorX+edge*(doorWidth*.45),doorHeight*.5,front-.06),0xf0a43d,.48,.38);
 }
 for(let col=0;col<7;col++){
  const wx=x-width*.42+col*(width*.14);
  addArenaDetailBox(new THREE.Vector3(.86,.74,.08),new THREE.Vector3(wx,height*.83,z-depth*.5-.06),0x172a35,.22,.52);
  addArenaDetailBox(new THREE.Vector3(1.12,.09,.14),new THREE.Vector3(wx,height*.83-.43,z-depth*.5-.04),0x87949c,.55,.42);
 }
 for(const side of [-1,1]){
  addArenaDetailBox(new THREE.Vector3(.24,height*.78,.25),new THREE.Vector3(x+side*width*.48,height*.48,z),0x303940,.48,.6);
  for(let row=0;row<5;row++){
   const vent=addArenaDetailBox(new THREE.Vector3(.06,.08,depth*.54),new THREE.Vector3(x+side*(width*.5+.07),height*.58+row*.17,z),0x89939a,.62,.5);
   vent.castShadow=false;
  }
 }
 for(let i=0;i<3;i++){
  const vent=new THREE.Mesh(new THREE.CylinderGeometry(.48,.52,.34,10),mat(0x343d43,.56,.55));
  vent.position.set(x-width*.28+i*width*.28,height+.78,z-depth*.15);vent.castShadow=true;scene.add(vent);arenaMeshes.push(vent);
 }
}
function addShippingContainer(x:number,z:number,color:number,rotation=0){
 const width=6.1,height=2.65,depth=2.45,y=height*.5;
 orientedStaticBox(new THREE.Vector3(width,height,depth),new THREE.Vector3(x,y,z),color,.82,rotation);
 const c=Math.cos(rotation),s=Math.sin(rotation);
 const place=(lx:number,ly:number,lz:number)=>new THREE.Vector3(x+lx*c+lz*s,ly,z-lx*s+lz*c);
 for(let i=0;i<=16;i++){
  const lx=-width*.49+i*width*.98/16;
  const p=place(lx,y,depth*.505);
  addArenaDetailBox(new THREE.Vector3(.055,height*.94,.08),p,0x262f35,.68,.48,rotation);
 }
 const doorZ=-depth*.515;
 for(const side of [-1,1]){
  const p=place(side*width*.22,y,doorZ);
  addArenaDetailBox(new THREE.Vector3(width*.42,height*.86,.09),p,0x28323a,.55,.4,rotation);
  const bar=place(side*width*.22,y,doorZ-.08);
  addArenaDetailBox(new THREE.Vector3(.08,height*.78,.08),bar,0xa9afb1,.38,.7,rotation);
 }
 for(const lx of [-width*.47,width*.47]){
  const p=place(lx,.12,0);
  addArenaDetailBox(new THREE.Vector3(.32,.24,depth*.82),p,0x252a2d,.72,.42,rotation);
 }
}
function addCityTower(x:number,z:number,width:number,depth:number,height:number,facade:number,glass:number){
 staticBox(new THREE.Vector3(width,height,depth),new THREE.Vector3(x,height*.5,z),facade,.86);
 addArenaDetailBox(new THREE.Vector3(width+.38,.42,depth+.38),new THREE.Vector3(x,height+.2,z),0x202b35,.56,.58);
 const levels=Math.max(3,Math.floor((height-2)/2.2)),columns=Math.max(3,Math.floor(width/1.75));
 const front=z+depth*.5+.075,sideX=x+width*.5+.075;
 for(let row=0;row<levels;row++){
  const y=2.15+row*2.05;
  addArenaDetailBox(new THREE.Vector3(width*.94,.14,.18),new THREE.Vector3(x,y,front),0x687782,.5,.54);
  for(let col=0;col<columns;col++){
   const wx=x-width*.39+col*(width*.78/Math.max(1,columns-1));
   const window=addArenaDetailBox(new THREE.Vector3(.92,1.15,.09),new THREE.Vector3(wx,y+.64,front),glass,.22,.62);
   if((row+col)%5===0)window.material=mat(0xe5a75d,.28,.48);
  }
  for(let col=0;col<Math.max(2,Math.floor(depth/1.8));col++){
   const wz=z-depth*.4+col*(depth*.8/Math.max(1,Math.floor(depth/1.8)-1));
   addArenaDetailBox(new THREE.Vector3(.09,1.12,.88),new THREE.Vector3(sideX,y+.64,wz),glass,.24,.6);
  }
 }
 addArenaDetailBox(new THREE.Vector3(width*.84,.55,.2),new THREE.Vector3(x,.7,front+.02),0x26313a,.52,.46);
 addArenaDetailBox(new THREE.Vector3(width*.36,.42,.24),new THREE.Vector3(x,height*.55,front+.12),0x9b5b32,.48,.42);
 for(const side of [-1,1]){
  const antenna=new THREE.Mesh(new THREE.CylinderGeometry(.045,.07,1.8,6),mat(0x333c43,.5,.68));
  antenna.position.set(x+side*width*.26,height+.92,z-depth*.16);scene.add(antenna);arenaMeshes.push(antenna);
 }
}
function addStreetLamp(x:number,z:number,arm=2.1){
 staticBox(new THREE.Vector3(.22,5.8,.22),new THREE.Vector3(x,2.9,z),0x38434a,.68);
 addArenaDetailBox(new THREE.Vector3(arm,.14,.14),new THREE.Vector3(x+arm*.5,5.65,z),0x38434a,.55,.58);
 const fixture=addArenaDetailBox(new THREE.Vector3(.76,.18,.34),new THREE.Vector3(x+arm,5.54,z),0x242d34,.35,.58);
 const lamp=new THREE.PointLight(0xffd9a0,7,13);lamp.position.set(x+arm,5.3,z);scene.add(lamp);arenaMeshes.push(lamp);
 void fixture;
}
function addCrosswalk(x:number,z:number,orientation:'horizontal'|'vertical'){
 for(let stripe=0;stripe<8;stripe++)for(let lane=0;lane<3;lane++){
  const pos=orientation==='horizontal'?new THREE.Vector3(x-4.2+stripe*1.2,.065,z-2.8+lane*2.8):new THREE.Vector3(x-2.8+lane*2.8,.065,z-4.2+stripe*1.2);
  addArenaDetailBox(new THREE.Vector3(orientation==='horizontal'?.62:2.1,.025,orientation==='horizontal'?2.1:.62),pos,0xd9dfe1,.76,.02);
 }
}

function closestRouteProfile(x:number,z:number,points:[number,number,number][]){
 let distance=Infinity,height=0;
 for(let i=0;i<points.length-1;i++){
  const a=points[i],b=points[i+1],dx=b[0]-a[0],dz=b[1]-a[1],lengthSq=dx*dx+dz*dz;
  const t=lengthSq>0?THREE.MathUtils.clamp(((x-a[0])*dx+(z-a[1])*dz)/lengthSq,0,1):0;
  const px=a[0]+dx*t,pz=a[1]+dz*t,d=Math.hypot(x-px,z-pz);
  if(d<distance){distance=d;height=THREE.MathUtils.lerp(a[2],b[2],t);}
 }
 return{distance,height};
}
function terrainHeightAt(id:string,x:number,z:number){
 const desertPath:[number,number,number][]=[[-42,28,.12],[-26,16,.12],[-8,19,.18],[10,8,.26],[24,-6,.35],[40,-27,.25]];
 const icePath:[number,number,number][]=[[-40,34,.05],[-24,18,.05],[-8,10,.05],[8,-2,.05],[24,-18,.05],[39,-37,.05]];
 const coastalPath:[number,number,number][]=[[-20,45,.08],[-12,30,.08],[4,20,.08],[19,5,.15],[11,-10,.22],[-4,-23,.3],[6,-40,.18]];
 const mountainPath:[number,number,number][]=[[-42,42,.15],[-28,30,.25],[-34,14,.55],[-18,2,1],[0,-7,1.6],[18,-20,2.1],[32,-38,2.8]];
 const forestPath:[number,number,number][]=[[-42,38,.06],[-26,20,.06],[-10,26,.08],[4,8,.12],[20,-4,.06],[34,-24,.1],[42,-40,.1]];
 const cityPath:[number,number,number][]=[[-46,0,.05],[-24,0,.05],[0,0,.05],[24,0,.05],[46,0,.05], [0,46,.05],[0,24,.05],[0,0,.05],[0,-24,.05],[0,-46,.05]];
 if(id==='mountain'){
  const p=closestRouteProfile(x,z,mountainPath);
  const shoulder=Math.max(0,p.distance-4)*.19;
  const ridge=Math.max(0,Math.abs(x)-23)*.13+Math.max(0,Math.abs(z)-30)*.08;
  return Math.max(-.1,p.height-.04+shoulder+ridge+.10*Math.sin(x*.18)*Math.cos(z*.14));
 }
 if(id==='forest'){
  const p=closestRouteProfile(x,z,forestPath);
  if(p.distance<4.4)return p.height-.045+.025*Math.sin(x*.8+z*.5);
  const rise=THREE.MathUtils.smoothstep(p.distance,3.5,17)*.52;
  return Math.max(-.05,.07+rise+.16*Math.sin(x*.22)*Math.cos(z*.19)+.07*Math.sin((x+z)*.47));
 }
 if(id==='desert'){
  const p=closestRouteProfile(x,z,desertPath);
  if(p.distance<4.5)return p.height-.04;
  const dune=(cx:number,cz:number,rx:number,rz:number,h:number)=>h*Math.exp(-(((x-cx)/rx)**2+((z-cz)/rz)**2));
  return Math.max(0,.04+.18*Math.sin(x*.11)*Math.cos(z*.13)+dune(-28,-18,13,10,2.1)+dune(22,26,14,12,2.5)+dune(33,-4,11,10,1.9)+dune(-6,-34,12,9,1.6));
 }
 if(id==='ice'){
  const p=closestRouteProfile(x,z,icePath);
  if(p.distance<5.5)return p.height-.035;
  const ridge=THREE.MathUtils.smoothstep(Math.max(Math.abs(x),Math.abs(z)),26,49)*4.8;
  const peaks=1.5*Math.exp(-((x+36)**2+(z+8)**2)/170)+1.9*Math.exp(-((x-34)**2+(z-22)**2)/190);
  return Math.max(0,ridge+peaks+.06*Math.sin(x*.25)*Math.cos(z*.2));
 }
 if(id==='coastal'){
  const p=closestRouteProfile(x,z,coastalPath);
  if(x< -29)return -.75+.035*Math.sin(z*.2);
  if(x< -23)return THREE.MathUtils.lerp(-.75,.06,THREE.MathUtils.smoothstep(x,-29,-23));
  if(p.distance<5)return p.height-.03;
  if(x>24)return .025+.18*Math.sin(z*.18)+.12*Math.sin(z*.35);
  return .08+.28*Math.sin(x*.13)*Math.cos(z*.18);
 }
 if(id==='city'){
  const p=closestRouteProfile(x,z,cityPath);
  return p.distance<7?p.height-.025:.015+.018*Math.sin(x*.2)*Math.cos(z*.19);
 }
 if(id==='industrial')return .005+.012*Math.sin(x*.22)*Math.cos(z*.2);
 return .015+.008*Math.sin(x*.2)*Math.cos(z*.2);
}
function createProceduralTerrainTexture(id:string){
 const size=512,canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;
 const ctx=canvas.getContext('2d')!;
 const image=ctx.createImageData(size,size);
 let seed=0x45d9f3b;for(const c of id)seed=Math.imul(seed^c.charCodeAt(0),0x45d9f3b)>>>0;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/0x100000000;};
 const base=id==='desert'?190:id==='ice'?208:id==='forest'?143:id==='coastal'?183:id==='mountain'?151:id==='city'?116:id==='industrial'?157:42;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=(y*size+x)*4,grain=(random()-.5)*34;
  let wave=0;
  if(id==='desert')wave=12*Math.sin(y*.14+Math.sin(x*.025)*2.2)+5*Math.sin(y*.42+x*.035);
  if(id==='ice')wave=5*Math.sin(x*.05)*Math.cos(y*.045);
  if(id==='forest')wave=9*Math.sin(x*.07+y*.035)+5*Math.cos(y*.08);
  if(id==='coastal')wave=8*Math.sin(y*.12+Math.sin(x*.02)*2);
  if(id==='mountain')wave=7*Math.sin(x*.09+y*.07);
  const v=Math.max(0,Math.min(255,base+grain+wave));
  image.data[i]=v;image.data[i+1]=v;image.data[i+2]=v;image.data[i+3]=255;
 }
 ctx.putImageData(image,0,0);
 if(id==='desert'){
  ctx.lineWidth=2;ctx.strokeStyle='rgba(90,58,30,.20)';
  for(let y=12;y<size;y+=28){ctx.beginPath();for(let x=0;x<=size;x+=8){const yy=y+Math.sin(x*.025+y*.1)*5;if(x===0)ctx.moveTo(x,yy);else ctx.lineTo(x,yy);}ctx.stroke();}
 }else if(id==='ice'){
  ctx.lineWidth=2;ctx.strokeStyle='rgba(72,142,176,.24)';
  for(let i=0;i<18;i++){let x=random()*size,y=random()*size;ctx.beginPath();ctx.moveTo(x,y);for(let j=0;j<7;j++){x+=(random()-.5)*48;y+=random()*22-5;ctx.lineTo(x,y);}ctx.stroke();}
 }else if(id==='forest'||id==='mountain'){
  for(let i=0;i<2600;i++){const x=random()*size,y=random()*size,r=1+random()*5;ctx.fillStyle=id==='forest'?'rgba(35,55,25,.12)':'rgba(45,48,43,.12)';ctx.beginPath();ctx.ellipse(x,y,r,r*.6,random()*Math.PI,0,Math.PI*2);ctx.fill();}
 }else if(id==='industrial'||id==='city'){
  for(let i=0;i<2200;i++){const x=random()*size,y=random()*size,r=.4+random()*1.5;ctx.fillStyle='rgba(20,25,29,.16)';ctx.fillRect(x,y,r*2,r);}
  if(id==='industrial'){ctx.strokeStyle='rgba(255,255,255,.10)';ctx.lineWidth=1;for(let x=0;x<=size;x+=64){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,size);ctx.stroke();}}
 }else if(id==='coastal'){
  ctx.strokeStyle='rgba(120,100,63,.14)';ctx.lineWidth=1.5;for(let y=6;y<size;y+=24){ctx.beginPath();ctx.moveTo(0,y);ctx.bezierCurveTo(110,y-8,210,y+8,size,y);ctx.stroke();}
 }else if(id==='neon'){
  ctx.strokeStyle='rgba(100,92,210,.24)';ctx.lineWidth=2;for(let p=0;p<=size;p+=64){ctx.beginPath();ctx.moveTo(p,0);ctx.lineTo(p,size);ctx.stroke();ctx.beginPath();ctx.moveTo(0,p);ctx.lineTo(size,p);ctx.stroke();}
 }
 const texture=new THREE.CanvasTexture(canvas);
 texture.wrapS=THREE.RepeatWrapping;texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(3,3);
 texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 texture.needsUpdate=true;ownedTerrainTextures.add(texture);return texture;
}
function createTerrainTexture(id:string):TerrainTextureSet{
 const assetId=terrainAssetByArena[id];
 const scanned=assetId?terrainTextureSet(assetId,18,18):undefined;
 if(scanned)return scanned;
 const map=createProceduralTerrainTexture(id);
 map.wrapS=THREE.RepeatWrapping;map.wrapT=THREE.RepeatWrapping;map.repeat.set(3,3);
 return{map};
}

function buildTerrain(a:ArenaDef){
 const segments=64,extent=50,side=segments+1,vertices:number[]=[],colors:number[]=[],indices:number[]=[];
 const minimum={value:Infinity},maximum={value:-Infinity};
 const palette:Record<string,[number,number]> = {
  industrial:[0x66696a,0x999b97],city:[0x46515b,0x707d87],desert:[0xb48653,0xe0bd83],
  ice:[0x9ebdce,0xf1f7fb],coastal:[0x607c61,0xb3a28a],mountain:[0x5a6561,0x9a9a91],
  forest:[0x3e5b37,0x7d7350],neon:[0x20213c,0x4e4a83]
 };
 const [lowHex,highHex]=palette[a.id]||palette.industrial,low=new THREE.Color(lowHex),high=new THREE.Color(highHex);
 for(let row=0;row<side;row++)for(let col=0;col<side;col++){
  const x=-extent+extent*2*col/segments,z=-extent+extent*2*row/segments,y=terrainHeightAt(a.id,x,z);
  minimum.value=Math.min(minimum.value,y);maximum.value=Math.max(maximum.value,y);
  vertices.push(x,y,z);
  const variation=THREE.MathUtils.clamp((y+0.15)/5.5+.12*Math.sin(x*.21)*Math.cos(z*.17),0,1);
  const color=low.clone().lerp(high,variation);
  if(a.id==='coastal'&&x< -23)color.setHex(0x236c8a);
  if(a.id==='ice')color.lerp(new THREE.Color(0xffffff),.22);
  if(a.id==='forest'&&y<.12)color.lerp(new THREE.Color(0x4b3d2d),.28);
  colors.push(color.r,color.g,color.b);
  if(row<segments&&col<segments){const i=row*side+col;indices.push(i,i+side,i+1,i+1,i+side,i+side+1);}
 }
 const textures=createTerrainTexture(a.id);
 const uvs:number[]=[];
 for(let row=0;row<side;row++)for(let col=0;col<side;col++)uvs.push(col/segments,row/segments);
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
 geometry.setIndex(indices);geometry.computeVertexNormals();
 const hasScannedTexture=Boolean(textures.normal);
 const terrainMaterial=new THREE.MeshStandardMaterial({
  color:0xffffff,vertexColors:!hasScannedTexture,map:textures.map,normalMap:textures.normal??null,
  normalScale:new THREE.Vector2(a.id==='ice'?.24:.42,a.id==='ice'?.24:.42),
  roughness:a.id==='ice'?.42:a.id==='neon'?.48:.92,metalness:a.id==='ice'?.08:.01
 });
 const mesh=new THREE.Mesh(geometry,terrainMaterial);
 mesh.receiveShadow=true;mesh.castShadow=false;mesh.userData.runtimeTerrain=true;mesh.userData.runtimeTerrainTexture=true;mesh.userData.terrainAsset=terrainAssetByArena[a.id]??'procedural';scene.add(mesh);arenaMeshes.push(mesh);
 $('game').dataset.terrainTextureAsset=mesh.userData.terrainAsset;
 $('game').dataset.terrainSourceTextures=String([...terrainTextureCache.values()].reduce((n,set)=>n+1+(set.normal?1:0),0));$('game').dataset.terrainSourceAssets=String(terrainTextureCache.size);$('game').dataset.ownedTerrainTextures=String(ownedTerrainTextures.size);
 $('game').dataset.terrainNormalMapped=String(Boolean(textures.normal));
 const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
 world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices)).setFriction(a.friction).setRestitution(.02),body);addArenaBody(body);
 $('game').dataset.terrainVertices=String(side*side);
 $('game').dataset.terrainTriangles=String(indices.length/3);
 $('game').dataset.terrainMin=minimum.value.toFixed(2);
 $('game').dataset.terrainMax=maximum.value.toFixed(2);
 $('game').dataset.terrainCollider='true';
}
function buildArena(){
 resetWorldObjects();surfaceZones=[];const a=arenas[selectedArena];scene.background=new THREE.Color(a.sky);scene.fog=new THREE.Fog(a.sky,48,155);
 const ground=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,-7,0));world.createCollider(RAPIER.ColliderDesc.cuboid(50,.5,50).setFriction(a.friction),ground);addArenaBody(ground);
 const floor=meshBox(scene,100,1,100,a.floor,0,-7,0,.96,.02);floor.receiveShadow=true;arenaMeshes.push(floor);
 buildTerrain(a);const baseSurface=baseSurfaceByArena[a.id]||'DRY ASPHALT';addSurfaceZone(-49,49,-49,49,surfacePresets[baseSurface].grip,baseSurface);
 $('game').dataset.baseSurface=baseSurface;$('game').dataset.baseSurfaceGrip=String(surfacePresets[baseSurface].grip);$('game').dataset.surfacePresetValues=JSON.stringify(surfacePresets);
 $('game').dataset.biomeFoliageInstances='0';$('game').dataset.biomeTreeColliders='0';$('game').dataset.volcanoLandmark='false';$('game').dataset.industrialWarehouseCount='0';$('game').dataset.industrialContainerCount='0';$('game').dataset.cityBuildingCount='0';$('game').dataset.cityStreetLampCount='0';$('game').dataset.mountainTunnel='false';$('game').dataset.mountainTunnelColliders='0';$('game').dataset.mountainTunnelArches='0';$('game').dataset.mountainGuardrailSections='0';$('game').dataset.mountainGuardrailColliders='0';$('game').dataset.coastalLighthouse='false';$('game').dataset.coastalCliffInstances='0';$('game').dataset.coastalCliffColliders='0';$('game').dataset.coastalBridge='false';$('game').dataset.coastalBridgeColliders='0';
 for(const x of [-49,49])staticBox(new THREE.Vector3(.8,16,100),new THREE.Vector3(x,7,0),a.wall,.84);for(const z of [-49,49])staticBox(new THREE.Vector3(100,16,.8),new THREE.Vector3(0,7,z),a.wall,.84);
 if(a.id==='industrial'){
  addRoad([new THREE.Vector3(-4,.03,45),new THREE.Vector3(-4,.03,25),new THREE.Vector3(3,.03,10),new THREE.Vector3(3,.03,-12),new THREE.Vector3(0,.03,-42)],12,0x353d44,.96,'CONCRETE ASPHALT');addRoad([new THREE.Vector3(-40,.03,-4),new THREE.Vector3(-20,.03,-4),new THREE.Vector3(4,.03,-4),new THREE.Vector3(28,.03,-4),new THREE.Vector3(44,.03,-4)],10,0x4a5156,.9,'ASPHALT');
  for(const x of [-28,-18,18,28]){orientedStaticBox(new THREE.Vector3(1,8,1),new THREE.Vector3(x,4,-27),0x555e64);orientedStaticBox(new THREE.Vector3(1,8,1),new THREE.Vector3(x+7,4,-27),0x555e64);orientedStaticBox(new THREE.Vector3(8,1,1),new THREE.Vector3(x+3.5,8,-27),0x68747b);}
  addIndustrialWarehouse(-35,-23,14,18,8.2);
  addIndustrialWarehouse(35,-23,14,18,8.2);
  addIndustrialWarehouse(-35,22,12,12,6.8);
  addShippingContainer(23,17,0x9d4f31,.06);
  addShippingContainer(-23,17,0x425b6a,-.04);
  for(let i=0;i<8;i++){const x=-34+(i%4)*22,z=13-Math.floor(i/4)*23;rigidBox(new THREE.Vector3(4.8,2.2,2.5),new THREE.Vector3(x,1.1,z),i%2?0xb15b37:0x536d7d,.9,0,true);spawnBarrel(x+4,z+2,i%2?0xff773b:0xf0ad45);}for(let i=0;i<9;i++)rigidBox(new THREE.Vector3(2.2,.7,.55),new THREE.Vector3(-12+i*3,.36,-16),0xb9bfc2,.7,0,true);
  $('game').dataset.industrialWarehouseCount='3';$('game').dataset.industrialContainerCount='2';
 }else if(a.id==='desert'){
  addSurfaceZone(-48,48,-48,48,surfacePresets.SAND.grip,'SAND');addRoad([new THREE.Vector3(-42,.12,28),new THREE.Vector3(-26,.12,16),new THREE.Vector3(-8,.18,19),new THREE.Vector3(10,.26,8),new THREE.Vector3(24,.35,-6),new THREE.Vector3(40,.25,-27)],8,0x98724b,.55,'PACKED DIRT');for(let i=0;i<22;i++){const x=-42+(i*17%84),z=-39+(i*29%78),sz=2.2+(i%4)*.8;addRock(x,z,sz,i%2?0xb78a58:0x856043);}const dunes:[number,number,number][]=[[-28,-18,9],[22,26,11],[33,-4,8],[-6,-34,10]];for(const [x,z,r] of dunes){const dune=new THREE.Mesh(new THREE.DodecahedronGeometry(r,1),mat(0xc49a67,.98));dune.position.set(x,r*.22,z);dune.scale.y=.28;scene.add(dune);arenaMeshes.push(dune);}for(let i=0;i<10;i++)spawnBarrel(-32+i*7,4+(i%2)*2,0x9f5131);orientedStaticBox(new THREE.Vector3(12,.7,8),new THREE.Vector3(-26,.36,30),0xa77c50,.55);orientedStaticBox(new THREE.Vector3(10,.7,7),new THREE.Vector3(24,.36,-26),0xa77c50,.55,.4);
 }else if(a.id==='ice'){
  addSurfaceZone(-48,48,-48,48,surfacePresets['PACKED SNOW'].grip,'PACKED SNOW');addSurfaceZone(-13,13,-13,13,surfacePresets.ICE.grip,'ICE');addRoad([new THREE.Vector3(-40,.05,34),new THREE.Vector3(-24,.05,18),new THREE.Vector3(-8,.05,10),new THREE.Vector3(8,.05,-2),new THREE.Vector3(24,.05,-18),new THREE.Vector3(39,.05,-37)],10,0xd7eaf1,surfacePresets.ICE.grip,'ICE');for(const x of [-39,-28,28,39])orientedStaticBox(new THREE.Vector3(1.8,1.3,17),new THREE.Vector3(x,.65,-4),0xe5f4f8,.18);for(let i=0;i<18;i++){const x=-36+(i*13%72),z=-36+(i*23%72);rigidBox(new THREE.Vector3(1.6,.8,1.6),new THREE.Vector3(x,.4,z),i%2?0xc9e6f0:0x9ebdce,.35,0,true);}for(let i=0;i<12;i++)spawnBarrel(-33+i*6,-7+(i%2)*4,i%2?0xd84e3c:0xf0f1ed);
  // Dense snow-laden tree belts are instanced for depth without a draw call per branch.
  for(const x of [-22,22])orientedStaticBox(new THREE.Vector3(1.2,.9,20),new THREE.Vector3(x,.45,-5),0xeaf3f7,.2);
 }else if(a.id==='coastal'){
  addSurfaceZone(-48,-28,-48,48,surfacePresets['SHALLOW WATER'].grip,'SHALLOW WATER');addSurfaceZone(24,48,-48,48,surfacePresets.SAND.grip,'BEACH SAND');const water=new THREE.Mesh(new THREE.PlaneGeometry(26,96,32,64),new THREE.MeshStandardMaterial({color:0x1d6784,roughness:.22,metalness:.16}));water.rotation.x=-Math.PI/2;water.position.set(-37,-.055,0);water.receiveShadow=true;scene.add(water);arenaMeshes.push(water);const beachMaps=terrainTextureSet('sand_02',3,16);const beach=new THREE.Mesh(new THREE.PlaneGeometry(19,96),new THREE.MeshStandardMaterial({color:beachMaps?0xffffff:0xc9b47e,map:beachMaps?.map??null,normalMap:beachMaps?.normal??null,roughness:.94}));beach.rotation.x=-Math.PI/2;beach.position.set(32,-.015,0);beach.receiveShadow=true;beach.userData.runtimeTerrainTexture=Boolean(beachMaps);beach.userData.terrainAsset=beachMaps?'sand_02':'procedural';scene.add(beach);arenaMeshes.push(beach);addRoad([new THREE.Vector3(-20,.08,45),new THREE.Vector3(-12,.08,30),new THREE.Vector3(4,.08,20),new THREE.Vector3(19,.15,5),new THREE.Vector3(11,.22,-10),new THREE.Vector3(-4,.3,-23),new THREE.Vector3(6,.18,-40)],8,0x3c4b51,surfacePresets['WET ASPHALT'].grip,'WET ASPHALT');for(let i=0;i<12;i++)addPalm(27+(i%3)*5,-40+Math.floor(i/3)*20);for(let i=0;i<8;i++)orientedStaticBox(new THREE.Vector3(.4,1.1,6),new THREE.Vector3(16,.55,-28+i*8),0xb8c4c9,.85);
  for(let i=0;i<10;i++)addRock(22+(i%3)*4,-42+Math.floor(i/3)*24,1.5+(i%2)*.8,0x77786e);
  for(let i=0;i<3;i++){const hutX=31+i*5,hutZ=18-i*22;staticBox(new THREE.Vector3(4,2.5,3.5),new THREE.Vector3(hutX,1.25,hutZ),0x9b7757,.72);orientedStaticBox(new THREE.Vector3(4.8,.28,4.1),new THREE.Vector3(hutX,2.65,hutZ),0x55443b,.7,i*.12);}
  addCoastalLighthouseAndCliff();addCoastalBridge();
 }else if(a.id==='mountain'){
  addSurfaceZone(-48,48,-48,48,surfacePresets.GRAVEL.grip,'GRAVEL');addRoad([new THREE.Vector3(-42,.15,42),new THREE.Vector3(-28,.25,30),new THREE.Vector3(-34,.55,14),new THREE.Vector3(-18,1,2),new THREE.Vector3(0,1.6,-7),new THREE.Vector3(18,2.1,-20),new THREE.Vector3(32,2.8,-38)],8,0x454e51,surfacePresets['DRY ASPHALT'].grip,'DRY ASPHALT');addMountainTunnelAndGuardrails();for(let i=0;i<16;i++){const x=-44+(i*23%88),z=-44+(i*31%88);addRock(x,z,2.2+(i%3)*.6,i%2?0x747b77:0x8a8e88);}for(let i=0;i<10;i++)addTree(-42+i*9,-28+(i%3)*8,true);
 }else if(a.id==='city'){
  addRoad([new THREE.Vector3(-46,.05,0),new THREE.Vector3(-24,.05,0),new THREE.Vector3(0,.05,0),new THREE.Vector3(24,.05,0),new THREE.Vector3(46,.05,0)],13,0x353d44,surfacePresets['DRY ASPHALT'].grip,'DRY ASPHALT');addRoad([new THREE.Vector3(0,.05,46),new THREE.Vector3(0,.05,24),new THREE.Vector3(0,.05,0),new THREE.Vector3(0,.05,-24),new THREE.Vector3(0,.05,-46)],12,0x3d454c,surfacePresets['DRY ASPHALT'].grip,'DRY ASPHALT');
  const citySites:[number,number,number,number,number][]=[[-30,-32,9,9,18],[-17,-32,8,9,11],[17,-32,8,9,14],[30,-32,10,9,21],[-30,32,10,9,15],[-17,32,8,9,12],[17,32,8,9,19],[30,32,10,9,16],[-34,-16,8,10,13],[34,16,8,10,17]];
  citySites.forEach(([x,z,w,d,h],i)=>addCityTower(x,z,w,d,h,[0x384b58,0x4d5660,0x5a5c5d,0x344a5b][i%4],[0x193343,0x29495b,0x395663][i%3]));
  addCrosswalk(0,0,'horizontal');addCrosswalk(0,0,'vertical');
  for(const z of [-40,-24,24,40]){addStreetLamp(-8,z,1.7);addStreetLamp(8,z,1.7);}
  for(const x of [-40,-24,24,40]){addStreetLamp(x,-8,1.7);addStreetLamp(x,8,1.7);}
  $('game').dataset.cityBuildingCount=String(citySites.length);$('game').dataset.cityStreetLampCount='16';
  for(let i=0;i<12;i++)spawnBarrel(-30+(i*13%60),-28+(i*19%56),0xe5bc4e);
 }else if(a.id==='forest'){
  addSurfaceZone(-48,48,-48,48,surfacePresets.GRASS.grip,'GRASS');addSurfaceZone(-42,42,-42,42,surfacePresets.MUD.grip,'MUD');addRoad([new THREE.Vector3(-42,.06,38),new THREE.Vector3(-26,.06,20),new THREE.Vector3(-10,.08,26),new THREE.Vector3(4,.12,8),new THREE.Vector3(20,.06,-4),new THREE.Vector3(34,.1,-24),new THREE.Vector3(42,.1,-40)],7,0x66543c,surfacePresets.MUD.grip,'MUD FOREST TRACK');// Full forest belts are instanced below; the muddy driving line stays deliberately open.for(let i=0;i<14;i++)addRock(-40+(i*19%80),-42+(i*23%84),1.5+(i%3)*.3,0x777365);
  for(let i=0;i<7;i++){const x=-31+i*9,z=22-(i%3)*19;orientedStaticBox(new THREE.Vector3(5.8,.44,.48),new THREE.Vector3(x,.25,z),0x5b402c,.82,(i%2?-.42:.35));}
  for(const [x,z] of [[-18,8],[8,-17],[28,14],[-32,-18]] as [number,number][]){const puddle=new THREE.Mesh(new THREE.CircleGeometry(2.4,24),new THREE.MeshStandardMaterial({color:0x354b4b,roughness:.16,metalness:.18,transparent:true,opacity:.78}));puddle.rotation.x=-Math.PI/2;puddle.position.set(x,.035,z);scene.add(puddle);arenaMeshes.push(puddle);addSurfaceZone(x-2.4,x+2.4,z-2.4,z+2.4,.32,'MUD PUDDLE',.42);}
 }else if(a.id==='neon'){
  for(let i=-8;i<=8;i++){const x=i*5,l1=meshBox(scene,.06,.018,98,0x5e58bd,x,.015,0,.2,.4),l2=meshBox(scene,98,.018,.06,0x5e58bd,0,.016,x,.2,.4);arenaMeshes.push(l1,l2);}addRoad([new THREE.Vector3(-42,.04,34),new THREE.Vector3(-20,.04,34),new THREE.Vector3(-20,.04,8),new THREE.Vector3(20,.04,8),new THREE.Vector3(20,.04,-24),new THREE.Vector3(40,.04,-24)],9,0x242545,.76,'NEON CIRCUIT');for(let i=0;i<18;i++){const x=-40+(i*13%80),z=-40+(i*23%80),light=meshBox(scene,1.4,4+(i%3),1.4,0x675be3,x,2+(i%3)*.5,z,.24,.32);arenaMeshes.push(light);}
 }
 
 if(a.id==='ice'||a.id==='forest')addBiomeTreeBelt(a.id);
 if(a.id==='coastal')addVolcanicCoastLandmark();
 const spawn=getArenaSpawn(),forward=new THREE.Vector3(0,0,-1).applyAxisAngle(new THREE.Vector3(0,1,0),spawn.yaw),crash=new THREE.Vector3(spawn.x,0,spawn.z).addScaledVector(forward,14);rigidBox(new THREE.Vector3(3.8,1.7,1.2),new THREE.Vector3(crash.x,.85,crash.z),a.wall,1,0,true);spawnBarrel(crash.x-4,crash.z-1,0xff844b);spawnBarrel(crash.x+4,crash.z-1,0xff844b);
 const label=meshBox(scene,6.2,.02,1.08,a.accent,0,.04,-1,.8,.1);arenaMeshes.push(label);
 $('game').dataset.mapId=a.id;$('game').dataset.surfaceZoneCount=String(surfaceZones.length);$('game').dataset.surfaceZoneProfiles=JSON.stringify(surfaceZones.map(s=>({label:s.label,grip:s.friction,rolling:s.rolling})));resetCarOnly();publishQAPhysicsTelemetry();
}
function resetCarOnly(){
 fixedAccumulator=0;steering=0;throttle=0;brake=0;handbrake=0;replayUntil=0;replayStarted=0;launched=false;impactHandled=false;resultShown=false;elapsed=0;scoreTimer=-1;impactValue=0;pendingImpactSpeed=0;lastApproachSpeed=0;slowMotion=1;shake=0;
 removeCar();const d=cars[selectedCar],spawn=getArenaSpawn(),desc=RAPIER.RigidBodyDesc.dynamic().setTranslation(spawn.x,spawn.y,spawn.z).setRotation({x:0,y:Math.sin(spawn.yaw/2),z:0,w:Math.cos(spawn.yaw/2)}).setLinearDamping(.035).setAngularDamping(.32).enabledRotations(true,true,true);
 carBody=world.createRigidBody(desc);carColliderHandles=new Set<number>();const halfZ=d.length*.48,halfX=d.width*.48,colliders=[];
 carCollider=world.createCollider(RAPIER.ColliderDesc.cuboid(halfX,.52,halfZ).setMass(d.mass*.72).setFriction(d.grip).setRestitution(.08),carBody);colliders.push(carCollider);
 colliders.push(world.createCollider(RAPIER.ColliderDesc.cuboid(halfX*.78,.34,halfZ*.29).setTranslation(0,.76,-.02).setDensity(d.mass*.00022).setFriction(d.grip).setRestitution(.06),carBody));
 colliders.push(world.createCollider(RAPIER.ColliderDesc.cuboid(halfX*1.04,.13,.12).setTranslation(0,-.24,-halfZ*1.02).setDensity(d.mass*.00012).setFriction(d.grip).setRestitution(.12),carBody));
 colliders.push(world.createCollider(RAPIER.ColliderDesc.cuboid(halfX*1.02,.13,.12).setTranslation(0,-.24,halfZ*1.02).setDensity(d.mass*.0001).setFriction(d.grip).setRestitution(.1),carBody));
 for(const c of colliders){c.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);carColliderHandles.add(c.handle);}
 carModel=buildCar(d);$('game').classList.remove('is-driving');$('launch').textContent='START DRIVE';$('impact').classList.remove('show');$('result').classList.remove('show');$('objective').innerHTML='<i></i><span>FREE DRIVE</span> '+arenas[selectedArena].name+' · EXPLORE / DRIFT / CRASH';$('speed-value').textContent='0';$('surface-value').textContent=surfaceAt(spawn.x,spawn.z).label;
}
function rebuildTest() { buildArena(); updateUI(); toast('TEST RESET · '+arenas[selectedArena].name); }
function updateUI() {
 document.querySelectorAll<HTMLButtonElement>('[data-car]').forEach(b=>b.classList.toggle('active',Number(b.dataset.car)===selectedCar));
 document.querySelectorAll<HTMLButtonElement>('[data-arena]').forEach(b=>b.classList.toggle('active',Number(b.dataset.arena)===selectedArena));
 const d=cars[selectedCar];
 const values=[['MASS',Math.min(100,d.mass/42)],['POWER',d.power/1.55*100],['GRIP',d.grip/1.35*100]];
 $('specs').innerHTML=values.map(v=>'<div class="meter"><span>'+v[0]+'</span><div><i style="width:'+Math.round(Number(v[1]))+'%"></i></div><b>'+Math.round(Number(v[1]))+'</b></div>').join('');
 $('map-subtitle').textContent=arenas[selectedArena].subtitle;
}
function renderSelectors() {
 const carEmojis=['🚗','🏎️','🚙','🏁','🚐','🛻','🚌'];
 $('vehicle-list').innerHTML=cars.map((c,i)=>'<button class="vehicle '+(i===selectedCar?'active':'')+'" data-car="'+i+'"><span>'+carEmojis[i]+'</span><b>'+c.name+'</b><small>'+['BALANCED','HIGH SPEED','HEAVY HITTER','OFF-ROAD','UTILITY','MAXIMUM MASS','HEAVY DUTY'][i]+'</small></button>').join('');
 $('map-list').innerHTML=arenas.map((a,i)=>'<button class="arena-choice '+(i===selectedArena?'active':'')+'" data-arena="'+i+'"><span class="arena-icon">'+a.icon+'</span><span><b>'+a.name+'</b><small>'+a.subtitle+'</small></span><i>›</i></button>').join('');
 document.querySelectorAll<HTMLButtonElement>('[data-car]').forEach(b=>b.onclick=()=>{selectedCar=Number(b.dataset.car);rebuildTest();toast(cars[selectedCar].name+' READY');});
 document.querySelectorAll<HTMLButtonElement>('[data-arena]').forEach(b=>b.onclick=()=>{
  const next=Number(b.dataset.arena);selectedArena=next;toast('LOADING '+arenas[next].name+' SURFACE');
  void loadTerrainTextureAssets(textureAssetsForArena(arenas[next].id)).then(()=>{
   if(selectedArena===next)rebuildTest();
  });
 });
}
function playTone(freq:number,duration:number,type:OscillatorType='sine',volume=.05) {
 if(!soundOn||!platformAudioEnabled||platformPaused)return;
 try {
  audioCtx=audioCtx||new AudioContext();
  if(audioCtx.state==='suspended')void audioCtx.resume();
  const osc=audioCtx.createOscillator(),gain=audioCtx.createGain();
  osc.type=type;osc.frequency.setValueAtTime(freq,audioCtx.currentTime);
  gain.gain.setValueAtTime(volume,audioCtx.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+duration);
  osc.connect(gain);gain.connect(audioCtx.destination);osc.start();osc.stop(audioCtx.currentTime+duration);
 } catch { /* Audio is optional; gameplay continues silently. */ }
}
function playImpact() {
 if(!soundOn||!platformAudioEnabled||platformPaused)return;
 try {
  audioCtx=audioCtx||new AudioContext();
  if(audioCtx.state==='suspended')void audioCtx.resume();
  const length=Math.floor(audioCtx.sampleRate*.35),buffer=audioCtx.createBuffer(1,length,audioCtx.sampleRate),data=buffer.getChannelData(0);
  for(let i=0;i<length;i++){const fade=1-i/length;data[i]=(Math.random()*2-1)*fade*fade;}
  const source=audioCtx.createBufferSource(),filter=audioCtx.createBiquadFilter(),gain=audioCtx.createGain();
  source.buffer=buffer;filter.type='lowpass';filter.frequency.value=520;gain.gain.value=.5;source.connect(filter);filter.connect(gain);gain.connect(audioCtx.destination);source.start();
 } catch { /* Optional effect. */ }
}
function toast(message:string) {
 $('toast').textContent=message;$('toast').classList.add('show');window.setTimeout(()=>$('toast').classList.remove('show'),1900);
}
async function copyCrashReport() {
 const game=$('game');
 const params=new URLSearchParams(location.search);
 const report=[
  'CRASH TEST LAB — PLAYTEST REPORT',
  'Vehicle: '+cars[selectedCar].name+' ('+cars[selectedCar].id+')',
  'Arena: '+arenas[selectedArena].name+' ('+arenas[selectedArena].id+')',
  'Launch power: '+launchPower+'%',
  'Impact score: '+impactValue.toLocaleString(),
  'Rank: '+game.dataset.impactGrade,
  'Objects displaced: '+game.dataset.destroyed,
  'Impact approach speed: '+pendingImpactSpeed.toFixed(2)+' m/s',
  'Device: '+(game.dataset.device||'unknown'),
  'Viewport: '+innerWidth+'x'+innerHeight,
  'QA seed: '+(params.get('qaSeed')||'random'),
  'Page: '+location.href,
  'Browser: '+navigator.userAgent
 ].join('\n');
 const status=$('copy-report-status');
 try {
  if(!navigator.clipboard?.writeText)throw new Error('Clipboard API unavailable');
  // Some embedded/mobile browsers leave clipboard promises pending. Bound the wait,
  // then fall back to the selection-based copy path instead of hanging the result UI.
  const writePromise=navigator.clipboard.writeText(report).then(()=>true);
  const copied=await Promise.race([
   writePromise,
   new Promise<boolean>(resolve=>window.setTimeout(()=>resolve(false),1500))
  ]);
  if(!copied)throw new Error('Clipboard write timed out');
  status.textContent='COPIED · PASTE THIS REPORT INTO CHATGPT';
 } catch {
  const field=document.createElement('textarea');
  field.value=report;field.setAttribute('readonly','');
  field.style.position='fixed';field.style.opacity='0';
  document.body.appendChild(field);field.select();
  const copied=document.execCommand('copy');field.remove();
  status.textContent=copied?'COPIED · PASTE THIS REPORT INTO CHATGPT':'COPY FAILED · PLEASE SHARE THE RESULT DETAILS MANUALLY';
 }
}
function launch(){if(launched||resultShown)return;resetImpactRandomForRun();launched=true;elapsed=0;launchStartedAt=performance.now();$('game').classList.add('is-driving');$('launch').textContent='ENGINE ON';sendPlatformMessage('level_started');playTone(150,.12,'sawtooth',.035);toast('ENGINE ON · W / ↑ GAS · S / ↓ BRAKE · SPACE DRIFT');}
function detachParts(speed:number) {
 if(speed<8)return;
 for(const part of carModel.parts) {
  if(part.detached)continue;part.detached=true;
  const worldPos=carModel.root.localToWorld(part.local.clone());
  const geometry=part.mesh.geometry.clone();
  const material=(part.mesh.material as THREE.Material);
  const loose=new THREE.Mesh(geometry,material);loose.position.copy(worldPos);loose.quaternion.copy(carModel.root.quaternion);loose.castShadow=true;scene.add(loose);
  const rb=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(worldPos.x,worldPos.y,worldPos.z).setLinearDamping(.08).setAngularDamping(.12));
  world.createCollider(RAPIER.ColliderDesc.cuboid(.42,.12,.42).setDensity(.8).setRestitution(.32),rb);
  rb.applyImpulse({x:(impactRandom()-.5)*speed*2,y:Math.max(2,speed*.25),z:-speed*.45},true);
  debris.push({body:rb,mesh:loose,life:8});part.mesh.visible=false;
 }
}
function countDestroyed() {
 let count=0;
 for(const t of targets) {
  if(!t.counted) {
   const p=t.body.translation();
   const moved=Math.hypot(p.x-t.start.x,p.y-t.start.y,p.z-t.start.z);
   if(moved>.25 || p.y<-.4) {t.counted=true;count++;}
  } else count++;
 }
 return count;
}
function kickTargetWall(speed:number) {
 const carPos=carBody.translation();
 const velocity=carBody.linvel();
 const safeSpeed=Math.max(7,Math.min(28,speed));
 let touched=0;
 for(const target of targets) {
  const p=target.body.translation();
  const dx=p.x-carPos.x, dz=p.z-carPos.z;
  const distance=Math.hypot(dx,dz);
  if(distance>10)continue;
  const falloff=Math.max(.2,1-distance/10);
  const side=dx/(Math.abs(dx)+1.4);
  const impulse={
   x:(side*safeSpeed*.75 + velocity.x*.18)*falloff,
   y:(1.5+safeSpeed*.18)*falloff,
   z:(-safeSpeed*4.2 + velocity.z*.12)*falloff
  };
  target.body.applyImpulse(impulse,true);
  target.body.applyTorqueImpulse({x:(impactRandom()-.5)*safeSpeed*.28,y:(impactRandom()-.5)*safeSpeed*.18,z:(impactRandom()-.5)*safeSpeed*.28},true);
  touched++;
 }
 $('game').dataset.targetKickCount=String(touched);
}
function spawnImpactBurst(speed:number) {
 const origin=carBody.translation();
 const count=Math.round(THREE.MathUtils.clamp(speed*.85,10,24));
 for(let i=0;i<count;i++) {
  const size=.045+Math.random()*.075;
  const color=i%3===0?0xffe0a1:i%3===1?0xff754d:0xc8d5e2;
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(size*2,size*2,size*2),mat(color,.42,.18));
  mesh.position.set(origin.x+(Math.random()-.5)*.9,origin.y+.15+Math.random()*.7,origin.z-1.25);
  mesh.castShadow=false;scene.add(mesh);
  const angle=(i/count)*Math.PI*2;
  const life=1.25+Math.random()*.45;
  impactParticles.push({
   mesh,
   velocity:new THREE.Vector3(Math.cos(angle)*(2+speed*.18)+(Math.random()-.5),1.5+Math.random()*speed*.12,-2-speed*.2),
   spin:new THREE.Vector3(Math.random()*2,Math.random()*2,Math.random()*2),
   life,
   maxLife:life
  });
 }
 // Impact sparks are presentation-only: they must not create Rapier bodies or
 // colliders that can disturb scored targets or inflate the physics world.
 $('game').dataset.impactParticleCount=String(count);
}
function deformM4Front(speed:number){
 if(!carModel||carModel.def.kind!=='sport'||!m4BodyShells.length)return;
 const crush=THREE.MathUtils.clamp((speed-5)/34,.1,.72);
 carModel.root.updateMatrixWorld(true);
 let maxWorldDisplacement=0,processedVertices=0;
 for(const mesh of m4BodyShells){
  const attr=mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const rest=mesh.userData.m4RestPositions as Float32Array|undefined;
  if(!rest||rest.length!==attr.count*3)continue;
  mesh.updateWorldMatrix(true,false);
  const original=new THREE.Vector3(),worldPoint=new THREE.Vector3(),restWorld=new THREE.Vector3();
  for(let i=0;i<attr.count;i++){
   original.fromArray(rest,i*3);
   worldPoint.copy(original).applyMatrix4(mesh.matrixWorld);
   restWorld.copy(worldPoint);
   const carLocal=carModel.root.worldToLocal(worldPoint);
   const front=THREE.MathUtils.clamp((-carLocal.z-1.05)/1.75,0,1);
   if(front>0){
    const weight=front*front;
    carLocal.z+=crush*.9*weight;
    carLocal.y-=crush*.28*weight;
    worldPoint.copy(carModel.root.localToWorld(carLocal));
    // Bound the visible shell fold in world space. The imported GLB has nested
    // transforms, so a local offset is not a reliable world-displacement cap.
    const displacement=worldPoint.distanceTo(restWorld);
    if(displacement>.8)worldPoint.copy(restWorld).lerp(worldPoint,.8/displacement);
    // Capture the displacement while both points are still in world space.
    // mesh.worldToLocal mutates worldPoint; measuring after that conversion mixes
    // coordinate spaces and can report a false multi-unit displacement.
    const boundedWorldDisplacement=restWorld.distanceTo(worldPoint);
    const local=mesh.worldToLocal(worldPoint);
    attr.setXYZ(i,local.x,local.y,local.z);
    maxWorldDisplacement=Math.max(maxWorldDisplacement,boundedWorldDisplacement);
   }else{
    attr.setXYZ(i,original.x,original.y,original.z);
   }
   processedVertices++;
  }
  attr.needsUpdate=true;
  mesh.geometry.computeVertexNormals();
  mesh.geometry.computeBoundingSphere();
 }
 if(m4EngineBay){
  m4EngineBay.visible=true;
  m4EngineBay.position.set(0,.34-crush*.10,-1.58+crush*.22);
  m4EngineBay.scale.set(1,1-crush*.24,1-crush*.34);
 }
 $('game').dataset.m4VisualCompression=crush.toFixed(3);
 $('game').dataset.m4MaxVertexDisplacement=maxWorldDisplacement.toFixed(4);
 $('game').dataset.m4DamageVertices=String(processedVertices);
}
function registerImpact(speed:number) {
 if(impactHandled)return;
 // Commit the result timer and score input before optional visual/audio effects.
 // A cosmetic debris error must never prevent a crash from resolving.
 impactHandled=true;
 pendingImpactSpeed=Math.max(speed,lastApproachSpeed);
 replayStarted=performance.now();replayUntil=replayStarted+2700;scoreTimer=2.7;resultDueAt=replayUntil;
 try { kickTargetWall(pendingImpactSpeed); } catch(error) { console.warn('Impact impulse assist skipped:',error); }
 impactValue=0;
 slowMotion=.34;
 try{deformM4Front(pendingImpactSpeed);}catch(error){console.warn('M4 visual crumple approximation skipped:',error);}
 shake=Math.min(1.2,speed/26);
 impactFlash=.65;
 let destruction=0;
 try { detachParts(speed); } catch(error) { console.warn('Vehicle damage effect skipped:',error); }
 try { spawnImpactBurst(speed); } catch(error) { console.warn('Impact particle burst skipped:',error); }
 publishQAPhysicsTelemetry();
 const game=$('game');
 if(new URLSearchParams(location.search).has('qa')) {
  game.dataset.impactPhysicsBodies=String(world.bodies.len());
  game.dataset.impactPhysicsColliders=String(world.colliders.len());
 }
 try { destruction=countDestroyed(); } catch(error) { console.warn('Destruction tally skipped:',error); }
 try { playImpact(); } catch(error) { console.warn('Impact audio skipped:',error); }
 try { if(navigator.vibrate)navigator.vibrate([35,25,70]); } catch { /* vibration is optional */ }
 toast('IMPACT DETECTED · '+destruction+' OBJECTS DISPLACED');
}
function finishResult() {
 if(resultShown)return;resultShown=true;launched=false;slowMotion=1;throttle=0;brake=0;handbrake=0;steering=0;$('launch').textContent='START DRIVE';
 // Restore selection controls after the run so Change Test remains usable on touch screens.
 $('game').classList.remove('is-driving');
 const destruction=countDestroyed();
 impactValue=Math.round(pendingImpactSpeed*pendingImpactSpeed*5.2+launchPower*18+destruction*260+cars[selectedCar].mass/25);
 credits+=Math.max(25,Math.round(impactValue/45)+destruction*10);
 const previousBest=best;best=Math.max(best,impactValue);
 void saveProgress();
 sendPlatformMessage('level_completed');
 $('credits').textContent=credits.toLocaleString();$('best').textContent=best.toLocaleString();
 $('impact-score').textContent=impactValue.toLocaleString();$('impact-detail').textContent=destruction+' OBJECTS DISPLACED';
 $('impact').classList.add('show');
 $('result-score').textContent=impactValue.toLocaleString();
 const grade=destruction>=25?'S':destruction>=19?'A':destruction>=12?'B':destruction>=6?'C':'D';
 $('result-copy').textContent='RANK '+grade+' · '+destruction+' objects moved. '+(impactValue>previousBest?'NEW BEST IMPACT!':'Try another vehicle or arena to beat your score.');$('game').dataset.destroyed=String(destruction);$('game').dataset.impactGrade=grade;
 $('result').classList.add('show');carBody.setLinvel({x:0,y:0,z:0},true);carBody.setAngvel({x:0,y:0,z:0},true);
}
function updatePhysics(dt:number){
 if(!world)return;
 if(launched&&!impactHandled){
  const d=cars[selectedCar],p0=carBody.translation(),v0=carBody.linvel(),r0=carBody.rotation(),q=new THREE.Quaternion(r0.x,r0.y,r0.z,r0.w),forward=new THREE.Vector3(0,0,-1).applyQuaternion(q).setY(0).normalize(),right=new THREE.Vector3(1,0,0).applyQuaternion(q).setY(0).normalize();
  const surface=sampleVehicleSurface(new THREE.Vector3(p0.x,p0.y,p0.z),q,d),grip=THREE.MathUtils.clamp(surface.friction*d.grip,.06,1.25),velocity=new THREE.Vector3(v0.x,v0.y,v0.z),forwardSpeed=velocity.dot(forward),lateralSpeed=velocity.dot(right);currentSurface=surface.label;carCollider.setFriction(grip);
  $('game').dataset.wheelSurfaceSamples=String(surface.samples);$('game').dataset.wheelGrip=surface.friction.toFixed(3);$('game').dataset.rollingResistance=surface.rolling.toFixed(3);
  if(selectedArena===3&&p0.x< -27){resetCarOnly();toast('COASTLINE · WATER IS NOT DRIVABLE');return;}
  if(throttle>0){const f=d.mass*8.8*d.power*(launchPower/100)*throttle*dt*(1-surface.rolling*.45);carBody.applyImpulse({x:forward.x*f,y:0,z:forward.z*f},true);}
  if(brake>0){const brakeGrip=Math.max(.14,surface.friction),f=d.mass*(Math.abs(forwardSpeed)>.8?18:4.2)*brake*dt*brakeGrip*Math.sign(forwardSpeed||1);carBody.applyImpulse({x:-forward.x*f,y:0,z:-forward.z*f},true);}
  if(Math.abs(forwardSpeed)>.08){const rollingForce=Math.min(Math.abs(forwardSpeed)*d.mass*.45,d.mass*(1.2+surface.rolling*5.2)*dt)*Math.sign(forwardSpeed);carBody.applyImpulse({x:-forward.x*rollingForce,y:0,z:-forward.z*rollingForce},true);}
  const sideImpulse=-lateralSpeed*d.mass*(handbrake>0?.38:grip*7.2)*dt;carBody.applyImpulse({x:right.x*sideImpulse,y:0,z:right.z*sideImpulse},true);
  const angular=carBody.angvel(),steer=-steering*THREE.MathUtils.clamp(Math.abs(forwardSpeed)/7,0,1)*(handbrake>0?1.55:.72);carBody.setAngvel({x:angular.x,y:THREE.MathUtils.lerp(angular.y,steer,Math.min(1,dt*7)),z:angular.z},true);
  if(throttle===0&&brake===0){const drag=Math.min(.04,dt*(.02+grip*.018));carBody.setLinvel({x:v0.x*(1-drag),y:v0.y,z:v0.z*(1-drag)},true);}
  const v=carBody.linvel(),speed=Math.hypot(v.x,v.y,v.z);if(speed>44){const k=44/speed;carBody.setLinvel({x:v.x*k,y:v.y,z:v.z*k},true);}
  elapsed+=dt;lastApproachSpeed=speed;$('speed-value').textContent=String(Math.round(speed*3.6));$('surface-value').textContent=surface.label;
  if(p0.y<-7||Math.abs(p0.x)>48||Math.abs(p0.z)>48){resetCarOnly();toast('RESPAWN · OUTSIDE PLAY AREA');}
 }
 fixedAccumulator+=dt*slowMotion;const step=1/60;let iterations=0;
 while(fixedAccumulator>=step&&iterations<16){world.timestep=step;world.step(eventQueue);fixedAccumulator-=step;iterations++;eventQueue.drainCollisionEvents((h1,h2,started)=>{if(!started||!launched||impactHandled||(!carColliderHandles.has(h1)&&!carColliderHandles.has(h2)))return;const v=carBody.linvel(),postSolveSpeed=Math.hypot(v.x,v.y,v.z),impactSpeed=Math.max(postSolveSpeed,lastApproachSpeed);if(impactSpeed>5.6)registerImpact(impactSpeed);});}
 if(scoreTimer>=0&&performance.now()>=resultDueAt)finishResult();
 for(const d of debris){if(d.life<999){d.life-=dt;if(d.life<=0){world.removeRigidBody(d.body);scene.remove(d.mesh);d.mesh.geometry.dispose();continue;}}const p=d.body.translation(),q=d.body.rotation();d.mesh.position.set(p.x,p.y,p.z);d.mesh.quaternion.set(q.x,q.y,q.z,q.w);}
 debris=debris.filter(d=>d.life>0);
 for(const particle of impactParticles){particle.life-=dt;if(particle.life<=0){scene.remove(particle.mesh);particle.mesh.geometry.dispose();continue;}particle.velocity.y-=9.81*.55*dt;particle.mesh.position.addScaledVector(particle.velocity,dt);particle.mesh.rotation.x+=particle.spin.x*dt;particle.mesh.rotation.y+=particle.spin.y*dt;particle.mesh.rotation.z+=particle.spin.z*dt;particle.mesh.scale.setScalar(Math.max(.05,particle.life/particle.maxLife));}
 impactParticles=impactParticles.filter(p=>p.life>0);
 const p=carBody.translation(),q=carBody.rotation();carModel.root.position.set(p.x,p.y,p.z);carModel.root.quaternion.set(q.x,q.y,q.z,q.w);const game=$('game'),v=carBody.linvel();
 game.dataset.throttle=throttle.toFixed(1);game.dataset.brake=brake.toFixed(1);game.dataset.handbrake=handbrake.toFixed(1);
 game.dataset.replayRemainingMs=String(impactHandled?Math.round(resultDueAt-performance.now()):0);game.dataset.resultDueAt=String(resultDueAt);game.dataset.platformPaused=String(platformPaused);game.dataset.rafActive=String(animationFrameId>0);game.dataset.launched=String(launched);game.dataset.carZ=p.z.toFixed(2);game.dataset.carSpeed=Math.hypot(v.x,v.y,v.z).toFixed(2);game.dataset.impactHandled=String(impactHandled);game.dataset.resultShown=String(resultShown);game.dataset.carX=p.x.toFixed(2);game.dataset.carY=p.y.toFixed(2);game.dataset.elapsed=elapsed.toFixed(2);game.dataset.surface=currentSurface;
 const speed=Math.hypot(v.x,v.y,v.z);for(const wheel of carModel.wheels)wheel.rotation.x+=speed*dt*1.1;if(slowMotion<1)slowMotion=Math.min(1,slowMotion+dt*1.4);if(shake>0)shake=Math.max(0,shake-dt*1.9);if(impactFlash>0)impactFlash=Math.max(0,impactFlash-dt*1.8);
}
function initUI(){
 renderSelectors();updateUI();$('power').addEventListener('input',e=>{launchPower=Number((e.target as HTMLInputElement).value);$('power-value').textContent=launchPower+'%';});
 $('launch').addEventListener('click',launch);$('reset').addEventListener('click',rebuildTest);$('start').addEventListener('click',()=>{$('welcome').classList.add('hidden');if(platformPaused&&!bridgeReady)resumeGame();playTone(440,.12);});
 $('again').addEventListener('click',async()=>{$('result').classList.remove('show');await showInterstitialAtBreak();rebuildTest();});$('change').addEventListener('click',()=>{$('result').classList.remove('show');$('welcome').classList.add('hidden');});
 $('sound').addEventListener('click',()=>{soundOn=!soundOn;$('sound').textContent=soundOn?'♫ SOUND ON':'♪ SOUND OFF';if(soundOn)playTone(520,.1);});$('copy-report').addEventListener('click',()=>{void copyCrashReport();});
 const hold=(id:string,set:(v:number)=>void,value:number,startDrive=true)=>{const b=$(id),stop=()=>{set(0);b.classList.remove('active');};b.addEventListener('pointerdown',e=>{e.preventDefault();if(startDrive&&!launched)launch();set(value);b.classList.add('active');});for(const name of ['pointerup','pointerleave','pointercancel','lostpointercapture'])b.addEventListener(name,stop);};
 hold('left-steer',v=>steering=v,-1,false);hold('right-steer',v=>steering=v,1,false);hold('throttle-control',v=>throttle=v,1);hold('brake-control',v=>brake=v,1);hold('handbrake-control',v=>handbrake=v,1);
 window.addEventListener('keydown',e=>{const t=e.target as HTMLElement|null;if(t&&(t.tagName==='TEXTAREA'||t.isContentEditable))return;if(t?.tagName==='INPUT'&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))return;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();if(e.repeat)return;
  if(e.code==='KeyW'||e.code==='ArrowUp'){launch();throttle=1;}if(e.code==='KeyS'||e.code==='ArrowDown'){launch();brake=1;}if(e.code==='KeyA'||e.code==='ArrowLeft')steering=-1;if(e.code==='KeyD'||e.code==='ArrowRight')steering=1;if(e.code==='Space'||e.code==='ShiftLeft'||e.code==='ShiftRight'){launch();handbrake=1;}if(e.code==='KeyR')rebuildTest();
 });
 window.addEventListener('keyup',e=>{const target=e.target as HTMLElement|null;if(target&&(target.tagName==='TEXTAREA'||target.isContentEditable))return;if(target?.tagName==='INPUT'&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))return;if(e.code==='KeyW'||e.code==='ArrowUp')throttle=0;if(e.code==='KeyS'||e.code==='ArrowDown')brake=0;if(['KeyA','ArrowLeft','KeyD','ArrowRight'].includes(e.code))steering=0;if(['Space','ShiftLeft','ShiftRight'].includes(e.code))handbrake=0;});
 try{credits=Number(localStorage.getItem('ctl-credits'))||credits;best=Number(localStorage.getItem('ctl-best'))||best;}catch{}$('credits').textContent=credits.toLocaleString();$('best').textContent=best.toLocaleString();
}
function initThree() {
 scene=new THREE.Scene();scene.background=new THREE.Color(0x111b29);scene.fog=new THREE.Fog(0x111b29,32,100);
 camera=new THREE.PerspectiveCamera(47,innerWidth/innerHeight,.1,180);camera.position.set(13,9,22);
 const touchDevice=navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches;
 renderer=new THREE.WebGLRenderer({canvas:$('scene') as HTMLCanvasElement,antialias:!touchDevice,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:new URLSearchParams(location.search).has('qa')});
 renderer.setPixelRatio(Math.min(devicePixelRatio,touchDevice?1.15:1.6));renderer.setSize(innerWidth,innerHeight);
 renderer.shadowMap.enabled=!touchDevice;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
 scene.add(new THREE.HemisphereLight(0xc8e5ff,0x333d4a,2.0));
 const sun=new THREE.DirectionalLight(0xffe5cd,3.1);sun.position.set(-9,18,12);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-25;sun.shadow.camera.right=25;sun.shadow.camera.top=25;sun.shadow.camera.bottom=-25;scene.add(sun);
 const fill=new THREE.DirectionalLight(0x82aaff,1.0);fill.position.set(12,9,-15);scene.add(fill);
 const rim=new THREE.PointLight(0xff7251,55,34);rim.position.set(0,8,6);scene.add(rim);
 window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);const coarse=matchMedia('(pointer:coarse)').matches;renderer.setPixelRatio(Math.min(devicePixelRatio,coarse?1.15:1.6));});
}
function publishQAPhysicsTelemetry() {
 if(!new URLSearchParams(location.search).has('qa'))return;
 const game=$('game');
 game.dataset.physicsBodies=String(world.bodies.len());
 game.dataset.physicsColliders=String(world.colliders.len());
 game.dataset.qaSample=String(Number(game.dataset.qaSample||0)+1);
}
let qaFrame=0;
function frame(now:number) {
 if(platformPaused){animationFrameId=0;return;}
 animationFrameId=requestAnimationFrame(frame);
 const dt=Math.min(.25,(now-lastTime)/1000||0);lastTime=now;
 updatePhysics(dt);
 const p=carModel.root.position;
 const speedNow=carBody?Math.hypot(carBody.linvel().x,carBody.linvel().y,carBody.linvel().z):0;
 if(impactHandled&&now<replayUntil){const front=(now-replayStarted)/(replayUntil-replayStarted)<.5,forward=new THREE.Vector3(0,0,-1).applyQuaternion(carModel.root.quaternion),shot=p.clone().addScaledVector(forward,front?7.5:-8.5);shot.y+=front?2.3:3;camera.position.lerp(shot,1-Math.pow(.001,dt));camera.fov=THREE.MathUtils.damp(camera.fov,front?40:43,4,dt);camera.updateProjectionMatrix();camera.lookAt(p.x,p.y+.55,p.z);$('objective').innerHTML='<i></i><span>CRASH REPLAY</span> '+(front?'FRONT IMPACT VIEW':'REAR IMPACT VIEW');}else{const desired=new THREE.Vector3(p.x+3.2+steering*.3,p.y+7.2,p.z+15.2+Math.min(1.8,speedNow*.04));camera.position.lerp(desired,1-Math.pow(.001,dt));const targetFov=43+Math.min(4,speedNow*.13);camera.fov=THREE.MathUtils.damp(camera.fov,targetFov,3.4,dt);camera.updateProjectionMatrix();camera.lookAt(p.x,p.y+1.0,p.z-2.8);}
 if(shake>0){camera.position.x+=(Math.random()-.5)*shake*.3;camera.position.y+=(Math.random()-.5)*shake*.23;}
 if(impactFlash>0)renderer.toneMappingExposure=1.1+impactFlash*.3;else renderer.toneMappingExposure=1.1;
 renderer.render(scene,camera);
 if(new URLSearchParams(location.search).has('qa')) {
  const game=$('game');
  qaFrame++;
  // Increment after every actual renderer.render() call; map warm-up can
  // reliably wait for the first GPU draw even on slow software-WebGL runners.
  game.dataset.renderSample=String(qaFrame);
  if(qaFrame%30===0) {
   game.dataset.renderGeometries=String(renderer.info.memory.geometries);
   game.dataset.renderTextures=String(renderer.info.memory.textures);
   game.dataset.renderCalls=String(renderer.info.render.calls);
   game.dataset.renderTriangles=String(renderer.info.render.triangles);
   game.dataset.platformPaused=String(platformPaused);
   game.dataset.cameraPosition=[camera.position.x,camera.position.y,camera.position.z].map(v=>v.toFixed(2)).join(',');
   const carScreen=carModel.root.position.clone().add(new THREE.Vector3(0,.5,0)).project(camera);
   game.dataset.carNdc=[carScreen.x.toFixed(3),carScreen.y.toFixed(3)].join(',');
   const qaBounds=new THREE.Box3().setFromObject(carModel.root);
   const qaPoints:THREE.Vector3[]=[];
   for(const x of [qaBounds.min.x,qaBounds.max.x])for(const y of [qaBounds.min.y,qaBounds.max.y])for(const z of [qaBounds.min.z,qaBounds.max.z])qaPoints.push(new THREE.Vector3(x,y,z).project(camera));
   game.dataset.carMeshNdc=[Math.min(...qaPoints.map(p=>p.x)),Math.max(...qaPoints.map(p=>p.x)),Math.min(...qaPoints.map(p=>p.y)),Math.max(...qaPoints.map(p=>p.y))].map(v=>v.toFixed(3)).join(',');
   game.dataset.sceneChildren=String(scene.children.length);
   game.dataset.physicsBodies=String(world.bodies.len());
   game.dataset.physicsColliders=String(world.colliders.len());
   game.dataset.qaSample=String(Number(game.dataset.qaSample||0)+1);
  }
 }
}

function sendPlatformMessage(message:string) {
 if(!bridgeReady)return;
 try { void bridge.platform.sendMessage(message); } catch(error) { console.warn('Bridge lifecycle message failed:',message,error); }
}
async function loadProgress() {
 if(bridgeReady) {
  try {
   const values=await bridge.storage.get(['ctl-credits','ctl-best']);
   if(Array.isArray(values)) {
    credits=Math.max(0,Number(values[0])||credits);
    best=Math.max(0,Number(values[1])||best);
   }
   return;
  } catch(error) { console.warn('Bridge cloud save load failed; using local fallback:',error); }
 }
 try { credits=Number(localStorage.getItem('ctl-credits'))||credits;best=Number(localStorage.getItem('ctl-best'))||best; } catch { /* Storage can be unavailable in embedded browsers. */ }
}
async function saveProgress() {
 if(bridgeReady) {
  try {
   await bridge.storage.set(['ctl-credits','ctl-best'],[credits,best]);
   return;
  } catch(error) { console.warn('Bridge cloud save failed:',error); }
 }
 try { localStorage.setItem('ctl-credits',String(credits));localStorage.setItem('ctl-best',String(best)); } catch { /* Storage can be unavailable in embedded browsers. */ }
}
async function showInterstitialAtBreak() {
 if(!bridgeReady||!bridge.advertisement.isInterstitialSupported)return;
 try {
  await new Promise<void>((resolve)=>{
   let finished=false;
   const finish=()=>{if(finished)return;finished=true;window.clearTimeout(timer);pendingAdResolve=null;resolve();};
   const timer=window.setTimeout(()=>{resumeGame();finish();},15000);
   pendingAdResolve=finish;
   bridge.advertisement.showInterstitial();
   if(bridge.advertisement.interstitialState===INTERSTITIAL_STATE.FAILED)finish();
  });
 } catch(error) {
  console.info('Interstitial unavailable; returning to gameplay:',error);
 }
}
function pauseGame() {
 if(platformPaused)return;
 platformPaused=true;
 if(animationFrameId)cancelAnimationFrame(animationFrameId);
 animationFrameId=0;
 if(audioCtx&&audioCtx.state==='running')void audioCtx.suspend();
}
function resumeGame() {
 if(!platformPaused)return;
 platformPaused=false;
 lastTime=performance.now();
 if(!animationFrameId)animationFrameId=requestAnimationFrame(frame);
}
async function initializePlatformBridge() {
 try {
  await bridge.initialize();
  bridgeReady=true;
  platformAudioEnabled=bridge.platform.isAudioEnabled;
  platformPaused=bridge.platform.isPaused;
  bridge.platform.on(EVENT_NAME.PAUSE_STATE_CHANGED,(isPaused:boolean)=>{if(isPaused)pauseGame();else resumeGame();});
  bridge.platform.on(EVENT_NAME.AUDIO_STATE_CHANGED,(isEnabled:boolean)=>{
   platformAudioEnabled=Boolean(isEnabled);
   if(!platformAudioEnabled&&audioCtx?.state==='running')void audioCtx.suspend();
   else if(platformAudioEnabled&&soundOn&&audioCtx?.state==='suspended'&&!platformPaused)void audioCtx.resume();
  });
  bridge.advertisement.setMinimumDelayBetweenInterstitial(90);
  if(bridge.advertisement.isInterstitialSupported)bridge.advertisement.preloadInterstitial();
  bridge.advertisement.on(EVENT_NAME.INTERSTITIAL_STATE_CHANGED,(state:string)=>{
   if(state===INTERSTITIAL_STATE.OPENED)pauseGame();
   if(state===INTERSTITIAL_STATE.CLOSED||state===INTERSTITIAL_STATE.FAILED) {
    resumeGame();
    if(pendingAdResolve)pendingAdResolve();
   }
  });
  await loadProgress();
 } catch(error) {
  console.warn('Playgama Bridge initialization failed; running standalone:',error);
  $('game').dataset.bridgeError=error instanceof Error?error.message:String(error);
  bridgeReady=false;
  await loadProgress();
 }
 $('credits').textContent=credits.toLocaleString();
 $('best').textContent=best.toLocaleString();
 const deviceType=bridgeReady?bridge.device.type:(navigator.maxTouchPoints>0?'mobile':'desktop');
 $('game').dataset.device=String(deviceType||'desktop');
 const touchDevice=deviceType==='mobile'||deviceType==='tablet';
 $('control-hint').textContent=touchDevice?'TOUCH TO STEER · TAP LAUNCH':'A / D OR ← / → STEER · W / SPACE LAUNCH · R RESET';
 $('welcome-hint').textContent=touchDevice?'Use the on-screen arrows to steer and tap LAUNCH.':'Use A / D or arrow keys to steer. Press Space to launch.';
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseGame();else if(!bridgeReady||!bridge.platform.isPaused)resumeGame();});
document.addEventListener('contextmenu',event=>event.preventDefault());window.addEventListener('pagehide',()=>{try{eventQueue?.free();}catch{}});

async function start() {
 await RAPIER.init();
 world=new RAPIER.World({x:0,y:-9.81,z:0});eventQueue=new RAPIER.EventQueue(true);
 world.integrationParameters.numSolverIterations=6;
 initThree();
 await loadTerrainTextureAssets(['asphalt_02']);
 initUI();
 await initializePlatformBridge();
 buildArena();
 $('game').setAttribute('data-ready','true');
 $('game').dataset.bridgeReady=String(bridgeReady);
 $('game').dataset.bridgePlatform=String(bridgeReady?bridge.platform.id:'standalone');
 sendPlatformMessage('game_ready');
 lastTime=performance.now();
 if(!platformPaused)animationFrameId=requestAnimationFrame(frame);
}
start().catch(error=>{console.error(error);toast('3D PHYSICS FAILED TO START · '+String(error));});
