import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const errors = [];
async function measureSceneVariation(page) {
  return page.locator('#scene').evaluate(async canvas=>{
    const image=new Image();image.src=canvas.toDataURL('image/png');await image.decode();
    const sample=document.createElement('canvas');sample.width=128;sample.height=80;
    const context=sample.getContext('2d');if(!context)throw new Error('2D canvas not available for scene inspection.');
    context.drawImage(image,0,0,128,80);const pixels=context.getImageData(0,0,128,80).data;
    const unique=new Set();let bluePixels=0;
    for(let y=0;y<80;y+=2)for(let x=0;x<128;x+=2){const i=(y*128+x)*4,r=pixels[i],g=pixels[i+1],b=pixels[i+2];unique.add(r+','+g+','+b);if(b>r+18&&b>g+8)bluePixels++;}
    return {unique:unique.size,bluePixels};
  });
}

async function saveSceneCanvas(page, path) {
  const dataUrl = await page.locator('#scene').evaluate(canvas => canvas.toDataURL('image/png'));
  const prefix = 'data:image/png;base64,';
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith(prefix) || dataUrl.length < 12000) {
    throw new Error('WebGL scene canvas did not produce a complete PNG frame.');
  }
  writeFileSync(path, Buffer.from(dataUrl.slice(prefix.length), 'base64'));
}
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--disable-dev-shm-usage']
});
try {
  const page = await browser.newPage({ viewport: { width: 1365, height: 860 } });
  await page.context().grantPermissions(['clipboard-read','clipboard-write']);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if(message.type()==='error')errors.push('console: '+message.text()); });
  await page.goto('http://127.0.0.1:4173/?platform_id=mock&qa=1&qaSeed=424242', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('#game[data-ready="true"]', { timeout: 30000 });
  const engineChunks = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name));
  if (!engineChunks.some(url => /vendor-three-[^/]+\.js/.test(url))) throw new Error('Production build did not load the dedicated Three.js chunk.');
  if (!engineChunks.some(url => /vendor-rapier-[^/]+\.js/.test(url))) throw new Error('Production build did not load the dedicated Rapier chunk.');

  const carCount = await page.locator('[data-car]').count();
  const arenaCount = await page.locator('[data-arena]').count();
  if (carCount !== 7) throw new Error('Expected 7 selectable vehicles; found ' + carCount);
  if (arenaCount !== 8) throw new Error('Expected 8 distinct free-roam maps; found ' + arenaCount);
  const bridgeReady = await page.locator('#game').getAttribute('data-bridge-ready');
  if (bridgeReady !== 'true') { const bridgeError=await page.locator('#game').getAttribute('data-bridge-error'); throw new Error('Playgama Bridge did not initialize in mock mode: '+bridgeError); }
  await page.locator('.pg-loader-overlay').waitFor({ state: 'hidden', timeout: 15000 });
  await page.waitForSelector('#game[data-car-model="bmw-m4-g82"][data-car-model-status="loaded"]', { timeout: 60000 });
  const m4VisualState = await page.locator('#game').evaluate(el => ({ paintMaterials:Number(el.dataset.carPaintMaterials), liveryHidden:el.dataset.carLiveryHidden }));
  if (!Number.isFinite(m4VisualState.paintMaterials) || m4VisualState.paintMaterials < 3) throw new Error('BMW M4 main shell paint materials were not all found or recoloured: '+JSON.stringify(m4VisualState));
  if (m4VisualState.liveryHidden !== 'true') throw new Error('BMW M4 source motorsport livery was not hidden: '+JSON.stringify(m4VisualState));
  const m4AssetResponse = await page.request.get('http://127.0.0.1:4173/models/bmw-m4.web.glb');
  if (m4AssetResponse.status() !== 200) throw new Error('BMW M4 model asset was not served by the local production build.');
  if (await page.locator('.mobile-steer').isVisible()) throw new Error('Touch steering is visible on a desktop device.');
  await page.locator('#start').click();
  for (let i=0;i<carCount;i++) { await page.locator('[data-car="'+i+'"]').click(); if(!(await page.locator('[data-car="'+i+'"]').getAttribute('class'))?.includes('active')) throw new Error('Vehicle selection failed for index '+i); }
  const terrainProfiles = [];
  for (let i=0;i<arenaCount;i++) {
    await page.locator('[data-arena="'+i+'"]').click();
    const expectedMapId=['industrial','desert','ice','coastal','mountain','city','forest','neon'][i];
    // Map selection is intentionally asynchronous: wait for local diffuse/normal maps,
    // arena rebuild, and map ID before requiring the active selector styling.
    await page.waitForFunction(mapId=>{
      const game=document.querySelector('#game');
      return game?.dataset.mapId===mapId&&(mapId==='neon'||game.dataset.terrainNormalMapped==='true');
    },expectedMapId,{timeout:12000});
    if(!(await page.locator('[data-arena="'+i+'"]').getAttribute('class'))?.includes('active')) throw new Error('Arena selection failed after surface load for index '+i+' ('+expectedMapId+').');
    await page.waitForTimeout(540); // Let the follow camera settle and publish the QA frame sample.
    const terrain = await page.locator('#game').evaluate(el => ({
      map:el.dataset.mapId, vertices:Number(el.dataset.terrainVertices), triangles:Number(el.dataset.terrainTriangles),
      min:Number(el.dataset.terrainMin), max:Number(el.dataset.terrainMax), collider:el.dataset.terrainCollider,
      foliage:Number(el.dataset.biomeFoliageInstances||0), treeColliders:Number(el.dataset.biomeTreeColliders||0), volcano:el.dataset.volcanoLandmark,coastalLighthouse:el.dataset.coastalLighthouse,coastalCliffs:Number(el.dataset.coastalCliffInstances||0),coastalCliffColliders:Number(el.dataset.coastalCliffColliders||0),coastalBridge:el.dataset.coastalBridge,coastalBridgeColliders:Number(el.dataset.coastalBridgeColliders||0),
      warehouses:Number(el.dataset.industrialWarehouseCount||0),containers:Number(el.dataset.industrialContainerCount||0),
      buildings:Number(el.dataset.cityBuildingCount||0),streetLamps:Number(el.dataset.cityStreetLampCount||0),mountainTunnel:el.dataset.mountainTunnel,guardrails:Number(el.dataset.mountainGuardrailSections||0),guardrailColliders:Number(el.dataset.mountainGuardrailColliders||0),tunnelColliders:Number(el.dataset.mountainTunnelColliders||0),
      textureAsset:el.dataset.terrainTextureAsset, normalMapped:el.dataset.terrainNormalMapped, loadedTextureAssets:Number(el.dataset.terrainTextureAssets),
      baseSurface:el.dataset.baseSurface,baseGrip:Number(el.dataset.baseSurfaceGrip),surfaceZones:JSON.parse(el.dataset.surfaceZoneProfiles||'[]'),surfacePresets:JSON.parse(el.dataset.surfacePresetValues||'{}'),
      car:[Number(el.dataset.carX),Number(el.dataset.carY),Number(el.dataset.carZ)],
      camera:(el.dataset.cameraPosition||'').split(',').map(Number),
      carMeshNdc:(el.dataset.carMeshNdc||'').split(',').map(Number)
    }));
    if(terrain.collider!=='true'||terrain.vertices<4000||terrain.triangles<8000||!Number.isFinite(terrain.min)||!Number.isFinite(terrain.max)) throw new Error('Map '+i+' did not build a terrain mesh and Rapier trimesh collider: '+JSON.stringify(terrain));
    if(terrain.map!=='neon'&&(terrain.normalMapped!=='true'||!terrain.textureAsset||terrain.loadedTextureAssets<1))throw new Error('Map '+i+' is missing its locally loaded scanned diffuse/normal surface maps: '+JSON.stringify(terrain));
    if(terrain.camera.length!==3||!terrain.camera.every(Number.isFinite)||Math.abs(terrain.camera[0])>48||Math.abs(terrain.camera[2])>48)throw new Error('Map '+i+' puts the chase camera outside the perimeter, behind a wall: '+JSON.stringify(terrain));
    if(terrain.carMeshNdc.length!==4||!terrain.carMeshNdc.every(Number.isFinite)||terrain.carMeshNdc[0]<-1||terrain.carMeshNdc[1]>1||terrain.carMeshNdc[2]<-1||terrain.carMeshNdc[3]>1)throw new Error('Map '+i+' does not keep the M4 model inside the camera frame: '+JSON.stringify(terrain));
    terrainProfiles.push(terrain);
  }
  const terrainRange = id => {const t=terrainProfiles.find(p=>p.map===id);return t?t.max-t.min:0;};
  for(const [map,minRange] of [['desert',.7],['ice',1.5],['mountain',2.0],['forest',.45],['coastal',.6]]) {
    if(terrainRange(map)<minRange)throw new Error('Map '+map+' terrain relief was too flat: '+JSON.stringify(terrainProfiles.find(p=>p.map===map)));
  }
  if(terrainProfiles.find(t=>t.map==='industrial')?.warehouses<3||terrainProfiles.find(t=>t.map==='industrial')?.containers<2)throw new Error('Industrial map is missing collidable warehouse/container scenery.');
  if(terrainProfiles.find(t=>t.map==='city')?.buildings<8||terrainProfiles.find(t=>t.map==='city')?.streetLamps<12)throw new Error('City map is missing detailed building façades or streetlights.');
  if(terrainProfiles.find(t=>t.map==='coastal')?.volcano!=='true')throw new Error('Coastal volcanic landmark was not built inside the map.');
  for (const map of ['ice','forest']) {
    const profile=terrainProfiles.find(item=>item.map===map);
    if(!profile||profile.foliage<120||profile.treeColliders!==profile.foliage) throw new Error(map+' biome is too sparse or its trees have no collision trunks: '+JSON.stringify(profile));
  }
  const coastal=terrainProfiles.find(item=>item.map==='coastal');
  if(!coastal||coastal.volcano!=='true') throw new Error('Coastal Island is missing its 3D volcanic coastline landmark: '+JSON.stringify(coastal));
  const coast=terrainProfiles.find(t=>t.map==='coastal');
  if(!coast||coast.coastalLighthouse!=='true'||coast.coastalCliffs<18||coast.coastalCliffColliders<18||coast.coastalBridge!=='true'||coast.coastalBridgeColliders<9)throw new Error('Coastal Island is missing its lighthouse, collidable cliff line, or inlet bridge: '+JSON.stringify(coast));
  const requiredSurfaceValues={'DRY ASPHALT':1,'CONCRETE':.95,'WET ASPHALT':.75,'GRAVEL':.7,'GRASS':.6,'MUD':.5,'SAND':.45,'PACKED SNOW':.4,'ICE':.18};
  const presetTable=terrainProfiles[0]?.surfacePresets||{};
  for(const [name,value] of Object.entries(requiredSurfaceValues))if(Math.abs(Number(presetTable[name]?.grip)-value)>.0001)throw new Error('Surface grip preset '+name+' expected '+value+' but got '+JSON.stringify(presetTable[name]));
  const requireZone=(map,label,grip)=>{
    const profile=terrainProfiles.find(p=>p.map===map),zone=profile?.surfaceZones?.find(z=>z.label.toUpperCase().includes(label));
    if(!zone||Math.abs(Number(zone.grip)-grip)>.0001)throw new Error(map+' missing '+label+' grip '+grip+': '+JSON.stringify(profile?.surfaceZones));
  };
  requireZone('industrial','CONCRETE',.95);
  requireZone('desert','SAND',.45);
  requireZone('ice','PACKED SNOW',.4);requireZone('ice','ICE',.18);
  requireZone('coastal','WET ASPHALT',.75);requireZone('coastal','BEACH SAND',.45);
  requireZone('mountain','GRAVEL',.7);requireZone('mountain','DRY ASPHALT',1);
  requireZone('city','DRY ASPHALT',1);
  requireZone('forest','GRASS',.6);requireZone('forest','MUD',.5);
  const mountain=terrainProfiles.find(t=>t.map==='mountain');
  if(!mountain||mountain.mountainTunnel!=='true'||mountain.tunnelColliders<5||mountain.guardrails<40||mountain.guardrailColliders<80) throw new Error('Mountain pass is missing collidable tunnel/guardrail infrastructure: '+JSON.stringify(mountain));
  // Warm every lazy-loaded PBR asset before taking the GPU-resource baseline.
  // Then await each asynchronous map rebuild during the repeated reset soak.
  const selectArenaAndWait=async(index)=>{
    const expectedMapId=['industrial','desert','ice','coastal','mountain','city','forest','neon'][index];
    await page.locator('[data-arena="'+index+'"]').click();
    await page.waitForFunction(mapId=>{
      const game=document.querySelector('#game');
      return game?.dataset.mapId===mapId&&(mapId==='neon'||game.dataset.terrainNormalMapped==='true');
    },expectedMapId,{timeout:12000});
    // Capture the frame counter only after the map has finished rebuilding.
    // A frame rendered while its PBR download was pending must not satisfy this.
    const builtFrame=Number(await page.locator('#game').getAttribute('data-render-sample')||0);
    try {
      await page.waitForFunction(previous=>{
        return Number(document.querySelector('#game')?.dataset.renderSample||0)>previous;
      },builtFrame,{timeout:12000});
    } catch {
      const state=await page.locator('#game').evaluate(el=>({mapId:el.dataset.mapId,renderSample:el.dataset.renderSample,qaSample:el.dataset.qaSample,platformPaused:el.dataset.platformPaused,rafActive:el.dataset.rafActive,hidden:document.hidden,visibility:document.visibilityState}));
      throw new Error('Map '+expectedMapId+' was built but did not render a post-build frame: '+JSON.stringify({builtFrame,state}));
    }
    if(!(await page.locator('[data-arena="'+index+'"]').getAttribute('class'))?.includes('active'))throw new Error('Arena '+expectedMapId+' did not become active during resource soak.');
  };
  for(let i=0;i<arenaCount;i++)await selectArenaAndWait(i);
  await page.waitForTimeout(700);
  const beforeArenaSoak = await page.locator('#game').evaluate(el => ({ geometries:Number(el.dataset.renderGeometries), textures:Number(el.dataset.renderTextures), bodies:Number(el.dataset.physicsBodies), colliders:Number(el.dataset.physicsColliders), sourceTextures:Number(el.dataset.terrainSourceTextures), sourceAssets:Number(el.dataset.terrainSourceAssets), ownedTextures:Number(el.dataset.ownedTerrainTextures) }));
  for(let pass=0;pass<3;pass++)for(let i=0;i<arenaCount;i++)await selectArenaAndWait(i);
  await page.waitForTimeout(700);
  const afterArenaSoak = await page.locator('#game').evaluate(el => ({ geometries:Number(el.dataset.renderGeometries), textures:Number(el.dataset.renderTextures), bodies:Number(el.dataset.physicsBodies), colliders:Number(el.dataset.physicsColliders), sourceTextures:Number(el.dataset.terrainSourceTextures), sourceAssets:Number(el.dataset.terrainSourceAssets), ownedTextures:Number(el.dataset.ownedTerrainTextures) }));
  if (!Number.isFinite(beforeArenaSoak.textures) || !Number.isFinite(afterArenaSoak.textures)) throw new Error('Renderer resource diagnostics were not exposed in QA mode.');
  if (afterArenaSoak.textures > beforeArenaSoak.textures + 1) throw new Error('Arena rebuild retained GPU textures: before='+JSON.stringify(beforeArenaSoak)+' after='+JSON.stringify(afterArenaSoak));
  if(afterArenaSoak.sourceTextures!==beforeArenaSoak.sourceTextures||afterArenaSoak.sourceAssets!==beforeArenaSoak.sourceAssets)throw new Error('Terrain PBR source cache changed after warmed map pass: before='+JSON.stringify(beforeArenaSoak)+' after='+JSON.stringify(afterArenaSoak));
  if(afterArenaSoak.ownedTextures!==beforeArenaSoak.ownedTextures)throw new Error('Arena-owned terrain texture clones failed to return to baseline: before='+JSON.stringify(beforeArenaSoak)+' after='+JSON.stringify(afterArenaSoak));
  if (!Number.isFinite(beforeArenaSoak.bodies) || !Number.isFinite(afterArenaSoak.bodies) || !Number.isFinite(beforeArenaSoak.colliders) || !Number.isFinite(afterArenaSoak.colliders)) throw new Error('Rapier resource diagnostics were not exposed in QA mode.');
  if (afterArenaSoak.bodies > beforeArenaSoak.bodies + 1 || afterArenaSoak.colliders > beforeArenaSoak.colliders + 1) throw new Error('Arena rebuild retained physics resources: before='+JSON.stringify(beforeArenaSoak)+' after='+JSON.stringify(afterArenaSoak));
  // Geometry counts can fluctuate as arena meshes are recreated; do not treat them as a leak signal here.
  await page.locator('[data-car="1"]').click();
  await page.locator('[data-arena="1"]').click();
  // Arrow keys should adjust a focused launch-power slider, not steer the car.
  await page.locator('#power').fill('50');
  await page.locator('#power').focus();
  await page.locator('#power').press('ArrowRight');
  const adjustedPower = await page.locator('#power').inputValue();
  if (adjustedPower !== '51') throw new Error('Focused launch-power slider did not receive ArrowRight; value=' + adjustedPower);
  await page.locator('#power').fill('100');
  await page.locator('#launch').click();
  await page.locator('#scene').click({position:{x:520,y:360}});
  const startX=Number(await page.locator('#game').getAttribute('data-car-x'));const startZ=Number(await page.locator('#game').getAttribute('data-car-z'));if(Math.abs(startX)>5||startZ<10||startZ>18)throw new Error('Desert M4 spawn is not on the clear central packed-dirt approach: x='+startX+' z='+startZ);await page.keyboard.down('w');
  try {await page.waitForFunction(()=>Number(document.querySelector('#game')?.dataset.throttle)===1,{timeout:5000});}
  catch {const debug=await page.locator('#game').evaluate(e=>({throttle:e.dataset.throttle,launched:e.dataset.launched,focus:document.activeElement?.tagName,activeId:document.activeElement?.id}));throw new Error('W throttle input was not received: '+JSON.stringify(debug));}
  await page.waitForTimeout(6500);await page.keyboard.up('w');
  const endX=Number(await page.locator('#game').getAttribute('data-car-x'));const endZ=Number(await page.locator('#game').getAttribute('data-car-z'));const dx=endX-startX,dz=endZ-startZ,horizontalTravel=Math.hypot(dx,dz);if(!(horizontalTravel>1))throw new Error('Throttle failed to move the BMW before impact. start=('+startX+','+startZ+') end=('+endX+','+endZ+') displacement='+horizontalTravel.toFixed(2));
  const wheelTelemetry=await page.locator('#game').evaluate(el=>({samples:Number(el.dataset.wheelSurfaceSamples),grip:Number(el.dataset.wheelGrip),rolling:Number(el.dataset.rollingResistance),calls:Number(el.dataset.renderCalls),paused:el.dataset.platformPaused,camera:el.dataset.cameraPosition}));
  if(wheelTelemetry.samples!==4||!Number.isFinite(wheelTelemetry.grip)||!Number.isFinite(wheelTelemetry.rolling))throw new Error('Four-wheel surface contact sampling did not run during driving: '+JSON.stringify(wheelTelemetry));
  if(!Number.isFinite(wheelTelemetry.calls)||wheelTelemetry.calls<5||wheelTelemetry.paused==='true')throw new Error('3D scene render loop is not active during driving: '+JSON.stringify(wheelTelemetry));

  try {
    await page.waitForFunction(()=>document.querySelector('#result')?.classList.contains('show'),null,{timeout:8000});
  } catch (waitError) {
    const debug=await page.locator('#game').evaluate(el=>({map:el.dataset.mapId,vehicle:el.dataset.carModel,throttle:el.dataset.throttle,launched:el.dataset.launched,x:el.dataset.carX,y:el.dataset.carY,z:el.dataset.carZ,speed:el.dataset.carSpeed,approach:el.dataset.lastApproach,elapsed:el.dataset.elapsed,impact:el.dataset.impactHandled,result:el.dataset.resultShown,replayRemaining:el.dataset.replayRemainingMs,resultDueAt:el.dataset.resultDueAt,rafActive:el.dataset.rafActive,paused:el.dataset.platformPaused,surface:el.dataset.surface,targetKickCount:el.dataset.targetKickCount,physicsBodies:el.dataset.physicsBodies,colliders:el.dataset.physicsColliders}));
    throw new Error('Crash replay did not reach the visible result state: '+JSON.stringify({waitError:String(waitError),debug}));
  }
  const m4DamageState=await page.locator('#game').evaluate(el=>({compression:Number(el.dataset.m4VisualCompression||0),maxDisplacement:Number(el.dataset.m4MaxVertexDisplacement||0),vertices:Number(el.dataset.m4DamageVertices||0)}));
  if(!Number.isFinite(m4DamageState.compression)||m4DamageState.compression<=0||!Number.isFinite(m4DamageState.maxDisplacement)||m4DamageState.maxDisplacement>.8||!Number.isFinite(m4DamageState.vertices)||m4DamageState.vertices<1000)throw new Error('BMW M4 crash deformation was missing or outside its bounded visual envelope: '+JSON.stringify(m4DamageState));
  const resultVisible = await page.locator('#result').evaluate(el => el.classList.contains('show'));
  const sceneVariation = await measureSceneVariation(page);
  if(sceneVariation.unique<45)throw new Error('Rendered scene is visually too uniform; only '+sceneVariation.unique+' sampled colours were found.');
  const carView=await page.locator('#game').evaluate(el=>({ndc:(el.dataset.carNdc||'').split(',').map(Number)}));
  if(carView.ndc.length!==2||!carView.ndc.every(Number.isFinite)||Math.abs(carView.ndc[0])>.92||Math.abs(carView.ndc[1])>.92)throw new Error('BMW M4 is outside the visible camera frame: '+JSON.stringify(carView));
  if(sceneVariation.bluePixels<25)throw new Error('BMW M4 blue body is not sufficiently visible in the 3D scene capture: '+JSON.stringify(sceneVariation));
  await saveSceneCanvas(page, 'smoke-test.png');
  const resultCopy = await page.locator('#result-copy').innerText();
  if (resultVisible && /^0 objects moved/.test(resultCopy)) {
    const debug = await page.locator('#game').evaluate(el => ({ z: el.dataset.carZ, speed: el.dataset.carSpeed, approach: el.dataset.lastApproach, kickCount: el.dataset.targetKickCount, destroyed: el.dataset.destroyed }));
    throw new Error('Crash animation completed but no destructible objects moved: ' + resultCopy + ' Telemetry: ' + JSON.stringify(debug));
  }
  if (!resultVisible) {
    const debug = await page.locator('#game').evaluate(el => ({ launched: el.dataset.launched, x: el.dataset.carX, y: el.dataset.carY, z: el.dataset.carZ, speed: el.dataset.carSpeed, approach: el.dataset.lastApproach, elapsed: el.dataset.elapsed, wallElapsed: el.dataset.wallElapsed, impact: el.dataset.impactHandled, result: el.dataset.resultShown, destroyed: el.dataset.destroyed }));
    throw new Error('Crash test did not reach the results state. Runtime telemetry: ' + JSON.stringify(debug));
  }
  if (errors.length) throw new Error('Desktop browser runtime errors: ' + errors.join(' | '));

  // The result screen should provide a structured report that can be pasted into feedback.
  const copyReportButton=page.locator('#copy-report');
  await copyReportButton.waitFor({state:'visible',timeout:8000});
  await copyReportButton.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  try {
    await copyReportButton.click({timeout:10000});
  } catch (clickError) {
    const buttonState=await copyReportButton.evaluate(el=>{
      const rect=el.getBoundingClientRect(),hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
      const chain=[];for(let node=hit;node&&chain.length<6;node=node.parentElement)chain.push({tag:node.tagName,id:node.id,cls:typeof node.className==='string'?node.className:''});
      return {rect:rect.toJSON(),display:getComputedStyle(el).display,visibility:getComputedStyle(el).visibility,pointerEvents:getComputedStyle(el).pointerEvents,disabled:el.disabled,overlay:document.querySelector('#result')?.className,card:document.querySelector('.result-card')?.getBoundingClientRect().toJSON(),hit:hit?{tag:hit.tagName,id:hit.id,cls:typeof hit.className==='string'?hit.className:''}:null,hitIsButton:hit===el,hitInsideButton:!!hit&&el.contains(hit),hitChain:chain};
    });
    throw new Error('Crash report control was not clickable after result: '+JSON.stringify({clickError:String(clickError),buttonState}));
  }
  const copiedReport = await page.evaluate(() => navigator.clipboard.readText());
  for (const expected of ['CRASH TEST LAB — PLAYTEST REPORT','Vehicle: BMW M4 COMPETITION (coupe)','Arena: DESERT RANGE (desert)','Launch power: 100%','Impact score:','Objects displaced:','Page: http://127.0.0.1:4173/']) {
    if (!copiedReport.includes(expected)) throw new Error('Copied crash report is missing "'+expected+'": '+copiedReport);
  }
  if (!(await page.locator('#copy-report-status').innerText()).includes('COPIED')) throw new Error('Copy report action did not show its success status.');

  // Identical car/arena/power inputs with the same QA seed should produce a comparable score.
  const desktopFirstScore = Number((await page.locator('#result-score').innerText()).replace(/,/g, ''));
  const desktopFirstDestroyed = Number(await page.locator('#game').getAttribute('data-destroyed'));
  await page.locator('#change').click();
  await page.locator('[data-car="1"]').click();
  await page.locator('[data-arena="1"]').click();
  await page.locator('#power').fill('100');
  await page.locator('#launch').click();
  await page.keyboard.down('w');await page.waitForTimeout(6500);await page.keyboard.up('w');
  try { await page.waitForFunction(()=>document.querySelector('#result')?.classList.contains('show'),null,{timeout:12000}); }
  catch { const debug=await page.locator('#game').evaluate(el=>({x:el.dataset.carX,y:el.dataset.carY,z:el.dataset.carZ,speed:el.dataset.carSpeed,elapsed:el.dataset.elapsed,impact:el.dataset.impactHandled,result:el.dataset.resultShown,destroyed:el.dataset.destroyed,replayRemainingMs:el.dataset.replayRemainingMs,resultDueAt:el.dataset.resultDueAt,platformPaused:el.dataset.platformPaused,rafActive:el.dataset.rafActive})); throw new Error('Seeded repeatability run did not reach visible results state: '+JSON.stringify(debug)); }
  const repeatedResult = await page.locator('#result').evaluate(el => el.classList.contains('show'));
  if (!repeatedResult) throw new Error('Seeded repeatability run did not reach the results state.');
  const desktopSecondScore = Number((await page.locator('#result-score').innerText()).replace(/,/g, ''));
  const desktopSecondDestroyed = Number(await page.locator('#game').getAttribute('data-destroyed'));
  const scoreSpread = Math.abs(desktopFirstScore - desktopSecondScore) / Math.max(desktopFirstScore, desktopSecondScore, 1);
  if (!Number.isFinite(desktopFirstScore) || !Number.isFinite(desktopSecondScore) || scoreSpread > 0.08) {
    throw new Error('Identical seeded crash inputs produced an excessive score spread: '+JSON.stringify({desktopFirstScore,desktopSecondScore,scoreSpread,desktopFirstDestroyed,desktopSecondDestroyed}));
  }
  if (Math.abs(desktopFirstDestroyed - desktopSecondDestroyed) > 2) {
    throw new Error('Identical seeded crash inputs produced inconsistent destruction counts: '+JSON.stringify({desktopFirstDestroyed,desktopSecondDestroyed}));
  }
  if (errors.length) throw new Error('Desktop browser runtime errors after repeatability run: ' + errors.join(' | '));

  const mobilePage = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
  });
  await mobilePage.context().grantPermissions(['clipboard-read','clipboard-write']);
  const mobileErrors = [];
  mobilePage.on('pageerror', error => mobileErrors.push(error.message));
  mobilePage.on('console', message => { if(message.type()==='error')mobileErrors.push('console: '+message.text()); });
  await mobilePage.goto('http://127.0.0.1:4173/?platform_id=mock&qa=1&qaSeed=424242', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await mobilePage.waitForSelector('#game[data-ready="true"]', { timeout: 30000 });
  await mobilePage.locator('.pg-loader-overlay').waitFor({ state: 'hidden', timeout: 15000 });
  const mobileDevice = await mobilePage.locator('#game').getAttribute('data-device');
  if (mobileDevice !== 'mobile' && mobileDevice !== 'tablet') throw new Error('Portrait browser was not identified as a touch device: '+mobileDevice);
  if (!(await mobilePage.locator('.mobile-steer').isVisible())) throw new Error('Mobile steering controls are not visible in portrait mode.');
  if (await mobilePage.locator('.help').isVisible()) throw new Error('Desktop keyboard hints should be hidden on touch devices.');
  await mobilePage.locator('#start').click();
  await mobilePage.locator('[data-car="0"]').click(); // Keep the touch replay assertions on the City Hatch.
  // Physics counts are published synchronously after the initial arena is built.
  // The baseline must not depend on how quickly mobile requestAnimationFrame runs.
  const physicsBaseline = await mobilePage.locator('#game').evaluate(el => ({ bodies:Number(el.dataset.physicsBodies), colliders:Number(el.dataset.physicsColliders) }));
  if (!Number.isFinite(physicsBaseline.bodies) || !Number.isFinite(physicsBaseline.colliders)) throw new Error('Mobile QA physics counters were not exposed before launch.');
  await mobilePage.locator('#launch').click();
  await mobilePage.waitForTimeout(250);
  if (await mobilePage.locator('.vehicle-panel').isVisible() || await mobilePage.locator('.arena-panel').isVisible()) { const focusState=await mobilePage.locator('#game').evaluate(el=>({className:el.className,width:innerWidth,device:el.dataset.device,vehicle:getComputedStyle(el.querySelector('.vehicle-panel')).display,arena:getComputedStyle(el.querySelector('.arena-panel')).display})); throw new Error('Mobile selection panels should clear the arena during an active run: '+JSON.stringify(focusState)); }
  await mobilePage.waitForTimeout(6250);
  const mobileResult = await mobilePage.locator('#result').evaluate(el => el.classList.contains('show'));
  if (!mobileResult) throw new Error('Mobile crash test did not reach the results state.');

  // Verify that a touch user can copy a structured playtest report from the mobile result screen.
  await mobilePage.locator('#copy-report').click();
  await mobilePage.waitForFunction(() => document.querySelector('#copy-report-status')?.textContent?.includes('COPIED'), { timeout: 5000 });
  const mobileReport = await Promise.race([
    mobilePage.evaluate(() => navigator.clipboard.readText()),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Mobile clipboard read timed out after 4 seconds.')), 4000))
  ]);
  for (const expected of ['CRASH TEST LAB — PLAYTEST REPORT','Vehicle: CITY HATCH (hatch)','Arena: INDUSTRIAL TEST LAB (industrial)','Launch power: 100%','Device: '+mobileDevice,'Viewport: 390x844','QA seed: 424242']) {
    if (!mobileReport.includes(expected)) throw new Error('Mobile crash report is missing "'+expected+'": '+mobileReport);
  }
  const impactPhysics = await mobilePage.locator('#game').evaluate(el => ({
    bodies:Number(el.dataset.impactPhysicsBodies),
    colliders:Number(el.dataset.impactPhysicsColliders),
    sparks:Number(el.dataset.impactParticleCount)
  }));
  if (!Number.isFinite(impactPhysics.bodies) || !Number.isFinite(impactPhysics.colliders)) throw new Error('Impact physics telemetry was not captured.');
  if (!Number.isFinite(impactPhysics.sparks) || impactPhysics.sparks < 10 || impactPhysics.sparks > 24) throw new Error('Impact visual burst count was outside the expected 10–24 range: '+JSON.stringify(impactPhysics));
  if (impactPhysics.bodies > physicsBaseline.bodies + 3 || impactPhysics.colliders > physicsBaseline.colliders + 3) throw new Error('Cosmetic impact sparks entered Rapier physics; expected at most two detachable vehicle parts above baseline: '+JSON.stringify({baseline:physicsBaseline,impact:impactPhysics}));
  if (mobileErrors.length) throw new Error('Mobile browser runtime errors: '+mobileErrors.join(' | '));
  await saveSceneCanvas(mobilePage, 'smoke-test-mobile.png');
  // The result screen's Change Test action must bring the hidden selectors back.
  await mobilePage.locator('#change').click();
  if (await mobilePage.locator('#result').evaluate(el => el.classList.contains('show'))) throw new Error('Change Test did not close the result report.');
  if (!(await mobilePage.locator('.vehicle-panel').isVisible()) || !(await mobilePage.locator('.arena-panel').isVisible())) throw new Error('Change Test did not restore mobile vehicle and arena selectors.');
  const sampleBeforeVehicleReset = Number(await mobilePage.locator('#game').getAttribute('data-qa-sample'));
  await mobilePage.locator('[data-car="1"]').click();
  if (!(await mobilePage.locator('[data-car="1"]').getAttribute('class'))?.includes('active')) throw new Error('Vehicle selection was not usable after Change Test.');
  const physicsAfterReset = await mobilePage.locator('#game').evaluate(el => ({ bodies:Number(el.dataset.physicsBodies), colliders:Number(el.dataset.physicsColliders), sample:Number(el.dataset.qaSample) }));
  if (!Number.isFinite(physicsAfterReset.sample) || physicsAfterReset.sample <= sampleBeforeVehicleReset) throw new Error('Vehicle reset did not publish a fresh synchronous QA sample.');
  if (!Number.isFinite(physicsAfterReset.bodies) || !Number.isFinite(physicsAfterReset.colliders)) throw new Error('Mobile QA physics counters were not exposed after reset.');
  if (physicsAfterReset.bodies > physicsBaseline.bodies + 1 || physicsAfterReset.colliders > physicsBaseline.colliders + 1) throw new Error('Crash debris or colliders survived Change Test reset: before='+JSON.stringify(physicsBaseline)+' after='+JSON.stringify(physicsAfterReset));
  // Run a second crash in the same page to catch stale result/physics state after a reset.
  await mobilePage.locator('#launch').click();await mobilePage.locator('#throttle-control').dispatchEvent('pointerdown');await mobilePage.waitForFunction(()=>document.querySelector('#game')?.dataset.throttle==='1',{timeout:5000});await mobilePage.waitForTimeout(6500);await mobilePage.locator('#throttle-control').dispatchEvent('pointerup');
  const replayResult = await mobilePage.locator('#result').evaluate(el => el.classList.contains('show'));
  const replayCopy = await mobilePage.locator('#result-copy').innerText();
  if (!replayResult) throw new Error('Second mobile crash did not reach the results state after Change Test.');
  if (/^0 objects moved/.test(replayCopy)) throw new Error('Second mobile crash reported no moved objects: ' + replayCopy);
  if (mobileErrors.length) throw new Error('Mobile browser runtime errors after replay: ' + mobileErrors.join(' | '));
  // Continue the soak for three more cycles: five consecutive crashes in one page.
  // Every selector-driven reset must return Rapier allocations to the original baseline.
  for (let cycle = 3; cycle <= 5; cycle++) {
    const sampleBeforeCycleReset = Number(await mobilePage.locator('#game').getAttribute('data-qa-sample'));
    await mobilePage.locator('#change').click();
    if (!(await mobilePage.locator('.vehicle-panel').isVisible()) || !(await mobilePage.locator('.arena-panel').isVisible())) throw new Error('Selectors were not restored before replay cycle ' + cycle);
    await mobilePage.locator('[data-car="' + (cycle % 7) + '"]').click();
    const cycleBaseline = await mobilePage.locator('#game').evaluate(el => ({ bodies:Number(el.dataset.physicsBodies), colliders:Number(el.dataset.physicsColliders), sample:Number(el.dataset.qaSample) }));
    if (!Number.isFinite(cycleBaseline.sample) || cycleBaseline.sample <= sampleBeforeCycleReset) throw new Error('Replay cycle ' + cycle + ' did not publish a fresh physics QA sample.');
    if (!Number.isFinite(cycleBaseline.bodies) || !Number.isFinite(cycleBaseline.colliders)) throw new Error('Replay cycle ' + cycle + ' did not expose Rapier resource counts.');
    if (cycleBaseline.bodies > physicsBaseline.bodies + 1 || cycleBaseline.colliders > physicsBaseline.colliders + 1) throw new Error('Rapier resources grew after replay reset ' + cycle + ': baseline='+JSON.stringify(physicsBaseline)+' current='+JSON.stringify(cycleBaseline));
    await mobilePage.locator('#launch').click();
    await mobilePage.waitForTimeout(6500);
    const cycleResult = await mobilePage.locator('#result').evaluate(el => el.classList.contains('show'));
    const cycleCopy = await mobilePage.locator('#result-copy').innerText();
    if (!cycleResult) throw new Error('Mobile crash cycle ' + cycle + ' did not reach results.');
    if (/^0 objects moved/.test(cycleCopy)) throw new Error('Mobile crash cycle ' + cycle + ' reported no moved objects: ' + cycleCopy);
    if (mobileErrors.length) throw new Error('Mobile runtime errors after cycle ' + cycle + ': ' + mobileErrors.join(' | '));
  }
  await mobilePage.close();

  console.log('SMOKE TEST PASSED: desktop/mobile browsers loaded, Bridge initialized, 7 vehicles and 8 free-roam maps rendered, BMW M4 keyboard driving and mobile throttle controls moved the car, physical collisions triggered crash results, and five-cycle mobile replay/resource checks passed.');
} finally {
  await browser.close();
}
