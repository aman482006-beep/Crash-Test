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
 {id:'lab',name:'CRASH LAB',subtitle:'THE CLASSIC CONCRETE TEST',icon:'🧪',floor:0x202c3a,wall:0xc4d0dc,sky:0x111b29,accent:0xff6548,friction:.9},
 {id:'city',name:'DOWNTOWN',subtitle:'URBAN IMPACT DISTRICT',icon:'🏙️',floor:0x343a44,wall:0x8594a2,sky:0x19263a,accent:0x61a8e9,friction:.86},
 {id:'desert',name:'DUST BOWL',subtitle:'SANDSTONE SMASH TEST',icon:'🏜️',floor:0x9c7048,wall:0xe4bc7b,sky:0xd18b59,accent:0xf0c078,friction:.78},
 {id:'ice',name:'FROST TRACK',subtitle:'LOW-GRIP ICE EXPERIMENT',icon:'❄️',floor:0x8ab7ca,wall:0xe0f3fb,sky:0x8baec2,accent:0x62d9f6,friction:.12},
 {id:'factory',name:'THE FOUNDRY',subtitle:'INDUSTRIAL DEMOLITION',icon:'🏭',floor:0x36312e,wall:0xa77a50,sky:0x211d1b,accent:0xffa15c,friction:.82},
 {id:'neon',name:'NEON GRID',subtitle:'AFTER-DARK CRASH ARENA',icon:'🌃',floor:0x171a31,wall:0x6662b2,sky:0x090d22,accent:0x9a8cff,friction:.72}
];

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML =
'<main id="game">'+
'<canvas id="scene"></canvas><div class="vignette"></div><div class="grain"></div>'+
'<header class="topbar"><div class="brand"><div class="brand-mark">✹</div><div><b>CRASH TEST LAB</b><small>VEHICLE IMPACT DIVISION</small></div></div><div class="top-stats"><div class="stat">CREDITS <b id="credits">1,250</b></div><div class="stat">BEST IMPACT <b id="best">0</b></div><button class="sound-btn" id="sound" aria-label="Toggle sound">♫ SOUND ON</button></div></header>'+
'<div class="objective" id="objective"><i></i><span>MISSION 01</span> BREAK THROUGH THE TEST WALL</div>'+
'<aside class="panel vehicle-panel"><div class="eyebrow">01 / VEHICLE SELECT</div><h2>CHOOSE YOUR TEST CAR</h2><div class="vehicle-grid" id="vehicle-list"></div><div class="panel-rule"></div><div class="eyebrow">VEHICLE TELEMETRY</div><div class="telemetry" id="specs"></div></aside>'+
'<aside class="panel arena-panel"><div class="eyebrow">02 / TEST LOCATION</div><h2>SELECT ARENA</h2><div class="arena-sub" id="map-subtitle">THE CLASSIC CONCRETE TEST</div><div class="arena-list" id="map-list"></div></aside>'+
'<div class="impact-banner" id="impact"><strong id="impact-score">0</strong><span>IMPACT SCORE</span><small id="impact-detail">WALL BREACHED</small></div>'+
'<div class="toast" id="toast"></div>'+
'<div class="mobile-steer"><button id="left-steer">◀</button><button id="right-steer">▶</button></div>'+
'<footer class="bottom-hud"><div class="power-card"><div class="control-head"><span>LAUNCH POWER</span><b id="power-value">85%</b></div><input id="power" type="range" min="25" max="100" value="85"></div><button class="launch-btn" id="launch">▶ LAUNCH</button><button class="reset-btn" id="reset">↻ RESET TEST</button></footer>'+
'<div class="help" id="control-hint">A / D OR ← / → STEER<br>W / SPACE LAUNCH · R RESET</div>'+
'<div class="overlay" id="welcome"><div class="welcome-card"><div class="welcome-art">🚘<span>💥</span></div><div class="eyebrow">THE IMPACT EXPERIMENTS BEGIN</div><h1>CRASH TEST<br><em>LAB</em></h1><p>Seven purpose-built vehicles. Six destructive arenas. Build momentum, smash the target wall and chase the biggest impact score.</p><div class="welcome-facts"><span>7 VEHICLES</span><span>6 ARENAS</span><span>3D PHYSICS</span></div><button class="launch-btn" id="start">ENTER THE LAB <b>→</b></button><small id="welcome-hint">Best experienced with sound on. Use WASD or touch controls.</small></div></div>'+
'<div class="result-overlay" id="result"><div class="result-card"><div class="eyebrow">TEST REPORT</div><h2>IMPACT COMPLETE</h2><strong id="result-score">0</strong><span>FINAL IMPACT SCORE</span><p id="result-copy">Nice hit. Try a different car or arena.</p><div class="result-actions"><button id="again" class="launch-btn">RUN IT AGAIN</button><button id="change" class="reset-btn">CHANGE TEST</button></div><button id="copy-report" class="reset-btn copy-report-btn">COPY CRASH REPORT</button><small id="copy-report-status" class="copy-report-status" aria-live="polite"></small></div></div>'+
'</main>';

