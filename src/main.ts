import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import './style.css';

type VehicleDef = { id:string; name:string; label:string; color:number; weight:number; power:number; grip:number; size:[number,number,number]; kind:'car'|'truck'|'sport'|'van'|'buggy'|'muscle'|'bus' };
type ArenaDef = { id:string; name:string; subtitle:string; icon:string; floor:number; wall:number; sky:number; theme:'test'|'city'|'desert'|'ice'|'industrial'|'neon' };
const vehicles:VehicleDef[] = [
 {id:'hatch',name:'CITY HATCH',label:'Balanced starter',color:0xff553c,weight:1.0,power:1.0,grip:1.0,size:[1.7,.72,3.05],kind:'car'},
 {id:'coupe',name:'SPORT COUPE',label:'High speed',color:0x47a8ff,weight:.82,power:1.55,grip:1.15,size:[1.82,.62,3.45],kind:'sport'},
 {id:'muscle',name:'MUSCLE V8',label:'Heavy impact',color:0xffb52e,weight:1.35,power:1.24,grip:.88,size:[2,.78,3.7],kind:'muscle'},
 {id:'rally',name:'RALLY BUGGY',label:'All-terrain',color:0x75d76b,weight:.86,power:1.13,grip:1.4,size:[1.85,.82,3.1],kind:'buggy'},
 {id:'van',name:'DELIVERY VAN',label:'Big surface',color:0xb48aff,weight:1.5,power:.82,grip:.9,size:[1.95,1.18,3.65],kind:'van'},
 {id:'truck',name:'MONSTER TRUCK',label:'Maximum mass',color:0xff7043,weight:1.9,power:.94,grip:.82,size:[2.25,1.15,3.8],kind:'truck'},
 {id:'bus',name:'CITY BUS',label:'Huge test target',color:0x42d4c5,weight:2.2,power:.7,grip:.72,size:[2.2,1.35,5.4],kind:'bus'}
];
const arenas:ArenaDef[] = [
 {id:'lab',name:'CRASH LAB',subtitle:'THE CLASSIC WALL TEST',icon:'🧪',floor:0x202c3a,wall:0xc7d3df,sky:0x111b29,theme:'test'},
 {id:'downtown',name:'DOWNTOWN',subtitle:'CONCRETE & STEEL',icon:'🏙️',floor:0x30343c,wall:0x8f9aa7,sky:0x192437,theme:'city'},
 {id:'desert',name:'DUST BOWL',subtitle:'SANDSTONE SMASH',icon:'🏜️',floor:0x9b7143,wall:0xe4bd7c,sky:0xd58b52,theme:'desert'},
 {id:'ice',name:'FROST TRACK',subtitle:'LOW-GRIP ICE TEST',icon:'❄️',floor:0x8eb7c8,wall:0xe2f4fa,sky:0x8aaec4,theme:'ice'},
 {id:'factory',name:'THE FOUNDRY',subtitle:'INDUSTRIAL DESTRUCTION',icon:'🏭',floor:0x34302c,wall:0xa47751,sky:0x211b19,theme:'industrial'},
 {id:'neon',name:'NEON GRID',subtitle:'NIGHT-TIME CRASH TEST',icon:'🌃',floor:0x171b31,wall:0x5756a1,sky:0x090d22,theme:'neon'}
];

