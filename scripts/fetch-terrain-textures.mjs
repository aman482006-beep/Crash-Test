import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const target=resolve(root,'public/textures/polyhaven');
const assets=[["asphalt_02_diff_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_diff_1k.jpg",731707,"1aa5ce99f58a625c71d48cfc3e68b65ca85ccb00f39e045c0a928608a0ea25ed"],["asphalt_02_nor_gl_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_nor_gl_1k.jpg",1240122,"42a1c381b53204e83a982db2864479a30bc127bbdeebb1006f8ee51bff099df3"],["pavement_02_diff_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/pavement_02/pavement_02_diff_1k.jpg",1178347,"791d39aadbd48b483468d2ed68d21efce5be197c1d91cf7f3fad7e561c8e7675"],["pavement_02_nor_gl_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/pavement_02/pavement_02_nor_gl_1k.jpg",738746,"a7c962384c155498d1878cda1dca7a4ad738cb15fdb06e3c3ec11238be355b37"],["sand_02_diff_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/sand_02/sand_02_diff_1k.jpg",981243,"1429b1930308f623f3d9ff56315b0c894004731c239019353ff9bfefabe70ee9"],["sand_02_nor_gl_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/sand_02/sand_02_nor_gl_1k.jpg",1110354,"95d3686b83b60313892d545607cab21a2957e69c81cbf91d725dc3f20c443a8e"],["snow_02_diff_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/snow_02/snow_02_diff_1k.jpg",325497,"523a4e69c90b96d787dd69b897f29a2b3761a017024405c60aa630d1e8e9009a"],["snow_02_nor_gl_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/snow_02/snow_02_nor_gl_1k.jpg",1081858,"9495ec680616b8340e2cbecbd151bff84c690cfad4209e90cc98d2d0ba81f810"],["forrest_ground_01_diff_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/forrest_ground_01/forrest_ground_01_diff_1k.jpg",833711,"3dd6875cb3908e022a3c45ebbffa5e84c670ff2691fbbb6dc9ea4bff88523800"],["forrest_ground_01_nor_gl_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/forrest_ground_01/forrest_ground_01_nor_gl_1k.jpg",1428763,"32528a7cdee962cc0b248ee4023a74d0df175737ea90e1eb425122351e0bdab4"],["gravel_road_diff_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/gravel_road/gravel_road_diff_1k.jpg",684038,"bccbb077a825bdd0eb6f607939578a6ee549822824278fb3a828f6eed3d05d45"],["gravel_road_nor_gl_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/gravel_road/gravel_road_nor_gl_1k.jpg",983723,"0920996cab9f2d62a2eb73a3589804527aa0273c4ca61b9f526ce4cba37edebc"],["mud_forest_diff_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/mud_forest/mud_forest_diff_1k.jpg",952076,"6b874ef298dd06671624032311e0dd1456251a92e396883852bf5ec75cd099eb"],["mud_forest_nor_gl_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/mud_forest/mud_forest_nor_gl_1k.jpg",1480930,"7ccce706a05d804ecf961c4c6be2ab5f496e717e05b13bd87fa086c9e082c3cf"],["dirt_diff_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/dirt/dirt_diff_1k.jpg",730425,"6ce6ca7e28ed046f7f93fa60dcb29f8cf42cd5a539adc5676675acccfa34efd3"],["dirt_nor_gl_1k.jpg","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/dirt/dirt_nor_gl_1k.jpg",1202783,"5a5f97d920fdcdf352b350b95558bf48bb306be1fe61a47418aadc60b7deb0ce"]];
const digest=buffer=>createHash('sha256').update(buffer).digest('hex');
await mkdir(target,{recursive:true});
for(const [filename,url,expectedBytes,expectedSha256] of assets){
 const path=resolve(target,filename);
 try{
  const existing=await readFile(path);
  if(existing.byteLength===expectedBytes&&digest(existing)===expectedSha256){console.log('Verified existing '+filename);continue;}
 }catch{}
 const response=await fetch(url,{redirect:'follow'});
 if(!response.ok)throw new Error('Poly Haven texture download failed for '+filename+': HTTP '+response.status);
 const bytes=Buffer.from(await response.arrayBuffer());
 if(bytes.byteLength!==expectedBytes)throw new Error(filename+' size mismatch: '+bytes.byteLength+' expected '+expectedBytes);
 const hash=digest(bytes);
 if(hash!==expectedSha256)throw new Error(filename+' SHA-256 mismatch: '+hash);
 await writeFile(path,bytes);
 console.log('Downloaded and verified '+filename+' ('+bytes.byteLength+' bytes).');
}