const $ = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
let selectedCar = 1, selectedArena = 0, launchPower = 85, credits = 1250, best = 0, soundOn = true;
let world:RAPIER.World, carBody:RAPIER.RigidBody, carCollider:RAPIER.Collider;
let scene:THREE.Scene, camera:THREE.PerspectiveCamera, renderer:THREE.WebGLRenderer;
let carModel:CarModel, targets:Target[] = [], arenaBodies:RAPIER.RigidBody[] = [], arenaMeshes:THREE.Object3D[] = [], debris:Debris[] = [];
let impactParticles:ImpactParticle[] = [];
let launched = false, impactHandled = false, resultShown = false, elapsed = 0, scoreTimer = -1, impactValue = 0, pendingImpactSpeed = 0, lastApproachSpeed = 0;
let steering = 0, slowMotion = 1, impactFlash = 0, audioCtx:AudioContext|null = null;
let bridgeReady=false, platformPaused=false, platformAudioEnabled=true, animationFrameId=0;
let pendingAdResolve:(()=>void)|null=null;
let fixedAccumulator = 0, lastTime = 0, shake = 0, launchStartedAt = 0, resultDueAt = 0;
const materialCache = new Map<string,THREE.MeshStandardMaterial>();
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
  m4.traverse(object=>{
   if(!(object instanceof THREE.Mesh))return;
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
      material.color.setHex(def.color);
      material.metalness=.78;
      material.roughness=.21;
      bodyPaintMaterials++;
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
  root.add(m4);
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
   // Arena title labels allocate a fresh CanvasTexture on every rebuild.
   // Dispose that per-arena GPU resource before dropping the mesh reference.
   const materials=Array.isArray(m.material)?m.material:[m.material];
   for(const material of materials) if(material instanceof THREE.MeshBasicMaterial && material.map) { material.map.dispose(); material.map=null; }
  }
 }
 arenaMeshes=[];
 for(const d of debris) {if(d.body) world.removeRigidBody(d.body);scene.remove(d.mesh);d.mesh.geometry.dispose();}
 debris=[];
 for(const particle of impactParticles) {scene.remove(particle.mesh);particle.mesh.geometry.dispose();}
 impactParticles=[];
 $('game').dataset.impactParticleCount='0';
 targets=[];
}
function buildArena() {
 resetWorldObjects();
 const a=arenas[selectedArena];
 scene.background=new THREE.Color(a.sky); scene.fog=new THREE.Fog(a.sky,32,100);
 // Large physical ground with visual runway markings.
 const floorBody=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,-.3,0));
 world.createCollider(RAPIER.ColliderDesc.cuboid(45,.3,45).setFriction(a.friction),floorBody);addArenaBody(floorBody);
 const floor=meshBox(scene,90,.6,90,a.floor,0,-.3,0);floor.receiveShadow=true;arenaMeshes.push(floor);
 for(let i=-10;i<=10;i++) {
  const line1=meshBox(scene,.035,.012,68,a.id==='neon'?0x5c59c5:0x657383,i*3,.008,0,.85,.05);
  const line2=meshBox(scene,68,.012,.035,a.id==='neon'?0x5c59c5:0x657383,0,.009,i*3,.85,.05);
  arenaMeshes.push(line1,line2);
 }
 // Arena perimeter and side rails are real static colliders.
 staticBox(new THREE.Vector3(.5,1.5,50),new THREE.Vector3(-12,.75,-5),a.wall);
 staticBox(new THREE.Vector3(.5,1.5,50),new THREE.Vector3(12,.75,-5),a.wall);
 // Target wall is built from independent rigid blocks; every block can fly apart.
 const blockColor=a.wall;
 for(let row=0;row<3;row++) for(let col=0;col<9;col++) {
  const size=new THREE.Vector3(1.28,1.05,.82);
  const pos=new THREE.Vector3(-5.12+col*1.28,.55+row*1.08,-7.5);
  rigidBox(size,pos,blockColor,1.15,0,true);
 }
 // Side stacks, barrels and test pylons add optional chain reactions outside the main lane.
 const stackColor=a.id==='desert'?0xd5a66b:a.id==='ice'?0xc9e8f1:a.id==='neon'?0x7773cb:0x8494a5;
 for(const x of [-7.5,7.5]) {
  for(let row=0;row<3;row++) for(let col=0;col<2;col++) rigidBox(new THREE.Vector3(.88,.88,.88),new THREE.Vector3(x+(col-.5)*.94,.48+row*.9,-5.8),stackColor,.8);
 }
 for(let i=0;i<7;i++) {
  const x=-8+i*2.66;
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x,.72,-15.5).setLinearDamping(.12));
  world.createCollider(RAPIER.ColliderDesc.cylinder(.65,.28).setDensity(.8).setRestitution(.45),body);
  const can=new THREE.Mesh(new THREE.CylinderGeometry(.28,.28,.65,16),mat(a.accent,.45,.28));can.position.set(x,.72,-15.5);can.castShadow=true;scene.add(can);
  targets.push({body,start:new THREE.Vector3(x,.72,-15.5),counted:false});debris.push({body,mesh:can,life:999});
 }
 // Ramp is both visible and collidable.
 const rampBody=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(6,.42,-3));
 world.createCollider(RAPIER.ColliderDesc.cuboid(2.8,.22,3.0).setRotation({x:Math.sin(-.13),y:0,z:0,w:Math.cos(-.13)}).setFriction(.8),rampBody);addArenaBody(rampBody);
 const ramp=meshBox(scene,5.6,.44,6,a.wall,6,.42,-3);ramp.rotation.x=-.26;arenaMeshes.push(ramp);
 // Map silhouettes create a distinct location identity.
 for(let i=0;i<18;i++) {
  const ang=i/18*Math.PI*2,rad=31+(i%3)*2,h=3+(i*7%9);
  const b=meshBox(scene,2+(i%3),h,2+(i%2),a.accent,Math.cos(ang)*rad,h/2-.1,Math.sin(ang)*rad,.82,.12);
  b.castShadow=false;arenaMeshes.push(b);
 }
 if(a.id==='city') for(let i=0;i<6;i++) {const h=7+(i%3)*3;const b=meshBox(scene,2.8,h,2.4,0x293e58,-14+i*5,h/2,-25,.8,.12);arenaMeshes.push(b);}
 if(a.id==='desert') for(let i=0;i<12;i++) {const m=new THREE.Mesh(new THREE.DodecahedronGeometry(.7+(i%4)*.28),mat(0xb98759,.95));m.position.set(-15+(i*13%30),.32,-18-(i%4)*3);m.scale.y=.65;m.castShadow=true;scene.add(m);arenaMeshes.push(m);}
 if(a.id==='ice') {const stripe=meshBox(scene,5,.045,17,0xb8e9f4,-5,.025,-7,.12,.2);arenaMeshes.push(stripe);}
 if(a.id==='factory') for(let i=0;i<5;i++){const tank=new THREE.Mesh(new THREE.CylinderGeometry(.8,.8,3,16),mat(0x777f86,.4,.62));tank.position.set(-13+i*6.5,1.5,-23);tank.castShadow=true;scene.add(tank);arenaMeshes.push(tank);}
 if(a.id==='neon') for(let i=0;i<12;i++){const light=new THREE.PointLight(a.accent,2.4,8);light.position.set(-15+i*2.7,3,-23);scene.add(light);arenaMeshes.push(light);}
 // World title badge.
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;const ctx=canvas.getContext('2d')!;
 ctx.fillStyle='rgba(5,10,18,.8)';ctx.roundRect(0,0,512,96,18);ctx.fill();ctx.font='bold 38px Arial';ctx.fillStyle='#ffffff';ctx.textAlign='center';ctx.fillText(a.name+' / IMPACT ZONE',256,62);
 const label=new THREE.Mesh(new THREE.PlaneGeometry(5.8,1.08),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,side:THREE.DoubleSide}));
 label.rotation.x=-Math.PI/2;label.position.set(0,.025,-4.5);scene.add(label);arenaMeshes.push(label);
 resetCarOnly();
 publishQAPhysicsTelemetry();
}
function resetCarOnly() {
 // A rebuild starts a new deterministic physics step sequence; don't carry a fractional prior frame forward.
 fixedAccumulator=0;steering=0;
 removeCar();
 const d=cars[selectedCar];
 carBody=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,.52,7).setLinearDamping(.045).setAngularDamping(.3).enabledRotations(true,true,true));
 const halfZ=d.length*.48,halfX=d.width*.48;
 carCollider=world.createCollider(RAPIER.ColliderDesc.cuboid(halfX,.52,halfZ).setTranslation(0,0,0).setMass(d.mass*.72).setFriction(d.grip).setRestitution(.08),carBody);
 // The visible cabin and bumpers now have matching collision volume instead of passing through props.
 world.createCollider(RAPIER.ColliderDesc.cuboid(halfX*.78,.34,halfZ*.29).setTranslation(0,.76,-.02).setDensity(d.mass*.00022).setFriction(d.grip).setRestitution(.06),carBody);
 world.createCollider(RAPIER.ColliderDesc.cuboid(halfX*1.04,.13,.12).setTranslation(0,-.24,-halfZ*1.02).setDensity(d.mass*.00012).setFriction(d.grip).setRestitution(.12),carBody);
 world.createCollider(RAPIER.ColliderDesc.cuboid(halfX*1.02,.13,.12).setTranslation(0,-.24,halfZ*1.02).setDensity(d.mass*.0001).setFriction(d.grip).setRestitution(.1),carBody);
 carModel=buildCar(d);
 launched=false;impactHandled=false;resultShown=false;elapsed=0;scoreTimer=-1;impactValue=0;pendingImpactSpeed=0;lastApproachSpeed=0;slowMotion=1;shake=0;
 $('game').classList.remove('is-driving');
 $('impact').classList.remove('show');$('result').classList.remove('show');
 $('objective').innerHTML='<i></i><span>MISSION '+String(selectedArena+1).padStart(2,'0')+'</span> HIT THE TEST WALL OR PROPS';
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
 document.querySelectorAll<HTMLButtonElement>('[data-arena]').forEach(b=>b.onclick=()=>{selectedArena=Number(b.dataset.arena);rebuildTest();});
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
function launch() {
 if(launched||resultShown)return;
 resetImpactRandomForRun();
 launched=true;elapsed=0;launchStartedAt=performance.now();$('game').classList.add('is-driving');sendPlatformMessage('level_started');const d=cars[selectedCar],power=launchPower/100;
 carBody.applyImpulse({x:0,y:0,z:-(d.mass*(5.2+power*8.5)*d.power)},true);
 carBody.applyTorqueImpulse({x:(impactRandom()-.5)*d.mass*.0012,y:0,z:(impactRandom()-.5)*d.mass*.0012},true);
 playTone(150,.18,'sawtooth',.06);toast('TEST INITIATED · '+d.name+' · '+launchPower+'% POWER');
}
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
function registerImpact(speed:number) {
 if(impactHandled)return;
 // Commit the result timer and score input before optional visual/audio effects.
 // A cosmetic debris error must never prevent a crash from resolving.
 impactHandled=true;
 pendingImpactSpeed=Math.max(speed,lastApproachSpeed);
 try { kickTargetWall(pendingImpactSpeed); } catch(error) { console.warn('Impact impulse assist skipped:',error); }
 impactValue=0;
 scoreTimer=.85;resultDueAt=performance.now()+850;
 slowMotion=.27;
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
 if(resultShown)return;resultShown=true;launched=false;slowMotion=1;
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
function updatePhysics(dt:number) {
 if(!world)return;
 const timeScale=slowMotion;
 if(launched&&!impactHandled) { const av=carBody.linvel(); lastApproachSpeed=Math.hypot(av.x,av.y,av.z); }
 fixedAccumulator+=dt*timeScale;
 const step=1/60;
 let iterations=0;
 while(fixedAccumulator>=step&&iterations<5) {
  world.timestep=step;world.step();fixedAccumulator-=step;iterations++;
 }
 if(launched&&!impactHandled) {
  elapsed+=dt;
  if(steering!==0) {
   const v=carBody.linvel();
   carBody.applyImpulse({x:steering*cars[selectedCar].mass*1.5*dt,y:0,z:0},true);
   carBody.setLinvel({x:THREE.MathUtils.clamp(v.x+steering*3.2*dt,-7,7),y:v.y,z:v.z},true);
   carBody.applyTorqueImpulse({x:0,y:-steering*cars[selectedCar].mass*.0006*dt,z:0},true);
  }
  const p=carBody.translation(),v=carBody.linvel(),speed=Math.hypot(v.x,v.y,v.z);
  const hardStop=elapsed>.35&&lastApproachSpeed>5&&speed<lastApproachSpeed*.35;
  const wallElapsed=(performance.now()-launchStartedAt)/1000;
  if(p.z < (-7.17 + cars[selectedCar].length*.48) || hardStop || (elapsed>1.8&&speed<3.2) || wallElapsed>4.6) registerImpact(Math.max(speed,lastApproachSpeed));
  if(elapsed>7.5&&!impactHandled)registerImpact(speed);
  if(p.y < -5 || Math.abs(p.x)>18) {carBody.setTranslation({x:0,y:.55,z:-7},true);carBody.setLinvel({x:0,y:0,z:0},true);registerImpact(speed);}
 }
 if(scoreTimer>=0) {scoreTimer=Math.max(0,(resultDueAt-performance.now())/1000);if(performance.now()>=resultDueAt)finishResult();}
 for(const d of debris) {
  if(d.life<999) {d.life-=dt;if(d.life<=0){world.removeRigidBody(d.body);scene.remove(d.mesh);d.mesh.geometry.dispose();continue;}}
  const p=d.body.translation(),q=d.body.rotation();d.mesh.position.set(p.x,p.y,p.z);d.mesh.quaternion.set(q.x,q.y,q.z,q.w);
 }
 debris=debris.filter(d=>d.life>0);
 for(const particle of impactParticles) {
  particle.life-=dt;
  if(particle.life<=0) {scene.remove(particle.mesh);particle.mesh.geometry.dispose();continue;}
  particle.velocity.y-=9.81*.55*dt;
  particle.mesh.position.addScaledVector(particle.velocity,dt);
  particle.mesh.rotation.x+=particle.spin.x*dt;
  particle.mesh.rotation.y+=particle.spin.y*dt;
  particle.mesh.rotation.z+=particle.spin.z*dt;
  const fade=particle.life/particle.maxLife;
  particle.mesh.scale.setScalar(Math.max(.05,fade));
 }
 impactParticles=impactParticles.filter(particle=>particle.life>0);
 const p=carBody.translation(),q=carBody.rotation();
 carModel.root.position.set(p.x,p.y,p.z);carModel.root.quaternion.set(q.x,q.y,q.z,q.w);
 const runtimeGame=$('game');runtimeGame.dataset.launched=String(launched);runtimeGame.dataset.carZ=p.z.toFixed(2);runtimeGame.dataset.carSpeed=Math.hypot(carBody.linvel().x,carBody.linvel().y,carBody.linvel().z).toFixed(2);runtimeGame.dataset.impactHandled=String(impactHandled);runtimeGame.dataset.resultShown=String(resultShown);runtimeGame.dataset.carX=p.x.toFixed(2);runtimeGame.dataset.carY=p.y.toFixed(2);runtimeGame.dataset.lastApproach=lastApproachSpeed.toFixed(2);runtimeGame.dataset.elapsed=elapsed.toFixed(2);runtimeGame.dataset.wallElapsed=((performance.now()-launchStartedAt)/1000).toFixed(2);runtimeGame.dataset.resultWait=((resultDueAt-performance.now())/1000).toFixed(2);
 const vel=carBody.linvel(),speed=Math.hypot(vel.x,vel.y,vel.z);
 for(const wheel of carModel.wheels)wheel.rotation.x+=speed*dt*1.1;
 if(slowMotion<1){slowMotion=Math.min(1,slowMotion+dt*1.5);}
 if(shake>0)shake=Math.max(0,shake-dt*1.9);
 if(impactFlash>0)impactFlash=Math.max(0,impactFlash-dt*1.8);
}
function initUI() {
 renderSelectors();updateUI();
 $('power').addEventListener('input',e=>{launchPower=Number((e.target as HTMLInputElement).value);$('power-value').textContent=launchPower+'%';});
 $('launch').addEventListener('click',launch);
 $('reset').addEventListener('click',rebuildTest);
 $('start').addEventListener('click',()=>{$('welcome').classList.add('hidden');playTone(440,.12);});
 $('again').addEventListener('click',async()=>{$('result').classList.remove('show');await showInterstitialAtBreak();rebuildTest();});
 $('change').addEventListener('click',()=>{$('result').classList.remove('show');$('welcome').classList.add('hidden');});
 $('sound').addEventListener('click',()=>{soundOn=!soundOn;$('sound').textContent=soundOn?'♫ SOUND ON':'♪ SOUND OFF';if(soundOn)playTone(520,.1);});
 $('copy-report').addEventListener('click',()=>{void copyCrashReport();});

 const press=(id:string,dir:number)=>{const b=$(id);b.addEventListener('pointerdown',e=>{e.preventDefault();steering=dir;});b.addEventListener('pointerup',()=>{if(steering===dir)steering=0;});b.addEventListener('pointerleave',()=>{if(steering===dir)steering=0;});b.addEventListener('pointercancel',()=>{if(steering===dir)steering=0;});b.addEventListener('lostpointercapture',()=>{if(steering===dir)steering=0;});};
 press('left-steer',-1);press('right-steer',1);
 window.addEventListener('keydown',e=>{
  const target=e.target as HTMLElement|null;
  if(target && (target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.isContentEditable))return;
  if(['Space','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
  if(e.code==='Space'||e.code==='KeyW')launch();
  if(e.code==='KeyR')rebuildTest();
  if(e.code==='ArrowLeft'||e.code==='KeyA')steering=-1;
  if(e.code==='ArrowRight'||e.code==='KeyD')steering=1;
 });
 window.addEventListener('keyup',e=>{
  const target=e.target as HTMLElement|null;
  if(target && (target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.isContentEditable))return;
  if(['ArrowLeft','KeyA','ArrowRight','KeyD'].includes(e.code))steering=0;
 });
 try {credits=Number(localStorage.getItem('ctl-credits'))||credits;best=Number(localStorage.getItem('ctl-best'))||best;}catch{}
 $('credits').textContent=credits.toLocaleString();$('best').textContent=best.toLocaleString();
}
function initThree() {
 scene=new THREE.Scene();scene.background=new THREE.Color(0x111b29);scene.fog=new THREE.Fog(0x111b29,32,100);
 camera=new THREE.PerspectiveCamera(47,innerWidth/innerHeight,.1,180);camera.position.set(13,9,22);
 const touchDevice=navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches;
 renderer=new THREE.WebGLRenderer({canvas:$('scene') as HTMLCanvasElement,antialias:!touchDevice,alpha:false,powerPreference:'high-performance'});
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
 const dt=Math.min(.05,(now-lastTime)/1000||0);lastTime=now;
 updatePhysics(dt);
 const p=carModel.root.position;
 const speedNow=carBody?Math.hypot(carBody.linvel().x,carBody.linvel().y,carBody.linvel().z):0;
 const desired=new THREE.Vector3(p.x+10.5+steering*.55,p.y+7.3,p.z+12.5+Math.min(1.6,speedNow*.04));
 camera.position.lerp(desired,1-Math.pow(.001,dt));
 const targetFov=44+Math.min(6,speedNow*.2);camera.fov=THREE.MathUtils.damp(camera.fov,targetFov,3.5,dt);camera.updateProjectionMatrix();
 camera.lookAt(p.x*.25,.95,p.z-3.7);
 if(shake>0){camera.position.x+=(Math.random()-.5)*shake*.3;camera.position.y+=(Math.random()-.5)*shake*.23;}
 if(impactFlash>0)renderer.toneMappingExposure=1.1+impactFlash*.3;else renderer.toneMappingExposure=1.1;
 renderer.render(scene,camera);
 if(new URLSearchParams(location.search).has('qa') && (++qaFrame%30===0)) {
  const game=$('game');
  game.dataset.renderGeometries=String(renderer.info.memory.geometries);
  game.dataset.renderTextures=String(renderer.info.memory.textures);
  // Rapier set sizes expose live physics allocations for QA reset-soak assertions.
  game.dataset.physicsBodies=String(world.bodies.len());
  game.dataset.physicsColliders=String(world.colliders.len());
  game.dataset.qaSample=String(Number(game.dataset.qaSample||0)+1);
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
document.addEventListener('contextmenu',event=>event.preventDefault());

async function start() {
 await RAPIER.init();
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 world.integrationParameters.numSolverIterations=6;
 initThree();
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