const app=document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML=`
<div id="game">
 <canvas id="scene"></canvas><div class="noise"></div>
 <header class="topbar"><div class="brand"><div class="brand-mark">✹</div><div class="brand-copy"><b>CRASH TEST LAB</b><span>VEHICLE IMPACT DIVISION</span></div></div>
 <div class="topright"><div class="pill">CREDITS <strong id="credits">1,250</strong></div><div class="pill">BEST <strong id="best">0</strong></div></div></header>
 <div class="objective" id="objective">OBJECTIVE · HIT THE WALL WITH MAXIMUM IMPACT</div>
 <aside class="panel left-panel"><div class="eyebrow">01 / VEHICLE SELECT</div><div class="section-title">PICK YOUR TEST CAR</div><div class="vehicle-grid" id="vehicle-list"></div><div class="divider"></div><div class="eyebrow">VEHICLE TELEMETRY</div><div class="specs" id="specs"></div></aside>
 <aside class="panel right-panel"><div class="eyebrow">02 / TEST LOCATION</div><div class="section-title">SELECT ARENA</div><div class="map-tag" id="map-subtitle">THE CLASSIC WALL TEST</div><div class="map-list" id="map-list"></div></aside>
 <div class="impact" id="impact"><strong id="impact-score">2,480</strong><span>IMPACT SCORE</span></div>
 <div class="toast" id="toast"></div>
 <div class="bottom-hud">
   <div class="control-card"><div class="control-label"><span>LAUNCH POWER</span><strong id="power-value">85%</strong></div><input id="power" type="range" min="25" max="100" value="85"></div>
   <button class="action" id="launch">▶ LAUNCH</button><button class="action secondary" id="reset">↻ RESET</button>
 </div>
 <div class="help">A / D OR ← / → STEER<br>W / SPACE ACCELERATE · R RESET</div>
 <div class="overlay" id="welcome"><div class="modal"><div class="big">🚘💥</div><div class="eyebrow">THE IMPACT EXPERIMENTS BEGIN</div><h1>CRASH TEST LAB</h1><p>Seven purpose-built vehicles. Six destructive arenas. One question: how much impact can you create?</p><p>Choose your vehicle and arena, set launch power, then hit <b>LAUNCH</b>. Smash props, break barriers and chase a new high score.</p><button class="action" id="start">ENTER THE LAB →</button></div></div>
</div>`;

