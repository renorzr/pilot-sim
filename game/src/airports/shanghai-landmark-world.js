import {SHANGHAI_LANDMARKS,shanghaiLandmarkModel,shanghaiLandmarkPose} from './shanghai-landmarks.js';

// Original authored meshes. No remote textures or imported architectural models.
export function buildShanghaiLandmarks({THREE,group,airport}){
 const root=new THREE.Group();root.name='Shanghai-Lujiazui-landmarks';group.add(root);
 const pixels=new Uint8Array(16*16*4);
 for(let y=0;y<16;y++)for(let x=0;x<16;x++){const i=(y*16+x)*4,line=x===0||y===0||y===15;pixels.set(line?[125,145,153,255]:[231,244,247,255],i);}
 const facade=new THREE.DataTexture(pixels,16,16);facade.colorSpace=THREE.SRGBColorSpace;facade.wrapS=facade.wrapT=THREE.RepeatWrapping;facade.generateMipmaps=true;facade.minFilter=THREE.LinearMipmapLinearFilter;facade.needsUpdate=true;
 const mat=(name,color,extra={})=>{const m=new THREE.MeshStandardMaterial({color,roughness:.46,metalness:.28,...extra});m.name='Shanghai-landmark-'+name;return m;};
 const palette={glass:mat('tower-glass','#91bbc4',{map:facade,roughness:.33}),blue:mat('swfc-glass','#688fa7',{map:facade,roughness:.35}),silverGlass:mat('jinmao-facade','#aab7bb',{map:facade,roughness:.43}),silver:mat('silver','#c3ccd0',{metalness:.52,roughness:.38}),concrete:mat('pearl-supports','#c4c4ba',{roughness:.78,metalness:.05}),pink:mat('pearl-panels','#b4758e',{metalness:.35}),dark:mat('pearl-observation-glass','#354e60',{roughness:.28,metalness:.4})};
 let triangles=0,vertices=0,meshCount=0;const records=[],exclusions=[];
 for(const record of SHANGHAI_LANDMARKS){
  const model=shanghaiLandmarkModel(record),pose=shanghaiLandmarkPose(record,airport),building=new THREE.Group();building.name=record.english;building.userData.sourceId=record.id;building.matrixAutoUpdate=false;building.matrix.fromArray(pose.elements);root.add(building);
  const batches=new Map();
  for(const part of model.parts){
   const normalGeometry=part.smooth?new THREE.BufferGeometry():null;
   if(normalGeometry){normalGeometry.setAttribute('position',new THREE.Float32BufferAttribute(part.vertices.flat(),3));normalGeometry.setIndex(part.triangles);normalGeometry.computeVertexNormals();}
   for(let i=0;i<part.triangles.length;i+=3){
    const material=part.triangleMaterials[i/3]??part.material;if(material==='internal')continue;if(!batches.has(material))batches.set(material,{p:[],n:[],uv:[]});const batch=batches.get(material),points=part.triangles.slice(i,i+3).map(k=>part.vertices[k]),a=new THREE.Vector3(...points[0]),b=new THREE.Vector3(...points[1]),c=new THREE.Vector3(...points[2]),normal=b.sub(a).cross(c.sub(a)).normalize();
    for(let j=0;j<3;j++){const p=points[j],n=normalGeometry?new THREE.Vector3().fromBufferAttribute(normalGeometry.attributes.normal,part.triangles[i+j]):normal;batch.p.push(...p);batch.n.push(n.x,n.y,n.z);batch.uv.push((Math.abs(n.x)>.65?p[2]:p[0])/3.2,p[1]/3.9);}
   }normalGeometry?.dispose();
  }
  for(const[name,batch]of batches){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(batch.p,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(batch.n,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(batch.uv,2));geometry.computeBoundingBox();geometry.computeBoundingSphere();const mesh=new THREE.Mesh(geometry,palette[name]);mesh.name=record.key+'-'+name;mesh.castShadow=mesh.receiveShadow=true;building.add(mesh);triangles+=batch.p.length/9;vertices+=batch.p.length/3;meshCount++;}
  const [x,y,z]=pose.origin;records.push({id:record.id,name:record.name,english:record.english,x,y,z,height:record.height});
  exclusions.push({id:'landmark-ground/'+record.id,tags:{building:'yes'},geometry:record.geometry});
 }
 const stats={landmarks:records.length,triangles,vertices,meshCount,materials:Object.keys(palette).length};root.userData.landmarkStats=stats;
 return{group:root,records,exclusions,stats};
}