const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
let selectedVehicle=0,selectedArena=0,launchPower=85,credits=1250,best=0,score=0,launched=false,animating=false,impactTimer=0;
let engine:RAPIER.World, carBody:RAPIER.RigidBody, carCollider:RAPIER.Collider;
let scene:THREE.Scene,camera:THREE.PerspectiveCamera,renderer:THREE.WebGLRenderer,clock=new THREE.Clock();
let carRoot:THREE.Group,carVisual:THREE.Group,wheels:THREE.Mesh[]=[];
let obstacleBodies:RAPIER.RigidBody[]=[];
let obstacleMeshes:THREE.Object3D[]=[];
let staticArenaMeshes:THREE.Object3D[]=[];
let staticArenaBodies:RAPIER.RigidBody[]=[];
let impactHandled=false;
let particles:THREE.Points|null=null,particleVel:THREE.Vector3[]=[];
let wallBody:RAPIER.RigidBody,wallMesh:THREE.Mesh;
let cameraTarget=new THREE.Vector3(0,1,0),shake=0;
const mats:Record<string,THREE.Material>={};
function material(color:number,roughness=.8,metalness=.05){const k=color+'-'+roughness+'-'+metalness;if(!mats[k])mats[k]=new THREE.MeshStandardMaterial({color,roughness,metalness});return mats[k] as THREE.MeshStandardMaterial}
function box(w:number,h:number,d:number,mat:THREE.Material,x:number,y:number,z:number,parent:THREE.Object3D=scene){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m}
function addTextTag(text:string,pos:THREE.Vector3,color:string){const c=document.createElement('canvas');c.width=512;c.height=96;const ctx=c.getContext('2d')!;ctx.fillStyle='rgba(6,12,20,.76)';ctx.roundRect(0,0,512,96,18);ctx.fill();ctx.font='bold 36px Arial';ctx.fillStyle=color;ctx.textAlign='center';ctx.fillText(text,256,61);const tex=new THREE.CanvasTexture(c);const m=new THREE.Mesh(new THREE.PlaneGeometry(5.6,1.05),new THREE.MeshBasicMaterial({map:tex,transparent:true,side:THREE.DoubleSide}));m.position.copy(pos);m.rotation.x=-Math.PI/2;m.position.y=.025;scene.add(m);return m}
function buildCar(def:VehicleDef){
 carRoot=new THREE.Group();carVisual=new THREE.Group();carRoot.add(carVisual);wheels=[];
 const [w,h,l]=def.size,bodyMat=material(def.color,.38,.36),glass=material(0x162b3e,.19,.5),rubber=material(0x10151b,.88),rim=material(0x8e9eae,.28,.75),dark=material(0x202832);
 const body=box(w,h,l,bodyMat,0,.68,0,carVisual);body.position.y=.68;
 const cabinH=def.kind==='van'||def.kind==='bus'?h*.83:.62,cabinW=w*.78,cabinL=def.kind==='bus'?l*.57:def.kind==='van'?l*.48:l*.52;
 const cabin=box(cabinW,cabinH,cabinL,glass,0,.68+h*.5+cabinH*.38,-.12,carVisual);
 if(def.kind==='bus'||def.kind==='van'){
   for(let z=-cabinL*.36;z<cabinL*.45;z+=.65)box(.025,cabinH*.68,.035,material(0x708ba1,.25,.3),-cabinW*.505,.68+h*.5+cabinH*.37,z,carVisual);
 }else{
   box(cabinW*.83,.055,.04,bodyMat,0,.68+h*.5+cabinH*.75,-cabinL*.42,carVisual);
   box(cabinW*.83,.055,.04,bodyMat,0,.68+h*.5+cabinH*.75,cabinL*.42,carVisual);
 }
 // Hood, bumper, grille and signature lights.
 box(w*.9,.14,l*.25,bodyMat,0,.62+h*.52,l*.34,carVisual);
 box(w*.96,.16,.16,dark,0,.39,l*.51,carVisual);
 box(w*.88,.12,.13,dark,0,.38,-l*.5,carVisual);
 const head=material(0xffe8ad,.2,.1),tail=material(0xff3026,.22,.1);
 for(const x of [-1,1]){box(.28,.12,.035,head,x*w*.34,.77+h*.5,l*.49,carVisual);box(.25,.13,.04,tail,x*w*.34,.72+h*.15,-l*.5,carVisual);}
 // Sport details.
 if(def.kind==='sport'||def.kind==='muscle'){box(w*.74,.1,.32,dark,0,1.12,-l*.47,carVisual);box(.12,.25,.13,dark,-w*.3,1.1,-l*.45,carVisual);box(.12,.25,.13,dark,w*.3,1.1,-l*.45,carVisual);}
 if(def.kind==='buggy'){for(const x of [-1,1]){const bar=box(.08,.75,.08,dark,x*w*.39,1.2,-l*.18,carVisual);bar.rotation.z=-.14*x;}}
 if(def.kind==='truck'){const bumper=box(w*1.13,.22,.28,rim,0,.48,l*.55,carVisual);bumper.position.y=.48;}
 // Wheel groups, 4 or 6 for bus/truck.
 const wheelR=def.kind==='truck'?.54:def.kind==='bus'?.43:def.kind==='buggy'?.42:.34;
 const axles=def.kind==='bus'?[-.7,.05,.78]:def.kind==='truck'?[-.68,.12,.72]:[-.68,.68];
 for(const zf of axles)for(const x of [-1,1]){
   const g=new THREE.Group();g.position.set(x*(w/2+.03),wheelR,zf*l*.48);carVisual.add(g);
   const tire=new THREE.Mesh(new THREE.CylinderGeometry(wheelR,wheelR,.25,20),rubber);tire.rotation.z=Math.PI/2;tire.castShadow=true;g.add(tire);
   const hub=new THREE.Mesh(new THREE.CylinderGeometry(wheelR*.48,wheelR*.48,.265,16),rim);hub.rotation.z=Math.PI/2;g.add(hub);
   wheels.push(tire);
 }
 scene.add(carRoot);
}
function cleanArena(){for(const m of obstacleMeshes)scene.remove(m);for(const m of staticArenaMeshes)scene.remove(m);obstacleMeshes=[];obstacleBodies=[];staticArenaMeshes=[];for(const b of staticArenaBodies)engine.removeRigidBody(b);staticArenaBodies=[];if(wallMesh)scene.remove(wallMesh);if(wallBody&&engine)engine.removeRigidBody(wallBody)}
function addRigidBox(size:THREE.Vector3,pos:THREE.Vector3,color:number,mass=1,rotation=0){
 const rb=engine.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x,pos.y,pos.z).setRotation({x:0,y:Math.sin(rotation/2),z:0,w:Math.cos(rotation/2)}).setLinearDamping(.18).setAngularDamping(.28));
 engine.createCollider(RAPIER.ColliderDesc.cuboid(size.x/2,size.y/2,size.z/2).setDensity(1.2).setRestitution(.26).setFriction(.72),rb);
 const mesh=box(size.x,size.y,size.z,material(color,.72,.08),pos.x,pos.y,pos.z);mesh.rotation.y=rotation;obstacleBodies.push(rb);obstacleMeshes.push(mesh);return {rb,mesh};
}
function setupArena(){
 cleanArena();const a=arenas[selectedArena];scene.background=new THREE.Color(a.sky);scene.fog=new THREE.Fog(a.sky,25,90);
 const floor=box(90,.6,90,material(a.floor),0,-.38,0);floor.receiveShadow=true;const floorBody=engine.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,-.38,0));engine.createCollider(RAPIER.ColliderDesc.cuboid(45,.3,45).setFriction(.95),floorBody);staticArenaBodies.push(floorBody);
 // Floor stripes and perimeter markers.
 for(let i=-9;i<=9;i++){box(.045,.012,72,material(a.theme==='neon'?0x6669dd:0x697787,.9),i*3,.002,0);box(72,.012,.045,material(a.theme==='neon'?0x575ed1:0x697787,.9),0,.004,i*3);}
 // Distant scenery silhouettes.
 const accent=a.theme==='neon'?0x5559bd:a.theme==='ice'?0xc8e7f2:a.theme==='desert'?0xc28a52:a.theme==='industrial'?0x6b5543:0x354456;
 for(let i=0;i<18;i++){const ang=i/18*Math.PI*2,r=30+Math.random()*8,hh=2+Math.random()*9;const m=box(2+Math.random()*3,hh,2+Math.random()*3,material(accent),Math.cos(ang)*r,hh/2-0.2,Math.sin(ang)*r);m.castShadow=false;staticArenaMeshes.push(m);}
 // Target wall: in front of car, axis along X and impact on its broad face.
 wallBody=engine.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,2.25,-10));
 engine.createCollider(RAPIER.ColliderDesc.cuboid(8,2.25,.65).setFriction(.9),wallBody);
 wallMesh=box(16,4.5,1.3,material(a.wall,.75,.12),0,2.25,-10);
 for(let i=-7;i<=7;i+=2){const stripe=box(.12,4.1,.08,material(a.theme==='neon'?0x8e88ff:0x354555),i,2.25,-9.31);staticArenaMeshes.push(stripe);}
 addTextTag(a.name+' / IMPACT ZONE',new THREE.Vector3(0,.02,-5.8),'#ffffff');
 // Five different destructible prop stacks.
 const propColor=a.theme==='desert'?0xd9aa6b:a.theme==='ice'?0xbde4ef:a.theme==='neon'?0x7976da:0x8d9cac;
 for(let row=0;row<3;row++)for(let col=0;col<5-row;col++){
   const x=(col-(4-row)/2)*1.05,y=.52+row*1.02,z=-6.2-row*.12;
   addRigidBox(new THREE.Vector3(.95,.95,.95),new THREE.Vector3(x,y,z),propColor,.8);
 }
 for(let i=0;i<8;i++){const x=-8+i*2.25;addRigidBox(new THREE.Vector3(.42,1.3,.42),new THREE.Vector3(x,.7,-14),a.theme==='neon'?0x8e73ff:0xffa35c,.6);}
 // Spinning-test-style elevated ramp and lane guides.
 const ramp=box(5,.4,5,material(a.wall),6,.55,-2);ramp.rotation.x=-.23;staticArenaMeshes.push(ramp);const rampBody=engine.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(6,.55,-2));engine.createCollider(RAPIER.ColliderDesc.cuboid(2.5,.2,2.5).setRotation({x:Math.sin(-.23/2),y:0,z:0,w:Math.cos(-.23/2)}),rampBody);staticArenaBodies.push(rampBody);
 // Side barriers.
 for(const x of [-9,9]){const b=box(.35,1,25,material(a.wall),x,.35,-8);staticArenaMeshes.push(b);const rb=engine.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x,.35,-8));engine.createCollider(RAPIER.ColliderDesc.cuboid(.175,.5,12.5),rb);staticArenaBodies.push(rb);}
 // Arena-specific accent forms.
 if(a.theme==='city'){for(let i=0;i<5;i++){const b=box(1.2,5+i%2*3,1.2,material(0x243b56),-14+i*7,2.5,-25);staticArenaMeshes.push(b);}}
 if(a.theme==='desert'){for(let i=0;i<9;i++){const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.8+Math.random()*.6),material(0x9f724a));rock.position.set(-14+Math.random()*28,.3,-20-Math.random()*8);rock.scale.y=.65;scene.add(rock);staticArenaMeshes.push(rock);}}
 if(a.theme==='ice'){const ice=box(5,.04,14,material(0x9fd7eb,.15,.25),-5,.015,-8);staticArenaMeshes.push(ice);}
 if(a.theme==='industrial'){for(let i=0;i<4;i++){const tank=new THREE.Mesh(new THREE.CylinderGeometry(.9,.9,2.8,16),material(0x777b80,.4,.65));tank.position.set(-12+i*8,1.4,-23);scene.add(tank);staticArenaMeshes.push(tank);}}
 if(a.theme==='neon'){for(let i=0;i<12;i++){const post=box(.14,3,.14,material(0x9d8bff,.3,.3),-14+i*2.55,1.5,-24);const lamp=new THREE.PointLight(0x7375ff,1.2,5);lamp.position.set(post.position.x,3,-24);scene.add(lamp);staticArenaMeshes.push(lamp);}}
 resetCar();
}
function resetCar(){
 if(carRoot)scene.remove(carRoot);
 if(carBody&&engine)engine.removeRigidBody(carBody);
 const def=vehicles[selectedVehicle];buildCar(def);
 carBody=engine.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,.95,7).setLinearDamping(.08).setAngularDamping(.42).enabledRotations(true,true,true));
 const [w,h,l]=def.size;
 carCollider=engine.createCollider(RAPIER.ColliderDesc.cuboid(w*.48,h*.58,l*.48).setMass(1200*def.weight).setRestitution(.08).setFriction(.8),carBody);
 carRoot.position.set(0,.2,7);carRoot.quaternion.identity();launched=false;animating=false;impactHandled=false;score=0;
 $('objective').textContent='OBJECTIVE · HIT THE WALL WITH MAXIMUM IMPACT';
}
function initUI(){
 $('vehicle-list').innerHTML=vehicles.map((v,i)=>`<button class="vehicle ${i===selectedVehicle?'active':''}" data-v="${i}"><span class="emoji">${['🚗','🏎️','🚙','🏁','🚐','🛻','🚌'][i]}</span><b>${v.name}</b><small>${v.label}</small></button>`).join('');
 $('map-list').innerHTML=arenas.map((a,i)=>`<button class="map-btn ${i===selectedArena?'active':''}" data-a="${i}"><span class="map-icon">${a.icon}</span><span><b>${a.name}</b><small>${a.subtitle}</small></span></button>`).join('');
 document.querySelectorAll<HTMLButtonElement>('[data-v]').forEach(b=>b.onclick=()=>{selectedVehicle=Number(b.dataset.v);updateUI();resetCar();});
 document.querySelectorAll<HTMLButtonElement>('[data-a]').forEach(b=>b.onclick=()=>{selectedArena=Number(b.dataset.a);updateUI();setupArena();});
 $('power').addEventListener('input',e=>{launchPower=Number((e.target as HTMLInputElement).value);$('power-value').textContent=launchPower+'%';});
 $('launch').onclick=launch;
 $('reset').onclick=resetCar;
 $('start').onclick=()=>{$('welcome').style.display='none';};
 $('credits').textContent=credits.toLocaleString();
 window.addEventListener('keydown',e=>{if(e.code==='Space'||e.code==='KeyW'){e.preventDefault();if(!launched)launch();}if(e.code==='KeyR')resetCar();if(e.code==='ArrowLeft'||e.code==='KeyA')steer=-1;if(e.code==='ArrowRight'||e.code==='KeyD')steer=1;});
 window.addEventListener('keyup',e=>{if(['ArrowLeft','KeyA','ArrowRight','KeyD'].includes(e.code))steer=0;});
}
let steer=0;
function updateUI(){
 document.querySelectorAll('[data-v]').forEach(b=>b.classList.toggle('active',Number((b as HTMLElement).dataset.v)===selectedVehicle));
 document.querySelectorAll('[data-a]').forEach(b=>b.classList.toggle('active',Number((b as HTMLElement).dataset.a)===selectedArena));
 const d=vehicles[selectedVehicle],val=(n:number)=>Math.round(n*100)+'%';
 $('specs').innerHTML=[['MASS',val(d.weight/2.2)],['POWER',val(d.power/1.6)],['GRIP',val(d.grip/1.4)]].map(([k,v])=>`<div class="spec-row"><span>${k}</span><div class="bar"><i style="width:${v}"></i></div><strong>${v}</strong></div>`).join('');
 $('map-subtitle').textContent=arenas[selectedArena].subtitle;
}
function launch(){
 if(launched)return;launched=true;animating=true;const d=vehicles[selectedVehicle],p=launchPower/100;
 const impulse={x:0,y:0,z:-(9500+16500*p)*d.power};
 carBody.applyImpulse(impulse,true);carBody.applyTorqueImpulse({x:(Math.random()-.5)*60,y:0,z:(Math.random()-.5)*45},true);
 toast('TEST INITIATED · '+d.name+' AT '+launchPower+'% POWER');
}
function toast(s:string){$('toast').textContent=s;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2200);}
function popImpact(value:number){
 impactTimer=2.4;$('impact-score').textContent=Math.round(value).toLocaleString();$('impact').classList.add('show');shake=Math.min(1,value/4000);
 score=value;best=Math.max(best,score);$('best').textContent=best.toLocaleString();
 credits+=Math.round(value/30);$('credits').textContent=credits.toLocaleString();
 toast('IMPACT REGISTERED · +'+Math.round(value/30)+' CREDITS');
}
function syncMeshes(){
 for(let i=0;i<obstacleBodies.length;i++){const rb=obstacleBodies[i],m=obstacleMeshes[i];if(!rb||!m||!(m instanceof THREE.Mesh))continue;const p=rb.translation(),q=rb.rotation();m.position.set(p.x,p.y,p.z);m.quaternion.set(q.x,q.y,q.z,q.w);}
 const p=carBody.translation(),q=carBody.rotation();carRoot.position.set(p.x,p.y,p.z);carRoot.quaternion.set(q.x,q.y,q.z,q.w);
 const v=carBody.linvel();const speed=Math.sqrt(v.x*v.x+v.y*v.y+v.z*v.z);
 for(const w of wheels)w.rotation.x+=speed*.006;
}
function monitorCollision(){
 const p=carBody.translation(),v=carBody.linvel();const speed=Math.sqrt(v.x*v.x+v.y*v.y+v.z*v.z);
 if(launched&&!impactHandled&&p.z < -8.7){impactHandled=true;animating=false;const impact=Math.round((Math.abs(v.z)*260+launchPower*22)*vehicles[selectedVehicle].weight);popImpact(impact);carBody.setLinearDamping(1.45);}
 if(launched&&impactHandled&&speed<.45){launched=false;toast('TEST COMPLETE · CHANGE ARENA OR VEHICLE');}
 if(launched&&p.z < -34){carBody.setTranslation({x:p.x,y:1,z:-7},true);carBody.setLinvel({x:0,y:0,z:0},true);}
}
function resetCameraAfter(){setTimeout(()=>{if(launched&&carBody.translation().z<0){toast('TEST COMPLETE · TRY A NEW ANGLE');}},450);}
function initScene(){
 scene=new THREE.Scene();scene.background=new THREE.Color(0x111b29);scene.fog=new THREE.Fog(0x111b29,25,90);
 camera=new THREE.PerspectiveCamera(46,innerWidth/innerHeight,.1,180);camera.position.set(16,13,20);camera.lookAt(0,1,-3);
 renderer=new THREE.WebGLRenderer({canvas:$('scene') as HTMLCanvasElement,antialias:true,alpha:false,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
 scene.add(new THREE.HemisphereLight(0xc7e2ff,0x38404a,2));
 const sun=new THREE.DirectionalLight(0xffe6cf,3.1);sun.position.set(-9,17,10);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);sun.shadow.camera.left=-24;sun.shadow.camera.right=24;sun.shadow.camera.top=24;sun.shadow.camera.bottom=-24;scene.add(sun);
 const fill=new THREE.DirectionalLight(0x83aaff,1.1);fill.position.set(12,10,-16);scene.add(fill);
 const cameraLight=new THREE.PointLight(0xff714d,70,30);cameraLight.position.set(0,8,6);scene.add(cameraLight);
 window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));});
}
async function start(){
 await RAPIER.init();
 engine=new RAPIER.World({x:0,y:-9.81,z:0});engine.timestep=1/60;engine.integrationParameters.numSolverIterations=6;engine.integrationParameters.numInternalPgsIterations=2;
 initScene();initUI();updateUI();setupArena();
 renderer.setAnimationLoop(tick);
}
function tick(){
 const dt=Math.min(clock.getDelta(),.04);
 if(launched){
   if(steer!==0&&!impactHandled){const v=carBody.linvel();carBody.applyImpulse({x:steer*28,y:0,z:0},true);carBody.setLinvel({x:THREE.MathUtils.clamp(v.x+steer*dt*5,-8,8),y:v.y,z:v.z},true);}
   engine.timestep=1/60;engine.step();syncMeshes();monitorCollision();
 }else{engine.step();syncMeshes();}
 const p=carRoot?carRoot.position:new THREE.Vector3();const target=new THREE.Vector3(p.x*.22+0,4.8,p.z+12.5);
 camera.position.lerp(new THREE.Vector3(target.x+12, target.y+6, target.z+5),.035);
 const look=new THREE.Vector3(p.x*.2,1.1,p.z-3.8);camera.lookAt(look);
 if(shake>0){camera.position.x+=(Math.random()-.5)*shake*.32;camera.position.y+=(Math.random()-.5)*shake*.25;shake=Math.max(0,shake-dt*1.8);}
 if(impactTimer>0){impactTimer-=dt;if(impactTimer<=0)$('impact').classList.remove('show');}
 renderer.render(scene,camera);
}
start().catch(e=>{console.error(e);toast('Unable to initialize 3D physics: '+String(e));});
